/* =====================================================================
 * js/plan.js – PLAN: lịch tuần (giữ như cũ) + "Plan my week" + Deadlines & sync + Included notebooks
 *   Lập kế hoạch có xác nhận – biến `planner.step`:
 *     1 "Ready"       : thẻ "Plan my week" (+ ghi chú tùy chọn) -> bấm Draft (luôn 7 ngày: hôm nay … hôm nay+6)
 *     2 "AI draft"    : đang chờ POST /api/plan/drafts
 *     3 "You approve" : danh sách buổi đề xuất (dưới lịch); bỏ tick / sửa tiêu đề, ngày, giờ, số phút; thanh nét đứt trên lịch
 *     4 "Calendar"    : đã gọi POST /api/plan/drafts/:id/approve -> buổi học hiện trên lịch
 *   Mục nháp có event_id = DỜI một buổi đã có (hiện "Moved from …"); approve sẽ cập nhật chứ không tạo bản sao.
 *   "Included notebooks" (lưu trên thiết bị): notebook nào được hiện trên lịch VÀ được đưa vào bản nháp.
 * [BACKEND] Lịch CHỈ thay đổi ở bước approve. Tạo bản nháp không được ghi vào /api/events.
 * [FRONTEND] checkItem() là kiểm tra tất định phía client (chỉ để cảnh báo); backend vẫn kiểm tra lại khi approve.
 * ===================================================================== */
const planner = { step: 1, note: "", created: [], updated: [] };
const planEnd = () => addDays(today(), 6);
let newEventIds = new Set();

/* ---------- notebook được tính (lưu trên thiết bị; mặc định: tất cả) ---------- */
const EXCLUDED_KEY = "sc.planExcluded";
const excluded = () => { try { return new Set(JSON.parse(lsGet(EXCLUDED_KEY)) || []); } catch { return new Set(); } };
const inPlan = (course) => !excluded().has(course);
function renderIncluded() {
  const ex = excluded();
  $("#planNotebooks").innerHTML = state.courses.map(c => `<label class="check"><input type="checkbox" data-include="${esc(c.name)}" ${ex.has(c.name) ? "" : "checked"}>
      <i class="spine" style="--h:${courseHue(c.name)}" aria-hidden="true"></i><span class="grow">${esc(c.name)}</span></label>`).join("")
    || `<p class="muted small">No notebooks yet. <a href="#/notebooks">Create one</a> to start planning.</p>`;
}
$("#planNotebooks").addEventListener("change", (e) => {
  const name = e.target.dataset.include; if (name === undefined) return;
  const ex = excluded(); e.target.checked ? ex.delete(name) : ex.add(name);
  lsSet(EXCLUDED_KEY, JSON.stringify([...ex]));
  renderCalendar(); renderDeadlines();
});

/* ---------- tải trang ---------- */
async function loadPlan() {
  setTitle("Plan");
  const [evs] = await Promise.all([API.listEvents(), loadSources()]);
  state.events = evs;
  renderIncluded(); renderPlanner(); renderCalendar(); renderDeadlines();
}
loaders.plan = loadPlan;

