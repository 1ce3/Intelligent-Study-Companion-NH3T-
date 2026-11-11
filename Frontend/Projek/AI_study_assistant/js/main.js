/* =====================================================================
 * js/main.js – khởi động ứng dụng (nạp CUỐI CÙNG)
 * Hỏi server ai đang đăng nhập (GET /api/auth/me). Có tài khoản -> tải dữ liệu dùng chung (môn học = notebook, model,
 * tùy chọn học) rồi mở trang theo URL. Khách -> chỉ tải danh sách model (chat General); router tự chặn phần còn lại.
 * [FRONTEND] Muốn trang mặc định khác, đổi "#/home" trong js/core.js -> route().
 * ===================================================================== */
// avatar lỗi thì vẫn chạy tiếp (hàng người dùng hiện chữ cái đầu)
API.me().then(r => (state.account = r.user), () => (state.account = null))
  .then(() => state.account
    ? Promise.all([loadCourses(), loadModels(), loadPrefs(), loadLibrary(), API.getAvatar().then(a => (state.avatar = a)).catch(() => {})])
    : (state.courses = [], buildNotebooks(), loadModels()))
  .then(() => {
    // chế độ trả lời: lựa chọn gần nhất trên thiết bị này thắng; chưa từng chọn -> mặc định trong Profile
    if (!lsGet(MODE_KEY) && state.prefs) setMode(state.prefs.study.default_mode);
    renderUserRow();
  })
  .catch(e => toast("Could not reach the server: " + e.message))
  .finally(() => route());
