/* =====================================================================
 * js/core.js – phần lõi dùng chung
 *   tiện ích • state toàn cục • router (URL hash) • sidebar (notebook gần đây, hàng người dùng) • bộ chọn nguồn • hộp thoại dùng chung
 * [FRONTEND] Mỗi màn có file riêng và đăng ký một hàm vào `loaders`; router gọi hàm đó mỗi khi người dùng mở màn.
 *            Mọi dữ liệu lấy qua API.* (../shared/api.js).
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
const ico = (name) => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
// Sắc độ riêng của mỗi notebook (chỉ để nhận diện): dải xanh dương – xanh lá cho hợp tông sổ tay.
const COURSE_HUES = [205, 145, 185, 225, 120, 165, 250, 95];
// băm theo tên (không theo vị trí trong danh sách) -> màu không đổi khi server sắp xếp lại
const courseHue = (name) => name ? COURSE_HUES[[...String(name)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % COURSE_HUES.length] : 205;
const courseTag = (name) => `<em class="tag" style="--h:${courseHue(name)}">${esc(name || "General")}</em>`;
// "Week 1 Day 2: Physics — Foundations…" -> "Foundations…" (tuần/ngày và tên môn đã hiện ở chỗ khác)
const lessonTitle = (t, course) => { let s = String(t || "").replace(/^(?:Week|Tuần)\s*\d+\s*(?:[·,]?\s*(?:Day|Ngày)\s*\d+)?\s*[:·–-]\s*/i, "");
  if (course && s.startsWith(course)) s = s.slice(course.length).replace(/^\s*[—–:-]\s*/, ""); return s || String(t || ""); };
/* Recommended material (Home widget + Studio): video / bài đọc đã được server kiểm chứng.
   r = {type, title, url, source, reason, verification:{live, title_match, relevance, matched[]}} */
function materialHTML(data, { course = "" } = {}) {
  const items = data?.items || [];
  const why = (v) => v ? `Checked: link works · title matches${v.matched?.length ? ` · covers ${v.matched.slice(0, 4).join(", ")}` : ""}` : "";
  if (!items.length) return data?.refreshing
    ? `<p class="muted"><span class="spinner"></span> Finding videos and articles${course ? ` for ${esc(course)}` : ""} and checking each link… This takes about a minute.</p>`
    : `<p class="muted">Nothing passed the checks yet. Each link must work, match its title and cover what you're studying.</p>`;
  return items.map(r => `<a class="rec" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${ico(r.type === "video" ? "play" : "article")}
      <span class="grow"><b>${esc(r.title)}</b><br><small class="muted">${r.type === "video" ? "Video" : "Article"} · ${esc(r.source || "")}${r.reason ? ` · ${esc(r.reason)}` : ""}</small></span>
      ${r.verification?.ok ? `<span class="rec-ok" title="${esc(why(r.verification))}">${ico("check")}<span class="sr">${esc(why(r.verification))}</span></span>` : ""}</a>`).join("")
    + (data.refreshing ? `<p class="muted small"><span class="spinner"></span> Checking more…</p>` : "");
}
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function greeting() { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; }

/* Ăn mừng (canvas-confetti, vendor/confetti – tải lần đầu cần): "small" khi xong một bài, "big" khi xong cả ngày / buổi học.
   Tắt khi người dùng chọn giảm chuyển động. */
const CORE_SCRIPT = document.currentScript?.src || location.href;
let confettiReady = null;
function celebrate(size = "small") {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  confettiReady ||= new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = new URL("../vendor/confetti/confetti.browser.js", CORE_SCRIPT).href;
    s.onload = () => ok(window.confetti); s.onerror = () => { confettiReady = null; no(new Error("confetti failed to load")); };
    document.head.append(s);
  });
  const colors = ["#2f6fb5", "#4cae6e", "#e0a11b", "#8a63c9", "#9fd0f5", "#ffd34d"];
  confettiReady.then((fire) => {
    const base = { colors, disableForReducedMotion: true, zIndex: 9999 };
    if (size !== "big") return fire({ ...base, particleCount: 60, spread: 70, startVelocity: 32, origin: { y: 0.75 }, scalar: 0.9 });
    fire({ ...base, particleCount: 120, spread: 100, origin: { y: 0.7 } });
    setTimeout(() => fire({ ...base, particleCount: 70, angle: 60, spread: 65, origin: { x: 0, y: 0.8 } }), 180);
    setTimeout(() => fire({ ...base, particleCount: 70, angle: 120, spread: 65, origin: { x: 1, y: 0.8 } }), 320);
  }).catch((err) => console.warn("[celebrate]", err.message));
}

