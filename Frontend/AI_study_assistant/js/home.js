/* =====================================================================
 * js/home.js – HOME: chỉ những gì cần, người dùng tự thêm phần còn lại
 *   Mặc định 3 widget: Today (việc hôm nay, tick = xong), Streak, Continue (notebook học dở).
 *   "Add widget" thêm: Due reviews, Deadlines, Study rhythm, Progress, Recommended reads, Group streak.
 *   Bỏ (X) / kéo tay nắm để đổi thứ tự (bàn phím: focus tay nắm rồi ↑/↓). Bố cục lưu qua PUT /api/me/layout.
 * [FRONTEND] Thêm widget: thêm một mục vào WIDGETS {title, wide?, render(el)}; id chỉ gồm [a-z0-9_-] (server kiểm tra).
 * [BACKEND]  GET /api/events, PATCH /api/events/:id, GET /api/streaks/me, GET /api/dashboard, GET /api/flashcards?due=true,
 *            GET /api/recommendations, GET /api/groups, GET /api/courses/:id/progress, GET/PUT /api/me/layout.
 * ===================================================================== */
const DEFAULT_WIDGETS = ["today", "streak", "continue"];
let homeLayout = [...DEFAULT_WIDGETS];
let dashCache = null;   // GET /api/dashboard dùng chung cho các widget trong một lần mở Home
const dash = () => (dashCache ||= API.dashboard());

const WIDGETS = {
  today:    { title: "Today", render: renderToday },
  streak:   { title: "Streak", render: renderStreak },
  continue: { title: "Continue", wide: true, render: renderContinue },
  due:      { title: "Due reviews", render: renderDue },
  deadlines: { title: "Deadlines", render: renderDeadlinesWidget },
  rhythm:   { title: "Study rhythm", render: renderRhythm },
  progress: { title: "Progress", render: renderProgressWidget },
  reads:    { title: "Recommended reads", render: renderReads },
  groups:   { title: "Group streak", render: renderGroups },
};

async function loadHome() {
  setTitle(`${greeting()}${displayName() ? ", " + displayName() : ""}`);
  $("#pageActions").innerHTML = `<div class="add-menu-wrap"><button type="button" class="btn primary" id="addWidgetBtn" aria-haspopup="true" aria-expanded="false">${ico("plus")}Add widget</button>
    <div class="menu" id="addWidgetMenu" hidden></div></div>`;
  dashCache = null;
  const [layout, events] = await Promise.all([API.getLayout().catch(() => null), API.listEvents()]);
  state.events = events;
  // bố cục server: {main:[id], side:[], hidden:[]} – chỉ dùng main (thứ tự widget đang hiện); bỏ id không còn tồn tại
  if (layout?.main) homeLayout = layout.main.filter(id => id in WIDGETS);
  if (!state.courses.length) return renderFirstRun();
  renderBoard();
}
loaders.home = loadHome;

function renderFirstRun() {
  $("#board").innerHTML = `<section class="card ruled widget wide empty-state">
      <span class="hand">Start your first notebook</span>
      <p>One notebook per course. Add your slides and notes, then chat, plan and review from them.</p>
      <a class="btn primary" href="#/notebooks">${ico("plus")}New notebook</a></section>`;
}

function renderBoard() {
  const board = $("#board");
  board.innerHTML = homeLayout.map(id => `
    <section class="card widget ${WIDGETS[id].wide ? "wide" : ""}" data-widget="${id}" aria-label="${esc(WIDGETS[id].title)}">
      <div class="card-head">
        <button type="button" class="icon-btn drag" draggable="true" data-drag aria-label="Move ${esc(WIDGETS[id].title)} (arrow keys)" title="Drag to move">${ico("grip")}</button>
        <h2 class="hand">${esc(WIDGETS[id].title)}</h2>
        <button type="button" class="icon-btn" data-remove-widget aria-label="Remove ${esc(WIDGETS[id].title)}" title="Remove">${ico("x")}</button>
      </div>
      <div class="w-body"><span class="spinner" aria-label="Loading"></span></div>
    </section>`).join("")
    || `<section class="card widget wide empty-state"><span class="hand">A clean page</span><p>Add the widgets you want with “Add widget”.</p></section>`;
  homeLayout.forEach(id => { const el = $(`[data-widget="${id}"] .w-body`, board); safe(async () => {
    try { await WIDGETS[id].render(el); } catch (e) { el.innerHTML = `<p class="muted small">Couldn't load: ${esc(e.message)}</p>`; }
  })(); });
  renderAddMenu();
}

