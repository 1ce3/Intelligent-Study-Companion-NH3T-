/* =====================================================================
 * js/plan.js – trang 3: PLAN
 *   (a) Tạo kế hoạch có xác nhận:  SOURCES -> AI -> BẢN NHÁP -> NGƯỜI DÙNG DUYỆT -> CẬP NHẬT LỊCH
 *   (b) Lịch tuần + tạo hoạt động     (c) Danh sách deadline
 *
 * Các bước của (a) – biến `planner.step`:
 *   1 "Sources"     : chọn nguồn + ghi ràng buộc + số ngày -> bấm "Generate draft"
 *   2 "AI draft"    : đang chờ POST /api/plan/drafts
 *   3 "You approve" : bảng các buổi học đề xuất; người dùng bỏ tick / sửa tiêu đề, ngày, giờ, số phút
 *   4 "Calendar"    : đã gọi POST /api/plan/drafts/:id/approve -> các buổi học xuất hiện trên lịch
 * Bản nháp còn có thể đến từ: chat (route "planner" trả plan_draft), nút "Plan this course" trong notebook,
 * hoặc nút "Reschedule" ở widget Up next (Home) -> openDraft() nhảy thẳng tới bước 3.
 * Mục nháp có event_id = DỜI một buổi học đã có (hiện "Moved from …"); approve sẽ cập nhật chứ không tạo bản sao.
 * Bộ lọc môn ở góc lịch (state.planCourse) là bộ lọc CỤC BỘ của trang này: lọc lịch, deadline và nguồn khi tạo nháp.
 *
 * [BACKEND] Nguyên tắc quan trọng: lịch CHỈ thay đổi ở bước approve. Tạo bản nháp không được ghi vào /api/events.
 * [FRONTEND] Kiểm tra trùng giờ / ngày quá khứ ở checkItem() là kiểm tra tất định phía client (chỉ để cảnh báo);
 *            backend vẫn nên kiểm tra lại khi approve.
 * ===================================================================== */

const planner = { step: 1, note: "", horizon: 7, created: [], updated: [] };
const inPlan = (course) => !state.planCourse || course === state.planCourse;
let newEventIds = new Set();      // id các buổi học vừa được thêm -> tô sáng trên lịch

/* ---------- tải trang ---------- */
async function loadPlan() {
  setTitle("Plan");
  const [evs, rewards] = await Promise.all([API.listEvents(), API.rewards(), loadSources()]);
  state.events = evs; state.rewards = rewards;   // rewards: để biết việc nào còn nút "Claim reward"
  if (!planner.horizonTouched && state.prefs) planner.horizon = state.prefs.study.horizon_days;   // mặc định từ Profile
  // vào Plan: tick lại mọi nguồn trong phạm vi lọc (không mang lựa chọn từ notebook trước sang)
  if (planner.step === 1) { selectAllVisible(); renderSourcePickers(); }
  renderPlanFilter();
  renderPlanner();
  renderCalendar();
  renderDeadlines();
}
loaders.plan = loadPlan;

/* ---------- bộ lọc môn cục bộ ---------- */
function renderPlanFilter() {
  $("#planFilter").innerHTML = [{ name: null, label: "All" }, ...state.courses.map(c => ({ name: c.name, label: c.name }))]
    .map(c => `<button class="chip ${state.planCourse === c.name ? "on" : ""}" data-plan-course="${esc(c.name || "")}">${esc(c.label)}</button>`).join("");
}
$("#planFilter").onclick = (e) => {
  const b = e.target.closest("[data-plan-course]"); if (!b) return;
  state.planCourse = b.dataset.planCourse || null;
  selectAllVisible(); renderPlanFilter(); renderCalendar(); renderDeadlines();
  if (planner.step === 1) renderPlanner();
};

