/* =====================================================================
 * js/home.js – chế độ HOME (#/home)
 *   landing (lời chào + ô hỏi nhanh có chọn notebook) • widget nhắc nhở & tổng quan • kéo-thả / ẩn / hiện widget
 * Home là "bệ phóng": xem nhanh việc cần làm rồi đi vào một chế độ (notebook của môn, hoặc Plan).
 * [BACKEND] Dữ liệu: GET /api/dashboard, GET /api/events, GET /api/sources, GET|PUT /api/me/layout,
 *           GET /api/recommendations (+ POST .../feedback).
 * ===================================================================== */

/* ---------- landing: ô hỏi nhanh ----------
   "Ask in" = Auto -> gửi vào notebook General (backend có thể gợi ý chuyển sang môn phù hợp);
   chọn một môn -> mở notebook môn đó và gửi. */
const homeComposer = createComposer($("#homeComposer"), {
  placeholder: "Ask anything – e.g. “Plan my week around my deadlines”",
  rows: 2,
  coursePicker: true,
  onSubmit: async ({ text, attachments, notebookId }) => {
    const nb = notebookId && notebookId !== "auto" ? notebookById(notebookId) : notebookById("general");
    startNewChat();
    await navigate(`#/nb/${nb.id}/chat`);
    sendMessage(text, attachments);
  },
});
$("#homeSuggests").addEventListener("click", (e) => { const b = e.target.closest(".suggest"); if (b) homeComposer.setText(b.textContent); });

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/* ---------- tải trang ---------- */
async function loadHome() {
  setTitle(`${greeting()}.`);
  const [d, evs, quest] = await Promise.all([API.dashboard(), API.listEvents(), API.quest(), applySavedLayout(),
    state.sources.length ? null : API.listSources().then(s => (state.sources = s))]);
  state.user = state.prefs?.profile.display_name || d.user; state.events = evs; state.quest = quest;   // tên đặt ở Profile thắng
  setTitle(`${greeting()}, ${state.user}.`);
  $("#landingLine").innerHTML = landingLine();
  homeComposer.renderNotebooks();
  renderUpNext();
  renderNotebookTiles();
  renderHeatmap(d.engagement);
  renderStats(d.stats);
  renderProgress(d.progress, d.streak);
  renderToday(d.goals);
  loadRecs();
  // Không có hiệu ứng "trình diễn" khi mở Home: người dùng mở ra là để làm việc (docs/frontend/DESIGN.md › Chuyển động)
}
loaders.home = loadHome;

/* Câu dưới lời chào: ngày hôm nay + việc gấp nhất (dùng chung quy tắc với Up next) */
$("#landingLine").addEventListener("click", (e) => { if (e.target.closest("[data-quest]")) openQuest(); });
function landingLine() {
  const date = fmtDate(today(), { weekday: "long", month: "long", day: "numeric" });
  const top = reminders().find(r => !r.quest && !r.none);   // quest là tùy chọn, không phải "việc gấp nhất"
  // panel Up next bị ẩn -> lời nhắc quest chuyển lên dòng này để không bị mất
  const questLink = state.quest?.status === "open" && widgetEl("upnext")?.hidden ? ` <button type="button" class="text-link" data-quest>Today's review quest is ready</button>` : "";
  return `${esc(date)} — ${top ? `<b>${esc(top.text)}</b>.` : "nothing urgent, a good day to get ahead."}${questLink}`;
}

/* ---------- Up next: nhắc nhở theo quy tắc TẤT ĐỊNH (dễ kiểm thử – R2) ----------
   [FRONTEND] Muốn thêm quy tắc: thêm một khối push(...) bên dưới. Thứ tự = mức ưu tiên hiển thị.
   [BACKEND]  Không cần endpoint riêng; nếu sau này muốn nhắc qua email/push, có thể chuyển các quy tắc này lên server. */
