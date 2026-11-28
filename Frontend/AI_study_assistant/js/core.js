/* =====================================================================
 * js/core.js – phần lõi dùng chung
 *   tiện ích • state toàn cục • router (URL hash) • danh sách notebook ở sidebar • bộ chọn nguồn
 * [FRONTEND] Mỗi chế độ có file riêng (home.js, notebook.js, plan.js) và đăng ký một hàm vào `loaders`;
 *            router gọi hàm đó mỗi khi người dùng mở chế độ. Mọi dữ liệu lấy qua API.* (../shared/api.js).
 * ===================================================================== */

/* ---------- tiện ích ---------- */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Ngày theo GIỜ ĐỊA PHƯƠNG (toISOString() là giờ UTC -> ở VN sẽ lệch 1 ngày trước 7h sáng)
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => localDate();
const addDays = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return localDate(d); };
const daysFromToday = (s) => Math.round((new Date(s + "T00:00:00") - new Date(today() + "T00:00:00")) / 864e5);
const fmtDate = (s, opts) => new Date(s + "T00:00:00").toLocaleDateString("en-US", opts);
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
// Icon SVG từ bộ <symbol> trong index.html (không dùng emoji). Vd: ico("trash")
const ico = (name) => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
// Sắc độ riêng của mỗi môn (nhận diện, không phải dữ liệu): theo thứ tự môn, hai môn cạnh nhau lệch nhau >= 60°.
// Dùng: style="--h:${courseHue(tên môn)}" trên .course-dot / .src-course.
const COURSE_HUES = [200, 30, 140, 340, 85, 260, 170, 0];
const courseHue = (name) => { const i = state.courses.findIndex(c => c.name === name); return i < 0 ? 40 : COURSE_HUES[i % COURSE_HUES.length]; };
const courseTag = (name) => `<em class="src-course" style="--h:${courseHue(name)}">${esc(name)}</em>`;

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 3200);
}
// Bọc hàm async: lỗi từ API sẽ hiện toast thay vì làm hỏng trang (R7)
const safe = (fn) => (...a) => Promise.resolve().then(() => fn(...a)).catch(e => { console.error(e); toast("Error: " + e.message); });

/* ---------- state toàn cục ----------
   [FRONTEND] Chỉ giữ những gì nhiều chế độ cùng cần. Trạng thái riêng để trong file của chế độ đó. */
const state = {
  user: "",
  courses: [],                  // [{id, name}] từ API
  notebooks: [],                // [{id, name, course}] = "General" + mỗi môn một notebook (xem buildNotebooks)
  nb: null,                     // notebook đang mở
  sources: [], selected: new Set(),   // selected = id nguồn đang tick
  models: [], model: "auto", mode: "answer",   // model + chế độ trả lời (answer | tutor) của ô chat
  chatId: null,                 // cuộc chat đang mở (null = chat mới)
  events: [],                   // mọi mục trên lịch (deadline / study / activity)
  calDate: today(),             // ngày đang chọn trên lịch (Plan)
  draft: null,                 // bản nháp kế hoạch đang chờ duyệt (xem plan.js)
  planCourse: null,             // bộ lọc môn CỤC BỘ của trang Plan (null = tất cả)
  prefs: null,                  // hồ sơ + tùy chọn học từ GET /api/me/preferences (js/profile.js)
  rewards: null,                // điểm, hộp, hạn mức, kho đồ từ GET /api/rewards (js/rewards.js)
  avatar: null,                 // đồ đang mặc {face, head, top} từ GET /api/me/avatar (js/avatar.js)
  account: null,                // tài khoản đang đăng nhập {id, display_name, email}; null = khách (js/auth.js)
  library: [],                  // notebook cộng đồng đã lưu [{id, title, course}] từ GET /api/community/library (js/community.js)
};

/* Hàng người dùng ở đáy sidebar: avatar mèo (hoặc chữ cái đầu nếu chưa tải được avatar) + tên */
function renderUserRow() {
  const row = $(".user-row");
  if (!state.account) {           // khách: hàng người dùng dẫn tới trang đăng ký
    row.href = "#/welcome"; row.title = "Sign up or log in";
    $("#userName").textContent = "Guest"; $("#userSub").textContent = "Sign up";
    $("#userAvatar").classList.remove("has-cat"); $("#userAvatar").textContent = "G";
    return;
  }
  row.href = "#/profile"; $("#userSub").textContent = "Profile & settings";
  const name = state.prefs?.profile.display_name || state.account.display_name || "Profile";
  $("#userName").textContent = name;
  const a = $("#userAvatar");
  a.classList.toggle("has-cat", !!state.avatar);
  if (state.avatar) a.innerHTML = avatarSVG(state.avatar, { head: true });
  else a.textContent = (name[0] || "S").toUpperCase();
}