/* ================= (a) TẠO KẾ HOẠCH CÓ XÁC NHẬN ================= */
function renderPlanner() {
  $$("#stepper li").forEach(li => {
    const n = +li.dataset.step;
    li.classList.toggle("on", n === planner.step);
    li.classList.toggle("done", n < planner.step);
  });
  const body = $("#plannerBody");
  if (planner.step === 1) {
    body.innerHTML = `
      <p class="muted">${state.planCourse ? `Planning for <b>${esc(state.planCourse)}</b> only (change with the course filter on the calendar). ` : ""}The planner reads your selected sources, upcoming deadlines and your free time, then proposes study sessions.
        <b>Nothing is added to your calendar until you approve.</b></p>
      ${plannerInputsHTML()}
      <div class="src-pick"></div>
      <label class="field"><span>Anything else this week? <small class="muted">(optional)</small></span>
        <textarea id="planNote" rows="2" maxlength="300" placeholder="e.g. Exam on Friday, I'm away on Sunday">${esc(planner.note)}</textarea></label>
      <div class="planner-actions">
        <label class="field inline"><span>Plan for</span>
          <select id="planHorizon">${[7, 14].map(n => `<option value="${n}" ${planner.horizon === n ? "selected" : ""}>next ${n} days</option>`).join("")}</select></label>
        <button class="send" id="genDraft">Generate draft</button>
      </div>`;
    renderSourcePickers();
  } else if (planner.step === 2) {
    body.innerHTML = `<div class="empty-note"><span class="spinner"></span> The AI is drafting your plan…</div>`;
  } else if (planner.step === 3) {
    renderReview(body);
  } else {
    const all = [...planner.created, ...planner.updated].sort((a, b) => a.date.localeCompare(b.date)), first = all[0];
    const parts = [planner.created.length && `added <b>${planner.created.length}</b> new session${planner.created.length === 1 ? "" : "s"}`,
                   planner.updated.length && `moved <b>${planner.updated.length}</b> session${planner.updated.length === 1 ? "" : "s"}`].filter(Boolean);
    body.innerHTML = `<div class="success">
        ${ico("check")}<span class="grow">Calendar updated: ${parts.join(" and ") || "no changes"}.</span>
        ${first ? `<button class="pill-btn" data-goto-date="${esc(first.date)}">Show first one</button>` : ""}</div>
      <button class="pill-btn" id="newPlan">${ico("plus")}Create another plan</button>`;
  }
}

/* Các đầu vào lấy từ Profile, hiện ra để người dùng thấy bộ xếp lịch dựa trên gì (minh bạch) và sửa ở đâu */
function plannerInputsHTML() {
  if (!state.prefs) return "";
  const s = state.prefs.study, days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const free = s.availability.map((d, i) => d.length ? days[i] : null).filter(Boolean);
  const weak = Object.entries(state.prefs.confidence).filter(([c, v]) => v <= 2 && state.courses.some(x => x.name === c)).map(([c]) => c);
  return `<div class="planner-inputs">
      <span>${ico("calendar")}Free on <b>${free.length ? free.join(", ") : "no days – add free time"}</b></span>
      <span>${ico("clock")}<b class="num">${s.session_minutes}-min</b> sessions, up to <b class="num">${s.max_minutes_per_day / 60} h</b> a day</span>
      <span>${ico("method")}${weak.length ? `Extra time for <b>${weak.map(esc).join(", ")}</b>` : "No course marked as weak"}</span>
      <a class="text-link" href="#/profile/study">Edit in Profile</a>
    </div>`;
}

$("#plannerBody").addEventListener("input", (e) => {
  if (e.target.id === "planNote") planner.note = e.target.value;
});
$("#plannerBody").addEventListener("change", (e) => {
  if (e.target.id === "planHorizon") { planner.horizon = +e.target.value; planner.horizonTouched = true; }
  const row = e.target.closest("[data-item]");
  if (row) {   // người dùng sửa một dòng trong bản nháp -> ghi lại vào state.draft
    const it = state.draft.items[+row.dataset.item], f = e.target.dataset.f;
    it[f] = f === "include" ? e.target.checked : f === "minutes" ? Math.max(5, +e.target.value || 0) : e.target.value;
    renderReview($("#plannerBody"));
  }
});
$("#plannerBody").addEventListener("click", safe(async (e) => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.id === "genDraft" || t.id === "regenDraft") return generateDraft(t.id === "regenDraft");
  if (t.id === "approveDraft") return approveDraft();
  if (t.id === "discardDraft") { await API.discardPlan(state.draft.id).catch(() => {}); state.draft = null; planner.step = 1; renderPlanner(); toast("Draft discarded"); }
  if (t.id === "newPlan") { planner.step = 1; renderPlanner(); }
  if (t.dataset.gotoDate) gotoDate(t.dataset.gotoDate);
}));