/* ================= LẬP KẾ HOẠCH CÓ XÁC NHẬN ================= */
function renderPlanner() {
  const card = $("#plannerCard"), review = $("#plannerReview");
  review.innerHTML = "";
  if (planner.step === 1) {
    card.innerHTML = `<button type="button" class="btn primary wide" id="genDraft">${ico("sparkle")}Plan my week</button>
      <p class="muted small" style="margin-top:10px">Drafts study sessions for ${fmtDate(today(), { month: "short", day: "numeric" })} – ${fmtDate(planEnd(), { month: "short", day: "numeric" })} from your included notebooks, deadlines and free time. Nothing changes until you approve.</p>
      ${plannerInputsHTML()}
      <label class="field"><span>Anything special this week? <small class="muted">(optional)</small></span>
        <textarea id="planNote" rows="2" maxlength="300" placeholder="e.g. Exam on Friday, away on Sunday">${esc(planner.note)}</textarea></label>`;
  } else if (planner.step === 2) {
    card.innerHTML = `<p><span class="spinner"></span> Drafting your week…</p>`;
  } else if (planner.step === 3) {
    card.innerHTML = `<p><b>Draft ready.</b> Review it below the calendar, then approve.</p><p class="muted small">${esc(state.draft.summary || "")}</p>`;
    renderReview(review);
  } else {
    const all = [...planner.created, ...planner.updated];
    card.innerHTML = `<div class="notice ok">${ico("check")}<span>Calendar updated: ${[planner.created.length && `${plural(planner.created.length, "new session")}`, planner.updated.length && `${plural(planner.updated.length, "session")} moved`].filter(Boolean).join(" and ") || "no changes"}.</span></div>
      <div class="actions">${all[0] ? `<button type="button" class="btn small" data-goto-date="${esc(all.map(x => x.date).sort()[0])}">Show first</button>` : ""}<button type="button" class="btn small" id="donePlan">Done</button></div>`;
  }
}
/* Đầu vào lấy từ Settings, hiện ra để người dùng thấy bộ xếp lịch dựa trên gì và sửa ở đâu */
function plannerInputsHTML() {
  if (!state.prefs) return "";
  const s = state.prefs.study, days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const free = s.availability.map((d, i) => d.length ? days[i] : null).filter(Boolean);
  return `<div class="planner-inputs">
      <span>${ico("calendar")}Free on <b>${free.length ? free.join(", ") : "no days yet"}</b></span>
      <span>${ico("clock")}<b class="num">${s.session_minutes}-min</b> sessions, up to <b class="num">${Math.floor(s.max_minutes_per_day / 60)} h${s.max_minutes_per_day % 60 ? ` ${s.max_minutes_per_day % 60}` : ""}</b>/day</span>
      <a class="text-link small" href="#/settings/study">Change in Settings</a></div>`;
}
$("#plannerCard").addEventListener("input", (e) => { if (e.target.id === "planNote") planner.note = e.target.value; });
$("#view-plan").addEventListener("click", safe(async (e) => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.id === "genDraft" || t.id === "regenDraft") return generateDraft(t.id === "regenDraft");
  if (t.id === "approveDraft") return approveDraft();
  if (t.id === "discardDraft") { await API.discardPlan(state.draft.id).catch(() => {}); state.draft = null; planner.step = 1; renderPlanner(); renderCalendar(); return toast("Draft discarded"); }
  if (t.id === "donePlan") { planner.step = 1; return renderPlanner(); }
  if (t.dataset.gotoDate) gotoDate(t.dataset.gotoDate);
}));
$("#plannerReview").addEventListener("change", (e) => {
  const row = e.target.closest("[data-item]"); if (!row) return;
  const it = state.draft.items[+row.dataset.item], f = e.target.dataset.f;
  it[f] = f === "include" ? e.target.checked : f === "minutes" ? Math.max(5, +e.target.value || 0) : e.target.value;
  renderReview($("#plannerReview")); renderCalendar();
});

async function generateDraft(isRegen) {
  const courses = state.courses.filter(c => inPlan(c.name));
  if (!courses.length) return toast("Tick at least one notebook under “Included notebooks”");
  if (isRegen && state.draft) await API.discardPlan(state.draft.id).catch(() => {});
  planner.step = 2; renderPlanner();
  try {
    const names = new Set(courses.map(c => c.name));
    const d = await API.draftPlan({ notebook_ids: courses.map(c => c.id), source_ids: state.sources.filter(s => names.has(s.course)).map(s => s.id),
                                    course: courses.length === 1 ? courses[0].name : null, note: planner.note.trim() });
    openDraft(d);
  } catch (err) { planner.step = 1; renderPlanner(); throw err; }
}
function openDraft(d) {
  // chốt chặn phía giao diện: chỉ giữ mục trong kỳ 7 ngày, kể cả khi backend trả thừa
  state.draft = { ...d, items: (d.items || []).filter(it => it.date >= today() && it.date <= planEnd()).map(it => ({ ...it, include: true })) };
  planner.step = 3;
  const first = state.draft.items.map(it => it.date).sort()[0];
  if (first) state.calDate = first;
  renderPlanner(); renderCalendar();
}

// Kiểm tra tất định cho từng dòng: thiếu tiêu đề, ngày quá khứ, ngoài 7 ngày, trùng giờ với lịch hiện có
function checkItem(it) {
  if (!it.title.trim()) return "Title is required";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(it.date)) return "Pick a date";
  if (it.date < today()) return "This date is in the past";
  if (it.date > planEnd()) return "Only the next 7 days can be planned";
  const clash = state.events.find(ev => ev.id !== it.event_id && ev.date === it.date && ev.time === it.time && ev.status !== "done");
  if (clash) return `Same time as “${clash.title}”`;
  return "";
}