/* Theme: "system" theo hệ điều hành (đổi theo ngay khi máy đổi), "light" / "dark" cố định. Lưu ở profile.theme + localStorage (vẽ lần đầu). */
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
let themePref = lsGet("sc.theme") || "system";
function applyTheme(pref = themePref) {
  themePref = ["light", "dark"].includes(pref) ? pref : "system";
  lsSet("sc.theme", themePref);
  document.documentElement.dataset.theme = themePref === "dark" || (themePref === "system" && darkQuery.matches) ? "dark" : "light";
}
darkQuery.addEventListener("change", () => themePref === "system" && applyTheme());

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 3200);
}
// Bọc hàm async: lỗi từ API sẽ hiện toast thay vì làm hỏng trang (R7)
const safe = (fn) => (...a) => Promise.resolve().then(() => fn(...a)).catch(e => { console.error(e); toast("Error: " + e.message); });

/* Hộp thoại xác nhận (thay confirm() của trình duyệt). Trả về Promise<boolean>. Esc / Cancel = false. */
function ask(title, text, okLabel = "Delete") {
  const dlg = $("#askDialog");
  $("#askTitle").textContent = title; $("#askText").textContent = text; $("#askOk").textContent = okLabel;
  dlg.showModal();
  return new Promise(resolve => {
    dlg.onclick = (e) => { const b = e.target.closest("[data-ask]"); if (b) { dlg.onclose = null; dlg.close(); resolve(b.dataset.ask === "1"); } };
    dlg.onclose = () => resolve(false);
  });
}
/* Hộp thoại nội dung dùng chung (#sheet): openSheet(title, html) -> trả về phần thân để gắn sự kiện */
function openSheet(title, html) {
  $("#sheetTitle").textContent = title; $("#sheetBody").innerHTML = html;
  const s = $("#sheet"); if (!s.open) s.showModal();
  return $("#sheetBody");
}
$("#sheet").addEventListener("click", (e) => { if (e.target.closest("[data-close-sheet]")) $("#sheet").close(); });
/* Phím mũi tên trong nhóm radio / thanh tab (role=radiogroup | tablist): chuyển và chọn mục kế bên */
document.addEventListener("keydown", (e) => {
  const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  const group = dir && e.target.closest('[role="radiogroup"], [role="tablist"]:not(.welcome-tabs)');   // welcome-tabs: auth.js tự xử lý
  if (!group) return;
  const items = $$('[role="radio"], [role="tab"]', group).filter(x => !x.hidden && !x.disabled);
  const i = items.indexOf(e.target.closest('[role="radio"], [role="tab"]')); if (i < 0) return;
  e.preventDefault();
  const next = items[(i + dir + items.length) % items.length];
  next.focus(); next.click();
});

/* ---------- state toàn cục ----------
   [FRONTEND] Chỉ giữ những gì nhiều màn cùng cần. Trạng thái riêng để trong file của màn đó. */
const state = {
  courses: [],                  // [{id, name, goal?}] từ API
  notebooks: [],                // [{id, name, course}] = "General" + mỗi môn một notebook (xem buildNotebooks)
  nb: null,                     // notebook đang mở
  sources: [], selected: new Set(),   // selected = id nguồn đang tick (gửi làm source_ids)
  models: [], model: "auto", mode: "answer",
  chatId: null,                 // cuộc chat đang mở (null = chat mới)
  events: [],                   // mọi mục trên lịch (deadline / study / activity)
  calDate: today(),             // ngày đang chọn trên lịch (Plan)
  draft: null,                  // bản nháp kế hoạch đang chờ duyệt (plan.js)
  prefs: null,                  // hồ sơ + tùy chọn học (GET /api/me/preferences)
  avatar: null,                 // {face: <id màu>} từ GET /api/me/avatar
  account: null,                // tài khoản {id, display_name, email, is_admin}; null = khách
};

