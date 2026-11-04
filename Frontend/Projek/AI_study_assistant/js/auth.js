/* =====================================================================
 * js/auth.js – TÀI KHOẢN: trang #/welcome (đăng ký / đăng nhập / dùng thử) + chế độ KHÁCH
 *   Lần đầu mở (chưa đăng nhập, chưa chọn "Continue as guest" trên thiết bị này) -> #/welcome.
 *   Khách chỉ dùng được chat General (+ Appearance theo thiết bị). Mục khác vẫn hiện nhưng có khóa;
 *   bấm vào -> hộp thoại "Create a free account to use …" (showLock).
 *   Đăng ký / đăng nhập / đăng xuất xong -> tải lại trang để mọi dữ liệu nạp lại từ đầu (đơn giản, không sót trạng thái cũ).
 * [FRONTEND] Khóa ở giao diện CHỈ để dễ dùng. Trang không bao giờ lưu mật khẩu.
 * [BACKEND]  GET /api/auth/me, POST /api/auth/signup | login | logout (xem shared/api.js). Server phải tự chặn khách.
 * ===================================================================== */
const GUEST_KEY = "sc.guest";            // "1" = người dùng đã chọn dùng thử trên thiết bị này
const isGuest = () => !state.account;
const GUEST_HOME = "#/nb/general/chat";

/* Khách được vào đâu: chat General, Appearance (cài đặt theo thiết bị), và chính trang welcome */
const guestAllowed = (r) => r.view === "welcome"
  || (r.view === "notebook" && r.params[0] === "general")
  || (r.view === "profile" && r.params[0] === "appearance");
const FEATURE_NAME = { home: "Home", plan: "Plan", community: "Community", profile: "your profile", notebook: "course notebooks" };

/* Router gọi trước khi đổi trang: trả về hash cần chuyển tới (null = cho qua) */
function authGate(r) {
  if (state.account || r.view === "welcome") return null;
  if (lsGet(GUEST_KEY) !== "1") return "#/welcome";
  if (guestAllowed(r)) return null;
  if (!current.view) return GUEST_HOME;   // mới mở app ở trang bị khóa -> về chat General, không bật hộp thoại
  showLock(FEATURE_NAME[r.view] || "this");
  return null;                           // đang dùng app -> router giữ nguyên trang hiện tại
}

/* ---------- hộp thoại khóa ---------- */
const lockDialog = $("#lockDialog");
function showLock(feature) {
  $("#lockText").textContent = `Create a free account to use ${feature}`;
  if (!lockDialog.open) lockDialog.showModal();
}
lockDialog.addEventListener("click", (e) => {
  if (e.target.closest("[data-lock-close]")) return lockDialog.close();
  const go = e.target.closest("[data-lock-go]");
  if (go) { welcomeTab = go.dataset.lockGo; lockDialog.close(); }   // thẻ <a> tự chuyển tới #/welcome
});

/* Đánh dấu mục bị khóa ở sidebar (khách): thêm icon ổ khóa + mô tả cho trình đọc màn hình */
function markLocked() {
  if (!isGuest()) return;
  $$(".sidebar [data-nav]:not(.user-row), .sidebar [data-new-notebook], #newNotebookBtn").forEach(a => {   // hàng "Guest · Sign up" là lối vào, không khóa
    const key = a.dataset.nav || "";
    if (key === "nb-general") return;
    a.classList.add("locked");
    if (a.id !== "newNotebookBtn" && !a.querySelector(".lock-ico")) a.insertAdjacentHTML("beforeend", `<svg class="ico lock-ico" aria-hidden="true"><use href="#i-lock"/></svg>`);
    a.setAttribute("aria-description", "Needs a free account");
  });
}

/* ---------- trang #/welcome ---------- */
let welcomeTab = "signup";
function loadWelcome() {
  setTitle("Welcome");
  setWelcomeTab(welcomeTab);
}
loaders.welcome = loadWelcome;
function setWelcomeTab(tab) {
  welcomeTab = tab;
  $$("[data-auth-tab]").forEach(b => { const on = b.dataset.authTab === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
  $("#signupForm").hidden = tab !== "signup"; $("#loginForm").hidden = tab !== "login";
}
$(".welcome-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-auth-tab]"); if (b) setWelcomeTab(b.dataset.authTab); });
// ←/→ đổi tab (mẫu tablist chuẩn)
$(".welcome-tabs").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  setWelcomeTab(welcomeTab === "signup" ? "login" : "signup"); $(`[data-auth-tab="${welcomeTab}"]`).focus();
});
$("#continueGuest").onclick = () => { lsSet(GUEST_KEY, "1"); navigate(GUEST_HOME); };

/* Kiểm tra tại chỗ (chỉ để báo lỗi sớm, server kiểm tra lại); lỗi server hiện nguyên văn dưới form */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function fieldError(form, name, msg) {
  const input = form.elements[name], err = $(`#${input.getAttribute("aria-describedby").split(" ").pop()}`);
  err.textContent = msg || ""; input.setAttribute("aria-invalid", !!msg);
  return !!msg;
}
async function submitAuth(form, call, checks) {
  const f = Object.fromEntries(new FormData(form)), errBox = $(".form-error", form);
  errBox.textContent = "";
  const bad = checks(f).filter(([name, msg]) => fieldError(form, name, msg));
  if (bad.length) return form.elements[bad[0][0]].focus();
  const btn = $("button[type=submit]", form); btn.disabled = true;
  try {
    await call(f);
    lsSet(GUEST_KEY, "");
    location.hash = "#/home"; location.reload();
  } catch (err) { errBox.textContent = err.message; btn.disabled = false; }
}
$("#signupForm").onsubmit = (e) => {
  e.preventDefault();
  submitAuth(e.target, (f) => API.signup({ display_name: f.display_name.trim(), email: f.email.trim(), password: f.password }), (f) => [
    ["display_name", f.display_name.trim() ? "" : "Enter your name"],
    ["email", EMAIL_RE.test(f.email.trim()) ? "" : "Enter a valid email"],
    ["password", f.password.length >= 8 ? "" : "Password must be at least 8 characters"]]);
};
$("#loginForm").onsubmit = (e) => {
  e.preventDefault();
  submitAuth(e.target, (f) => API.login({ email: f.email.trim(), password: f.password }), (f) => [
    ["email", EMAIL_RE.test(f.email.trim()) ? "" : "Enter a valid email"],
    ["password", f.password ? "" : "Enter your password"]]);
};

/* Đăng xuất (Profile › Profile) */
const logout = safe(async () => {
  await API.logout();
  lsSet(GUEST_KEY, "");
  location.hash = "#/welcome"; location.reload();
});