async function generateDraft(isRegen) {
  const ids = selectedIds();
  if (!ids.length) return toast("Select at least one source first");
  if (isRegen && state.draft) await API.discardPlan(state.draft.id).catch(() => {});
  planner.step = 2; renderPlanner();
  try {
    const d = await API.draftPlan({ source_ids: ids, course: state.planCourse, note: planner.note.trim(), horizon_days: planner.horizon });
    openDraft(d, false);
  } catch (err) { planner.step = 1; renderPlanner(); throw err; }
}

/* Mở một bản nháp (từ nút Generate hoặc từ chat) ở bước duyệt */
function openDraft(d, goToPlan = true) {
  state.draft = { ...d, items: d.items.map(it => ({ ...it, include: true })) };
  planner.step = 3;
  if (goToPlan && current.view !== "plan") navigate("#/plan"); else renderPlanner();
}

// Kiểm tra tất định cho từng dòng: thiếu tiêu đề, ngày quá khứ, trùng giờ với lịch hiện có
function checkItem(it) {
  if (!it.title.trim()) return "Title is required";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(it.date)) return "Pick a date";
  if (it.date < today()) return "This date is in the past";
  const clash = state.events.find(ev => ev.id !== it.event_id && ev.date === it.date && ev.time === it.time && ev.status !== "done");
  if (clash) return `Same time as “${clash.title}”`;
  return "";
}

function renderReview(body) {
  const d = state.draft, chosen = d.items.filter(it => it.include);
  const isMove = d.items.some(it => it.event_id);   // bản nháp "xếp lại buổi bị lỡ": không có Regenerate (sẽ mất ngữ cảnh)
  const mins = chosen.reduce((s, it) => s + (+it.minutes || 0), 0);
  body.innerHTML = `
    <div class="draft-summary"><b>Draft ready.</b> ${esc(d.summary)}<br>
      <small class="muted">Untick anything you don't want, adjust times, then approve.</small></div>
    ${(d.unplaced || []).length ? `<div class="warning unplaced">${ico("alert")}<div><b>${d.unplaced.length} task${d.unplaced.length > 1 ? "s" : ""} did not fit before ${d.unplaced.length > 1 ? "their" : "its"} deadline</b>
        <ul>${d.unplaced.map(u => `<li>${esc(u.title)} <span class="muted">– ${esc(u.reason)}</span></li>`).join("")}</ul>
        <a class="text-link" href="#/profile/study">Add free time in Profile</a></div></div>` : ""}
    <div class="draft-list">${d.items.map((it, i) => {
      const warn = it.include ? checkItem(it) : "";
      return `<div class="draft-item ${it.include ? "" : "off"}" data-item="${i}">
        <input type="checkbox" data-f="include" ${it.include ? "checked" : ""} aria-label="Include this session">
        <div class="draft-main">
          <input class="draft-title" data-f="title" value="${esc(it.title)}" maxlength="120" aria-label="Title">
          <div class="draft-fields">
            <input type="date" data-f="date" value="${esc(it.date)}" aria-label="Date">
            <input type="time" data-f="time" value="${esc(it.time)}" aria-label="Time">
            <label><input type="number" data-f="minutes" value="${esc(it.minutes)}" min="5" max="480" step="5" aria-label="Minutes"> min</label>
            ${courseTag(it.course)}
          </div>
          ${it.from_date ? `<small class="moved">${ico("moved")}Moved from ${fmtDate(it.from_date, { weekday: "short", month: "short", day: "numeric" })} to ${it.date ? fmtDate(it.date, { weekday: "short", month: "short", day: "numeric" }) : "?"}</small>` : ""}
          ${it.reason ? `<small class="muted">Why: ${esc(it.reason)}</small>` : ""}
          ${warn ? `<small class="warn-text">${ico("alert")}${esc(warn)}</small>` : ""}
        </div></div>`;
    }).join("")}</div>
    <div class="planner-actions">
      <button class="pill-btn" id="discardDraft">Discard</button>
      ${isMove ? "" : `<button class="pill-btn" id="regenDraft">${ico("refresh")}Regenerate</button>`}
      <span class="grow"></span>
      <small class="muted num">${chosen.length} selected · ${Math.round(mins / 6) / 10} h</small>
      <button class="send" id="approveDraft" ${chosen.length ? "" : "disabled"}>${ico("check")}Approve &amp; ${isMove ? "update" : "add to"} calendar</button>
    </div>`;
}

