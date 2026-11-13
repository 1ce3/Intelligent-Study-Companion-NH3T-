/* =====================================================================
 * js/motion.js – HIỆU ỨNG CHUYỂN ĐỘNG (animation) cho toàn trang
 *
 * Công nghệ: chỉ dùng API có sẵn của trình duyệt, KHÔNG thư viện ngoài
 *   - View Transitions API  : chuyển cảnh mượt khi đổi chế độ (Home / Notebook / Plan)
 *   - Web Animations API    : el.animate(...) cho đếm số, FLIP khi thả widget, nảy nhẹ
 *   - CSS (style.css, mục "motion"): hàng mới xuất hiện, nhấn nút, menu/hộp thoại mở, tin nhắn mới
 * Lý do không dùng GSAP/Framer: không cần tải thêm, chạy offline/file://, nhóm không phải học thư viện mới.
 * Nguyên tắc (docs/frontend/DESIGN.md › Chuyển động): chuyển động chỉ để phản hồi hành động của người dùng, dưới 300ms, đường cong ease-out mạnh.
 *   Không làm hiệu ứng cho việc lặp lại hàng chục lần mỗi ngày (mở Home, đổi bộ lọc, phím tắt).
 *
 * Tôn trọng người dùng nhạy cảm chuyển động: nếu hệ điều hành bật "Reduce motion"
 * (prefers-reduced-motion) thì mọi hiệu ứng ở đây tự tắt, CSS cũng tắt keyframes.
 *
 * [FRONTEND] Hàm dùng chung:
 *   pageTransition(swapFn)        – chạy swapFn trong một view transition (fallback: chạy thẳng + fade)
 *   stagger(container, selector)  – các phần tử con xuất hiện lần lượt (đặt --i rồi thêm class .rise)
 *   countUp(el)                   – số trong el chạy từ 0 tới giá trị cuối (giữ tiền tố/hậu tố: "4.8h", "98%")
 *   flip(el, firstRect)           – trượt el từ vị trí cũ tới vị trí mới (dùng khi thả widget)
 *   pop(el)                       – nảy nhẹ để xác nhận một hành động (vd lưu ghi chú)
 *   (tự chạy) VỆT KÍNH TRƯỢT      – nhóm nút chọn-một (GLIDE_GROUPS) có một vệt sáng trượt tới mục đang chọn
 * ===================================================================== */

// Giảm chuyển động: theo hệ điều hành HOẶC công tắc "Reduce motion" ở Profile -> Appearance (js/appearance.js)
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("reduce-motion");
const EASE_OUT = "cubic-bezier(.23, 1, .32, 1)";   // giống --ease-out trong style.css

function pageTransition(swap) {
  if (reduceMotion()) return swap();
  if (document.startViewTransition) return document.startViewTransition(swap);
  swap();
  $$(".view:not([hidden])").forEach(v => v.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }],
    { duration: 220, easing: EASE_OUT }));
}

function stagger(container, selector, step = 45) {
  if (!container) return;
  $$(selector, container).forEach((el, i) => {
    el.style.setProperty("--i", Math.min(i, 14));
    el.style.setProperty("--step", step + "ms");
    el.classList.remove("rise"); void el.offsetWidth;   // reset để chạy lại animation
    el.classList.add("rise");
  });
}

function countUp(el, duration = 900) {
  const m = el.textContent.match(/^([^\d-]*)(-?[\d.]+)(.*)$/);
  if (!m || reduceMotion()) return;
  const [, pre, num, post] = m, target = parseFloat(num), decimals = (num.split(".")[1] || "").length;
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / duration), eased = 1 - Math.pow(1 - p, 3);
    el.textContent = pre + (target * eased).toFixed(decimals) + post;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function flip(el, first) {
  if (reduceMotion() || !first) return;
  const last = el.getBoundingClientRect();
  const dx = first.left - last.left, dy = first.top - last.top;
  el.animate([{ transform: `translate(${dx}px, ${dy}px) rotate(.6deg)`, boxShadow: "0 18px 44px #2a1e782e" }, { transform: "none", boxShadow: "0 0 0 transparent" }],
    { duration: 280, easing: EASE_OUT });
}

function pop(el) {
  if (reduceMotion() || !el) return;
  el.animate([{ transform: "scale(1)" }, { transform: "scale(1.04)" }, { transform: "scale(1)" }], { duration: 220, easing: EASE_OUT });
}

