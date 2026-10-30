/* =====================================================================
 * js/plan.js – trang 3: PLAN
 *   (a) Tạo kế hoạch có xác nhận:  SOURCES -> AI -> BẢN NHÁP -> NGƯỜI DÙNG DUYỆT -> CẬP NHẬT LỊCH
 *   (b) Lịch tuần + tạo hoạt động     (c) Danh sách deadline
 *
 * Các bước của (a) – biến `planner.step`:
 *   1 "Sources"     : chọn nguồn + ghi ràng buộc -> bấm "Generate draft" (luôn lập cho 7 ngày: hôm nay … hôm nay+6)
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

const planner = { step: 1, note: "", created: [], updated: [] };
const planEnd = () => addDays(today(), 6);   // ngày cuối của kỳ kế hoạch 7 ngày
const inPlan = (course) => !state.planCourse || course === state.planCourse;
let newEventIds = new Set();      // id các buổi học vừa được thêm -> tô sáng trên lịch

/* ---------- tải trang ---------- */
async function loadPlan() {
  setTitle("Plan");
  const [evs, rewards] = await Promise.all([API.listEvents(), API.rewards(), loadSources()]);
  state.events = evs; state.rewards = rewards;   // rewards: để biết việc nào còn nút "Claim reward"
  calWeek = null;   // mở trang là cuộn lịch lại tới ~07:00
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
        <small class="muted">Plans the next 7 days: today to ${fmtDate(planEnd(), { weekday: "short", month: "short", day: "numeric" })}</small>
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
  const row = e.target.closest("[data-item]");
  if (row) {   // người dùng sửa một dòng trong bản nháp -> ghi lại vào state.draft
    const it = state.draft.items[+row.dataset.item], f = e.target.dataset.f;
    it[f] = f === "include" ? e.target.checked : f === "minutes" ? Math.max(5, +e.target.value || 0) : e.target.value;
    renderReview($("#plannerBody"));
    renderCalendar();   // thanh nháp trên lịch đi theo chỉnh sửa
  }
});
$("#plannerBody").addEventListener("click", safe(async (e) => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.id === "genDraft" || t.id === "regenDraft") return generateDraft(t.id === "regenDraft");
  if (t.id === "approveDraft") return approveDraft();
  if (t.id === "discardDraft") { await API.discardPlan(state.draft.id).catch(() => {}); state.draft = null; planner.step = 1; renderPlanner(); renderCalendar(); toast("Draft discarded"); }
  if (t.id === "newPlan") { planner.step = 1; renderPlanner(); }
  if (t.dataset.gotoDate) gotoDate(t.dataset.gotoDate);
}));

async function generateDraft(isRegen) {
  const ids = selectedIds();
  if (!ids.length) return toast("Select at least one source first");
  if (isRegen && state.draft) await API.discardPlan(state.draft.id).catch(() => {});
  planner.step = 2; renderPlanner();
  try {
    const d = await API.draftPlan({ source_ids: ids, course: state.planCourse, note: planner.note.trim() });
    openDraft(d, false);
  } catch (err) { planner.step = 1; renderPlanner(); throw err; }
}

/* Mở một bản nháp (từ nút Generate hoặc từ chat) ở bước duyệt */
function openDraft(d, goToPlan = true) {
  // chốt chặn phía giao diện: chỉ giữ mục trong kỳ 7 ngày (hôm nay … hôm nay+6), kể cả khi backend trả thừa
  state.draft = { ...d, items: d.items.filter(it => it.date >= today() && it.date <= planEnd()).map(it => ({ ...it, include: true })) };
  planner.step = 3;
  const first = state.draft.items.map(it => it.date).sort()[0];
  if (first) state.calDate = first;   // lịch nhảy tới tuần có bản nháp
  if (goToPlan && current.view !== "plan") navigate("#/plan"); else { renderPlanner(); renderCalendar(); }
}

// Kiểm tra tất định cho từng dòng: thiếu tiêu đề, ngày quá khứ, trùng giờ với lịch hiện có
function checkItem(it) {
  if (!it.title.trim()) return "Title is required";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(it.date)) return "Pick a date";
  if (it.date < today()) return "This date is in the past";
  if (it.date > planEnd()) return "Only the next 7 days can be planned";
  const clash = state.events.find(ev => ev.id !== it.event_id && ev.date === it.date && ev.time === it.time && ev.status !== "done");
  if (clash) return `Same time as “${clash.title}”`;
  return "";
}