/* ---------- avatar = chữ cái đầu trên một màu nhạt (lưu id màu vào trường face của /api/me/avatar) ---------- */
const AVATAR_COLORS = {
  sky:   ["#cfe5ff", "#245a95"], mint:  ["#c9edd3", "#23774a"], lilac: ["#e3dcfb", "#4b3a8f"],
  peach: ["#ffe1cc", "#8a4512"], lemon: ["#fbf0c0", "#6b5400"], rose:  ["#fbd5df", "#8c2340"],
};
const avatarStyle = (id) => { const [bg, ink] = AVATAR_COLORS[id] || AVATAR_COLORS.sky; return `--av-bg:${bg};--av-ink:${ink}`; };
const displayName = () => state.prefs?.profile?.display_name || state.account?.display_name || "";

function renderUserRow() {
  const row = $(".user-row"), a = $("#userAvatar");
  if (!state.account) {
    row.href = "#/welcome"; $("#userName").textContent = "Guest"; $("#userSub").textContent = "Sign up"; a.textContent = "G"; return;
  }
  row.href = "#/settings"; $("#userSub").textContent = "Settings";
  const name = displayName() || "You";
  $("#userName").textContent = name;
  a.textContent = (name[0] || "S").toUpperCase();
  a.style.cssText = avatarStyle(state.avatar?.face);
}

/* ---------- notebook = môn học ----------
   "General" (id "general", course null) dành cho câu hỏi không thuộc môn nào. */
async function loadCourses() {
  state.courses = await API.courses();
  buildNotebooks();
}
function buildNotebooks() {
  state.notebooks = [{ id: "general", name: "General", course: null },
    ...state.courses.map(c => ({ id: String(c.id), name: c.name, course: c.name, goal: c.goal }))];
  renderRecentNav();
}
const notebookById = (id) => state.notebooks.find(n => n.id === String(id));
const notebookByCourse = (course) => state.notebooks.find(n => n.course === (course || null));

/* Sidebar "Recent": 4 notebook mở gần nhất trên thiết bị này */
const RECENT_KEY = "sc.recent";
const recentIds = () => { try { return JSON.parse(lsGet(RECENT_KEY)) || []; } catch { return []; } };
function touchRecent(id) { lsSet(RECENT_KEY, JSON.stringify([String(id), ...recentIds().filter(x => x !== String(id))].slice(0, 8))); renderRecentNav(); }
function renderRecentNav() {
  const list = recentIds().map(notebookById).filter(Boolean);
  const shown = (list.length ? list : state.notebooks.filter(n => n.course)).slice(0, 4);
  $("#recentNav").innerHTML = shown.map(n => `<a class="nav-item" href="#/nb/${esc(n.id)}" data-nav="nb-${esc(n.id)}" title="${esc(n.name)}">
      <i class="spine" style="--h:${courseHue(n.course)}" aria-hidden="true"></i><span class="nav-label">${esc(n.name)}</span></a>`).join("")
    || `<a class="nav-item" href="#/nb/general" data-nav="nb-general"><i class="spine" aria-hidden="true"></i><span class="nav-label">General chat</span></a>`;
  markActiveNav(); markLocked();
}

/* ---------- thu gọn sidebar (phím "[") ---------- */
const SIDEBAR_KEY = "sc.sidebarCollapsed";
function setSidebar(collapsed) {
  document.body.classList.toggle("side-collapsed", collapsed);
  $("#sidebarToggle").setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
  lsSet(SIDEBAR_KEY, collapsed ? "1" : "");
}
$("#sidebarToggle").onclick = () => setSidebar(!document.body.classList.contains("side-collapsed"));
setSidebar(lsGet(SIDEBAR_KEY) === "1");
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable], dialog")) return;
  if (e.key === "[") { e.preventDefault(); $("#sidebarToggle").click(); }
  if (e.key === "]" && current.view === "notebook") { e.preventDefault(); toggleSidePanel(); }
});

/* =====================================================================
 * ROUTER (URL hash)
 *   #/home | #/plan | #/notebooks | #/nb/<id>[/<chat|notes|review>] | #/community[/<tab>] | #/settings[/<tab>] | #/welcome
 * [FRONTEND] Chuyển trang: dùng <a href="#/..."> hoặc navigate("#/..."). Không gọi loader trực tiếp.
 * ===================================================================== */