// "Sắp tới hạn" = trong N ngày tới; N do người dùng chọn ở Profile -> Study plan -> Reminders (mặc định 3)
const soonDays = () => state.prefs?.study.reminder_days ?? 3;
function reminders() {
  const SOON_DAYS = soonDays();
  const out = [], open = state.events.filter(e => e.status !== "done"), q = state.quest;
  // quest ôn tập hằng ngày: luôn đứng đầu khi còn làm được; xong / hết lượt thì biến mất; không có dữ liệu -> nói lý do
  if (q?.status === "open") out.push({ level: "info", text: "Today's review quest", sub: `${q.courses.join(" & ")} · about 3 minutes · optional, ends at midnight`, quest: true, action: "Start" });
  if (q === null) out.push({ level: "soon", text: "No review quest yet", sub: "Add a course with the ＋ next to Notebooks and the assistant will build one each day", none: true });
  // level -> chấm màu ở đầu hàng (style.css .remind.*): bad = đỏ (chỉ cho việc quá hạn), warn = cam, info = teal, soon = mực
  if (state.draft) out.push({ level: "info", text: `A draft plan is waiting for your approval`, sub: state.draft.summary, href: "#/plan", action: "Review" });
  const missed = open.filter(e => e.kind === "study" && e.date < today());
  if (missed.length) out.push({ level: "warn", text: `${missed.length} missed study session${missed.length > 1 ? "s" : ""}`,
    sub: missed.map(e => `${e.title} (${fmtDate(e.date, { month: "short", day: "numeric" })})`).join(", "), reschedule: missed.map(e => e.id), action: "Reschedule" });
  open.filter(e => e.kind === "deadline" && e.date < today()).forEach(e =>
    out.push({ level: "bad", text: `${e.title} is overdue`, sub: `${e.course} · was due ${fmtDate(e.date, { month: "short", day: "numeric" })}`, date: e.date }));
  open.filter(e => e.kind === "deadline" && e.date >= today() && daysFromToday(e.date) <= SOON_DAYS).sort((a, b) => a.date.localeCompare(b.date)).forEach(e => {
    const n = daysFromToday(e.date);
    out.push({ level: "soon", text: `${e.title} is due ${n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`}`, sub: `${e.course}${e.time ? ` · ${e.time}` : ""}`, date: e.date });
  });
  return out;
}
function renderUpNext() {
  const list = reminders();
  $("#upnextCount").textContent = list.length || "";
  $("#upnextList").innerHTML = list.map((r, i) => `
    <li class="remind ${r.level}">
      <div class="remind-body"><b>${esc(r.text)}</b><small class="muted">${esc(r.sub || "")}</small></div>
      ${r.none ? "" : r.quest ? `<button class="pill-btn" data-quest>${ico("gift")}${r.action}</button>`
        : r.reschedule ? `<button class="pill-btn" data-reschedule="${i}">${r.action}</button>`
        : r.href ? `<a class="pill-btn" href="${r.href}">${r.action}</a>`
        : `<button class="pill-btn" data-goto="${esc(r.date)}">Show on calendar</button>`}
    </li>`).join("") || `<li class="muted">All caught up. Nothing is due in the next ${soonDays()} days.</li>`;
  $("#upnextList").onclick = safe(async (e) => {
    if (e.target.closest("[data-quest]")) return openQuest();
    const g = e.target.closest("[data-goto]");
    if (g) { state.calDate = g.dataset.goto; return navigate("#/plan"); }
    const b = e.target.closest("[data-reschedule]"); if (!b) return;
    b.disabled = true; b.textContent = "Drafting…";
    // Xếp lại buổi bị lỡ = tạo BẢN NHÁP (không đổi lịch) -> người dùng duyệt ở Plan
    const d = await API.draftPlan({ source_ids: [], course: null, note: "", reschedule_event_ids: list[+b.dataset.reschedule].reschedule });
    openDraft(d);
  });
}

/* =====================================================================
 * GỢI Ý TÀI LIỆU CHỦ ĐỘNG ("Suggested for you")
 * Agent làm việc song song với người dùng: đề xuất video / bài báo / phương pháp học theo môn,
 * deadline sắp tới và buổi học bị lỡ. Mỗi gợi ý luôn kèm "Why" (lý do) để người dùng tự đánh giá.
 * Like/Dislike gửi về backend làm dữ liệu đánh giá & cải thiện (R8); Dislike ẩn gợi ý ngay. Bookmark lưu vào ghi chú của notebook.
 * recCardHTML() dùng chung cho widget ở Home và tab "Resources" trong Studio của notebook.
 * [BACKEND] GET /api/recommendations?course=, POST /api/recommendations/:id/feedback {useful}.
 * ===================================================================== */
const REC_ICON = { video: "play", article: "article", method: "method", site: "globe" };
const REC_KIND = { video: "Video", article: "Article", method: "Study method", site: "Website" };
let recCourse = null;                 // bộ lọc môn của widget (null = tất cả)
let recCache = [];
function recCardHTML(r) {
  let host = r.source; try { host = new URL(r.url).hostname.replace(/^www\./, ""); } catch {}
  return `<article class="rec" data-rec="${r.id}">
    <span class="rec-ico" title="${esc(REC_KIND[r.type] || r.type)}">${ico(REC_ICON[r.type] || "link")}</span>
    <div class="rec-body">
      <a class="rec-title" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a>
      <span class="rec-meta muted">${esc(REC_KIND[r.type] || "Link")} · ${esc(host)}${r.minutes ? ` · ${r.minutes} min` : ""}${r.course ? ` ${courseTag(r.course)}` : ""}</span>
      <span class="rec-why">${esc(r.reason)}</span>
    </div>
    <div class="rec-actions">
      <button class="hide-btn" data-rec-fb="1" title="Useful – show more like this" aria-label="Useful">${ico("thumb-up")}</button>
      <button class="hide-btn" data-rec-fb="0" title="Not relevant – hide" aria-label="Not relevant">${ico("thumb-down")}</button>
      ${r.course ? `<button class="hide-btn" data-rec-save title="Save to ${esc(r.course)} notes" aria-label="Save to notes">${ico("bookmark")}</button>` : ""}
    </div></article>`;
}
const loadRecs = safe(async () => {
  recCache = await API.recommendations(null);
  const courses = [...new Set(recCache.map(r => r.course).filter(Boolean))];
  if (recCourse && !courses.includes(recCourse)) recCourse = null;
  $("#recFilter").innerHTML = [null, ...courses].map(c =>
    `<button class="chip ${recCourse === c ? "on" : ""}" data-rec-course="${esc(c || "")}">${esc(c || "All")}</button>`).join("");
  renderRecs();
});
function renderRecs() {
  const list = recCache.filter(r => !recCourse || r.course === recCourse || !r.course).slice(0, 5);
  $("#recList").innerHTML = list.map(recCardHTML).join("") || `<div class="empty-note">No suggestions right now – check back after your next study session.</div>`;
}
$("#recFilter").onclick = (e) => { const b = e.target.closest("[data-rec-course]"); if (b) { recCourse = b.dataset.recCourse || null; loadRecs(); } };
$("#refreshRecs").onclick = () => loadRecs();
// Like / Dislike / Bookmark – bắt sự kiện chung cho mọi thẻ gợi ý (Home + Studio)
document.addEventListener("click", safe(async (e) => {
  const fb = e.target.closest("[data-rec-fb]"), save = e.target.closest("[data-rec-save]");
  if (!fb && !save) return;
  const card = e.target.closest("[data-rec]"), id = +card.dataset.rec;
  const r = recCache.find(x => x.id === id) || (typeof studioRecs !== "undefined" && studioRecs.find(x => x.id === id));
  if (save) {
    await API.addNote({ course: r.course, text: `${r.title}\n${r.url}`, citations: [], chat_id: null });
    pop(save); return toast(`Saved to ${r.course} notes`);
  }
  const useful = fb.dataset.recFb === "1";
  await API.recFeedback(id, useful);
  if (useful) { pop(fb); fb.classList.add("on"); toast("Thanks – we'll suggest more like this"); return; }
  const done = () => { recCache = recCache.filter(x => x.id !== id); card.remove(); };
  reduceMotion() ? done() : card.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(16px)" }], { duration: 180, easing: EASE_OUT }).finished.then(done);
  toast("Hidden – we'll show fewer like this");
}));

/* ---------- Notebooks: lối vào nhanh từng môn ---------- */
function renderNotebookTiles() {
  $("#notebookTiles").innerHTML = state.notebooks.filter(n => n.course && !n.community).map(n => {
    const srcCount = state.sources.filter(s => s.course === n.course).length;
    const next = state.events.filter(e => e.kind === "deadline" && e.status !== "done" && e.course === n.course && e.date >= today())
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    return `<div class="nb-tile">
      <a class="nb-tile-main" href="#/nb/${esc(n.id)}">${notebookDot(n, "big")}
        <span><b>${esc(n.name)}</b><small class="muted">${srcCount} source${srcCount === 1 ? "" : "s"}${next ? ` · next: ${esc(next.title)} (${fmtDate(next.date, { month: "short", day: "numeric" })})` : ""}</small></span></a>
      <div class="nb-tile-links">
        <a href="#/nb/${esc(n.id)}/chat" title="Chat" aria-label="Chat in ${esc(n.name)}">${ico("chat")}</a><a href="#/nb/${esc(n.id)}/recall" title="Active recall" aria-label="${esc(n.name)} active recall">${ico("recall")}</a><a href="#/nb/${esc(n.id)}/flashcards" title="Flashcards" aria-label="${esc(n.name)} flashcards">${ico("cards")}</a>
      </div></div>`;
  }).join("");
}

/* Study rhythm (Weekly Engagement) – cố ý KHÔNG lọc theo môn: luôn so sánh tất cả môn với nhau.
   Một sắc teal đậm dần (style.css --l0..--l3); chấm nhỏ trước tên = sắc độ nhận diện của môn. */
/* Heatmap "Study rhythm": server gửi 28 ngày; panel rộng bao nhiêu thì hiện bấy nhiêu ngày GẦN NHẤT (mỗi ô ~26px),
   tối thiểu 7, nên panel ở cột rộng có thêm lịch sử thay vì kéo giãn ô. Đổi cỡ panel (kéo sang cột khác) -> vẽ lại. */
let heatData = null;
const HEAT_CELL = 29;   // 26px ô + 3px khe
function renderHeatmap(h = heatData) {
  if (!h) return;
  heatData = h;
  const el = $("#heatmap"), names = ["Low", "Medium", "High", "Best"];
  const labelW = el.clientWidth < 360 ? 96 : 112;
  const n = Math.max(7, Math.min(h.columns.length, Math.floor((el.clientWidth - labelW) / HEAT_CELL)));
  const from = h.columns.length - n;
  $("#heatmapSpan").textContent = `last ${n} days`;
  el.style.gridTemplateColumns = `${labelW}px repeat(${n}, minmax(0, 26px))`;
  el.innerHTML = h.rows.map(r => `<span class="lbl" title="${esc(r.label)}"><i class="course-dot" style="--h:${courseHue(r.label)}"></i><span>${esc(r.label)}</span></span>` +
      r.levels.slice(from).map((l, i) => `<div class="cell l${l}" title="${esc(r.label)} · ${esc(h.columns[from + i])}: ${names[l]}"></div>`).join("")).join("") +
    `<span></span>` + h.columns.slice(from).map((c, i) => `<span class="col">${(n - 1 - i) % 2 ? "" : esc(c)}</span>`).join("");   // nhãn ngày cách một, luôn có hôm nay
}
// chỉ vẽ lại khi số ô vừa khung thay đổi (tránh vòng lặp đổi cỡ)
new ResizeObserver(() => { const el = $("#heatmap"); if (heatData && el.clientWidth && el.dataset.w !== String(Math.floor(el.clientWidth / HEAT_CELL))) { el.dataset.w = Math.floor(el.clientWidth / HEAT_CELL); renderHeatmap(); } }).observe($("#heatmap"));

/* This week: số ở độ đậm thường; màu chỉ nói tốt/xấu (mọi chỉ số ở đây: tăng = tốt) */
function renderStats(stats) {
  $("#stats").innerHTML = stats.map(s => {
    const up = s.change >= 0;
    return `<div class="stat"><span class="stat-label">${esc(s.label)}</span>
      <b>${esc(s.value)}</b>
      <span class="change"><span class="${up ? "up" : "down"}">${up ? "+" : "−"}${Math.abs(s.change).toFixed(1)}%</span> vs last week</span></div>`;
  }).join("");
}

function renderProgress(p, streak) {
  const total = p.completed + p.in_progress + p.todo, pct = (n) => (total ? (n / total) * 100 : 0) + "%";
  const [done, doing, todo] = $$("#ring i");
  done.style.width = pct(p.completed); doing.style.width = pct(p.in_progress); todo.style.width = pct(p.todo);
  $("#ring").setAttribute("aria-label", `${p.completed} of ${total} tasks completed`);
  $("#ringText").textContent = `${p.completed} / ${total}`;
  $("#pDone").textContent = p.completed; $("#pDoing").textContent = p.in_progress; $("#pTodo").textContent = p.todo;
  $("#streakNum").textContent = streak.current ? `${streak.current}-day streak` : "";
}

// "Today" = mục tiêu hôm nay + mọi mục lịch hôm nay (gồm cả buổi học từ kế hoạch đã duyệt)
function renderToday(goals) {
  const events = state.events.filter(x => x.date === today()).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  const rows = [
    ...goals.map(g => `<li class="${g.done ? "done" : ""}"><input type="checkbox" data-goal="${g.id}" ${g.done ? "checked" : ""}><span>${esc(g.text)}</span></li>`),
    ...events.map(ev => `<li class="${ev.status === "done" ? "done" : ""}"><input type="checkbox" data-ev="${ev.id}" ${ev.status === "done" ? "checked" : ""}>
        <span>${esc(ev.title)} <small class="muted">${esc(ev.time || "")} · ${esc(ev.course)}</small></span><i class="kind k-${esc(ev.kind)}" title="${esc(ev.kind)}"></i></li>`),
  ];
  $("#todayList").innerHTML = rows.join("") || `<li class="muted">Nothing scheduled for today.</li>`;
}
$("#todayList").addEventListener("change", safe(async (e) => {
  const d = e.target.dataset;
  if (d.goal) await API.setGoal(d.goal, e.target.checked);
  if (d.ev) await API.setEventStatus(d.ev, e.target.checked ? "done" : "todo");
  loadHome();
}));

/* =====================================================================
 * KÉO-THẢ / ẨN / HIỆN WIDGET
 * Dùng Pointer Events (không dùng HTML5 drag&drop) để chạy được trên cả chuột và màn hình cảm ứng.
 * Nhấn nút ⠿ -> widget "nổi" theo con trỏ, ô giữ chỗ (placeholder) di chuyển tới vị trí sẽ thả -> thả tay -> lưu.
 * Bàn phím: focus nút ⠿, ↑/↓ = lên/xuống trong cột, ←/→ = chuyển cột.
 * ===================================================================== */
// Người dùng mới chỉ thấy 4 panel chính; Suggested, This week, Progress ẩn sẵn và bật lại bằng nút "＋ Panel".
// Layout đã lưu của người dùng cũ không bị ảnh hưởng (applySavedLayout dùng layout đã lưu nếu có).
const DEFAULT_LAYOUT = { main: ["upnext", "notebooks", "resources"], side: ["today", "engagement", "stats", "progress"], hidden: ["resources", "stats", "progress"] };
const board = $("#board");
const zoneEl = (name) => $(`.widget-zone[data-zone="${name}"]`, board);
const widgetEl = (id) => $(`.widget[data-widget="${id}"]`, board);
let layoutApplied = false;

function currentLayout() {
  const out = { hidden: $$(".widget[hidden]", board).map(w => w.dataset.widget) };
  $$(".widget-zone", board).forEach(z => (out[z.dataset.zone] = $$(".widget", z).map(w => w.dataset.widget)));
  return out;
}
function applyLayout(layout) {
  const placed = new Set();
  for (const zone of ["main", "side"]) {
    for (const id of layout?.[zone] || []) {
      const w = widgetEl(id);
      if (w && !placed.has(id)) { zoneEl(zone).appendChild(w); placed.add(id); }   // id lạ (widget đã xóa) bị bỏ qua
    }
  }
  // widget mới chưa có trong layout đã lưu -> đặt theo vị trí mặc định
  for (const zone of ["main", "side"]) DEFAULT_LAYOUT[zone].forEach(id => { if (!placed.has(id)) zoneEl(zone).appendChild(widgetEl(id)); });
  $$(".widget", board).forEach(w => (w.hidden = (layout?.hidden || []).includes(w.dataset.widget)));
  renderAddMenu();
}
async function applySavedLayout() {
  if (layoutApplied) return;
  layoutApplied = true;
  try { applyLayout((await API.getLayout()) || DEFAULT_LAYOUT); } catch { applyLayout(DEFAULT_LAYOUT); }
}
const saveLayout = safe(() => API.saveLayout(currentLayout()));
$("#resetLayout").onclick = () => { applyLayout(DEFAULT_LAYOUT); saveLayout(); toast("Layout reset"); };

// ẩn widget (✕) và menu "＋ Widget" để hiện lại
board.addEventListener("click", (e) => {
  const b = e.target.closest("[data-hide-widget]"); if (!b) return;
  const w = b.closest(".widget");
  const hide = () => { w.hidden = true; renderAddMenu(); saveLayout(); };
  reduceMotion() ? hide() : w.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.96)" }], { duration: 180 }).finished.then(hide); toast(`${w.dataset.title} hidden – use “Panel” above the board to bring it back`);
});
function renderAddMenu() {
  const hidden = $$(".widget[hidden]", board);
  $("#addWidgetBtn").disabled = !hidden.length;
  // mỗi panel ẩn: chọn đặt vào cột trái (rộng) hay phải (hẹp) – panel nào cũng tự co giãn theo cột
  $("#addWidgetMenu").innerHTML = hidden.map(w => `<div class="menu-row"><span>${esc(w.dataset.title)}</span>
      <button type="button" data-show-widget="${esc(w.dataset.widget)}" data-zone="main" aria-label="Add ${esc(w.dataset.title)} to the left column">Left</button>
      <button type="button" data-show-widget="${esc(w.dataset.widget)}" data-zone="side" aria-label="Add ${esc(w.dataset.title)} to the right column">Right</button></div>`).join("");
}
$("#addWidgetBtn").onclick = (e) => {
  const m = $("#addWidgetMenu"); m.hidden = !m.hidden; e.currentTarget.setAttribute("aria-expanded", !m.hidden);
};
$("#addWidgetMenu").onclick = (e) => {
  const b = e.target.closest("[data-show-widget]"); if (!b) return;
  const w = widgetEl(b.dataset.showWidget); w.hidden = false;
  zoneEl(b.dataset.zone).appendChild(w);   // thêm vào cuối cột đã chọn
  $("#addWidgetMenu").hidden = true; renderAddMenu(); saveLayout();
  w.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "center" }); stagger(w.parentElement, `[data-widget="${w.dataset.widget}"]`);
};
document.addEventListener("click", (e) => { if (!e.target.closest(".menu-wrap")) $("#addWidgetMenu").hidden = true; });

let drag = null;
board.addEventListener("pointerdown", (e) => {
  const handle = e.target.closest("[data-drag-handle]");
  if (!handle || e.button > 0) return;
  e.preventDefault();
  const el = handle.closest(".widget"), r = el.getBoundingClientRect();
  const ph = document.createElement("div");
  ph.className = "widget-ph"; ph.style.height = r.height + "px";
  el.after(ph);
  Object.assign(el.style, { width: r.width + "px", left: r.left + "px", top: r.top + "px" });
  el.classList.add("dragging");
  drag = { el, ph, dx: e.clientX - r.left, dy: e.clientY - r.top };
  document.body.classList.add("is-dragging");
});
document.addEventListener("pointermove", (e) => {
  if (!drag) return;
  drag.el.style.left = e.clientX - drag.dx + "px";
  drag.el.style.top = e.clientY - drag.dy + "px";
  // widget đang kéo có pointer-events:none nên elementFromPoint thấy được thứ nằm bên dưới
  const zone = document.elementFromPoint(e.clientX, e.clientY)?.closest(".widget-zone");
  if (!zone) return;
  const before = $$(".widget:not(.dragging):not([hidden])", zone).find(w => { const b = w.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
  before ? zone.insertBefore(drag.ph, before) : zone.appendChild(drag.ph);
  autoScroll(e.clientY);
});
const endDrag = () => {
  if (!drag) return;
  const first = drag.el.getBoundingClientRect();     // vị trí lúc thả tay -> FLIP trượt mượt vào chỗ mới
  drag.ph.replaceWith(drag.el);
  drag.el.classList.remove("dragging"); drag.el.removeAttribute("style");
  flip(drag.el, first);
  drag = null; document.body.classList.remove("is-dragging");
  saveLayout();
};
document.addEventListener("pointerup", endDrag);
document.addEventListener("pointercancel", endDrag);
function autoScroll(y) { const edge = 60; if (y < edge) scrollBy(0, -12); else if (y > innerHeight - edge) scrollBy(0, 12); }

board.addEventListener("keydown", (e) => {
  const handle = e.target.closest("[data-drag-handle]"); if (!handle) return;
  const w = handle.closest(".widget"), zone = w.parentElement;
  const moves = {
    ArrowUp:    () => w.previousElementSibling && zone.insertBefore(w, w.previousElementSibling),
    ArrowDown:  () => w.nextElementSibling && zone.insertBefore(w.nextElementSibling, w),
    ArrowLeft:  () => zone.dataset.zone !== "main" && zoneEl("main").appendChild(w),
    ArrowRight: () => zone.dataset.zone !== "side" && zoneEl("side").appendChild(w),
  };
  if (!moves[e.key]) return;
  e.preventDefault(); moves[e.key](); handle.focus(); saveLayout();
});