/* ---------- notebook = môn học ----------
   "General" (id "general", course null) dành cho câu hỏi không thuộc môn nào. */
async function loadCourses() {
  state.courses = await API.courses();
  buildNotebooks();
}
/* Notebook cộng đồng đã lưu (js/community.js): id "c<id>", course = "community:<id>" (tiền tố để backend nhận ra),
   tag = thẻ môn thật của notebook đó. Hiện ở nhóm "Community notebooks" riêng trong sidebar. */
async function loadLibrary() {
  state.library = await API.communityLibrary();
  buildNotebooks();
}
const isCommunityCourse = (course) => String(course || "").startsWith("community:");
function buildNotebooks() {
  state.notebooks = [{ id: "general", name: "General", course: null },
    ...state.courses.map(c => ({ id: String(c.id), name: c.name, course: c.name })),
    ...state.library.map(c => ({ id: "c" + c.id, name: c.title, course: "community:" + c.id, community: c.id, tag: c.course }))];
  renderNotebookNav();
}
const notebookById = (id) => state.notebooks.find(n => n.id === String(id));
const notebookByCourse = (course) => state.notebooks.find(n => n.course === (course || null));
// Dấu của notebook: chữ cái đầu trên nền sắc độ của môn; General = icon chat trên nền xám
const notebookDot = (n, cls = "") => n.course
  ? `<span class="course-dot ${cls}" style="--h:${courseHue(n.tag || n.course)}" aria-hidden="true">${esc(n.name[0])}</span>`
  : `<span class="course-dot general ${cls}" aria-hidden="true">${ico("chat")}</span>`;
function renderNotebookNav() {
  const link = (n) => `
    <a class="nav-item" href="#/nb/${esc(n.id)}" data-nav="nb-${esc(n.id)}" title="${esc(n.name)}">${notebookDot(n)}<span class="nav-label">${esc(n.name)}</span></a>`;
  $("#communityNav").innerHTML = state.notebooks.filter(n => n.community).map(link).join("")
    || `<p class="nav-empty nav-label">Save notebooks from <a href="#/community">Community</a> to use them here.</p>`;
  $("#notebookNav").innerHTML = state.notebooks.filter(n => !n.community).map(link).join("")
    // Nút "New notebook" ở cuối danh sách: CHỈ hiện trên điện thoại (style.css .nav-new), vì ở đó tiêu đề nhóm có nút ＋ bị ẩn
    + `<button type="button" class="nav-item nav-new" data-new-notebook>${ico("plus")}<span class="nav-label">New notebook</span></button>`;
  markActiveNav(); markLocked();
  if (typeof composers !== "undefined") composers.forEach(c => c.renderNotebooks());   // cập nhật ô "Ask in" ở Home
}

/* ---------- tạo notebook (nút ＋ ở sidebar) ----------
   [BACKEND] POST /api/courses {name}. Lỗi trùng tên -> trả 409 + {"error": "..."} để hiện cho người dùng. */
const openNewNotebook = () => { if (isGuest()) return showLock("notebooks"); $("#nbName").value = ""; $("#notebookDialog").showModal(); $("#nbName").focus(); };
$("#newNotebookBtn").onclick = openNewNotebook;
$("#notebookNav").addEventListener("click", (e) => { if (e.target.closest("[data-new-notebook]")) openNewNotebook(); });   // bản điện thoại
$("#nbCancel").onclick = () => $("#notebookDialog").close();
// preventDefault phải gọi NGAY (đồng bộ) để hộp thoại không tự đóng khi có lỗi (vd trùng tên)
$("#notebookForm").onsubmit = (e) => { e.preventDefault(); createNotebook(); };
const createNotebook = safe(async () => {
  const name = $("#nbName").value.trim();
  if (!name) return;
  const c = await API.addCourse(name);
  $("#notebookDialog").close();
  await loadCourses();
  toast(`Notebook “${c.name}” created`);
  navigate(`#/nb/${c.id}`);
});

/* ---------- thu gọn sidebar ----------
   [FRONTEND] Thêm class .side-collapsed vào <body>; CSS thu sidebar thành dải icon 72px. Phím tắt "[". */