async function approveDraft() {
  const chosen = state.draft.items.filter(it => it.include);
  const bad = chosen.find(it => { const w = checkItem(it); return w && !w.startsWith("Same time"); });   // trùng giờ chỉ cảnh báo, không chặn
  if (bad) return toast(`Fix “${bad.title || "untitled"}”: ${checkItem(bad)}`);
  const items = chosen.map(({ tmp_id, title, course, date, time, minutes, reason, event_id }) => ({ tmp_id, title: title.trim(), course, date, time, minutes: +minutes, reason, event_id }));
  const btn = $("#approveDraft"); btn.disabled = true; btn.textContent = "Saving…";
  try {
    const r = await API.approvePlan(state.draft.id, items);
    planner.created = r.created || []; planner.updated = r.updated || [];
    const all = [...planner.created, ...planner.updated].sort((a, b) => a.date.localeCompare(b.date));
    newEventIds = new Set(all.map(e => e.id));
    state.draft = null; planner.step = 4;
    state.events = await API.listEvents();
    if (all[0]) state.calDate = all[0].date;
    renderPlanner(); renderCalendar(); renderDeadlines();
    toast(`Calendar updated: ${all.length} session${all.length === 1 ? "" : "s"}`);
  } catch (err) { btn.disabled = false; btn.textContent = "Approve & add to calendar"; throw err; }
}