const loaders = {};
const ROUTES = [
  { re: /^#\/home$/,                          view: "home" },
  { re: /^#\/plan$/,                          view: "plan" },
  { re: /^#\/notebooks$/,                     view: "notebooks" },
  { re: /^#\/nb\/([\w-]+)(?:\/(\w+))?$/,      view: "notebook" },
  { re: /^#\/community(?:\/(\w+))?$/,         view: "community" },
  { re: /^#\/settings(?:\/(\w+))?$/,          view: "settings" },
  { re: /^#\/welcome$/,                       view: "welcome" },
];
const OLD_ROUTES = { "#/profile": "#/settings" };   // link cũ
let current = { view: null, params: [] };
let lastHash = null;

function parseRoute(hash) {
  for (const r of ROUTES) { const m = hash.match(r.re); if (m) return { view: r.view, params: m.slice(1) }; }
  return null;
}
function route() {
  const old = Object.keys(OLD_ROUTES).find(k => location.hash.startsWith(k));
  if (old) { history.replaceState(null, "", OLD_ROUTES[old]); return route(); }
  const r = parseRoute(location.hash);
  if (!r) { history.replaceState(null, "", "#/home"); return route(); }
  const gate = authGate(r);   // js/auth.js: khách chỉ vào được chat General
  if (gate) { history.replaceState(null, "", gate); return route(); }
  if (!state.account && lsGet(GUEST_KEY) === "1" && !guestAllowed(r)) {
    history.replaceState(null, "", lastHash || GUEST_HOME); return lastHash ? undefined : route();
  }
  lastHash = location.hash;
  current = r;
  if ($("#sheet").open) $("#sheet").close();   // hộp thoại của trang cũ không được che trang mới
  $$(".view").forEach(v => (v.hidden = v.id !== "view-" + r.view));
  document.body.classList.toggle("is-welcome", r.view === "welcome");
  $("#pageActions").innerHTML = "";
  markActiveNav();
  return safe(loaders[r.view])(...r.params);
}
function markActiveNav() {
  const key = current.view === "notebook" ? "nb-" + current.params[0] : current.view;
  $$("[data-nav]").forEach(a => {
    const on = a.dataset.nav === key || (a.dataset.nav === "notebooks" && current.view === "notebook");
    a.classList.toggle("active", on);
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
}
// navigate() trả về Promise – dùng khi cần chờ trang mở xong rồi làm tiếp
let skipHash = null;
function navigate(hash) {
  if (location.hash !== hash) { skipHash = hash; location.hash = hash; }
  return route();
}
window.addEventListener("hashchange", () => {
  if (location.hash === skipHash) { skipHash = null; return; }
  route();
});
const setTitle = (t) => { $("#pageTitle").textContent = t; document.title = `${t} · Study Companion`; };

/* ---------- bộ chọn nguồn (cột Resources của notebook) ----------
   [FRONTEND] Đặt <div class="src-pick"></div> ở đâu cũng được; tất cả chia sẻ state.selected.
              Bấm TÊN tệp -> xem trước (openPreview ở notebook.js); ô tick -> có dùng tệp đó để trả lời hay không.
   [BACKEND]  Những nguồn đang tick = `source_ids` gửi lên chat. */
const sourceScope = () => current.view === "notebook" ? state.nb?.course ?? null : null;
const visibleSources = () => { const c = sourceScope(); return state.sources.filter(s => c ? s.course === c : true); };
const selectedIds = () => visibleSources().filter(s => state.selected.has(s.id)).map(s => s.id);
const selectAllVisible = () => { state.selected = new Set(visibleSources().map(s => s.id)); };

let sourcesLoaded = false;
async function loadSources(force = false) {
  if (isGuest()) return renderSourcePickers();   // khách không có tài liệu (server trả 401)
  if (force || !sourcesLoaded) { state.sources = await API.listSources(); sourcesLoaded = true; selectAllVisible(); }
  renderSourcePickers();
}
// Tệp chưa thuộc notebook nào (course "" – tải lên ở General, hoặc notebook cũ đã bị xóa): hiện riêng để "Add here"
const unsortedSources = () => state.sources.filter(s => !s.course || !state.courses.some(c => c.name === s.course));
function renderSourcePickers() {
  const scope = sourceScope(), list = visibleSources(), loose = scope ? unsortedSources() : [];
  const html = list.map(s => `
      <div class="src ${state.selected.has(s.id) ? "on" : ""}">
        <input type="checkbox" data-src="${esc(s.id)}" ${state.selected.has(s.id) ? "checked" : ""} aria-label="Use ${esc(s.name)} for answers">
        <button type="button" class="src-name" data-preview="${esc(s.id)}" title="Open ${esc(s.name)}">${esc(s.name)}</button>
        ${s.pages ? `<small class="muted num">${s.pages}p</small>` : ""}
        <button type="button" class="icon-btn src-del" data-del-source="${esc(s.id)}" aria-label="Delete ${esc(s.name)}" title="Delete file">${ico("trash")}</button></div>`).join("");
  const hint = !scope ? "Open a notebook to add files." : !list.length ? "No files yet. Add slides or notes with ＋ to get answers grounded in them." : "Ticked files are used for answers.";
  const looseHtml = loose.length ? `<details class="src-loose"><summary>${plural(loose.length, "unsorted file")} – not in any notebook</summary>
      ${loose.map(s => `<div class="src"><span class="src-name">${esc(s.name)}</span>
        <button type="button" class="btn small" data-adopt-source="${esc(s.id)}">Add here</button></div>`).join("")}</details>` : "";
  $$(".src-pick").forEach(el => (el.innerHTML = html + `<p class="src-hint">${hint}</p>` + looseHtml));
}
document.addEventListener("click", safe(async (e) => {
  const del = e.target.closest("[data-del-source]"), adopt = e.target.closest("[data-adopt-source]");
  if (!del && !adopt) return;
  const s = state.sources.find(x => String(x.id) === (del || adopt).dataset[del ? "delSource" : "adoptSource"]); if (!s) return;
  if (del) {
    if (!(await ask(`Delete “${s.name}”?`, "Answers will no longer use this file. This can't be undone."))) return;
    await API.deleteSource(s.id); state.sources = state.sources.filter(x => x !== s); state.selected.delete(s.id); toast(`Deleted ${s.name}`);
  } else {
    const course = sourceScope(); await API.moveSource(s.id, course); s.course = course; state.selected.add(s.id); toast(`Added ${s.name} to ${course}`);
  }
  renderSourcePickers();
}));
document.addEventListener("change", (e) => {
  if (!e.target.dataset.src) return;
  const id = state.sources.find(s => String(s.id) === e.target.dataset.src)?.id;
  if (id === undefined) return;
  e.target.checked ? state.selected.add(id) : state.selected.delete(id);
  renderSourcePickers();
});
document.addEventListener("click", (e) => { if (e.target.closest("[data-add-source]")) $("#sourceFileInput").click(); });
$("#sourceFileInput").onchange = safe(async (e) => {
  const f = e.target.files[0]; if (!f) return;
  e.target.value = "";
  if (!f.size) return toast(`${f.name} is empty`);
  const course = sourceScope();
  if (!course) return toast("Open a notebook first");
  toast(`Uploading ${f.name}…`);
  const s = await API.uploadSource(f, course);
  s.course = s.course || course;
  const target = s.suggested_course && s.suggested_course !== course && notebookByCourse(s.suggested_course);
  const choice = target ? await askSourceCourse(f.name, course, target.name) : "keep";
  if (choice === "cancel") { await API.deleteSource(s.id); return toast(`Upload of ${f.name} cancelled`); }
  if (choice === "move") { await API.moveSource(s.id, target.course); s.course = target.course; }
  state.sources.push(s); state.selected.add(s.id); renderSourcePickers();
  toast(`Added ${f.name} to ${s.course}`);
  if (choice === "move") navigate(`#/nb/${target.id}`);
});
/* Tệp có vẻ thuộc notebook khác (backend trả suggested_course): hỏi người dùng, KHÔNG tự chuyển hay xóa.
   Trả về "move" | "keep" | "cancel". Esc = "keep" (an toàn: không mất tệp). */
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

/* Chuỗi "pills" dùng chung (tab trong trang): đánh dấu tab đang chọn */
function markPills(sel, attr, value) {
  $$(sel).forEach(p => { const on = p.dataset[attr] === value; p.classList.toggle("on", on); p.setAttribute("aria-selected", on); });
}