const SIDEBAR_KEY = "sc.sidebarCollapsed";
function setSidebar(collapsed) {
  document.body.classList.toggle("side-collapsed", collapsed);
  const b = $("#sidebarToggle");
  b.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
  b.title = (collapsed ? "Expand" : "Collapse") + " sidebar ( [ )";
  lsSet(SIDEBAR_KEY, collapsed ? "1" : "");
}
$("#sidebarToggle").onclick = () => setSidebar(!document.body.classList.contains("side-collapsed"));
setSidebar(lsGet(SIDEBAR_KEY) === "1");
// phím tắt: "[" thu/mở sidebar, "]" thu/mở các cột phụ trong notebook (khi không gõ chữ)
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable], dialog")) return;
  if (e.key === "[") { e.preventDefault(); $("#sidebarToggle").click(); }
  if (e.key === "]" && current.view === "notebook") { e.preventDefault(); toggleFocusMode?.(); }
});

/* =====================================================================
 * ROUTER (URL hash)
 *   #/home | #/plan | #/nb/<notebookId>[/chat | /<công cụ Studio>] (notebook cộng đồng: c<id>) | #/profile[/<tab>] | #/community
 * [FRONTEND] Chuyển trang: dùng <a href="#/..."> hoặc navigate("#/..."). Không gọi loader trực tiếp.
 * ===================================================================== */