/* ================= (b) LỊCH ================= */
// Dải 7 ngày, ngày đang chọn ở giữa. Chấm màu dưới số ngày = loại mục có trong ngày đó.
function renderCalendar() {
  const days = [-3, -2, -1, 0, 1, 2, 3].map(n => addDays(state.calDate, n));
  const visible = state.events.filter(x => inPlan(x.course));
  $("#calTitle").textContent = fmtDate(state.calDate, { month: "long", year: "numeric" });
  $("#calDays").innerHTML = days.map(d => {
    const kinds = [...new Set(visible.filter(x => x.date === d).map(x => x.kind))];
    return `<button class="cal-day ${d === state.calDate ? "sel" : ""} ${d === today() ? "today" : ""}" data-date="${d}">
      <small>${fmtDate(d, { weekday: "short" })}</small><span>${+d.slice(8)}</span>
      <em class="dots">${kinds.map(k => `<i class="k-${esc(k)}"></i>`).join("")}</em></button>`;
  }).join("");
  const events = visible.filter(x => x.date === state.calDate).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  $("#eventList").innerHTML = events.map(ev => `
    <div class="event kind-${esc(ev.kind)} ${ev.status === "done" ? "done" : ""} ${newEventIds.has(ev.id) ? "new" : ""}">
      <input type="checkbox" data-ev="${ev.id}" data-prev="${esc(ev.status)}" ${ev.status === "done" ? "checked" : ""} aria-label="Mark done">
      <div class="body"><b>${esc(ev.title)}</b>${ev.description ? `<p>${esc(ev.description)}</p>` : ""}
        <small><i class="kmark k-${esc(ev.kind)}"></i><span class="kind-label">${esc(ev.kind)}</span> · ${esc(ev.course)}${ev.minutes ? ` · ${ev.minutes} min` : ""}</small>
        ${canClaim(ev) ? `<button type="button" class="pill-btn claim-btn" data-claim="${ev.id}">${ico("gift")}Claim reward</button>` : ""}</div>
      <small>${esc(ev.time || "")}</small></div>`).join("") || `<div class="empty-note">Nothing scheduled on this day.</div>`;
}
// nút "Claim reward": việc đã xong, đúng loại, chưa nhận thưởng (để người dùng nhận sau nếu lỡ đóng hộp thoại)
const canClaim = (ev) => rewardEligible(ev) && state.rewards && !state.rewards.claimed_event_ids.includes(ev.id);
$("#eventList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-claim]");
  if (b) offerReward(state.events.find(x => x.id === +b.dataset.claim));
});
function gotoDate(d) { state.calDate = d; renderCalendar(); $(".calendar").scrollIntoView({ behavior: "smooth", block: "start" }); }
$("#calDays").addEventListener("click", (e) => { const b = e.target.closest("[data-date]"); if (b) { state.calDate = b.dataset.date; renderCalendar(); } });
$("#calPrev").onclick = () => { state.calDate = addDays(state.calDate, -7); renderCalendar(); };
$("#calNext").onclick = () => { state.calDate = addDays(state.calDate, 7); renderCalendar(); };
$("#eventList").addEventListener("change", safe(async (e) => {
  const prev = e.target.dataset.prev;   // bỏ tick thì trả về trạng thái cũ (in_progress vẫn là in_progress)
  await API.setEventStatus(e.target.dataset.ev, e.target.checked ? "done" : (prev === "done" ? "todo" : prev));
  state.events = await API.listEvents(); renderCalendar(); renderDeadlines();
  if (e.target.checked) offerReward(state.events.find(x => x.id === +e.target.dataset.ev));   // mời làm quiz nhận thưởng
}));

$("#createActivity").onclick = () => {
  $("#aCourse").innerHTML = state.courses.map(c => `<option ${c.name === state.planCourse ? "selected" : ""}>${esc(c.name)}</option>`).join("");
  $("#aDate").value = state.calDate; $("#activityDialog").showModal();
};
$("#aCancel").onclick = () => $("#activityDialog").close();
$("#activityForm").onsubmit = safe(async (e) => {
  const date = $("#aDate").value;
  await API.addEvent({ kind: "activity", title: $("#aTitle").value.trim(), description: $("#aDesc").value.trim(), course: $("#aCourse").value, date, time: $("#aTime").value });
  e.target.reset(); state.calDate = date; toast("Activity added");
  state.events = await API.listEvents(); renderCalendar();
});

/* ================= (c) DEADLINE ================= */
function renderDeadlines() {
  const list = state.events.filter(d => d.kind === "deadline" && inPlan(d.course)).sort((a, b) => a.date.localeCompare(b.date));
  $("#deadlineBox").innerHTML = list.map(d => {
    const days = daysFromToday(d.date);
    const when = d.status === "done" ? "done" : days < 0 ? "overdue" : days === 0 ? "today" : `in ${days}d`;
    return `<div class="dl-row ${d.status === "done" ? "done" : ""}" data-goto-date="${esc(d.date)}" title="Show on calendar">
      <span class="dl-date">${fmtDate(d.date, { month: "short", day: "numeric" })}</span><span class="dl-title">${esc(d.title)}</span>
      <small class="muted">${esc(d.course)}</small><span class="dl-when ${days < 0 && d.status !== "done" ? "late" : ""}">${when}</span></div>`;
  }).join("") || `<div class="empty-note">No deadlines</div>`;
}
$("#deadlineBox").addEventListener("click", (e) => { const r = e.target.closest("[data-goto-date]"); if (r) gotoDate(r.dataset.gotoDate); });