function renderReview(box) {
  const d = state.draft, chosen = d.items.filter(it => it.include);
  const isRescheduleOnly = Boolean(d.items.length && d.items.every(it => it.event_id && !it.deadline_id));
  const mins = chosen.reduce((s, it) => s + (+it.minutes || 0), 0);
  const day = (s) => fmtDate(s, { weekday: "short", month: "short", day: "numeric" });
  box.innerHTML = `<div class="card-head"><h2 class="hand">Your draft week</h2></div>
    ${(d.unplaced || []).length ? `<div class="notice warn">${ico("alert")}<div><b>${plural(d.unplaced.length, "task")} didn't fit before the deadline</b>
        <ul>${d.unplaced.map(u => `<li>${esc(u.title)} <span class="muted">– ${esc(u.reason)}</span></li>`).join("")}</ul>
        <a class="text-link" href="#/settings/study">Add free time in Settings</a></div></div>` : ""}
    <div class="draft-list">${d.items.map((it, i) => {
      const warn = it.include ? checkItem(it) : "";
      return `<div class="draft-item ${it.include ? "" : "off"}" data-item="${i}">
        <input type="checkbox" data-f="include" ${it.include ? "checked" : ""} aria-label="Include this session">
        <div class="draft-main">
          <input class="draft-title" data-f="title" value="${esc(it.title)}" maxlength="120" aria-label="Title">
          <div class="draft-fields">
            <input type="date" data-f="date" value="${esc(it.date)}" min="${today()}" max="${planEnd()}" aria-label="Date">
            <input type="time" data-f="time" value="${esc(it.time)}" aria-label="Time">
            <label><input type="number" data-f="minutes" value="${esc(it.minutes)}" min="5" max="480" step="5" aria-label="Minutes"> min</label>
            ${courseTag(it.course)}</div>
          ${it.from_date ? `<small>${ico("moved")}Moved from ${day(it.from_date)} to ${it.date ? day(it.date) : "?"}</small>` : ""}
          ${it.reason ? `<small class="muted">Why: ${esc(it.reason)}</small>` : ""}
          ${warn ? `<small class="warn-text">${ico("alert")}${esc(warn)}</small>` : ""}
        </div></div>`;
    }).join("")}</div>
    <div class="review-actions">
      <button type="button" class="btn ghost small" id="discardDraft">Discard</button>
      ${isRescheduleOnly ? "" : `<button type="button" class="btn small" id="regenDraft">${ico("refresh")}Regenerate</button>`}
      <span class="grow"></span><small class="muted num">${chosen.length} selected · ${Math.round(mins / 6) / 10} h</small>
      <button type="button" class="btn green" id="approveDraft" ${chosen.length ? "" : "disabled"}>${ico("check")}Approve &amp; add</button></div>`;
}

async function approveDraft() {
  const chosen = state.draft.items.filter(it => it.include);
  const bad = chosen.find(it => { const w = checkItem(it); return w && !w.startsWith("Same time"); });   // trùng giờ chỉ cảnh báo
  if (bad) return toast(`Fix “${bad.title || "untitled"}”: ${checkItem(bad)}`);
  const items = chosen.map(({ tmp_id, title, course, course_id, date, time, minutes, reason, event_id, lesson_id, deadline_id }) => ({
    tmp_id, title: title.trim(), course, course_id, date, time, minutes: +minutes, reason, event_id, lesson_id, deadline_id,
  }));
  const btn = $("#approveDraft"); btn.disabled = true; btn.textContent = "Saving…";
  try {
    const r = await API.approvePlan(state.draft.id, items);
    planner.created = r.created || []; planner.updated = r.updated || [];
    newEventIds = new Set([...planner.created, ...planner.updated].map(e => e.id));
    state.draft = null; planner.step = 4;
    state.events = await API.listEvents();
    renderPlanner(); renderCalendar(); renderDeadlines();
    toast(`Calendar updated: ${plural(newEventIds.size, "session")}`); celebrate();
  } catch (err) { btn.disabled = false; btn.textContent = "Approve & add"; throw err; }
}