const loaders = {};             // loaders.home / loaders.notebook / loaders.plan được đăng ký ở file tương ứng
const ROUTES = [
  { re: /^#\/home$/,                 view: "home" },
  { re: /^#\/plan$/,                 view: "plan" },
  { re: /^#\/nb\/([\w-]+)(?:\/(\w+))?$/, view: "notebook" },
  { re: /^#\/profile(?:\/(\w+))?$/,  view: "profile" },
  { re: /^#\/community$/,            view: "community" },
  { re: /^#\/welcome$/,              view: "welcome" },     // đăng ký / đăng nhập / dùng thử (js/auth.js)
];
let current = { view: null, params: [] };
let lastHash = null;   // trang hợp lệ gần nhất (khách bấm mục bị khóa thì quay về đây)

function parseRoute(hash) {
  for (const r of ROUTES) { const m = hash.match(r.re); if (m) return { view: r.view, params: m.slice(1) }; }
  return null;
}
function route() {
  const r = parseRoute(location.hash);
  if (!r) { history.replaceState(null, "", "#/home"); return route(); }
  // tài khoản / khách (js/auth.js): chuyển hướng, hoặc giữ nguyên trang hiện tại khi khách bấm vào mục bị khóa
  const gate = authGate(r);
  if (gate) { history.replaceState(null, "", gate); return route(); }
  if (!state.account && lsGet(GUEST_KEY) === "1" && !guestAllowed(r)) {   // khách bấm mục bị khóa: hộp thoại đã mở, ở lại trang cũ
    history.replaceState(null, "", lastHash || GUEST_HOME); return lastHash ? undefined : route();
  }
  lastHash = location.hash;
  const changed = current.view !== r.view;
  current = r;
  // đổi chế độ -> hiệu ứng chuyển trang (View Transitions, xem js/motion.js); cùng chế độ thì đổi ngay
  const swap = () => {
    $$(".view").forEach(v => (v.hidden = v.id !== "view-" + r.view));
    $(".pagebar").classList.toggle("is-home", r.view === "home");
    document.body.classList.toggle("is-welcome", r.view === "welcome");   // welcome: ẩn sidebar, thẻ đăng ký ở giữa
    document.body.classList.toggle("is-guest", !state.account);   // Home: tiêu đề trang là lời chào (chữ serif lớn, căn giữa)
    markActiveNav();
    $("#pageActions").innerHTML = "";
  };
  changed && typeof pageTransition === "function" ? pageTransition(swap) : swap();
  return safe(loaders[r.view])(...r.params);
}
function markActiveNav() {
  const key = current.view === "notebook" ? "nb-" + current.params[0] : current.view;
  $$("[data-nav]").forEach(a => a.classList.toggle("active", a.dataset.nav === key));
}
// navigate() trả về Promise – dùng khi cần chờ trang mở xong rồi làm tiếp (vd gửi tin nhắn từ Home)
let skipHash = null;
function navigate(hash) {
  if (location.hash !== hash) { skipHash = hash; location.hash = hash; }
  return route();
}
window.addEventListener("hashchange", () => {
  if (location.hash === skipHash) { skipHash = null; return; }
  route();
});
const setTitle = (t) => ($("#pageTitle").textContent = t);

/* ---------- bộ chọn nguồn (dùng ở Notebook và Plan) ----------
   [FRONTEND] Đặt <div class="src-pick"></div> ở đâu cũng được; tất cả chia sẻ state.selected.
              Phạm vi hiển thị phụ thuộc chế độ: trong notebook = tệp của môn đó; ở Plan = theo bộ lọc môn của Plan.
   [BACKEND]  Những nguồn đang tick = `source_ids` gửi lên /api/chat, /api/plan/drafts, /api/quiz, /api/flashcards. */
function sourceScope() {
  if (current.view === "notebook") return state.nb?.course ?? null;
  if (current.view === "plan") return state.planCourse;
  return null;
}
// không chọn môn (General, Plan "tất cả") -> mọi tệp CỦA TÔI; tệp bản sao của notebook cộng đồng chỉ hiện trong notebook đó
const visibleSources = () => { const c = sourceScope(); return state.sources.filter(s => c ? s.course === c : !isCommunityCourse(s.course)); };
const selectedIds = () => visibleSources().filter(s => state.selected.has(s.id)).map(s => s.id);
const selectAllVisible = () => { state.selected = new Set(visibleSources().map(s => s.id)); };

async function loadSources() {
  if (isGuest()) return renderSourcePickers();   // khách không có tài liệu (server trả 401)
  if (!state.sources.length) { state.sources = await API.listSources(); selectAllVisible(); }
  renderSourcePickers();
}
function renderSourcePickers() {
  const scope = sourceScope(), list = visibleSources();
  const canAdd = !!scope && !isCommunityCourse(scope);   // tệp luôn phải thuộc về một môn; notebook cộng đồng chỉ đọc
  const html = list.map(s => `
      <label class="src ${state.selected.has(s.id) ? "on" : ""}" title="${esc(s.name)}">
        <input type="checkbox" data-src="${s.id}" ${state.selected.has(s.id) ? "checked" : ""}>${ico("file")}<span class="src-name">${esc(s.name)}</span>
        ${scope ? "" : courseTag(s.course || "no course")}</label>`).join("")
    + (canAdd ? `<button type="button" class="src add" data-add-source>${ico("plus")}Add file</button>` : "");
  const hint = isCommunityCourse(scope) ? "Files shared by the author. Community notebooks are read-only."
    : !list.length ? "No files yet." + (canAdd ? " Add lecture slides or notes to get grounded answers." : "")
    : "";
  $$(".src-pick").forEach(el => (el.innerHTML = html + (hint ? `<div class="src-hint">${hint}</div>` : "")));
}
document.addEventListener("change", (e) => {
  if (!e.target.dataset.src) return;
  // id thật là UUID (chuỗi), id mock là số: lấy đúng giá trị từ danh sách thay vì ép kiểu
  const id = state.sources.find(s => String(s.id) === e.target.dataset.src)?.id;
  if (id === undefined) return;
  e.target.checked ? state.selected.add(id) : state.selected.delete(id);
  renderSourcePickers();
});
document.addEventListener("click", (e) => { if (e.target.closest("[data-add-source]")) $("#sourceFileInput").click(); });
$("#sourceFileInput").onchange = safe(async (e) => {
  const f = e.target.files[0]; if (!f) return;
  e.target.value = "";
  const course = sourceScope();
  const s = await API.uploadSource(f, course);
  s.course = s.course || course;
  const target = s.suggested_course && notebookByCourse(s.suggested_course);
  const choice = target ? await askSourceCourse(f.name, course, target.name) : "keep";
  if (choice === "cancel") { await API.deleteSource(s.id); return toast(`Upload of ${f.name} cancelled`); }
  if (choice === "move") { await API.moveSource(s.id, target.course); s.course = target.course; }
  state.sources.push(s); state.selected.add(s.id); renderSourcePickers();
  toast(`Added ${f.name} to ${s.course}`);
  if (choice === "move" && current.view === "notebook") navigate(`#/nb/${target.id}`);
});
/* Tệp có vẻ thuộc môn khác (backend trả suggested_course): hỏi người dùng, KHÔNG tự chuyển hay xóa.
   Trả về "move" | "keep" | "cancel". Esc / đóng hộp thoại = "keep" (an toàn: không mất tệp). */
function askSourceCourse(file, course, suggested) {
  const dlg = $("#srcCheckDialog");
  $("#srcCheckText").innerHTML = `<b>${esc(file)}</b> looks like <b>${esc(suggested)}</b> material, but you added it to <b>${esc(course)}</b>.`;
  $("#srcMove").textContent = `Move to ${suggested}`;
  dlg.showModal();
  return new Promise(resolve => {
    dlg.onclick = (e) => { const b = e.target.closest("[data-src-choice]"); if (b) { dlg.onclose = null; dlg.close(); resolve(b.dataset.srcChoice); } };
    dlg.onclose = () => resolve("keep");
  });
}