function renderReview(body) {
  const d = state.draft, chosen = d.items.filter(it => it.include);
  const isMove = d.items.some(it => it.event_id);   // bản nháp "xếp lại buổi bị lỡ": không có Regenerate (sẽ mất ngữ cảnh)
  const mins = chosen.reduce((s, it) => s + (+it.minutes || 0), 0);
  const firstDay = chosen.map(it => it.date).sort()[0];
  const crosses = chosen.some(it => weekStart(it.date) !== weekStart(firstDay));   // kỳ 7 ngày vắt sang tuần sau
  body.innerHTML = `
    <div class="draft-summary"><b>Draft ready.</b> ${esc(d.summary)}<br>
      <small class="muted">The dashed bars on the calendar show where each session would go. Untick anything you don't want, adjust times, then approve.</small>
      ${crosses ? `<br><small class="muted">Draft continues next week – use › to see the rest.</small>` : ""}
      ${chosen[0] ? `<br><button class="pill-btn draft-goto" data-goto-date="${esc(chosen.map(it => it.date).sort()[0])}">${ico("calendar")}Show on calendar</button>` : ""}</div>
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
            <input type="date" data-f="date" value="${esc(it.date)}" min="${today()}" max="${planEnd()}" aria-label="Date">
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
// Tuần luôn từ Thứ Hai tới Chủ nhật (tuần chứa state.calDate). Mỗi ngày là một cột thời gian kiểu Google Calendar,
// khung cố định 00:00–24:00, cuộn dọc bên trong lịch: mỗi mục là một thanh màu theo môn, đặt theo giờ bắt đầu, cao theo số phút.
// Khi đang duyệt bản nháp (bước 3), các buổi được tick trong bản nháp hiện thành thanh viền đứt (chưa lưu).
// Mỗi ngày tối đa CAL.LANES thanh chồng giờ nằm cạnh nhau; còn lại gom vào "+N more" (bấm ngày để xem danh sách).
// Thanh là nút: bấm / Enter mở ô chi tiết (#calPop); buổi học và hoạt động có nút Delete ở đó và ở danh sách bên dưới.
const CAL = { HOUR_PX: 28, BIG_HOUR_PX: 44, MIN_BAR_PX: 16, LANES: 2, SCROLL_TO: 7 };
const toMin = (t) => { const [h, m] = (t || "09:00").split(":").map(Number); return h * 60 + (m || 0); };
const weekStart = (d) => addDays(d, -((new Date(d + "T00:00:00").getDay() + 6) % 7));   // Thứ Hai của tuần chứa d
const calExpanded = () => $("#calDialog").open;
const hourPx = () => calExpanded() ? CAL.BIG_HOUR_PX : CAL.HOUR_PX;
// người dùng chỉ tự xóa được mục của mình; deadline đến từ môn học, bản nháp bỏ bằng ô tick
const canDelete = (ev) => !ev.draft && ["study", "activity"].includes(ev.kind);
let calWeek = null;   // Thứ Hai của tuần đang hiện; đổi tuần -> cuộn tới ~07:00

function calBars(days, visible) {
  const draft = planner.step === 3 && state.draft
    ? state.draft.items.map((it, di) => ({ ...it, di, kind: "study", draft: true })).filter(it => it.include && days.includes(it.date)) : [];
  return [...visible.filter(x => days.includes(x.date)), ...draft]
    .map(x => ({ ...x, start: toMin(x.time), len: +x.minutes || (x.kind === "deadline" ? 30 : 60) }));
}
function renderCalendar() {
  const mon = weekStart(state.calDate), days = [0, 1, 2, 3, 4, 5, 6].map(n => addDays(mon, n));
  const visible = state.events.filter(x => inPlan(x.course));
  const bars = calBars(days, visible);
  const hp = hourPx(), px = hp / 60, trackH = 24 * hp, minLen = CAL.MIN_BAR_PX / px;
  $("#calTitle").textContent = fmtDate(state.calDate, { month: "long", year: "numeric" });
  const hours = [];
  for (let h = 0; h <= 24; h += 2) hours.push(`<b style="top:${h * hp}px">${String(h).padStart(2, "0")}:00</b>`);
  const sc = $("#calDays");
  sc.style.setProperty("--track-h", trackH + "px"); sc.style.setProperty("--hour-px", hp + "px");
  sc.innerHTML = `<div class="cal-axis" aria-hidden="true"><i class="cal-date"></i><em class="cal-track">${hours.join("")}</em></div>` + days.map(d => {
    // xếp làn: thanh bắt đầu trước khi thanh trước kết thúc (tính cả chiều cao tối thiểu) -> sang làn kế bên
    const ends = [], placed = [];
    let more = 0;
    bars.filter(b => b.date === d).sort((a, b) => a.start - b.start).forEach(b => {
      const end = b.start + Math.max(b.len, minLen);
      const lane = ends.findIndex(e => e <= b.start);
      const i = lane < 0 ? ends.length : lane;
      if (i >= CAL.LANES) { more++; return; }
      ends[i] = end; placed.push({ ...b, lane: i });
    });
    const w = 100 / Math.max(1, ends.length);
    const html = placed.map(b => {
      const top = Math.max(0, b.start * px), h = Math.min(trackH - top, Math.max(CAL.MIN_BAR_PX, b.len * px));
      const tip = `${b.draft ? "Draft: " : ""}${b.title} · ${b.course} · ${b.time || ""}${b.minutes ? ` · ${b.minutes} min` : ""}`;
      return `<button type="button" class="cal-bar kind-${esc(b.kind)} ${b.draft ? "draft" : ""} ${b.status === "done" ? "done" : ""}" ${b.draft ? `data-draft="${b.di}"` : `data-bar="${b.id}"`}
        title="${esc(tip)}" aria-label="${esc(tip)}" style="--h:${courseHue(b.course)};top:${top}px;height:${h}px;left:${b.lane * w}%;width:${w}%"><b>${esc(b.course)}</b></button>`;
    }).join("");
    return `<div class="cal-day ${d === state.calDate ? "sel" : ""} ${d === today() ? "today" : ""}">
      <button type="button" class="cal-date" data-date="${d}" aria-pressed="${d === state.calDate}"><small>${fmtDate(d, { weekday: "short" })}</small><span>${+d.slice(8)}</span>
        <i class="cal-more">${more ? `+${more} more` : ""}</i></button>
      <div class="cal-track" data-date="${d}">${html}</div></div>`;   // "+N more" nằm ở tiêu đề ngày: đáy cột (24:00) thường bị cuộn khuất
  }).join("");
  if (mon !== calWeek) {   // tuần mới: cuộn tới 07:00, hoặc mục sớm nhất nếu sớm hơn
    calWeek = mon;
    sc.scrollTop = Math.max(0, Math.min(CAL.SCROLL_TO * 60, ...bars.map(b => b.start)) * px - 4);
  }
  const events = visible.filter(x => x.date === state.calDate).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  $("#eventList").innerHTML = events.map(ev => `
    <div class="event kind-${esc(ev.kind)} ${ev.status === "done" ? "done" : ""} ${newEventIds.has(ev.id) ? "new" : ""}">
      <input type="checkbox" data-ev="${ev.id}" data-prev="${esc(ev.status)}" ${ev.status === "done" ? "checked" : ""} aria-label="Mark done">
      <div class="body"><b>${esc(ev.title)}</b>${ev.description ? `<p>${esc(ev.description)}</p>` : ""}
        <small><i class="kmark k-${esc(ev.kind)}"></i><span class="kind-label">${esc(ev.kind)}</span> · ${esc(ev.course)}${ev.minutes ? ` · ${ev.minutes} min` : ""}</small>
        ${canClaim(ev) ? `<button type="button" class="pill-btn claim-btn" data-claim="${ev.id}">${ico("gift")}Claim reward</button>` : ""}</div>
      <small>${esc(ev.time || "")}</small>
      ${canDelete(ev) ? `<button type="button" class="icon-btn ev-del" data-del="${ev.id}" title="Delete" aria-label="Delete ${esc(ev.title)}">${ico("trash")}</button>` : ""}</div>`).join("") || `<div class="empty-note">Nothing scheduled on this day.</div>`;
}
// nút "Claim reward": việc đã xong, đúng loại, chưa nhận thưởng (để người dùng nhận sau nếu lỡ đóng hộp thoại)
const canClaim = (ev) => rewardEligible(ev) && state.rewards && !state.rewards.claimed_event_ids.includes(ev.id);
$("#eventList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-claim]");
  if (b) offerReward(state.events.find(x => x.id === +b.dataset.claim));
  const del = e.target.closest("[data-del]");
  if (del) deleteEvent(+del.dataset.del);
});

/* Xóa một mục: hỏi lại bằng confirm() (giống xóa notebook), rồi tải lại lịch -> thanh, danh sách, deadline cùng cập nhật.
   Home đọc lại /api/events mỗi lần mở nên Up next / Today cũng hết mục đã xóa. */
const deleteEvent = safe(async (id) => {
  const ev = state.events.find(x => x.id === id);
  if (!ev || !canDelete(ev)) return;
  if (!confirm(`Delete “${ev.title}” on ${fmtDate(ev.date, { weekday: "short", month: "short", day: "numeric" })}? This can't be undone.`)) return;
  await API.deleteEvent(id);
  newEventIds.delete(id);
  state.events = await API.listEvents(); renderCalendar(); renderDeadlines();
  toast(`Deleted “${ev.title}”`);
});