/* ================= LỊCH (bố cục giữ nguyên bản cũ) =================
   Tuần Thứ Hai → Chủ nhật. KHÔNG BAO GIỜ phải cuộn: khung giờ = (mục sớm nhất − 1h) … (mục muộn nhất + 1h) của cả tuần,
   tối thiểu CAL.MIN_SPAN giờ. Mục chồng giờ nằm cạnh nhau. Khi đang duyệt nháp, buổi nháp là thanh viền đứt. */
const CAL = { HOUR_PX: 34, MIN_BAR_PX: 18, MIN_SPAN: 8, DEFAULT_FROM: 8 };
const toMin = (t) => { const [h, m] = (t || "09:00").split(":").map(Number); return h * 60 + (m || 0); };
const weekStart = (d) => addDays(d, -((new Date(d + "T00:00:00").getDay() + 6) % 7));
const canDelete = (ev) => !ev.draft;
const canEdit = (ev) => !ev.draft;
let editingEventId = null;

function calBars(days, visible) {
  const draft = planner.step === 3 && state.draft
    ? state.draft.items.map((it, di) => ({ ...it, di, kind: "study", draft: true })).filter(it => it.include && days.includes(it.date)) : [];
  return [...visible.filter(x => days.includes(x.date)), ...draft]
    .map(x => ({ ...x, start: toMin(x.time), len: +x.minutes || (x.kind === "deadline" ? 30 : 60) }));
}
// khung giờ của tuần (đơn vị giờ, nguyên): bao mọi thanh + 1h mỗi phía, kẹp 0–24, ít nhất MIN_SPAN giờ
// giờ rảnh của một ngày trong tuần (Settings › Study): [{start, end}] phút; "HH:MM-HH:MM"
const freeWindows = (dateStr) => ((state.prefs?.study?.availability || [])[(new Date(dateStr + "T00:00:00").getDay() + 6) % 7] || [])
  .map(r => String(r).split("-")).filter(p => p.length === 2).map(([a, b]) => ({ start: toMin(a), end: toMin(b) })).filter(w => w.end > w.start);
