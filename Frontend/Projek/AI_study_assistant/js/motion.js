/* =====================================================================
 * js/motion.js – HIỆU ỨNG CHUYỂN ĐỘNG (animation) cho toàn trang
 *
 * Công nghệ: chỉ dùng API có sẵn của trình duyệt, KHÔNG thư viện ngoài
 *   - View Transitions API  : chuyển cảnh mượt khi đổi chế độ (Home / Notebook / Plan)
 *   - Web Animations API    : el.animate(...) cho đếm số, FLIP khi thả widget, nảy nhẹ
 *   - CSS (style.css, mục "motion"): hàng mới xuất hiện, nhấn nút, menu/hộp thoại mở, tin nhắn mới
 * Lý do không dùng GSAP/Framer: không cần tải thêm, chạy offline/file://, nhóm không phải học thư viện mới.
 * Nguyên tắc (ADR-12): chuyển động chỉ để phản hồi hành động của người dùng, dưới 300ms, đường cong ease-out mạnh.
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
  el.animate([{ transform: `translate(${dx}px, ${dy}px) rotate(.6deg)`, boxShadow: "0 18px 44px #1f201d26" }, { transform: "none", boxShadow: "0 0 0 transparent" }],
    { duration: 280, easing: EASE_OUT });
}

function pop(el) {
  if (reduceMotion() || !el) return;
  el.animate([{ transform: "scale(1)" }, { transform: "scale(1.04)" }, { transform: "scale(1)" }], { duration: 220, easing: EASE_OUT });
}