/* Ô chi tiết của một thanh (popover gốc của trình duyệt: Esc / bấm ra ngoài là đóng) */
let popFrom = null;   // thanh đã mở ô -> trả focus về khi đóng
function openCalPop(bar) {
  const it = bar.dataset.draft != null ? { ...state.draft.items[+bar.dataset.draft], kind: "study", draft: true }
                                       : state.events.find(x => x.id === +bar.dataset.bar);
  if (!it) return;
  const pop = $("#calPop"), when = fmtDate(it.date, { weekday: "short", month: "short", day: "numeric" });
  pop.innerHTML = `<b>${esc(it.title)}</b>
    <small class="muted">${it.draft ? "Draft (not saved) · " : ""}<span class="kind-label">${esc(it.kind)}</span> · ${esc(it.course)}</small>
    <small class="muted num">${when}${it.time ? ` · ${esc(it.time)}` : ""}${it.minutes ? ` · ${it.minutes} min` : ""}</small>
    ${it.description ? `<p>${esc(it.description)}</p>` : ""}
    ${canDelete(it) ? `<button type="button" class="pill-btn danger-btn" data-del="${it.id}">${ico("trash")}Delete</button>` : ""}`;
  popFrom = bar;
  pop.showPopover();
  const r = bar.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + "px";
  pop.style.top = (r.bottom + h + 8 < innerHeight ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + "px";
  pop.querySelector("button")?.focus();
}
$("#calPop").addEventListener("click", (e) => {
  const del = e.target.closest("[data-del]");
  if (del) { $("#calPop").hidePopover(); deleteEvent(+del.dataset.del); }
});
$("#calPop").addEventListener("toggle", (e) => { if (e.newState === "closed" && popFrom?.isConnected) popFrom.focus(); });

function gotoDate(d) { state.calDate = d; renderCalendar(); $(".calendar").scrollIntoView({ behavior: "smooth", block: "start" }); }
$("#calDays").addEventListener("click", (e) => {
  const bar = e.target.closest(".cal-bar");
  if (bar) return openCalPop(bar);
  const b = e.target.closest("[data-date]");   // tiêu đề ngày (nút) hoặc chỗ trống của cột ngày
  if (b) { state.calDate = b.dataset.date; renderCalendar(); }
});
$("#calPrev").onclick = () => { state.calDate = addDays(state.calDate, -7); renderCalendar(); };
$("#calNext").onclick = () => { state.calDate = addDays(state.calDate, 7); renderCalendar(); };

/* Phóng to lịch: chuyển chính thẻ .calendar vào <dialog> (Esc và nút Close đều thu lại).
   Giữ tuần, bộ lọc môn và giờ đang ở mép trên của vùng cuộn khi phóng to / thu nhỏ. */
const calHome = document.createComment("calendar");   // chỗ để trả lịch về khi thu nhỏ
function setCalExpanded(on) {
  if (on === calExpanded()) return;
  const cal = $(".calendar"), dlg = $("#calDialog"), btn = $("#calExpand");
  const t = $("#calDays").scrollTop / hourPx();
  if (on) { cal.before(calHome); dlg.append(cal); dlg.showModal(); } else { dlg.close(); calHome.replaceWith(cal); }
  btn.innerHTML = ico(on ? "x" : "focus") + `<span>${on ? "Close" : "Expand"}</span>`;
  btn.setAttribute("aria-label", on ? "Close expanded calendar" : "Expand calendar");
  renderCalendar();
  $("#calDays").scrollTop = t * hourPx();
  btn.focus();
}
$("#calExpand").onclick = () => setCalExpanded(!calExpanded());
$("#calDialog").addEventListener("cancel", (e) => { e.preventDefault(); setCalExpanded(false); });   // Esc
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