// khung giờ của tuần: bao giờ rảnh + mọi thanh, thêm 1 giờ mỗi phía
function calRange(bars, days = []) {
  const spans = [...bars.map(b => ({ start: b.start, end: b.start + b.len })), ...days.flatMap(freeWindows)];
  if (!spans.length) return [CAL.DEFAULT_FROM, CAL.DEFAULT_FROM + CAL.MIN_SPAN];
  let from = Math.max(0, Math.floor(Math.min(...spans.map(b => b.start)) / 60) - 1);
  let to = Math.min(24, Math.ceil(Math.max(...spans.map(b => b.end)) / 60) + 1);
  while (to - from < CAL.MIN_SPAN) { if (to < 24) to++; if (to - from < CAL.MIN_SPAN && from > 0) from--; }
  return [from, to];
}
function renderCalendar() {
  const mon = weekStart(state.calDate), days = [0, 1, 2, 3, 4, 5, 6].map(n => addDays(mon, n));
  const visible = state.events.filter(x => inPlan(x.course));
  const bars = calBars(days, visible);
  const [from, to] = calRange(bars, days), span = to - from;
  const hp = CAL.HOUR_PX, px = hp / 60, trackH = span * hp, minLen = CAL.MIN_BAR_PX / px;
  $("#calTitle").textContent = fmtDate(state.calDate, { month: "long", year: "numeric" });
  const hours = [];
  for (let h = from; h <= to; h += span > 12 ? 2 : 1) hours.push(`<b style="top:${(h - from) * hp}px">${String(h).padStart(2, "0")}:00</b>`);
  const sc = $("#calDays");
  sc.style.setProperty("--track-h", trackH + "px"); sc.style.setProperty("--hour-px", hp + "px");
  sc.innerHTML = `<div class="cal-axis" aria-hidden="true"><i class="cal-date"></i><em class="cal-track">${hours.join("")}</em></div>` + days.map(d => {
    const ends = [], placed = [];
    bars.filter(b => b.date === d).sort((a, b) => a.start - b.start).forEach(b => {
      const lane = ends.findIndex(e => e <= b.start), i = lane < 0 ? ends.length : lane;
      ends[i] = b.start + Math.max(b.len, minLen); placed.push({ ...b, lane: i });
    });
    const w = 100 / Math.max(1, ends.length);
    const html = placed.map(b => {
      const h = Math.max(CAL.MIN_BAR_PX, b.len * px), top = Math.min((b.start - from * 60) * px, trackH - h);
      const tip = `${b.draft ? "Draft: " : ""}${b.title} · ${b.course} · ${b.time || ""}${b.minutes ? ` · ${b.minutes} min` : ""}`;
      return `<button type="button" class="cal-bar kind-${esc(b.kind)} ${b.draft ? "draft" : ""} ${b.status === "done" ? "done" : ""}" ${b.draft ? `data-draft="${b.di}"` : `data-bar="${esc(b.id)}"`}
        title="${esc(tip)}" aria-label="${esc(tip)}" style="--h:${courseHue(b.course)};top:${top}px;height:${h}px;left:${b.lane * w}%;width:${w}%">
        <b>${esc(lessonTitle(b.title, b.course))}</b>${h >= 34 ? `<small>${esc(b.time || "")}</small>` : ""}</button>`;
    }).join("");
    return `<div class="cal-day ${d === state.calDate ? "sel" : ""} ${d === today() ? "today" : ""}">
      <button type="button" class="cal-date" data-date="${d}" aria-pressed="${d === state.calDate}"><small>${fmtDate(d, { weekday: "short" })}</small><span>${+d.slice(8)}</span></button>
      <div class="cal-track" data-date="${d}">${freeWindows(d).map(w => `<i class="cal-free" aria-hidden="true" style="top:${Math.max(0, (w.start - from * 60) * px)}px;height:${Math.max(0, (Math.min(w.end, to * 60) - Math.max(w.start, from * 60)) * px)}px"></i>`).join("")}${html}</div></div>`;
  }).join("");
  $("#dayTitle").textContent = fmtDate(state.calDate, { weekday: "long", month: "long", day: "numeric" }) + (state.calDate === today() ? " · today" : "");
  const events = visible.filter(x => x.date === state.calDate).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  $("#eventList").innerHTML = events.map(ev => `
    <div class="event ${ev.status === "done" ? "done" : ""} ${newEventIds.has(ev.id) ? "new" : ""}">
      <input type="checkbox" data-ev="${esc(ev.id)}" data-prev="${esc(ev.status)}" ${ev.status === "done" ? "checked" : ""} aria-label="Mark ${esc(ev.title)} done">
      <div class="body"><b>${esc(ev.title)}</b>${ev.description ? `<p>${esc(ev.description)}</p>` : ""}
        <small>${esc(ev.kind)} · ${esc(ev.course)}${ev.minutes ? ` · ${ev.minutes} min` : ""}</small></div>
      <small class="num">${esc(ev.time || "")}</small>
      ${canEdit(ev) ? `<button type="button" class="icon-btn" data-edit-ev="${esc(ev.id)}" aria-label="Edit ${esc(ev.title)}" title="Edit">${ico("edit")}</button>` : ""}
      ${canDelete(ev) ? `<button type="button" class="icon-btn" data-del="${esc(ev.id)}" aria-label="Delete ${esc(ev.title)}" title="Delete">${ico("trash")}</button>` : ""}</div>`).join("")
    || (planner.step === 3 ? "" : `<p class="muted">Nothing scheduled on this day.</p>`);
}
$("#eventList").addEventListener("click", (e) => {
  const ed = e.target.closest("[data-edit-ev]"); if (ed) return openEventDialog(ed.dataset.editEv);
  const del = e.target.closest("[data-del]"); if (del) deleteEvent(del.dataset.del);
});
$("#eventList").addEventListener("change", safe(async (e) => {
  const prev = e.target.dataset.prev; if (!e.target.dataset.ev) return;
  const r = await API.setEventStatus(e.target.dataset.ev, e.target.checked ? "done" : (prev === "done" ? "todo" : prev));
  if (r?.streak_update?.user_streak?.incremented) { toast(`Day complete! Streak: ${plural(r.streak_update.user_streak.current_streak, "day")}`); celebrate("big"); }
  state.events = await API.listEvents(); renderCalendar(); renderDeadlines();
}));

const deleteEvent = safe(async (id) => {
  const ev = state.events.find(x => String(x.id) === String(id));
  if (!ev || !canDelete(ev)) return;
  if (!(await ask(`Delete “${ev.title}”?`, `On ${fmtDate(ev.date, { weekday: "short", month: "short", day: "numeric" })}. This can't be undone.`))) return;
  await API.deleteEvent(ev.id);
  newEventIds.delete(ev.id);
  state.events = await API.listEvents(); renderCalendar(); renderDeadlines();
  toast(`Deleted “${ev.title}”`);
  if (planner.step === 3 && state.draft) await generateDraft(true);
});