/* ---------------------------------------------------------------------
 * VỆT KÍNH TRƯỢT: mỗi nhóm nút chọn-một có MỘT phần tử .glide nằm dưới các nút, trượt tới mục đang chọn.
 *   - Tự chạy: MutationObserver theo dõi class (active/on) nên các tệp khác không phải gọi gì.
 *   - Chỉ animate transform (FLIP bằng Web Animations API): đặt kích thước mới ngay, rồi "co" từ hình cũ về.
 *   - Bị ngắt giữa chừng: bắt đầu từ vị trí ĐANG HIỆN (đọc ma trận transform), không giật.
 *   - Nhóm bị vẽ lại (vd Profile) vẫn trượt: nhớ vị trí cũ theo khóa = thứ tự selector + thứ tự nhóm.
 * Thêm nhóm: thêm [selector nhóm, selector mục đang chọn, kiểu] vào GLIDE_GROUPS; kiểu "line" = gạch chân (tab).
 * --------------------------------------------------------------------- */
const GLIDE_GROUPS = [
  [".sidebar", ".nav-item.active", "pill"],
  [".seg", "button.on", "pill"],
  [".nb-panes-switch", "button.on", "pill"],
  [".filter-chips, .c-chips", ".chip.on", "pill"],
  [".tabs", ".tab.active", "line"],
];
const glideLast = new Map();   // khóa nhóm -> {x, y, w, h} lần trước
const glideRO = new ResizeObserver(() => glideUpdate(false));

function glideUpdate(animate = true) {
  GLIDE_GROUPS.forEach(([groupSel, itemSel, kind], gi) => $$(groupSel).forEach((g, i) => {
    const key = gi + ":" + i;
    const item = $$(itemSel, g).find(el => el.closest(groupSel) === g);   // bỏ qua nhóm lồng bên trong
    let ind = g.querySelector(":scope > .glide");
    const gr = g.getBoundingClientRect();
    if (!item || !gr.width || !item.offsetWidth) { if (ind) ind.style.opacity = "0"; glideLast.delete(key); return; }
    if (!ind) {
      if (getComputedStyle(g).position === "static") g.style.position = "relative";
      ind = document.createElement("i");
      ind.className = `glide glide-${kind}`; ind.setAttribute("aria-hidden", "true");
      g.prepend(ind); g.classList.add("has-glide");
      glideRO.observe(g);   // đổi cỡ (thu sidebar, xoay màn hình): đặt lại, không trượt
    }
    const r = item.getBoundingClientRect();
    const next = { x: r.left - gr.left - g.clientLeft + g.scrollLeft, y: r.top - gr.top - g.clientTop + g.scrollTop, w: r.width, h: r.height };
    if (kind === "line") { next.y += next.h - 2; next.h = 2; }
    const prev = glideLast.get(key);
    glideLast.set(key, next);
    if (prev && ind.style.opacity === "1" && ["x", "y", "w", "h"].every(k => Math.abs(prev[k] - next[k]) < .5)) return;
    // đang trượt dở -> lấy vị trí đang hiện làm điểm xuất phát
    let from = prev;
    const running = ind.getAnimations();
    if (running.length && prev) {
      const m = new DOMMatrixReadOnly(getComputedStyle(ind).transform);
      from = { x: m.e, y: m.f, w: ind.offsetWidth * m.a, h: ind.offsetHeight * m.d };
      running.forEach(a => a.cancel());
    }
    Object.assign(ind.style, { width: next.w + "px", height: next.h + "px", transform: `translate(${next.x}px, ${next.y}px)`, opacity: "1" });
    if (!animate || !from || reduceMotion()) return;
    ind.animate([
      { transform: `translate(${from.x}px, ${from.y}px) scale(${from.w / next.w}, ${from.h / next.h})` },
      { transform: `translate(${next.x}px, ${next.y}px)` },
    ], { duration: 240, easing: getComputedStyle(document.documentElement).getPropertyValue("--ease-spring").trim() || EASE_OUT });
  }));
}
// gom mọi thay đổi trong một khung hình thành một lần cập nhật
let glideQueued = false;
const glideSoon = () => { if (glideQueued) return; glideQueued = true; requestAnimationFrame(() => { glideQueued = false; glideUpdate(); }); };
new MutationObserver(glideSoon).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden"] });
addEventListener("resize", () => glideUpdate(false));
glideSoon();
