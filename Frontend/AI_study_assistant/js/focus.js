/* =====================================================================
 * js/focus.js – đồng hồ tập trung (Pomodoro) nổi ở góc trên bên phải
 * [FRONTEND] Do trợ lý bật/tắt: khi người dùng nhờ "start a 25-minute focus session", server agent gửi gói SSE
 *            client_command -> notebook.js gọi handleClientCommand(). Lưu localStorage ("sc.focus") để tải lại trang vẫn chạy tiếp.
 * [BACKEND]  Tool manage_focus_session (Module 5) -> client_command:
 *              start_pomodoro {session_timer_id, duration_minutes, task_label} · stop_pomodoro {session_timer_id}
 *            shortcut: nút Stop chỉ dừng ở trình duyệt – chưa có REST để báo server (bảng focus_sessions);
 *            khi có endpoint, gọi nó trong stopFocus().
 * ===================================================================== */
const FOCUS_KEY = "sc.focus";
const focusEl = $("#focusTimer");
let focusTimer = 0;

const readFocus = () => { try { return JSON.parse(lsGet(FOCUS_KEY)); } catch { return null; } };

function renderFocus() {
  clearInterval(focusTimer);
  const f = readFocus();
  focusEl.hidden = !f;
  if (!f) return;
  $(".focus-label", focusEl).textContent = f.label;
  focusEl.title = `Focus: ${f.label}`;
  const draw = () => {
    const left = Math.max(0, Math.round((f.endsAt - Date.now()) / 1000));
    if (!left) { stopFocus(); return toast(`Focus session done: ${f.label}`); }
    $(".focus-time", focusEl).textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  };
  draw();
  focusTimer = setInterval(draw, 1000);
}

function startFocus({ session_timer_id, duration_minutes, task_label }) {
  const minutes = Math.min(180, Math.max(1, Number(duration_minutes) || 25));   // cùng giới hạn với backend
  lsSet(FOCUS_KEY, JSON.stringify({ id: session_timer_id || null, label: task_label || "Focus session", endsAt: Date.now() + minutes * 60000 }));
  renderFocus();
  toast(`Focus timer started: ${minutes} min`);
}

function stopFocus() {
  try { localStorage.removeItem(FOCUS_KEY); } catch {}
  renderFocus();
}

/* Gói client_command từ server agent (xem API.chat › onEvent). Lệnh lạ: bỏ qua, ghi console. */
function handleClientCommand(d = {}) {
  if (d.command === "start_pomodoro") return startFocus(d);
  if (d.command === "stop_pomodoro") { if (readFocus()) toast("Focus session stopped"); return stopFocus(); }
  // refresh_dot_map: bản đồ chỉ vẽ khi mở thẻ trong chat, không có màn nào cần làm mới
  console.info("[focus] client command ignored:", d.command);
}

$("[data-focus-stop]", focusEl).onclick = () => { stopFocus(); toast("Focus session stopped"); };
renderFocus();