/* Ô chi tiết của một thanh (popover gốc: Esc / bấm ra ngoài là đóng) */
let popFrom = null;
function openCalPop(bar) {
  const it = bar.dataset.draft != null ? { ...state.draft.items[+bar.dataset.draft], kind: "study", draft: true }
                                       : state.events.find(x => String(x.id) === bar.dataset.bar);
  if (!it) return;
  const pop = $("#calPop");
  pop.innerHTML = `<b>${esc(it.title)}</b>
    <small class="muted">${it.draft ? "Draft (not saved) · " : ""}${esc(it.kind)} · ${esc(it.course)}</small>
    <small class="muted num">${fmtDate(it.date, { weekday: "short", month: "short", day: "numeric" })}${it.time ? ` · ${esc(it.time)}` : ""}${it.minutes ? ` · ${it.minutes} min` : ""}</small>
    ${it.description ? `<p class="small">${esc(it.description)}</p>` : ""}
    ${!it.draft ? `<div class="actions" style="margin-top:8px;justify-content:flex-start">
      <button type="button" class="btn small" data-edit-ev="${esc(it.id)}">${ico("edit")}Edit</button>
      <button type="button" class="btn small ghost" data-del="${esc(it.id)}">${ico("trash")}Delete</button>
    </div>` : ""}`;
  popFrom = bar; pop.showPopover();
  const r = bar.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + "px";
  pop.style.top = (r.bottom + h + 8 < innerHeight ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + "px";
  $("button", pop)?.focus();
}
$("#calPop").addEventListener("click", (e) => {
  const ed = e.target.closest("[data-edit-ev]"); if (ed) { $("#calPop").hidePopover(); openEventDialog(ed.dataset.editEv); return; }
  const del = e.target.closest("[data-del]"); if (del) { $("#calPop").hidePopover(); deleteEvent(del.dataset.del); }
});
$("#calPop").addEventListener("toggle", (e) => { if (e.newState === "closed" && popFrom?.isConnected) popFrom.focus(); });

function gotoDate(d) { state.calDate = d; renderCalendar(); $(".calendar").scrollIntoView({ behavior: "smooth", block: "start" }); }
$("#calDays").addEventListener("click", (e) => {
  const bar = e.target.closest(".cal-bar"); if (bar) return openCalPop(bar);
  const b = e.target.closest("[data-date]"); if (b) { state.calDate = b.dataset.date; renderCalendar(); }
});
$("#calPrev").onclick = () => { state.calDate = addDays(state.calDate, -7); renderCalendar(); };
$("#calNext").onclick = () => { state.calDate = addDays(state.calDate, 7); renderCalendar(); };
$("#calToday").onclick = () => { state.calDate = today(); renderCalendar(); };

function openEventDialog(eventId = null) {
  const ev = eventId ? state.events.find(x => String(x.id) === String(eventId)) : null;
  if (!ev && !state.courses.length) return toast("Create a notebook first");
  editingEventId = ev ? ev.id : null;
  const courseNames = state.courses.map(c => c.name);
  if (ev?.course && !courseNames.includes(ev.course)) courseNames.unshift(ev.course);
  if (!courseNames.length) courseNames.push("General");
  $("#aCourse").innerHTML = courseNames.map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join("");
  $("#activityDialogTitle").textContent = ev ? "Edit event" : "Add to calendar";
  $("#aSaveBtn").textContent = ev ? "Save changes" : "Save";
  $("#aKind").value = ev ? (ev.kind || "activity") : "activity";
  $("#aTitle").value = ev ? (ev.title || "") : "";
  $("#aDesc").value = ev ? (ev.description || "") : "";
  $("#aCourse").value = ev ? (ev.course || courseNames[0]) : courseNames[0];
  $("#aMinutes").value = ev ? (ev.minutes || 45) : 45;
  $("#aDate").value = ev ? ev.date : state.calDate;
  $("#aTime").value = ev ? (ev.time || "09:00") : "09:00";
  $("#activityDialog").showModal();
  $("#aTitle").focus();
}
$("#createActivity").onclick = () => openEventDialog(null);
$("#aCancel").onclick = () => { editingEventId = null; $("#activityDialog").close(); };
$("#activityForm").onsubmit = safe(async (e) => {
  const date = $("#aDate").value;
  const kind = $("#aKind").value, label = $("#aKind").selectedOptions[0]?.text.split(" (")[0] || "Item";   // server nhận deadline | test | activity | study
  const minutes = Math.max(5, Math.min(480, Number($("#aMinutes").value) || 45));
  const payload = {
    kind,
    title: $("#aTitle").value.trim(),
    description: $("#aDesc").value.trim(),
    course: $("#aCourse").value,
    date,
    time: $("#aTime").value || "09:00",
    minutes,
  };
  if (!payload.title) return toast("Title is required");
  if (!editingEventId && (kind === "deadline" || kind === "test") && daysFromToday(date) < 0
      && !(await ask(`That date has passed`, `Add a ${label.toLowerCase()} on ${fmtDate(date, { month: "short", day: "numeric" })} anyway?`, "Add anyway"))) return $("#activityDialog").showModal();
  if (editingEventId) {
    await API.updateEvent(editingEventId, payload);
    editingEventId = null;
    toast(`${label} updated`);
  } else {
    await API.addEvent(payload);
    toast(`${label} added`);
  }
  e.target.reset(); state.calDate = date;
  state.events = await API.listEvents(); renderCalendar(); renderDeadlines();
  if (planner.step === 3 && state.draft) await generateDraft(true);
});

/* ================= DEADLINE + ĐỒNG BỘ GOOGLE ================= */
function renderDeadlines() {
  const list = state.events.filter(d => (d.kind === "deadline" || d.kind === "test") && inPlan(d.course) && (d.status !== "done" || daysFromToday(d.date) >= 0))
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  $("#deadlineBox").innerHTML = list.map(d => {
    const k = daysFromToday(d.date), when = d.status === "done" ? "done" : k < 0 ? "overdue" : k === 0 ? "today" : `in ${k}d`;
    return `<div class="dl-row ${d.status === "done" ? "done" : ""}" data-goto-date="${esc(d.date)}" role="button" tabindex="0" title="Show on calendar">
      <span class="dl-date">${fmtDate(d.date, { month: "short", day: "numeric" })}</span><span class="dl-title">${esc(d.title)}</span>
      <span class="dl-when ${k < 0 && d.status !== "done" ? "late" : ""}">${when}</span>
      <span class="dl-actions">
        <button type="button" class="icon-btn" data-edit-ev="${esc(d.id)}" aria-label="Edit ${esc(d.title)}" title="Edit">${ico("edit")}</button>
        <button type="button" class="icon-btn" data-del="${esc(d.id)}" aria-label="Delete ${esc(d.title)}" title="Delete">${ico("trash")}</button>
      </span></div>`;
  }).join("") || `<p class="muted">No deadlines coming up.</p>`;
}
const gotoRow = (e) => {
  const ed = e.target.closest("[data-edit-ev]");
  if (ed) { e.stopPropagation(); if (e.type === "click") openEventDialog(ed.dataset.editEv); return; }
  const del = e.target.closest("[data-del]");
  if (del) { e.stopPropagation(); if (e.type === "click") deleteEvent(del.dataset.del); return; }
  const r = e.target.closest("[data-goto-date]");
  if (r && (e.type === "click" || e.key === "Enter")) gotoDate(r.dataset.gotoDate);
};
$("#deadlineBox").addEventListener("click", gotoRow);
$("#deadlineBox").addEventListener("keydown", gotoRow);
// Đồng bộ: thử sync; chưa kết nối (400) -> mở trang cho phép của Google ở tab mới
$("#googleSync").onclick = safe(async (e) => {
  const btn = e.currentTarget; btn.disabled = true;
  try {
    const r = await API.googleSync();
    const n = Array.isArray(r.synced) ? r.synced.length : Number(r.synced ?? r.count ?? 0);   // server trả mảng các buổi đã đồng bộ
    toast(`Synced ${plural(n, "session")} to Google Calendar`);
  }
  catch (err) {
    if (err.status !== 400) throw err;
    const { auth_url } = await API.googleAuthUrl();
    window.open(auth_url, "_blank", "noopener");
    toast("Allow access in the new tab, then press Sync again");
  } finally { btn.disabled = false; }
});
