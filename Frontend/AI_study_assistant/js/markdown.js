/* =====================================================================
 * js/markdown.js – hiển thị câu trả lời của trợ lý: Markdown (tự viết) + công thức LaTeX (KaTeX, chỉ tải khi cần)
 * [FRONTEND] richText(text) -> HTML AN TOÀN: mọi chữ đều đi qua esc() TRƯỚC khi thêm thẻ; link chỉ nhận http(s).
 *   Markdown: # tiêu đề · **đậm** · *nghiêng* · ~~gạch~~ · `code` · ```khối code``` · danh sách - / 1. (lồng theo thụt lề)
 *             > trích dẫn · --- · bảng |a|b| · [chữ](https://…)
 *   Công thức: $…$ và \(…\) trong dòng · $$…$$ và \[…\] riêng dòng -> <span|div class="math" data-tex> -> typesetMath() vẽ.
 *   "$5 and $10" KHÔNG bị coi là công thức: sau $ mở và trước $ đóng phải là ký tự khác khoảng trắng, $ đóng không đứng trước số.
 * Thư viện ngoài: KaTeX (ghim bản + SRI), chỉ tải khi trang có công thức – theo luật "Thư viện ngoài" ở docs/frontend/README.md.
 *   Tải lỗi (mất mạng / CDN chặn) -> công thức vẫn hiện dạng mã LaTeX, trang không vỡ.
 * ===================================================================== */

const KATEX = {
  js:  ["https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js",  "sha256-5r/l3uvUx8zScgVbq2O9OrLHO5B7bmoi01J0CoE4H9Q="],
  css: ["https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css", "sha256-cXvJrnhTth8PdkVd3fDs1PUnp4P0LeKsJGhImcHEYlg="],
};

/* Định dạng trong dòng (chạy trên chữ ĐÃ escape) */
const mdInline = (t) => t
  .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>")
  .replace(/__(?=\S)([\s\S]*?\S)__/g, "<strong>$1</strong>")
  .replace(/(^|[^*\w])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, "$1<em>$2</em>")
  .replace(/(^|[^_\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, "$1<em>$2</em>")
  .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>")
  .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

function richText(src) {
  // 1. Cất code + công thức ra "ô giữ chỗ" để Markdown không sửa vào bên trong; ô khối nằm riêng một dòng.
  const slots = [], blockSlots = new Set();
  const keep = (html, block) => { const n = slots.push(html) - 1; if (block) blockSlots.add(n); return block ? `\n\u0000${n}\u0000\n` : `\u0000${n}\u0000`; };
  const math = (tex, block) => { const t = esc(tex.trim()), tag = block ? "div" : "span";
    return keep(`<${tag} class="math${block ? " display" : ""}" data-tex="${t}">${t}</${tag}>`, block); };
  let s = String(src ?? "").replace(/\r\n?/g, "\n").replace(/\u0000/g, "");
  s = s.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code) => keep(`<pre><code>${esc(code.replace(/\n$/, ""))}</code></pre>`, true))
       .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => math(t, true))
       .replace(/\\\[([\s\S]+?)\\\]/g, (_, t) => math(t, true))
       .replace(/`([^`\n]+)`/g, (_, c) => keep(`<code>${esc(c)}</code>`))
       .replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => math(t, false))
       .replace(/(^|[^\\$])\$(?=\S)([^$\n]*?\S)\$(?!\d)/g, (_, pre, t) => pre + math(t, false));

  // 2. Escape phần còn lại, rồi dựng khối theo từng dòng.
  const lines = esc(s).split("\n"), out = [];
  let para = [];
  const flush = () => { if (para.length) out.push(`<p>${mdInline(para.join("<br>"))}</p>`); para = []; };
  const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
  const isRow = (l) => /^\s*\|.*\|\s*$/.test(l);
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map(c => mdInline(c.trim()));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], t = line.trim();
    let m;
    if (!t) { flush(); continue; }
    if ((m = t.match(/^\u0000(\d+)\u0000$/)) && blockSlots.has(+m[1])) { flush(); out.push(t); continue; }
    if ((m = t.match(/^(#{1,6})\s+(.*)$/))) { flush(); const h = Math.min(5, m[1].length + 2); out.push(`<h${h}>${mdInline(m[2])}</h${h}>`); continue; }
    if (/^([-*_])(\s*\1){2,}$/.test(t)) { flush(); out.push("<hr>"); continue; }
    if (t.startsWith("&gt;")) {
      flush(); const q = [];
      while (i < lines.length && lines[i].trim().startsWith("&gt;")) q.push(lines[i++].trim().replace(/^&gt;\s?/, ""));
      i--; out.push(`<blockquote>${mdInline(q.join("<br>"))}</blockquote>`); continue;
    }
    if (isRow(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || "")) {
      flush(); const head = cells(line), rows = [];
      for (i += 2; i < lines.length && isRow(lines[i]); i++) rows.push(cells(lines[i]));
      i--;
      out.push(`<div class="md-table"><table><thead><tr>${head.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${
        rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if ((m = line.match(LIST))) {
      flush(); const ordered = /\d/.test(m[2]), items = [];
      while (i < lines.length) {
        const li = lines[i].match(LIST);
        if (li) items.push({ lvl: Math.min(2, Math.floor(li[1].replace(/\t/g, "    ").length / 2)), text: li[3] });
        else if (lines[i].trim() && /^\s/.test(lines[i]) && items.length) items.at(-1).text += "<br>" + lines[i].trim();   // dòng tiếp của mục
        else break;
        i++;
      }
      i--;
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map(it => `<li${it.lvl ? ` class="l${it.lvl}"` : ""}>${mdInline(it.text)}</li>`).join("")}</${tag}>`);
      continue;
    }
    para.push(t);
  }
  flush();
  // 3. Trả code / công thức về chỗ cũ
  return out.join("").replace(/\u0000(\d+)\u0000/g, (_, n) => slots[n]);
}

/* Vẽ mọi .math chưa vẽ trong root bằng KaTeX. Kết quả được nhớ theo công thức (chat stream vẽ lại mỗi khung hình). */
let katexLoading = null;
const mathCache = new Map();
function loadKatex() {
  return (katexLoading ||= new Promise((ok, fail) => {
    const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: KATEX.css[0], integrity: KATEX.css[1], crossOrigin: "anonymous" });
    const js = Object.assign(document.createElement("script"), { src: KATEX.js[0], integrity: KATEX.js[1], crossOrigin: "anonymous", onload: ok, onerror: fail });
    document.head.append(css, js);
  }));
}
function typesetMath(root = document) {
  const els = $$(".math:not([data-done])", root);
  if (!els.length) return;
  loadKatex().then(() => els.forEach(el => {
    if (!el.isConnected) return;
    const display = el.classList.contains("display"), key = (display ? "D" : "I") + el.dataset.tex;
    if (!mathCache.has(key)) mathCache.set(key, katex.renderToString(el.dataset.tex, { displayMode: display, throwOnError: false }));
    el.innerHTML = mathCache.get(key);
    el.dataset.done = "";
  })).catch(() => console.warn("[markdown] KaTeX could not load – formulas stay as LaTeX source"));
}
