/* =====================================================================
 * js/viewer.js – KHUNG XEM TỆP tự làm (thay trình xem PDF mặc định của trình duyệt)
 *   renderPdf(box, url, {page, quote, match}) : pdf.js (vendor/pdfjs, tải khi cần) vẽ từng trang (canvas + lớp chữ),
 *       trang chỉ được vẽ khi cuộn tới; trích dẫn (quote) được tô vàng trên lớp chữ, cuộn tới đoạn đó.
 *   renderTextPages(box, pages, {page, quote}) : tệp chữ (txt/md/docx…) – trang kẻ dòng, trích dẫn bọc <mark>.
 *   match = "exact"  -> tô đúng câu; "passage" -> chỉ đánh dấu cả trang (server không tìm thấy câu nguyên văn).
 * Không gọi backend trực tiếp: url lấy từ API.sourceFileUrl.
 * ===================================================================== */
// đường dẫn tính từ chính file này (js/viewer.js), không phụ thuộc trang được mở ở URL nào
const PDFJS_URL = new URL("../vendor/pdfjs/", document.currentScript?.src || location.href).href;
let pdfjsReady = null;
const loadPdfjs = () => (pdfjsReady ||= import(`${PDFJS_URL}pdf.min.mjs`).then((lib) => {
  lib.GlobalWorkerOptions.workerSrc = `${PDFJS_URL}pdf.worker.min.mjs`;
  return lib;
}));

// so khớp bỏ qua khoảng trắng + hoa/thường + nháy/gạch kiểu chữ (PDF hay ngắt dòng, chèn khoảng trắng lạ)
const squash = (s) => String(s || "").normalize("NFC").toLowerCase()
  .replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑‒–—]/g, "-").replace(/\s+/g, "");

// cuộn TRONG khung xem (scrollIntoView sẽ cuộn cả trang, làm mất thanh tiêu đề)
function scrollWithin(box, el, center = false) {
  if (!el) return;
  const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  box.scrollTop = Math.max(0, center ? top - box.clientHeight / 2 + el.getBoundingClientRect().height / 2 : top - 8);
}

/** Tô vàng các span của lớp chữ chứa trích dẫn. → span đầu tiên được tô | null */
function highlightSpans(spans, quote) {
  const q = squash(quote);
  if (q.length < 6) return null;
  let full = "";
  const owner = [];   // owner[i] = span chứa ký tự thứ i của `full`
  spans.forEach((sp, k) => { for (const ch of squash(sp.textContent)) { full += ch; owner.push(k); } });
  const at = full.indexOf(q);
  if (at < 0) return null;
  const hit = new Set(owner.slice(at, at + q.length));
  hit.forEach((k) => spans[k].classList.add("hl"));
  return spans[Math.min(...hit)];
}

async function renderPdf(box, url, { page = 1, quote = null, match = null } = {}) {
  box.innerHTML = `<div class="pdf-doc" role="document" aria-label="PDF preview"><p class="muted small"><span class="spinner"></span> Opening…</p></div>`;
  const lib = await loadPdfjs();
  const doc = await lib.getDocument({ url, withCredentials: true, standardFontDataUrl: `${PDFJS_URL}standard_fonts/` }).promise;
  const host = $(".pdf-doc", box);
  host.innerHTML = "";
  const target = Math.min(Math.max(1, Number(page) || 1), doc.numPages);
  const first = await doc.getPage(1);
  const ratio = first.getViewport({ scale: 1 }).height / first.getViewport({ scale: 1 }).width;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const el = document.createElement("div");
    el.className = "pdf-page" + (n === target && match === "passage" ? " hit" : "");
    el.dataset.page = n;
    el.style.aspectRatio = `1 / ${ratio}`;   // giữ chỗ đúng kích thước trước khi vẽ -> cuộn tới trang không bị nhảy
    el.innerHTML = `<small class="pdf-num">${n} / ${doc.numPages}</small>`;
    host.append(el); pages.push(el);
  }
  const drawn = new Map();
  const draw = (n) => drawn.get(n) || drawn.set(n, (async () => {
    const el = pages[n - 1], p = await doc.getPage(n);
    const scale = el.clientWidth / p.getViewport({ scale: 1 }).width;
    const vp = p.getViewport({ scale }), dpr = window.devicePixelRatio || 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(vp.width * dpr); canvas.height = Math.floor(vp.height * dpr);
    el.style.setProperty("--scale-factor", scale);
    const text = document.createElement("div"); text.className = "textLayer";
    el.prepend(canvas, text);
    await p.render({ canvasContext: canvas.getContext("2d"), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
    await new lib.TextLayer({ textContentSource: p.streamTextContent(), container: text, viewport: vp }).render();
    return text;
  })()).get(n);
  // chỉ vẽ trang gần khung nhìn (tệp 200 trang không vẽ cả 200 trang)
  const io = new IntersectionObserver((entries) => entries.forEach((en) => en.isIntersecting && draw(Number(en.target.dataset.page))), { root: box, rootMargin: "600px 0px" });
  pages.forEach((el) => io.observe(el));
  scrollWithin(box, pages[target - 1]);
  if (quote) {
    const layer = await draw(target);
    let first = highlightSpans([...layer.querySelectorAll("span:not(.markedContent)")], quote);
    if (!first) for (let n = 1; n <= doc.numPages && !first; n++) {   // trang ghi sai -> dò các trang khác
      if (n === target) continue;
      first = highlightSpans([...(await draw(n)).querySelectorAll("span:not(.markedContent)")], quote);
    }
    scrollWithin(box, first, true);
  }
}

/** Tệp chữ: trang kẻ dòng; trích dẫn (khớp bỏ qua khoảng trắng / hoa thường) bọc <mark>. */
function renderTextPages(box, pages, { page = null, quote = null, match = null } = {}) {
  const words = quote ? String(quote).trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) : [];
  const re = words.length >= 2 ? new RegExp(words.join("\\s+"), "i") : null;
  box.innerHTML = pages.map((p) => {
    const raw = String(p.text || ""), m = re && re.exec(raw);
    const body = m ? `${esc(raw.slice(0, m.index))}<mark class="hl">${esc(m[0])}</mark>${esc(raw.slice(m.index + m[0].length))}` : esc(raw);
    const isTarget = String(p.page) === String(page);
    return `<div class="preview-page ruled ${isTarget && (match === "passage" || !re) ? "hit" : ""}" data-page="${esc(p.page)}"><small class="muted">Page ${esc(p.page)}</small>\n${body}</div>`;
  }).join("") || `<p class="muted">No text could be read from this file.</p>`;
  scrollWithin(box, $("mark.hl", box) || $(".preview-page.hit", box), !!$("mark.hl", box));
}