const saveLayout = safe(() => API.saveLayout({ main: homeLayout, side: [], hidden: Object.keys(WIDGETS).filter(id => !homeLayout.includes(id)) }));

/* ---------- thêm / bỏ / đổi thứ tự ---------- */
function renderAddMenu() {
  const left = Object.keys(WIDGETS).filter(id => !homeLayout.includes(id));
  $("#addWidgetMenu").innerHTML = left.map(id => `<button type="button" data-add-widget="${id}">${ico("plus")}${esc(WIDGETS[id].title)}</button>`).join("")
    + (homeLayout.join() !== DEFAULT_WIDGETS.join() ? `<button type="button" data-reset-layout>${ico("refresh")}Reset to default</button>` : "")
    || `<p class="muted small empty">Every widget is on your Home.</p>`;
}
function setMenu(open) { const m = $("#addWidgetMenu"), b = $("#addWidgetBtn"); if (!m) return; m.hidden = !open; b.setAttribute("aria-expanded", open); if (open) $("button", m)?.focus(); }
$("#pageActions").addEventListener("click", (e) => {
  if (current.view !== "home") return;
  if (e.target.closest("#addWidgetBtn")) return setMenu($("#addWidgetMenu").hidden);
  const add = e.target.closest("[data-add-widget]");
  if (add) {
    homeLayout.push(add.dataset.addWidget); setMenu(false); renderBoard(); saveLayout();
    const el = $(`[data-widget="${add.dataset.addWidget}"]`); el.classList.add("added"); el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  if (e.target.closest("[data-reset-layout]")) { homeLayout = [...DEFAULT_WIDGETS]; setMenu(false); renderBoard(); saveLayout(); }
});
document.addEventListener("click", (e) => { if (current.view === "home" && !e.target.closest(".add-menu-wrap")) setMenu(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("#addWidgetMenu") && !$("#addWidgetMenu").hidden) { setMenu(false); $("#addWidgetBtn").focus(); } });

const board = $("#board");
board.addEventListener("click", (e) => {
  const rm = e.target.closest("[data-remove-widget]");
  if (rm) { homeLayout = homeLayout.filter(id => id !== rm.closest("[data-widget]").dataset.widget); renderBoard(); saveLayout(); toast("Widget removed – add it back any time"); }
});
// kéo-thả bằng tay nắm
let dragId = null;
board.addEventListener("dragstart", (e) => { const w = e.target.closest("[data-widget]"); if (!w) return; dragId = w.dataset.widget; w.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; });
board.addEventListener("dragover", (e) => { const w = e.target.closest("[data-widget]"); if (!dragId || !w) return; e.preventDefault(); $$(".drop-target", board).forEach(x => x.classList.remove("drop-target")); if (w.dataset.widget !== dragId) w.classList.add("drop-target"); });
board.addEventListener("drop", (e) => {
  const w = e.target.closest("[data-widget]"); if (!dragId || !w) return; e.preventDefault();
  moveWidget(dragId, homeLayout.indexOf(w.dataset.widget));
});
board.addEventListener("dragend", () => { dragId = null; $$(".dragging, .drop-target", board).forEach(x => x.classList.remove("dragging", "drop-target")); });
// bàn phím: ↑/↓ trên tay nắm
board.addEventListener("keydown", (e) => {
  if (!e.target.closest("[data-drag]") || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
  e.preventDefault();
  const id = e.target.closest("[data-widget]").dataset.widget, i = homeLayout.indexOf(id);
  moveWidget(id, Math.max(0, Math.min(homeLayout.length - 1, i + (e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1))));
  $(`[data-widget="${id}"] [data-drag]`).focus();
});
function moveWidget(id, to) {
  const from = homeLayout.indexOf(id); if (from === to) return;
  homeLayout.splice(from, 1); homeLayout.splice(to, 0, id);
  renderBoard(); saveLayout();
}

/* ---------- widget ---------- */
// Today: mục lịch hôm nay (buổi học + hoạt động + deadline), tick = PATCH /api/events/:id -> có thể tăng streak
function renderToday(el) {
  const list = state.events.filter(e => e.date === today()).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  el.innerHTML = (list.length ? `<ul class="today-list">${list.map(ev => `<li><label class="check ${ev.status === "done" ? "done" : ""}">
      <input type="checkbox" data-today="${esc(ev.id)}" data-prev="${esc(ev.status)}" ${ev.status === "done" ? "checked" : ""}>
      <b class="grow">${esc(ev.title)}</b><small class="muted num">${esc(ev.time || "")}${ev.minutes ? ` · ${ev.minutes}m` : ""}</small></label></li>`).join("")}</ul>`
    : `<p class="muted">Nothing planned today.</p>`)
    + `<div class="actions"><a class="btn small" href="#/plan">${list.length ? "Open plan" : "Plan my week"} ${ico("arrow-right")}</a></div>`;
}
board.addEventListener("change", safe(async (e) => {
  const id = e.target.dataset.today; if (!id) return;
  const prev = e.target.dataset.prev;
  const r = await API.setEventStatus(id, e.target.checked ? "done" : (prev === "done" ? "todo" : prev));
  state.events = await API.listEvents();
  renderToday($('[data-widget="today"] .w-body'));
  // streak_update = {user_completed_day, user_streak:{current_streak, incremented}, updated_groups}
  const us = r?.streak_update?.user_streak;
  if (us?.incremented) toast(`Day complete! Streak: ${plural(us.current_streak, "day")}`);
  // các widget đọc /api/dashboard cũng phải thấy mục vừa tick
  dashCache = null;
  ["streak", "rhythm", "progress"].forEach(k => { const w = $(`[data-widget="${k}"] .w-body`); if (w) safe(WIDGETS[k].render)(w); });
}));

// Streak: số ngày liên tiếp hoàn thành kế hoạch + 7 ngày gần nhất (ngày có ít nhất một mục xong)
async function renderStreak(el) {
  const s = (await API.streak()).user_streak || {};
  const days = [6, 5, 4, 3, 2, 1, 0].map(n => addDays(today(), -n));
  const doneDay = (d) => state.events.some(e => e.date === d && e.status === "done");
  el.innerHTML = `<div class="streak-num">${ico("flame")}<span class="num">${s.current_streak || 0}</span><small>day${s.current_streak === 1 ? "" : "s"} in a row</small></div>
    <div class="week-dots" aria-label="Last 7 days">${days.map(d => `<span class="${doneDay(d) ? "on" : ""} ${d === today() ? "today" : ""}" title="${fmtDate(d, { weekday: "long" })}">${fmtDate(d, { weekday: "narrow" })}</span>`).join("")}</div>
    <p class="muted small" style="margin-top:10px">Best: ${plural(s.longest_streak || 0, "day")}. Finish everything planned for a day to keep it going.</p>`;
}

// Continue: notebook mở gần nhất + bài học kế tiếp (progress.next_recommended_lesson)
async function renderContinue(el) {
  const nb = recentIds().map(notebookById).find(n => n?.course) || state.notebooks.find(n => n.course);
  if (!nb) { el.innerHTML = `<p class="muted">No notebooks yet.</p>`; return; }
  const p = await API.progress(nb.id).catch(() => null);
  const next = p?.next_recommended_lesson, nextTitle = next?.title || next?.concept || (typeof next === "string" ? next : "") || p?.next?.concept;
  const total = p?.concepts?.length || 0, done = (p?.concepts || []).filter(c => c.status === "learned" || c.status === "done").length;
  el.innerHTML = `<div class="continue">
      <i class="spine" style="--h:${courseHue(nb.course)};height:48px" aria-hidden="true"></i>
      <div class="grow"><span class="hand">${esc(nb.name)}</span>
        <p class="muted">${nextTitle ? `Next up: <b>${esc(nextTitle)}</b>` : "Pick up where you left off."}${total ? ` · ${done}/${total} concepts` : ""}</p></div>
      ${nextTitle ? `<button type="button" class="btn primary" data-resume="${esc(nb.id)}" data-lesson="${esc(next?.lesson_id || "")}" data-title="${esc(nextTitle)}">Resume lesson ${ico("arrow-right")}</button>`
        : `<a class="btn primary" href="#/nb/${esc(nb.id)}">Open notebook ${ico("arrow-right")}</a>`}</div>`;
}
// Resume lesson: mở chat của notebook với đúng bài kế tiếp (lesson_id) ở chế độ Tutor (notebook.js › startLesson)
board.addEventListener("click", (e) => {
  const b = e.target.closest("[data-resume]"); if (!b) return;
  state.pendingLesson = { nb: b.dataset.resume, id: b.dataset.lesson, title: b.dataset.title };
  navigate(`#/nb/${b.dataset.resume}/chat`);
});

// thẻ của môn chưa có notebook (vd. tạo từ chat General): ôn ngay trong hộp thoại
board.addEventListener("click", safe(async (e) => {
  const b = e.target.closest("[data-due-course]"); if (!b) return;
  const course = b.dataset.dueCourse, cards = (await API.dueFlashcards()).filter(c => (c.course_tag || c.course || "General") === course);
  if (!cards.length) return toast("Nothing due here anymore");
  showFlashcards(openSheet(`Review · ${course}`, ""), cards, true);
  $("#sheet").addEventListener("close", () => { const w = current.view === "home" && $('[data-widget="due"] .w-body'); if (w) safe(renderDue)(w); }, { once: true });
}));
async function renderDue(el) {
  const cards = await API.dueFlashcards();
  // thẻ dùng course_tag (không phải course)
  const by = {}; cards.forEach(c => { const k = c.course_tag || c.course || "General"; by[k] = (by[k] || 0) + 1; });
  el.innerHTML = cards.length ? `<ul class="plain-list">${Object.entries(by).map(([c, n]) => {
      const nb = notebookByCourse(c);
      return `<li class="row-line">${courseTag(c)}<span class="grow">${plural(n, "card")} due</span>${nb ? `<a class="btn small" href="#/nb/${esc(nb.id)}/review">Review</a>`
        : `<button type="button" class="btn small" data-due-course="${esc(c)}">Review</button>`}</li>`; }).join("")}</ul>`
    : `<p class="muted">No cards due. Nice and clear.</p>`;
}

// Deadlines: tính tất định từ lịch – chưa xong, quá hạn hoặc trong N ngày tới (N = reminder_days trong Settings)
function renderDeadlinesWidget(el) {
  const n = state.prefs?.study?.reminder_days ?? 2;
  const list = state.events.filter(e => (e.kind === "deadline" || e.kind === "test") && e.status !== "done" && daysFromToday(e.date) <= n).sort((a, b) => a.date.localeCompare(b.date));
  el.innerHTML = list.length ? list.map(d => { const k = daysFromToday(d.date);
      return `<a class="dl-row" href="#/plan" style="text-decoration:none;color:inherit"><span class="dl-date">${fmtDate(d.date, { month: "short", day: "numeric" })}</span>
        <span class="dl-title">${esc(d.title)}</span><span class="dl-when ${k < 0 ? "late" : ""}">${k < 0 ? "overdue" : k === 0 ? "today" : `in ${k}d`}</span></a>`; }).join("")
    : `<p class="muted">Nothing due in the next ${plural(n, "day")}.</p>`;
}

async function renderRhythm(el) {
  const { engagement } = await dash();
  const cols = engagement?.columns || [];
  const level = cols.map((_, i) => Math.max(0, ...(engagement.rows || []).map(r => r.levels[i] || 0)));
  el.innerHTML = `<div class="heat" role="img" aria-label="Study activity over the last 4 weeks">${level.map(l => `<i class="l${l}"></i>`).join("")}</div>
    <p class="muted small" style="margin-top:8px">Last 4 weeks. Darker green = more sessions and reviews done.</p>`;
}

async function renderProgressWidget(el) {
  const { progress: p = {} } = await dash();
  const total = (p.completed || 0) + (p.in_progress || 0) + (p.todo || 0);
  const pct = total ? Math.round(p.completed / total * 100) : 0;
  el.innerHTML = `<p><b class="num">${p.completed || 0}</b> of <b class="num">${total}</b> planned items done</p>
    <div class="bar" style="margin-top:8px"><i style="--p:${pct}%"></i></div>
    <p class="muted small" style="margin-top:8px">${p.in_progress || 0} in progress · ${p.todo || 0} to do</p>`;
}

async function renderReads(el) {
  const recs = (await API.recommendations()).slice(0, 4);
  el.innerHTML = recs.length ? recs.map(r => `<a class="rec" href="${esc(r.url)}" target="_blank" rel="noopener">${ico(r.type === "video" ? "external" : "article")}
      <span class="grow"><b>${esc(r.title)}</b><br><small class="muted">${esc(r.reason || r.source || "")}${r.minutes ? ` · ${r.minutes} min` : ""}</small></span></a>`).join("")
    : `<p class="muted">No suggestions yet. Add a notebook to get some.</p>`;
}

async function renderGroups(el) {
  const gs = await API.groups();
  el.innerHTML = gs.length ? `<ul class="plain-list">${gs.map(g => `<li class="row-line"><b class="grow">${esc(g.name)}</b>
      <span class="chip green">${ico("flame")}${g.current_group_streak || 0}</span></li>`).join("")}</ul>`
    : `<p class="muted">You're not in a study group yet.</p><div class="actions"><a class="btn small" href="#/community/together">Find a group</a></div>`;
}
