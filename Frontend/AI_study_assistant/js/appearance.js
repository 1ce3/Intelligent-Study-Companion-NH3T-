/* =====================================================================
 * js/appearance.js – GIAO DIỆN THEO TỪNG THIẾT BỊ: chủ đề sáng/tối, phông chữ, cỡ chữ, giảm chuyển động
 * Nạp trong <head> (TRƯỚC khi vẽ trang) để không bị "nháy" màu sáng rồi mới đổi sang tối.
 *
 * [FRONTEND] Cách hoạt động: ghi thuộc tính lên thẻ <html>, style.css đọc các thuộc tính này:
 *   data-theme="light|dark"      -> bộ biến màu (style.css: :root và :root[data-theme="dark"])
 *   data-font="default|readable|serif"  -> biến --font
 *   style="--ts: 1.143"          -> hệ số cỡ chữ; mọi font-size trong style.css nhân với --ts
 *   class="reduce-motion"        -> tắt chuyển động (giống cài đặt "Reduce motion" của hệ điều hành)
 *   class="reduce-transparency"  -> bề mặt kính thành màu đặc, tắt blur (giống "Reduce transparency" của hệ điều hành)
 *   Chủ đề "system" = theo hệ điều hành (prefers-color-scheme) và tự đổi khi người dùng đổi cài đặt máy.
 * [BACKEND] Không cần endpoint: giao diện là lựa chọn của TỪNG THIẾT BỊ (điện thoại tối, laptop sáng...),
 *   giống cách Notion / hệ điều hành làm. Tùy chọn học tập thì lưu ở server (/api/me/preferences).
 * ===================================================================== */
const APPEARANCE_KEY = "sc.appearance";
const APPEARANCE_DEFAULT = { theme: "system", font: "default", text_size: "default", reduce_motion: false, reduce_transparency: false };
const TEXT_SIZES = { small: 0.93, default: 1, large: 1.143, larger: 1.286 };   // 13 / 14 / 16 / 18px cho chữ thường
// Phông thêm chỉ tải khi người dùng chọn (Google Fonts). Không có mạng -> dùng phông dự phòng trong style.css.
const FONT_FILES = {
  readable: "https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&display=swap",
  serif: "https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&display=swap",
};

function loadAppearance() {
  try { return { ...APPEARANCE_DEFAULT, ...JSON.parse(localStorage.getItem(APPEARANCE_KEY)) }; }
  catch { return { ...APPEARANCE_DEFAULT }; }
}
function saveAppearance(a) {
  try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(a)); } catch {}
  applyAppearance(a);
}
const systemDark = matchMedia("(prefers-color-scheme: dark)");
function applyAppearance(a = loadAppearance()) {
  const root = document.documentElement;
  const dark = a.theme === "dark" || (a.theme === "system" && systemDark.matches);
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.font = a.font in FONT_FILES ? a.font : "default";
  root.style.setProperty("--ts", TEXT_SIZES[a.text_size] || 1);
  root.classList.toggle("reduce-motion", !!a.reduce_motion);
  root.classList.toggle("reduce-transparency", !!a.reduce_transparency);
  if (FONT_FILES[a.font] && !document.querySelector(`link[data-font-file="${a.font}"]`)) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = FONT_FILES[a.font]; l.dataset.fontFile = a.font;
    document.head.appendChild(l);
  }
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => (m.content = dark ? "#0d0c1f" : "#eef0fb"));
}
// "system": đổi theo hệ điều hành ngay khi người dùng đổi cài đặt máy
systemDark.addEventListener?.("change", () => { if (loadAppearance().theme === "system") applyAppearance(); });
applyAppearance();
