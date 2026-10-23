/* =====================================================================
 * js/main.js – khởi động ứng dụng (nạp CUỐI CÙNG)
 * Tải dữ liệu dùng chung (môn học = notebook, model, tùy chọn học) rồi mở trang theo URL (mặc định #/home).
 * [FRONTEND] Muốn trang mặc định khác, đổi "#/home" trong js/core.js -> route().
 * ===================================================================== */
Promise.all([loadCourses(), loadModels(), loadPrefs()])
  .then(() => {
    // chế độ trả lời: lựa chọn gần nhất trên thiết bị này thắng; chưa từng chọn -> mặc định trong Profile
    if (!lsGet(MODE_KEY)) setMode(state.prefs.study.default_mode);
    renderUserRow();
  })
  .catch(e => toast("Could not reach the server: " + e.message))
  .finally(() => route());
