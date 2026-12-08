/* =====================================================================
 * js/notebook.js – một NOTEBOOK (#/nb/<id>[/chat|notes|review])
 *   Giữa: Chat | Notes | Review.   Phải: Resources (tệp, tick = dùng để trả lời) + Roadmap (dòng thời gian).
 *   Bấm tệp hoặc trích dẫn -> cột phải thành khung xem tệp (PDF / chữ từng trang). Phím "]" thu cột phải thành dải icon.
 *   Vòng học: Tài liệu (Resources) -> Notes (lưu từ chat) -> Roadmap (tick bài đã xong) -> lại tài liệu.
 *   General (course = null) = chat thường: không có Resources / Roadmap / Notes / Review.
 * [BACKEND] Chat: POST /api/v1/sessions/:id/chat (SSE, xem shared/api.js › liveChat) – widget: session_checklist,
 *   session_goal_reached (-> POST /api/sessions/:id/confirm-goal), concept_highlights (-> /api/concepts/discover|save),
 *   in_lesson_quick_check (-> POST /api/recall/quick-check), hallucination_check, practice_quiz, flashcard_deck, study_roadmap, dot_map_canvas.
 *   Notes: GET/POST /api/notes, DELETE /api/notes/:id, GET /api/courses/:name/graph.
 *   Review: GET /api/flashcards?due=true, POST /api/flashcards/review, POST /api/review/generate|grade.
 *   Roadmap: GET /api/courses/:id/roadmap, PATCH /api/roadmap/nodes/:id | /api/courses/:id/roadmap/lessons/:lid.
 * ===================================================================== */
const viewNb = $("#view-notebook");
const messagesEl = $("#messages");
let msgStore = [];          // tin nhắn đang hiện (nút trong câu trả lời lấy dữ liệu theo vị trí)
let lessonId = null;        // bài học trên roadmap mà chat này đang học (gửi lên server làm lesson_id)
let roadmapData = null;     // {kind: "lessons"|"nodes", items:[{id, title, status, sub}]}
const NB_TABS = ["overview", "chat", "notes", "map", "review"];

const chatComposer = createComposer($("#chatComposer"), {
  placeholder: "Ask about this notebook…",
  onSubmit: ({ text }) => sendMessage(text),
});
// ô ở Overview: gửi = mở chat mới rồi gửi luôn (như Claude Project)
const startComposer = createComposer($("#nbStartComposer"), {
  placeholder: "Ask a question, or say what you want to learn today…",
  onSubmit: async ({ text }) => { startNewChat(); await navigate(`#/nb/${state.nb.id}/chat`); sendMessage(text); },
});

/* ---------- mở notebook ---------- */
async function loadNotebook(id, tab) {
  const nb = notebookById(id);
  if (!nb) { toast("Notebook not found"); return navigate("#/notebooks"); }
  const general = !nb.course;
  tab = general ? "chat" : NB_TABS.includes(tab) ? tab : "overview";
  if (state.nb !== nb) {
    state.nb = nb; startNewChat(); closePreview(); roadmapData = null;
    if (!isGuest()) touchRecent(nb.id);
  }
  setTitle(nb.name);
  viewNb.dataset.tab = tab;
  markPills("[data-nb-tab]", "nbTab", tab);
  $$("[data-nb-tab]").forEach(a => { a.href = `#/nb/${nb.id}` + (a.dataset.nbTab === "overview" ? "" : "/" + a.dataset.nbTab); a.hidden = general && a.dataset.nbTab !== "chat"; });
  $("#nbSide").hidden = general;
  viewNb.classList.toggle("general", general);
  $("#chatComposer textarea").placeholder = general ? "Ask anything…" : `Ask about ${nb.name}…`;
  $("#pageActions").innerHTML = general ? "" : `<button type="button" class="btn ghost small" data-edit-goal>${ico("roadmap")}${nb.goal ? "Edit goal" : "Set a goal"}</button>
    <button type="button" class="btn ghost small" data-del-nb>${ico("trash")}Delete notebook</button>`;
  applySide();
  // tải lại tệp mỗi lần mở notebook: tệp vừa thêm ở nơi khác (hoặc lần tải trước bị lỗi) hiện ra ngay
  if (!general) { await loadSources(true); selectAllVisible(); renderSourcePickers(); loadRoadmap(); }
  // bài học được chọn từ Home ("Resume lesson"): mở chat mới gắn bài đó
  if (state.pendingLesson?.nb === nb.id && tab === "chat") { const l = state.pendingLesson; state.pendingLesson = null; startLesson(l.id, l.title); }
  if (tab === "overview") renderOverview();
  if (tab === "chat") { renderMessages(); chatComposer.focus(); }
  if (tab === "notes") renderNotes();
  if (tab === "map") renderMap();   // js/map.js
  if (tab === "review") await renderReviewHome();   // chờ xong để Studio mở thẳng thẻ / quiz mà không bị vẽ đè
}
loaders.notebook = loadNotebook;

/* =====================================================================
 * OVERVIEW (kiểu Claude Project): bắt đầu chat • Studio • chat cũ | Roadmap • Sources • Memory • Instructions
 * ===================================================================== */
const STUDIO_TOOLS = [
  { id: "cards", name: "Flashcards",         icon: "cards",    desc: "Review the cards that are due" },
  { id: "quiz",  name: "Practice quiz",      icon: "recall",   desc: "Quick mixed questions, graded for you" },
  { id: "notes", name: "Notes",              icon: "bookmark", desc: "Everything you saved from chats" },
  { id: "map",   name: "Knowledge map",      icon: "graph",    desc: "How the ideas here connect" },
  { id: "reads", name: "Recommended material", icon: "play",   desc: "Videos and articles, each link checked first" },
  { id: "plan",  name: "Plan this notebook", icon: "calendar", desc: "Draft study sessions for the next 7 days" },
];
const renderOverview = safe(async () => {
  const nb = state.nb;
  $("#studioGrid").innerHTML = STUDIO_TOOLS.map(t => `<button type="button" class="studio-tool" data-tool="${t.id}">${ico(t.icon)}<b>${t.name}</b><small>${t.desc}</small></button>`).join("");
  const [chats, mem, ins, prog] = await Promise.all([API.listChats().catch(() => []), API.memory(nb.id).catch(() => null),
    API.getInstructions(nb.id).catch(() => ({ text: "" })), API.progress(nb.id).catch(() => null)]);
  if (state.nb !== nb) return;
  renderProgressLine(prog);
  const list = chats.filter(chatInNotebook);
  $("#nbChats").innerHTML = list.slice(0, 8).map(c => `<li><button type="button" data-open-chat="${esc(c.id)}">${ico("chat")}<span class="grow ellipsis">${esc(c.title)}</span><small class="muted">${esc((c.updated || "").slice(0, 10))}</small></button></li>`).join("")
    || `<li class="muted">No chats yet. Start one above.</li>`;
  renderMemory(mem);
  const ta = $("#nbInstructions"); if (document.activeElement !== ta) ta.value = ins.text || "";
});
/* Học thích ứng (GET /api/courses/:id/progress): cách trợ lý đang dạy + chủ đề yếu / mạnh + thẻ đến hạn */
const STRATEGY = { scaffold: "Going step by step – the basics need more practice", balanced: "Balanced pace", accelerate: "Moving faster – you're doing well" };
function renderProgressLine(p) {
  const el = $("#ovProgress"); if (!p) { el.innerHTML = ""; return; }
  const name = (t) => esc(typeof t === "string" ? t : t?.title || t?.name || "");
  const chips = (list, cls) => (list || []).slice(0, 4).map(t => `<span class="chip ${cls}">${name(t)}</span>`).join("");
  el.innerHTML = `${p.adaptive_strategy ? `<p class="small">${ico("sparkle")}${esc(STRATEGY[p.adaptive_strategy] || p.adaptive_strategy)}</p>` : ""}
    ${p.weak_topics?.length ? `<p class="small muted">Needs practice</p><div class="chip-row">${chips(p.weak_topics, "warn")}</div>` : ""}
    ${p.thriving_topics?.length ? `<p class="small muted">Strong</p><div class="chip-row">${chips(p.thriving_topics, "green")}</div>` : ""}
    ${p.due_flashcards_count ? `<p class="small"><a href="#/nb/${esc(state.nb.id)}/review">${plural(p.due_flashcards_count, "flashcard")} due</a></p>` : ""}`;
}
function renderMemory(mem) {
  const sw = $("#nbMemorySwitch"), on = mem?.enabled !== false;
  sw.setAttribute("aria-checked", on);
  const KIND = { concept: "Understanding", preference: "Preference", milestone: "Milestone", learning_style: "Learning style" };
  const items = mem?.items || [];
  $("#nbMemory").innerHTML = (on ? "" : `<p class="muted small">Memory is off. The assistant won't remember anything new here.</p>`)
    + (items.length ? `<ul class="memory-list">${items.map(m => `<li><div class="grow"><small class="muted">${esc(KIND[m.kind] || m.kind || "")}</small><p>${esc(m.text)}</p></div>
        <button type="button" class="icon-btn" data-forget="${esc(m.id)}" aria-label="Forget: ${esc(m.text)}" title="Forget">${ico("trash")}</button></li>`).join("")}</ul>`
      : `<p class="muted small">Nothing yet. As you study, the assistant notes what you understand and how you like to learn. You can delete anything here.</p>`);
}
$("#nbMemory").addEventListener("click", safe(async (e) => {
  const b = e.target.closest("[data-forget]"); if (!b) return;
  await API.forget(state.nb.id, b.dataset.forget); renderMemory(await API.memory(state.nb.id)); toast("Forgotten");
}));
$("#nbMemorySwitch").onclick = safe(async (e) => {
  const on = e.currentTarget.getAttribute("aria-checked") !== "true";
  await API.setMemory(state.nb.id, on); renderMemory(await API.memory(state.nb.id));
});
$("#nbInstructions").addEventListener("change", safe(async (e) => {
  const s = $("#nbInstrStamp"); s.textContent = "Saving…";
  try { await API.saveInstructions(state.nb.id, e.target.value.trim()); s.textContent = "Saved"; setTimeout(() => (s.textContent = ""), 2000); }
  catch (err) { s.textContent = ""; throw err; }
}));
$("#nbChats").addEventListener("click", (e) => { const b = e.target.closest("[data-open-chat]"); if (b) openChat(b.dataset.openChat); });
$("#studioGrid").addEventListener("click", safe(async (e) => {
  const t = e.target.closest("[data-tool]")?.dataset.tool; if (!t) return;
  const nb = state.nb;
  if (t === "cards" || t === "quiz") { await navigate(`#/nb/${nb.id}/review`); return t === "quiz" ? startQuiz() : startCards(); }
  if (t === "notes") return navigate(`#/nb/${nb.id}/notes`);
  if (t === "map") return navigate(`#/nb/${nb.id}/map`);
  if (t === "reads") {
    const body = openSheet(`Material for ${nb.name}`, `<span class="spinner"></span>`);
    const show = safe(async (refresh) => {
      const data = await API.recommendations(nb.course, refresh);
      if (!body.isConnected || !$("#sheet").open) return;
      body.innerHTML = materialHTML(data, { course: nb.name })
        + `<p class="muted small" style="margin-top:10px">Picked for your next lessons. Every link is opened and checked before it shows here.${data.checked_at ? ` Last checked ${new Date(data.checked_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.` : ""}</p>
           <div class="actions"><button type="button" class="btn small" data-mat-refresh ${data.refreshing ? "disabled" : ""}>${ico("refresh")}Find new material</button></div>`;
      $("[data-mat-refresh]", body).onclick = () => show(true);
      if (data.refreshing) setTimeout(() => $("#sheet").open && body.isConnected && show(false), 15000);   // tự cập nhật khi kiểm xong
    });
    await show(false);
    return;
  }
  if (t === "plan") {
    toast("Drafting sessions for this notebook…");
    const d = await API.draftPlan({ notebook_ids: [nb.id], source_ids: selectedIds(), course: nb.course, note: "" });
    openDraft(d); return navigate("#/plan");
  }
}));

$("#pageActions").addEventListener("click", safe(async (e) => {
  if (current.view !== "notebook" || !e.target.closest("[data-del-nb]")) return;
  if (!(await ask(`Delete “${state.nb.name}”?`, "Its files, chats, notes and roadmap may be removed. This can't be undone."))) return;
  await API.deleteCourse(state.nb.id);
  toast(`Deleted “${state.nb.name}”`);
  state.nb = null; await loadCourses(); navigate("#/notebooks");
}));

// Mục tiêu notebook: PATCH /api/courses/:id {goal}. (Đổi tên chưa có: tên notebook = course_tag của tệp và chat trên Postgres.)
async function saveGoal(goal) {
  await API.updateCourse(state.nb.id, { goal });
  state.nb.goal = goal; const c = state.courses.find(x => String(x.id) === state.nb.id); if (c) c.goal = goal;
}
$("#pageActions").addEventListener("click", safe(async (e) => {
  if (current.view !== "notebook" || !e.target.closest("[data-edit-goal]")) return;
  const body = openSheet(`Goal for ${state.nb.name}`, `<form id="goalForm"><label class="field"><span>What do you want to reach?</span>
      <textarea id="goalText" rows="3" maxlength="500" placeholder="e.g. Pass the midterm on chapters 1–4">${esc(state.nb.goal || "")}</textarea></label>
    <p class="muted small">The roadmap doesn't change by itself. Rebuild it from the Roadmap panel if you want new lessons.</p>
    <div class="actions"><button type="button" class="btn ghost" data-close-sheet>Cancel</button><button class="btn primary">Save goal</button></div></form>`);
  $("#goalForm", body).onsubmit = safe(async (ev) => {
    ev.preventDefault(); await saveGoal($("#goalText", body).value.trim());
    $("#sheet").close(); toast("Goal saved"); loadNotebook(state.nb.id, viewNb.dataset.tab);
  });
}));

/* ---------- cột phải: thu / mở (phím "]") ---------- */
const SIDE_KEY = "sc.nbSideClosed";
function applySide() { viewNb.classList.toggle("side-closed", lsGet(SIDE_KEY) === "1" && $("#preview").hidden); }
function toggleSidePanel(open) {
  const closed = open === undefined ? lsGet(SIDE_KEY) !== "1" : !open;
  lsSet(SIDE_KEY, closed ? "1" : ""); applySide();
  $("#sideCollapse").setAttribute("aria-label", closed ? "Show side panel" : "Hide side panel");
}
$("#sideCollapse").onclick = () => toggleSidePanel();
$$("[data-rail]").forEach(b => (b.onclick = () => { toggleSidePanel(true); $(b.dataset.rail === "roadmap" ? "#secRoadmap" : "#secResources").scrollIntoView({ block: "start", behavior: "smooth" }); }));

/* ---------- khung xem tệp ---------- */
document.addEventListener("click", (e) => { const b = e.target.closest("[data-preview]"); if (b) openPreview(b.dataset.preview, b.dataset.page || undefined); });
// evidence = {quote, match} từ cite_sources: tô vàng đúng đoạn trích (js/viewer.js)
const openPreview = safe(async (sourceId, page, evidence = {}) => {
  const s = state.sources.find(x => String(x.id) === String(sourceId));
  if (!s) return toast("That file isn't in this notebook anymore");
  if (viewNb.dataset.tab !== "chat") await navigate(`#/nb/${state.nb.id}/chat`);
  $("#previewName").textContent = s.name;
  $("#previewOpen").href = API.sourceFileUrl(s.id);
  $(".side-body").hidden = true; $("#preview").hidden = false;
  viewNb.classList.add("previewing"); viewNb.classList.remove("side-closed");
  const body = $("#previewBody"), opts = { page, quote: evidence.quote || null, match: evidence.match || null };
  if (/\.pdf$/i.test(s.name) || s.type === "pdf") {
    try { return await renderPdf(body, API.sourceFileUrl(s.id), opts); }
    catch (err) {   // tệp gốc không lưu / pdf.js lỗi -> xem phần chữ đã trích, vẫn tô được trích dẫn
      console.warn("[viewer] PDF render failed, showing text", err);
    }
  }
  return showPreviewText(s.id, opts);
});
async function showPreviewText(id, opts = {}) {
  const body = $("#previewBody");
  body.innerHTML = `<span class="spinner"></span>`;
  const c = await API.sourceContent(id);
  renderTextPages(body, c.pages || [], opts);
}
function closePreview() { $("#preview").hidden = true; $(".side-body").hidden = false; viewNb.classList.remove("previewing"); applySide(); }
$("#preview").addEventListener("click", (e) => { if (e.target.closest("[data-close-preview]")) closePreview(); });

/* ---------- Roadmap (dòng thời gian) ----------
   Ưu tiên bài học theo tuần/ngày (lessons); không có thì dùng các bước của đồ thị (nodes).
   ● xong (xanh lá) · ◉ bài hiện tại (xanh dương) · ○ chưa học. Bấm chấm = đánh dấu xong / chưa; bấm tên = học bài đó trong chat. */
const loadRoadmap = safe(async () => {
  const nb = state.nb, r = await API.roadmap(nb.id).catch(() => null);
  if (state.nb !== nb) return;
  const paceUnit = r?.pace_unit === "days" ? "days" : "weeks";
  // grounded = dựng từ tệp của notebook (mỗi bài có evidence); roadmap cũ dựng theo mẫu thì không
  roadmapData = r?.lessons?.length
    ? { kind: "lessons", grounded: r.grounded === true, paceUnit, totalWeeks: r.total_weeks || null, totalDays: r.total_days || null,
        scheduleStatus: r.schedule_status || null,
        items: r.lessons.map(l => ({ id: l.lesson_id || l.id, title: lessonTitle(l.title, nb.course), done: l.status === "done", evidence: l.evidence,
          sub: paceUnit === "days"
            ? (l.day_number ? `Day ${l.day_number}` : "")
            : (l.week_number ? `Week ${l.week_number}` : "") })) }
    : { kind: "nodes", paceUnit: "weeks", totalWeeks: null, totalDays: null, scheduleStatus: null, items: (r?.nodes || []).map(n => ({ id: n.id, title: n.title, done: n.status === "done", sub: n.status === "in_progress" ? "In progress" : "" })) };
  renderRoadmap();
});
function renderRoadmap(tickedId) {
  const items = roadmapData?.items || [];
  const cur = items.find(x => !x.done)?.id, done = items.filter(x => x.done).length;
  const spanTag = roadmapData?.paceUnit === "days" && roadmapData?.totalDays
    ? ` · ${roadmapData.totalDays}d`
    : roadmapData?.totalWeeks ? ` · ${roadmapData.totalWeeks}w` : "";
  $("#ovRoadmapCount").textContent = items.length ? `${done} / ${items.length} done${spanTag}` : "";
  $("#ovRoadmapBar").hidden = !items.length;
  $("#ovRoadmapBar i").style.setProperty("--p", items.length ? `${Math.round(done / items.length * 100)}%` : "0%");
  $$("[data-rm-rebuild]").forEach(btn => {
    if (!btn.closest(".roadmap-list")) btn.hidden = !state.nb?.course || !items.length;
  });
  const from = (ev) => ev?.source_name ? `From ${ev.source_name}${ev.page ? `, page ${ev.page}` : ""}: “${ev.quote}”` : "";
  const st = roadmapData?.scheduleStatus;
  const driftBanner = st?.behind && items.length
    ? `<li class="rm-warn rm-drift small">${ico("alert")}<div class="grow"><span>${esc(st.message)}</span>
        <div class="rm-drift-actions">
          ${st.next_lesson_id ? `<button type="button" class="btn small primary" data-rm-learn="${esc(st.next_lesson_id)}">Continue ${esc(st.next_lesson_slot || "lesson")}</button>` : ""}
          ${st.suggest_regen ? `<button type="button" class="btn small" data-rm-repace>${ico("refresh")}Re-pace roadmap</button>` : ""}
        </div></div></li>`
    : "";
  const html = (roadmapData?.kind === "lessons" && !roadmapData.grounded && items.length
      ? `<li class="rm-warn small">${ico("alert")}<span>Not based on your files. <button type="button" class="text-link" data-rm-rebuild>Rebuild from your files</button></span></li>` : "")
    + driftBanner
    + items.map(x => `<li class="${x.done ? "done" : ""} ${x.id === cur ? "current" : ""} ${x.id === tickedId ? "ticked" : ""}">
      <button type="button" class="dot" data-rm-tick="${esc(x.id)}" aria-pressed="${x.done}" aria-label="${x.done ? "Mark not done" : "Mark done"}: ${esc(x.title)}"></button>
      <div><button type="button" class="step" data-rm-learn="${esc(x.id)}" title="${esc(from(x.evidence))}">${esc(x.title)}</button>
        ${x.sub || x.evidence?.source_id ? `<small>${esc(x.sub)}${x.evidence?.source_id ? `${x.sub ? " · " : ""}<button type="button" class="text-link" data-preview="${esc(x.evidence.source_id)}" data-page="${esc(x.evidence.page ?? "")}" title="${esc(from(x.evidence))}">${esc(x.evidence.source_name)}${x.evidence.page ? ` p.${esc(x.evidence.page)}` : ""}</button>` : ""}</small>` : ""}</div></li>`).join("")
    || `<li class="small">${buildForm()}</li>`;
  $$(".roadmap-list").forEach(el => (el.innerHTML = html));
  // cuộn tới bài hiện tại trong khung roadmap (không cuộn cả trang)
  $$(".roadmap-list").forEach(el => { const c = $(".current", el); if (c) el.scrollTop = Math.max(0, c.offsetTop - el.offsetTop - 40); });
}
document.addEventListener("click", safe(async (e) => {
  if (current.view !== "notebook" || !e.target.closest(".roadmap-list")) return;
  const t = e.target.closest("[data-rm-tick]"), l = e.target.closest("[data-rm-learn]");
  const item = roadmapData?.items.find(x => String(x.id) === (t || l)?.dataset[t ? "rmTick" : "rmLearn"]);
  if (!item) return;
  if (t) {
    const status = item.done ? (roadmapData.kind === "lessons" ? "todo" : "not_started") : "done";
    await (roadmapData.kind === "lessons" ? API.setLessonStatus(state.nb.id, item.id, status) : API.setRoadmapStatus(item.id, status));
    item.done = !item.done; renderRoadmap(item.done ? item.id : null);
    if (item.done) { toast(`Nice – “${item.title}” done`); celebrate(); }
    return;
  }
  if (viewNb.dataset.tab !== "chat") await navigate(`#/nb/${state.nb.id}/chat`);
  startLesson(roadmapData.kind === "lessons" ? item.id : null, item.title);
}));
// học một bài: chat mới gắn lesson_id, chế độ Tutor, ô chat điền sẵn (người dùng bấm Send)
function startLesson(id, title) {
  startNewChat(); lessonId = id || null; setMode("tutor");
  chatComposer.setText(`Let's start the lesson: ${title}`);
}
/* Dựng / tái tạo roadmap CHỈ từ tài liệu: syllabus / mục lục / danh sách bài trong tệp, hoặc danh sách người dùng dán vào.
   Luôn preview trước khi lưu để người dùng quyết định giữ roadmap mới hay giữ bản hiện tại; các mốc đã hoàn thành được giữ nguyên. */
let pendingRoadmapPreview = null;
let lastRoadmapForm = { goal: "", duration_weeks: "", lessons: "" };

const buildForm = (prefill = {}) => {
  const hasExisting = Boolean(roadmapData?.items?.length);
  const doneCount = (roadmapData?.items || []).filter(x => x.done).length;
  const goalVal = prefill.goal !== undefined ? prefill.goal : (state.nb?.goal || "");
  const weeksVal = prefill.duration_weeks !== undefined ? prefill.duration_weeks : (roadmapData?.totalWeeks || "");
  const lessonsVal = prefill.lessons !== undefined ? prefill.lessons : "";
  return `<form class="rm-build inline-form">
    ${doneCount ? `<div class="notice ok small">${ico("check")}<span><b>${plural(doneCount, "completed milestone")} will be kept.</b> Only remaining lessons will be regenerated.</span></div>`
      : `<span class="muted">${hasExisting ? "Preview a new roadmap before replacing your current one." : "No roadmap yet."} Built only from your files: a syllabus, table of contents or lesson list.</span>`}
    <div class="two">
      <label class="field"><span>Goal <small class="muted">(optional – e.g. "in 10 days" or "in 11 weeks")</small></span><input name="goal" maxlength="200" placeholder="e.g. Learn this in 10 days or 11 weeks" value="${esc(goalVal)}"></label>
      <label class="field"><span>Target weeks <small class="muted">(&lt;3w = daily, 3w+ = weekly)</small></span><input name="duration_weeks" type="number" min="1" max="52" placeholder="e.g. 11" value="${esc(weeksVal)}"></label>
    </div>
    <label class="field"><span>Lesson list <small class="muted">(optional – paste one if your files don't have it)</small></span>
      <textarea name="lessons" rows="3" maxlength="8000" placeholder="Week 1: Introduction&#10;Week 2: Recursion&#10;…">${esc(lessonsVal)}</textarea></label>
    <p class="rm-msg notice warn small" role="alert" hidden></p>
    <button class="btn small primary">${hasExisting ? "Generate preview" : "Build roadmap"}</button></form>`;
};

function renderRoadmapPreview(rm) {
  const lessons = rm?.lessons || [];
  const isDaily = rm?.pace_unit === "days";
  const keptDone = lessons.filter(l => l.status === "done");
  const upcoming = lessons.filter(l => l.status !== "done");
  const byBucket = new Map();
  for (const l of lessons) {
    const k = isDaily ? (Number(l.day_number) || 1) : (Number(l.week_number) || 1);
    if (!byBucket.has(k)) byBucket.set(k, []);
    byBucket.get(k).push(l);
  }
  const bucketLabel = isDaily ? "Day" : "Week";
  const spanLabel = isDaily
    ? plural(rm.total_days || byBucket.size, "day")
    : plural(rm.total_weeks || byBucket.size, "week");
  const blocks = [...byBucket.entries()].sort((a, b) => a[0] - b[0]).map(([n, list]) => `
    <div class="rm-preview-week">
      <div class="rm-preview-wk-head"><b>${bucketLabel} ${n}</b><small class="muted">${plural(list.length, "lesson")}</small></div>
      <ul class="plain-list rm-preview-list">${list.map(l => `
        <li class="${l.status === "done" ? "done" : ""}">
          <span class="chip ${l.status === "done" ? "green" : ""}">${l.status === "done" ? "Kept · Done" : "New"}</span>
          <span class="grow">${esc(lessonTitle(l.title, state.nb?.course))}</span>
          ${l.evidence?.source_name ? `<small class="muted">${esc(l.evidence.source_name)}${l.evidence.page ? ` p.${esc(l.evidence.page)}` : ""}</small>` : ""}
        </li>`).join("")}</ul>
    </div>`).join("");
  return `<div class="rm-preview">
    <div class="rm-preview-meta">
      <span class="chip">${spanLabel} (${isDaily ? "daily plan" : "weekly plan"})</span>
      <span class="chip">${plural(lessons.length, "lesson")}</span>
      ${keptDone.length ? `<span class="chip green">${ico("check")} ${plural(keptDone.length, "completed kept")}</span>` : ""}
      ${upcoming.length ? `<span class="chip">${plural(upcoming.length, "upcoming")}</span>` : ""}
    </div>
    <p class="muted small" style="margin:6px 0 12px">Review the generated plan below. Your current roadmap stays untouched until you choose <b>Keep new roadmap</b>.</p>
    <div class="rm-preview-scroll">${blocks}</div>
    <div class="actions">
      <button type="button" class="btn ghost" id="rmKeepCurrent">Keep current</button>
      <button type="button" class="btn" id="rmEditAgain">${ico("refresh")}Adjust &amp; regenerate</button>
      <button type="button" class="btn green" id="rmApplyNew">${ico("check")}Keep new roadmap</button>
    </div>
  </div>`;
}

document.addEventListener("click", safe(async (e) => {
  if (e.target.closest("[data-rm-rebuild]")) {
    if (!state.nb?.course) return;
    pendingRoadmapPreview = null;
    openSheet(`Regenerate roadmap – ${state.nb.name}`, buildForm());
    return;
  }
  if (e.target.closest("[data-rm-repace]")) {
    if (!state.nb?.course) return;
    pendingRoadmapPreview = null;
    const st = roadmapData?.scheduleStatus;
    const prefill = st?.pace_unit === "days" && st.suggested_remaining_days
      ? { goal: `Finish remaining topics in ${st.suggested_remaining_days} days`, duration_weeks: "" }
      : { goal: state.nb?.goal || "", duration_weeks: st?.suggested_remaining_weeks || "" };
    openSheet(`Re-pace remaining roadmap – ${state.nb.name}`, buildForm(prefill));
    return;
  }
  if (e.target.closest("#rmKeepCurrent")) {
    pendingRoadmapPreview = null;
    $("#sheet").close();
    toast("Kept your current roadmap");
    return;
  }
  if (e.target.closest("#rmEditAgain")) {
    openSheet(`Regenerate roadmap – ${state.nb.name}`, buildForm(lastRoadmapForm));
    return;
  }
  const applyBtn = e.target.closest("#rmApplyNew");
  if (applyBtn && pendingRoadmapPreview) {
    applyBtn.disabled = true;
    applyBtn.textContent = "Saving…";
    try {
      const saved = await API.saveRoadmap(state.nb.id, pendingRoadmapPreview);
      if (lastRoadmapForm.goal && lastRoadmapForm.goal !== state.nb.goal) {
        await saveGoal(lastRoadmapForm.goal).catch(() => {});
      }
      pendingRoadmapPreview = null;
      $("#sheet").close();
      await Promise.all([loadRoadmap(), loadCourses()]);
      const spanText = saved.pace_unit === "days"
        ? plural(saved.total_days || 1, "day")
        : plural(saved.total_weeks || 1, "week");
      toast(`Roadmap updated – ${plural(saved.lessons?.length || 0, "lesson")} across ${spanText}`);
    } catch (err) {
      applyBtn.disabled = false;
      applyBtn.textContent = "Keep new roadmap";
      throw err;
    }
  }
}));

document.addEventListener("submit", safe(async (e) => {
  if (!e.target.matches(".rm-build")) return;
  e.preventDefault();
  const f = e.target;
  const goal = f.goal.value.trim();
  const durationWeeks = f.duration_weeks?.value ? Number(f.duration_weeks.value) : null;
  const lessons = f.lessons.value.trim();
  const btn = $("button.primary", f), msg = $(".rm-msg", f);
  const prevLabel = btn.textContent;
  btn.disabled = true; btn.textContent = "Reading your files…"; msg.hidden = true;
  try {
    lastRoadmapForm = { goal, duration_weeks: durationWeeks || "", lessons };
    const rm = await API.generateRoadmap(state.nb.id, {
      goal: goal || undefined,
      duration_weeks: durationWeeks || undefined,
      lesson_list: lessons || undefined,
      preview: true,
    });
    pendingRoadmapPreview = rm;
    openSheet(`Review new roadmap – ${state.nb.name}`, renderRoadmapPreview(rm));
  } catch (err) {
    if (err.status !== 422) throw err;
    msg.textContent = err.message; msg.hidden = false;   // từ chối có lý do: không đủ tài liệu
  } finally { btn.disabled = false; btn.textContent = prevLabel; }
}));

/* =====================================================================
 * CHAT
 * ===================================================================== */
const TOOL_STATUS = {
  search_study_materials: "Searching your files…", create_flashcards: "Making flashcards…", generate_practice_quiz: "Writing a quiz…",
  export_dot_map: "Mapping what you know…", generate_study_roadmap: "Planning a roadmap…",
  set_session_checklist: "Setting up this session…", update_session_checklist: "Checking step progress…",
};
const emptyChat = () => `<div class="empty-chat"><span class="hand">${state.nb?.course ? `Let's study ${esc(state.nb.name)}` : "Ask me anything"}</span>
  ${state.nb?.course ? "Answers use the files ticked in Resources. Switch on <b>Tutor</b> to be guided step by step, or pick a lesson from the Roadmap."
    : "This chat doesn't use your files. Open a notebook for answers grounded in your course material."}</div>`;

function messageHTML(m, i) {
  if (m.role === "user") return `<div class="msg user"><div class="bubble">${esc(m.text).replace(/\n/g, "<br>")}</div></div>`;
  if (m.typing) return `<div class="msg bot typing"><div class="bubble"><span class="spinner"></span> Thinking…${m.status ? `<small class="typing-status">${esc(m.status)}</small>` : ""}</div></div>`;
  const modelName = state.models.find(x => x.id === m.model)?.label || m.model;
  const v = m.verification;
  const meta = (m.mode === "tutor" ? `<span class="chip">Tutor</span>` : "")
    + (v && v.status !== "warning" ? `<span class="trust ${v.status === "partial" ? "partial" : ""}" title="${esc(v.summary || "")}">${ico("shield")}${v.status === "verified" ? "Checked against your files" : "Partly checked"}</span>` : "")
    + (m.model ? `<span class="chip" title="Model used">${esc(modelName)}</span>` : "");
  // trích dẫn đã kiểm chứng (cite_sources): "exact" = tô vàng đúng câu; "passage" = chỉ mở đúng trang
  const cites = (m.citations || []).map((c, j) => `<button type="button" class="cite ${c.match === "exact" ? "verified" : ""}" data-cite="${i}:${j}"
      title="${esc(c.claim ? `${c.claim}${c.quote ? ` – “${c.quote}”` : ""}` : "Open this page")}">${ico(c.match === "exact" ? "check" : "file")}${esc(c.source)}${c.page ? " · p." + esc(c.page) : ""}</button>`).join("");
  // cảnh báo kiểm chứng: done.warning (m.warning) và widget verify cùng nội dung -> chỉ hiện một lần
  const widgets = (m.widgets || []).map((w, j) => m.warning && w.kind === "verify" ? "" : widgetHTML(w, i, j)).join("");
  const actions = m.error ? `<div class="msg-actions"><button type="button" data-retry="${i}">${ico("refresh")}Try again</button></div>` : `<div class="msg-actions">
      ${state.nb?.course && !isGuest() ? `<button type="button" data-save-note="${i}" ${m.saved ? "disabled" : ""}>${ico(m.saved ? "check" : "bookmark")}${m.saved ? "Saved" : "Save to notes"}</button>` : ""}
      <button type="button" data-fb="${i}:1" class="${m.useful === true ? "on" : ""}" aria-label="Helpful" title="Helpful">${ico("thumb-up")}</button>
      <button type="button" data-fb="${i}:0" class="${m.useful === false ? "on" : ""}" aria-label="Not helpful" title="Not helpful">${ico("thumb-down")}</button></div>`;
  return `<div class="msg bot"><div class="bubble">${meta ? `<div class="msg-meta">${meta}</div>` : ""}<div class="md" data-msg-md="${i}">${richText(m.text)}</div>
    ${cites ? `<div class="cites">${cites}</div>` : ""}
    ${m.warning ? `<div class="notice warn" style="margin-top:10px">${ico("alert")}<span>${esc(m.warning)}</span></div>` : ""}${widgets}${actions}</div></div>`;
}

/* Kết quả trợ lý (ui_widget) hiện ngay trong câu trả lời. Loại lớn (flashcards, quiz, roadmap, map) mở trong hộp thoại. */
const BIG_WIDGET = {
  flashcards: { icon: "cards",   btn: "Open cards",   title: (w) => `${plural(w.cards.length, "flashcard")} · ${w.topic}` },
  quiz:       { icon: "recall",  btn: "Start quiz",   title: (w) => `${plural(w.questions.length, "question")} · ${w.topic}` },
  roadmap:    { icon: "roadmap", btn: "Open roadmap", title: (w) => `Roadmap · ${plural(w.steps.length, "step")}` },
  map:        { icon: "graph",   btn: "Open map",     title: (w) => `Knowledge map · ${plural(w.nodes.length, "concept")}` },
};
function widgetHTML(w, i, j) {
  const key = `${i}:${j}`;
  if (w.kind === "checklist") {
    const sid = w.session_id || state.chatId || "";
    const pendingCount = w.items.filter(x => x.pending_confirm && !x.done).length;
    return `<div class="w-card"><b>${ico("check")}${esc(w.goal_title)}</b>
      <ul class="w-check">${w.items.map(it => {
        const isPending = Boolean(it.pending_confirm && !it.done);
        return `<li class="${it.done ? "done" : ""} ${isPending ? "pending" : ""}">
          <button type="button" class="tick" data-cl-toggle="${esc(sid)}:${esc(it.id)}" data-cl-done="${it.done ? "1" : "0"}" aria-pressed="${it.done}" title="${it.done ? "Mark not done" : "Mark understood"}">${it.done ? ico("check") : ""}</button>
          <span class="grow">${esc(it.title)}</span>
          ${isPending ? `<span class="w-check-confirm">
            <button type="button" class="btn green small" data-cl-action="confirm" data-cl-sid="${esc(sid)}" data-cl-step="${esc(it.id)}" data-cl-title="${esc(it.title)}">${ico("check")}Got it</button>
            <button type="button" class="btn ghost small" data-cl-action="reject" data-cl-sid="${esc(sid)}" data-cl-step="${esc(it.id)}" data-cl-title="${esc(it.title)}">Not yet</button>
          </span>` : ""}</li>`;
      }).join("")}</ul>
      <small class="muted">${w.items.filter(x => x.done).length} of ${w.items.length} confirmed${pendingCount ? " · Confirm when you feel ready" : ""}</small></div>`;
  }
  if (w.kind === "concepts") return `<div class="concept-chips" aria-label="New concepts">${w.concepts.map((c, k) =>
      `<button type="button" class="concept-chip" data-concept="${key}:${k}" title="What's this?">${esc(c.term)}</button>`).join("")}</div>`;
  if (w.kind === "quickcheck") {
    if (w.result) {
      const fb = w.result.feedback || w.explanation || "";
      const ref = w.result.feedback && w.explanation && w.result.feedback !== w.explanation && !w.result.correct ? ` — Reference: ${w.explanation}` : "";
      return `<div class="w-card"><b>${ico("recall")}Quick check · ${esc(w.concept)}${w.result.graded_by === "ai" ? ` <span class="chip">AI graded</span>` : ""}</b>
        <div class="notice ${w.result.correct ? "ok" : "warn"}" style="margin-top:8px">${ico(w.result.correct ? "check" : "alert")}<span>${w.result.correct ? "Correct!" : "Not quite."} ${esc(fb)}${esc(ref)}</span></div></div>`;
    }
    return `<div class="w-card"><b>${ico("recall")}Quick check${w.cross_course ? ` · from ${esc(w.source_course)}` : ""}</b><p style="margin-top:6px">${esc(w.question)}</p>
      ${w.question_type === "mcq" && w.options?.length ? w.options.map((o, k) => `<button type="button" class="option" data-qc="${key}" data-qc-opt="${k}">${esc(o)}</button>`).join("")
        : `<div class="inline-form" style="margin-top:8px"><input data-qc-input="${key}" maxlength="300" placeholder="Your answer" aria-label="Your answer"><button type="button" class="btn small" data-qc="${key}">Check</button></div>`}
      ${w.hint ? `<small class="muted">Hint: ${esc(w.hint)}</small>` : ""}</div>`;
  }
  if (w.kind === "verify") return w.status === "warning" ? `<div class="notice warn" style="margin-top:10px">${ico("alert")}<span>${esc(w.summary || "Some of this may not match your sources – double-check it.")}</span></div>` : "";
  if (w.kind === "goal") return "";   // hiện ở thanh xác nhận phía trên ô chat (showGoalBar)
  if (w.kind === "visual") return visualHTML(w.visual);   // biểu đồ / sơ đồ / hình (js/visuals.js)
  if (w.kind === "lesson_done") return `<div class="notice ok" style="margin-top:10px">${ico("check")}<span>Lesson done: <b>${esc(w.title)}</b>${w.summary_note_id ? " – summary saved to Notes" : ""}</span></div>`;
  const ui = BIG_WIDGET[w.kind];
  return ui ? `<div class="w-card row-line"><span class="grow"><b>${esc(ui.title(w))}</b></span>
      <button type="button" class="btn small" data-chat-widget="${key}">${ico(ui.icon)}${ui.btn}</button></div>` : "";
}

/* Server chỉ lưu chữ của tin nhắn (GET /api/chats/:id). Widget, trích dẫn, model, "Saved"… giữ trong trình duyệt
   để mở lại chat cũ vẫn thấy. shortcut: chỉ 12 chat gần nhất, chỉ trên máy này – cần server lưu widget nếu muốn đồng bộ. */
const CHAT_KEY = "sc.chatCache";
const readChatCache = () => { try { return JSON.parse(lsGet(CHAT_KEY) || "{}"); } catch { return {}; } };
function cacheChat() {
  if (!state.chatId || msgStore.some(m => m.typing)) return;
  const all = readChatCache(); delete all[state.chatId];
  all[state.chatId] = msgStore.filter(m => !m.error);
  Object.keys(all).slice(0, -12).forEach(k => delete all[k]);
  lsSet(CHAT_KEY, JSON.stringify(all));
}
/* Tô gạch chân chấm ngay trong chữ câu trả lời cho từng khái niệm mới (bỏ qua code / link / toán) */
function applyInlineConcepts(root) {
  msgStore.forEach((m, i) => {
    const j = (m.widgets || []).findIndex(w => w.kind === "concepts" && w.concepts?.length);
    if (j < 0) return;
    const md = $(`[data-msg-md="${i}"]`, root);
    if (!md) return;
    const concepts = m.widgets[j].concepts;
    const done = new Set();
    const walker = document.createTreeWalker(md, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    for (let n; (n = walker.nextNode()); ) {
      const p = n.parentElement;
      if (!p || p.closest("code, pre, a, button, .math, .katex, script, style")) continue;
      if (n.nodeValue && n.nodeValue.trim()) textNodes.push(n);
    }
    for (const node of textNodes) {
      let current = node;
      for (let k = 0; k < concepts.length; k += 1) {
        if (done.has(k)) continue;
        const term = String(concepts[k].term || "").trim();
        if (term.length < 3) continue;
        const txt = current.nodeValue || "";
        const idx = txt.toLowerCase().indexOf(term.toLowerCase());
        if (idx < 0) continue;
        const before = txt.slice(0, idx), match = txt.slice(idx, idx + term.length), after = txt.slice(idx + term.length);
        // Word-boundary check so short terms don't split inside another word
        const leftOk = idx === 0 || !/[\p{L}\p{N}_]/u.test(before.slice(-1));
        const rightOk = !after || !/[\p{L}\p{N}_]/u.test(after[0]);
        if (!leftOk || !rightOk) continue;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "concept-inline";
        btn.dataset.concept = `${i}:${j}:${k}`;
        btn.title = "Click for a short explanation";
        btn.textContent = match;

        const frag = document.createDocumentFragment();
        if (before) frag.append(document.createTextNode(before));
        frag.append(btn);
        const tail = document.createTextNode(after);
        if (after) frag.append(tail);
        current.parentNode.replaceChild(frag, current);
        current = tail;
        done.add(k);
        if (!after) break;
      }
    }
  });
}

function renderMessages() {
  cacheChat();
  messagesEl.innerHTML = msgStore.map(messageHTML).join("") || emptyChat();
  typesetMath(messagesEl);
  applyInlineConcepts(messagesEl);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}
function addMessage(m) { msgStore.push(m); renderMessages(); return m; }
function startNewChat() { state.chatId = null; msgStore = []; lessonId = null; $("#goalBar").hidden = true; renderMessages(); }

let sending = false;
async function sendMessage(text) {
  if (sending) return toast("Please wait for the current answer");
  sending = true;
  addMessage({ role: "user", text });
  const typing = addMessage({ role: "assistant", typing: true });
  try {
    let frame = 0;
    const onEvent = (pkt, soFar) => {
      if (pkt.type === "tool_start" && typing.typing) typing.status = TOOL_STATUS[pkt.data?.tool_name] || "Working…";
      else if (pkt.type === "text_delta") Object.assign(typing, { typing: false, text: soFar });
      else return;   // client_command (đồng hồ tập trung) đã bỏ khỏi phạm vi: bỏ qua
      frame ||= requestAnimationFrame(() => { frame = 0; renderMessages(); });
    };
    const r = await API.chat({ message: text, chat_id: state.chatId, course: state.nb.course, source_ids: state.nb.course ? selectedIds() : [],
                               model: state.model, mode: state.mode, lesson_id: lessonId }, onEvent);
    cancelAnimationFrame(frame);
    state.chatId = r.chat_id;
    Object.assign(typing, { typing: false, text: r.reply, model: r.model, mode: r.mode || state.mode, citations: r.citations,
                            warning: r.warning, verification: r.verification, widgets: r.widgets });
    renderMessages();
    showQuota(r.quota);
    const goal = r.widgets.find(w => w.kind === "goal"); if (goal) showGoalBar(goal);
    if (r.widgets.some(w => ["roadmap", "checklist", "lesson_done"].includes(w.kind))) loadRoadmap();
  } catch (err) {
    Object.assign(typing, { typing: false, error: true, retry: text, text: `Sorry, that didn't work. ${err.message}` });
    renderMessages();
  } finally { sending = false; }
}

function showQuota(q) {
  if (!q || !(q.token_limit > 0)) return;
  const el = $("#quotaNote");
  el.textContent = `AI usage: ${Number(q.remaining_tokens).toLocaleString("en-US")} of ${Number(q.token_limit).toLocaleString("en-US")} tokens left`;
  el.classList.toggle("low", q.remaining_tokens < q.token_limit * 0.1);
  el.hidden = false;
}

/* Hết checklist -> hỏi xác nhận (server CHƯA đổi roadmap/lịch cho tới khi người dùng xác nhận) */
function showGoalBar(g) {
  const bar = $("#goalBar");
  bar.innerHTML = `${ico("check")}<span>${esc(g.banner_message)} Mark the lesson done and save a summary note?</span>
    <button type="button" class="btn ghost small" data-goal="0">Not yet</button><button type="button" class="btn green small" data-goal="1">Yes, mark done</button>`;
  bar.dataset.session = g.session_id || state.chatId;
  bar.hidden = false;
}
$("#goalBar").addEventListener("click", safe(async (e) => {
  const b = e.target.closest("[data-goal]"); if (!b) return;
  const yes = b.dataset.goal === "1", bar = $("#goalBar");
  await API.confirmGoal(bar.dataset.session, yes);
  bar.hidden = true;
  if (yes) { toast("Lesson done – summary saved to Notes"); loadRoadmap(); celebrate("big"); }
}));

/* Danh sách chat cũ của notebook (menu ở thanh tab) */
const chatInNotebook = (c) => state.nb.course ? c.folder === state.nb.course : !state.courses.some(x => x.name === c.folder);
$("#chatsBtn").onclick = safe(async () => {
  const menu = $("#chatsMenu");
  if (!menu.hidden) return closeChatsMenu();
  if (isGuest()) { menu.innerHTML = `<p class="muted small empty"><a href="#/welcome">Sign up</a> to keep your chats.</p>`; }
  else {
    const list = (await API.listChats()).filter(chatInNotebook);
    menu.innerHTML = list.map(c => `<button type="button" data-open-chat="${esc(c.id)}" class="${state.chatId === c.id ? "on" : ""}">${ico("chat")}<span class="ellipsis">${esc(c.title)}</span></button>`).join("")
      || `<p class="muted small empty">No chats yet.</p>`;
  }
  menu.hidden = false; $("#chatsBtn").setAttribute("aria-expanded", "true"); $("button", menu)?.focus();
});
function closeChatsMenu() { $("#chatsMenu").hidden = true; $("#chatsBtn").setAttribute("aria-expanded", "false"); }
document.addEventListener("click", (e) => { if (!e.target.closest("#chatsMenu, #chatsBtn")) closeChatsMenu(); });
$("#chatsMenu").addEventListener("keydown", (e) => { if (e.key === "Escape") { closeChatsMenu(); $("#chatsBtn").focus(); } });
$("#chatsMenu").addEventListener("click", (e) => {
  const b = e.target.closest("[data-open-chat]"); if (!b) return;
  closeChatsMenu(); openChat(b.dataset.openChat);
});
const openChat = safe(async (id) => {
  const c = await API.getChat(id);
  if (viewNb.dataset.tab !== "chat") await navigate(`#/nb/${state.nb.id}/chat`);
  const msgs = c.messages || [], old = readChatCache()[c.id] || [];
  const same = (o, m) => o && o.role === m.role && (o.text === m.text || old.length === msgs.length);
  state.chatId = c.id; lessonId = null; msgStore = msgs.map((m, i) => same(old[i], m) ? { ...old[i], text: m.text } : { role: m.role, text: m.text });
  $("#goalBar").hidden = true;
  // checklist của buổi học (nếu có) không nằm trong lịch sử tin nhắn: lấy lại và gắn vào câu trả lời cuối
  const plan = await API.checklist(c.id).catch(() => null);
  if (plan?.items?.length) {
    lessonId = plan.lesson_id || null;
    const last = [...msgStore].reverse().find(m => m.role === "assistant");
    if (last) last.widgets = [...(last.widgets || []).filter(w => w.kind !== "checklist"), toWidget({ widget_type: "session_checklist", ...plan })];
    if (plan.goal_reached && !plan.confirmed) showGoalBar({ session_id: plan.session_id || c.id, banner_message: `You finished “${plan.goal_title}”.` });
  }
  renderMessages();
});
$("#newChatBtn").onclick = async () => { if (viewNb.dataset.tab !== "chat") await navigate(`#/nb/${state.nb.id}/chat`); startNewChat(); chatComposer.focus(); };

// Câu trả lời kèm thẻ / quiz / roadmap / bản đồ: ghi chú chứa cả nội dung đó, không chỉ câu dẫn "Here you go"
function noteText(m) {
  const parts = [m.text];
  for (const w of m.widgets || []) {
    if (w.kind === "flashcards") parts.push(`**Flashcards · ${w.topic}**\n` + w.cards.map(c => `- ${c.front} — ${c.back}`).join("\n"));
    if (w.kind === "quiz") parts.push(`**${w.topic}**\n` + w.questions.map((q, k) => `${k + 1}. ${q.question || q.prompt || ""}` + (q.options || []).map(o => `\n   - ${o}`).join("")).join("\n"));
    if (w.kind === "roadmap") parts.push(`**${w.topic}**\n` + w.steps.map((s, k) => `${k + 1}. ${s.title}`).join("\n"));
    if (w.kind === "map") parts.push(`**${w.topic}**\n` + w.nodes.map(n => `- ${n.label}`).join("\n"));
    if (w.kind === "visual") { const v = w.visual;   // ghi chú dạng chữ của hình
      parts.push(`**${v.title}**${v.caption ? ` – ${v.caption}` : ""}\n` + (
        v.labels ? [`| | ${v.series.map(s => s.name).join(" | ")} |`, `|---|${v.series.map(() => "---").join("|")}|`, ...v.labels.map((l, k) => `| ${l} | ${v.series.map(s => s.values[k]).join(" | ")} |`)].join("\n")
        : v.items ? v.items.map((it, k) => `${k + 1}. ${it.label}${it.detail ? ` – ${it.detail}` : ""}`).join("\n")
        : v.nodes ? v.edges.map(e => `- ${v.nodes.find(n => n.id === e.from)?.label} → ${v.nodes.find(n => n.id === e.to)?.label}${e.label ? ` (${e.label})` : ""}`).join("\n")
        : "(drawing)")); }
  }
  return parts.filter(Boolean).join("\n\n");
}

/* Nút trong câu trả lời */
messagesEl.addEventListener("click", safe(async (e) => {
  const save = e.target.closest("[data-save-note]");
  if (save) {
    const m = msgStore[+save.dataset.saveNote];
    const q = msgStore[+save.dataset.saveNote - 1]?.text || "";
    await API.addNote({ course: state.nb.course, title: q.slice(0, 80) || "Saved answer", text: noteText(m), chat_id: state.chatId, lesson_id: lessonId || undefined });
    m.saved = true; renderMessages(); toast("Saved to Notes");
    return;
  }
  const rt = e.target.closest("[data-retry]");
  if (rt) { const i = +rt.dataset.retry, text = msgStore[i].retry; msgStore.splice(i - 1, 2); renderMessages(); return sendMessage(text); }
  const fb = e.target.closest("[data-fb]");
  if (fb) {
    const [i, v] = fb.dataset.fb.split(":").map(Number), m = msgStore[i];
    m.useful = v === 1;
    await API.feedback({ chat_id: state.chatId, message_index: i, useful: m.useful, model: m.model });
    renderMessages(); return toast("Thanks for the feedback!");
  }
  const cite = e.target.closest("[data-cite]");
  if (cite) {
    const [i, j] = cite.dataset.cite.split(":").map(Number), c = msgStore[i].citations[j];
    const s = state.sources.find(x => (c.source_id && x.id === c.source_id) || x.name === c.source);
    return s ? openPreview(s.id, c.page, { quote: c.quote, match: c.match }) : toast(`${c.source}${c.page ? ", page " + c.page : ""}: “${(c.snippet || "").slice(0, 140)}”`);
  }
  const wb = e.target.closest("[data-chat-widget]");
  if (wb) { const [i, j] = wb.dataset.chatWidget.split(":").map(Number); return openWidget(msgStore[i].widgets[j]); }
  const cc = e.target.closest("[data-concept]");
  if (cc) { const [i, j, k] = cc.dataset.concept.split(":").map(Number); return openConcept(cc, msgStore[i].widgets[j].concepts[k], msgStore[i]?.text || ""); }
  const qc = e.target.closest("[data-qc]");
  if (qc) return answerQuickCheck(qc);
  const clAct = e.target.closest("[data-cl-action]");
  if (clAct) return handleChecklistStep(clAct.dataset.clSid, clAct.dataset.clStep, { action: clAct.dataset.clAction }, clAct.dataset.clTitle, clAct);
  const clTog = e.target.closest("[data-cl-toggle]");
  if (clTog) {
    const idx = clTog.dataset.clToggle.lastIndexOf(":");
    const sid = clTog.dataset.clToggle.slice(0, idx), stepId = clTog.dataset.clToggle.slice(idx + 1);
    return handleChecklistStep(sid, stepId, { done: clTog.dataset.clDone !== "1" }, "", clTog);
  }
}));

/* Xác nhận hoặc tự đánh dấu từng bước trong session checklist (trợ lý chỉ đề xuất, người học xác nhận mới tick) */
async function handleChecklistStep(sessionId, stepId, payload, stepTitle, btn) {
  if (!sessionId || !stepId) return;
  if (btn) btn.disabled = true;
  try {
    const r = await API.updateChecklistStep(sessionId, stepId, payload);
    const updatedPlan = r?.plan;
    if (updatedPlan) {
      for (const m of msgStore) {
        for (const w of m.widgets || []) {
          if (w.kind === "checklist" && (!w.session_id || w.session_id === sessionId)) {
            w.items = updatedPlan.items || w.items;
            w.goal_reached = !!updatedPlan.goal_reached;
          }
        }
      }
      renderMessages();
    }
    if (payload.action === "confirm") {
      toast(stepTitle ? `Confirmed “${stepTitle}”` : "Step confirmed");
    } else if (payload.action === "reject") {
      toast("No worries — let's keep practicing this step");
      if (stepTitle && typeof chatComposer?.setText === "function") {
        chatComposer.setText(`I'm not quite confident on "${stepTitle}" yet — could you explain it another way or give me a quick example?`);
      }
    }
    if (r?.goal_reached_widget) {
      showGoalBar(toWidget(r.goal_reached_widget));
      celebrate();
    }
  } catch (err) {
    if (btn) btn.disabled = false;
    throw err;
  }
}

/* Quick check trong bài học: chấm ở server (MCQ chấm ngay, câu tự luận do AI chấm theo nghĩa + cập nhật mức thành thạo) */
async function answerQuickCheck(btn) {
  const [i, j] = btn.dataset.qc.split(":").map(Number), w = msgStore[i].widgets[j];
  const body = { note_id: w.note_id, node_id: w.node_id, course: w.source_course || state.nb.course, concept: w.concept, question: w.question, expected_answer: w.expected_answer };
  const isMcq = "qcOpt" in btn.dataset;
  if (isMcq) Object.assign(body, { selected_index: +btn.dataset.qcOpt, answer_index: w.answer_index });
  else { const v = $(`[data-qc-input="${i}:${j}"]`).value.trim(); if (!v) return toast("Type an answer first"); body.student_answer = v; }
  const prevText = btn.textContent;
  btn.disabled = true;
  if (!isMcq) btn.textContent = "Grading…";
  try {
    const r = await API.quickCheck(body);
    w.result = { correct: !!(r.correct ?? r.isCorrect), feedback: r.feedback || "", graded_by: r.graded_by || null };
    renderMessages();
  } catch (err) {
    btn.disabled = false;
    if (!isMcq) btn.textContent = prevText;
    throw err;
  }
}

/* Khái niệm mới: bấm chữ gạch chân hoặc chip -> hiện giải thích ngắn + Learn more / Save */
let conceptPop = null;
function closeConceptPop() {
  if (!conceptPop) return;
  try { if (conceptPop.matches?.(":popover-open")) conceptPop.hidePopover?.(); } catch {}
  conceptPop.remove();
  conceptPop = null;
}
function positionConceptPop(pop, chip) {
  const r = chip.getBoundingClientRect();
  const pw = pop.offsetWidth || 300, ph = pop.offsetHeight || 130;
  const left = Math.max(8, Math.min(innerWidth - pw - 8, r.left));
  const below = r.bottom + ph + 8 < innerHeight;
  const top = below ? r.bottom + 6 : Math.max(8, r.top - ph - 6);
  pop.style.left = left + "px";
  pop.style.top = top + "px";
}
function openConcept(chip, c, msgText = "") {
  if (!c) return;
  const sameChip = conceptPop && conceptPop._anchor === chip;
  closeConceptPop();
  if (sameChip) return;

  const pop = document.createElement("div");
  pop.className = "card concept-pop open";
  pop._anchor = chip;
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", c.term || "Concept explanation");
  const canSave = !isGuest();
  const needsExplain = !c._explained;
  pop.innerHTML = `<div class="concept-pop-head"><b>${esc(c.term)}</b><button type="button" class="icon-btn concept-pop-close" data-c-close aria-label="Close">&times;</button></div>
    <p class="muted small" data-c-body>${needsExplain ? `<span class="spinner" style="width:14px;height:14px;vertical-align:middle;margin-right:6px"></span>Explaining “${esc(c.term)}”…` : esc(c.short_explanation || "")}</p>
    <div class="actions" style="margin:0">${canSave ? `<button type="button" class="btn small" data-c-save ${needsExplain ? "disabled" : ""}>${ico("bookmark")}Save</button>` : ""}<button type="button" class="btn primary small" data-c-learn>Learn more</button></div>`;
  document.body.append(pop);
  conceptPop = pop;
  positionConceptPop(pop, chip);

  if (needsExplain) {
    API.explainConcept(c.term, state.nb?.course || "", msgText.slice(0, 800))
      .then((res) => {
        const exp = (res?.explanation || c.short_explanation || `Key concept: ${c.term}`).trim();
        c.short_explanation = exp;
        c._explained = true;
        if (conceptPop !== pop) return;
        const bodyEl = $("[data-c-body]", pop);
        if (bodyEl) bodyEl.textContent = exp;
        const saveBtn = $("[data-c-save]", pop);
        if (saveBtn) saveBtn.disabled = false;
        positionConceptPop(pop, chip);
      })
      .catch(() => {
        const fallback = c.short_explanation || `Click "Learn more" to get a detailed explanation of "${c.term}".`;
        if (conceptPop !== pop) return;
        const bodyEl = $("[data-c-body]", pop);
        if (bodyEl) bodyEl.textContent = fallback;
        const saveBtn = $("[data-c-save]", pop);
        if (saveBtn) saveBtn.disabled = false;
        positionConceptPop(pop, chip);
      });
  }

  pop.onclick = safe(async (e) => {
    e.stopPropagation();
    if (e.target.closest("[data-c-close]")) return closeConceptPop();
    if (e.target.closest("[data-c-save]")) {
      const into = state.nb?.course || c.default_notebook || "Little Facts";
      await API.saveConcept({ term: c.term, explanation: c.short_explanation, notebook: into, chat_id: state.chatId });
      closeConceptPop(); toast(`Saved “${c.term}” to ${into} notes`);
    }
    if (e.target.closest("[data-c-learn]")) {
      const d = isGuest() ? null : await API.discoverConcept(c.term, state.nb?.course || "GENERAL").catch(() => null);
      closeConceptPop(); startNewChat(); setMode("tutor"); sendMessage(d?.initial_prompt || `Explain "${c.term}" clearly with a short example.`);
    }
  });
}
document.addEventListener("mousedown", (e) => {
  if (conceptPop && !e.target.closest(".concept-pop, [data-concept]")) closeConceptPop();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeConceptPop(); });

/* Chọn chữ trong câu trả lời -> thanh nhỏ: "Save to note" / "Explain more" */
const selBar = Object.assign(document.createElement("div"), { className: "card concept-pop", popover: "manual" });
selBar.style.flexDirection = "row"; selBar.style.width = "auto"; selBar.style.padding = "6px";
selBar.innerHTML = `<button type="button" class="btn small ghost" data-sel="save">${ico("bookmark")}Save to note</button><button type="button" class="btn small ghost" data-sel="explain">${ico("sparkle")}Explain more</button>`;
document.body.append(selBar);
messagesEl.addEventListener("mouseup", () => setTimeout(() => {
  const s = getSelection(), text = s.toString().trim();
  if (!text || text.length < 3 || !s.anchorNode?.parentElement?.closest(".msg.bot .md")) return selBar.hidePopover?.();
  selBar.dataset.text = text.slice(0, 2000);
  $("[data-sel=save]", selBar).hidden = !state.nb?.course || isGuest();
  selBar.showPopover();
  const r = s.getRangeAt(0).getBoundingClientRect();
  selBar.style.left = Math.max(8, Math.min(innerWidth - selBar.offsetWidth - 8, r.left)) + "px";
  selBar.style.top = Math.max(8, r.top - selBar.offsetHeight - 6) + "px";
}));
document.addEventListener("mousedown", (e) => { if (!e.target.closest(".concept-pop")) { if (selBar.matches(":popover-open")) selBar.hidePopover(); } });
selBar.addEventListener("click", safe(async (e) => {
  const b = e.target.closest("[data-sel]"); if (!b) return;
  const text = selBar.dataset.text; selBar.hidePopover();
  if (b.dataset.sel === "save") { await API.addNote({ course: state.nb.course, title: text.slice(0, 60), text, chat_id: state.chatId }); return toast("Saved to Notes"); }
  sendMessage(`Explain this in more detail: "${text}"`);
}));

/* Widget lớn mở trong hộp thoại */
function openWidget(w) {
  if (w.kind === "flashcards") return showFlashcards(openSheet(w.topic, ""), w.cards.map(c => ({ front: c.front, back: c.back })));
  if (w.kind === "quiz") return runReview(openSheet(w.topic, ""), w.questions.map(q => ({ type: "mcq", question: q.question, options: q.options, answer_index: q.answer_index, explanation: q.explanation })), true);
  if (w.kind === "roadmap") return openSheet(w.topic, `<ol class="timeline">${w.steps.map(s => `<li><span class="dot" aria-hidden="true"></span><div><b>${esc(s.title)}</b><small>${s.after.length ? "After: " + esc(s.after.join(", ")) : "Start here"}</small></div></li>`).join("")}</ol>`);
  if (state.nb?.course) return navigate(`#/nb/${state.nb.id}/map`);   // bản đồ đầy đủ ở tab Map
  openSheet(w.topic, knowledgeMapSVG(w));
}

/* Bản đồ kiến thức: khái niệm xếp trên vòng tròn, đường nối = liên kết. Tên đầy đủ trong <title>. */
function knowledgeMapSVG(w) {
  if (!w.nodes.length) return `<p class="muted">No linked concepts yet. They appear as you save notes and finish lessons.</p>`;
  const n = w.nodes.length, r = n > 1 ? 130 : 0, pos = {};
  w.nodes.forEach((v, k) => { const a = 2 * Math.PI * k / n - Math.PI / 2; pos[v.id] = [210 + r * Math.cos(a), 165 + r * Math.sin(a)]; });
  const lines = w.edges.map(e => `<line x1="${pos[e.from][0]}" y1="${pos[e.from][1]}" x2="${pos[e.to][0]}" y2="${pos[e.to][1]}"/>`).join("");
  const dots = w.nodes.map(v => { const [x, y] = pos[v.id], label = v.label.length > 22 ? v.label.slice(0, 21) + "…" : v.label;
    return `<g><title>${esc(v.label)}</title><circle cx="${x}" cy="${y}" r="6"/><text x="${x}" y="${y + 20}" text-anchor="middle">${esc(label)}</text></g>`; }).join("");
  return `<svg class="kmap" viewBox="0 0 420 340" role="img" aria-label="Knowledge map: ${n} concepts, ${w.edges.length} links">${lines}${dots}</svg>`;
}

/* =====================================================================
 * NOTES – điều NGƯỜI HỌC chọn giữ lại (giấy kẻ dòng). Đồ thị nằm ở tab Map (js/map.js).
 * ===================================================================== */
const renderNotes = safe(async () => {
  const pane = $("#notesPane"), nb = state.nb;
  pane.innerHTML = `<div class="notes-head"><p class="muted small grow">What you chose to keep. The ideas the assistant tracks are on the <a href="#/nb/${esc(nb.id)}/map">Map</a>.</p>
      <button type="button" class="btn small" data-share-notes>${ico("people")}Share notes</button></div>
    <div id="notesBody"><span class="spinner"></span></div>`;
  const body = $("#notesBody");
  const notes = await API.listNotes(nb.course);
  if (state.nb !== nb) return;
  body.innerHTML = notes.map(n => `<article class="note ruled">
      ${n.title ? `<h3>${esc(n.title)}</h3>` : ""}<div class="md">${richText(n.text || n.main_theory || "")}</div>
      <div class="note-foot">${(n.tags || []).map(t => `<span class="chip">${esc(t)}</span>`).join("")}${n.is_finalized ? `<span class="chip green">Lesson summary</span>` : ""}
        <span class="grow"></span><small class="muted">${esc((n.created_at || n.created || "").slice(0, 10))}</small>
        <button type="button" class="icon-btn" data-del-note="${esc(n.id)}" aria-label="Delete note" title="Delete">${ico("trash")}</button></div></article>`).join("")
    || `<div class="empty-state ruled card"><span class="hand">No notes yet</span>Press <b>Save to notes</b> under an answer, or select text in an answer to save just that part.</div>`;
  typesetMath(body);
});
$("#notesPane").addEventListener("click", safe(async (e) => {
  const d = e.target.closest("[data-del-note]");
  if (d) { if (!(await ask("Delete this note?", "It will be removed from this notebook."))) return; await API.deleteNote(d.dataset.delNote); return renderNotes(); }
  if (e.target.closest("[data-share-notes]")) return shareDialog("notes");   // js/community.js
}));

/* =====================================================================
 * REVIEW – thẻ đến hạn (SM-2) + bài luyện nhanh (server tạo và chấm)
 * ===================================================================== */
const renderReviewHome = safe(async () => {
  const pane = $("#reviewPane"), nb = state.nb;
  pane.innerHTML = `<span class="spinner"></span>`;
  const due = await API.dueFlashcards(nb.course);
  if (state.nb !== nb) return;
  pane.innerHTML = `<div class="card" style="margin-bottom:14px"><div class="card-head"><h2 class="hand">Flashcards due</h2></div>
      ${due.length ? `<p>${plural(due.length, "card")} ready to review.</p><div class="actions"><button type="button" class="btn primary" data-start-cards>${ico("cards")}Review cards</button></div>`
        : `<p class="muted">Nothing due. Cards come back here when it's time to see them again.</p>`}</div>
    <div class="card"><div class="card-head"><h2 class="hand">Practice quiz</h2></div>
      <p class="muted">A short mix of questions from your notes and finished lessons. Your score updates your roadmap.</p>
      <div class="actions"><button type="button" class="btn primary" data-start-quiz>${ico("recall")}Start a quiz</button></div></div>`;
  pane.onclick = (e) => {
    if (e.target.closest("[data-start-cards]")) return startCards(due);
    if (e.target.closest("[data-start-quiz]")) return startQuiz();
  };
});
const startCards = safe(async (due) => {
  due ||= await API.dueFlashcards(state.nb.course);
  if (!due.length) return toast("No flashcards are due right now");
  showFlashcards($("#reviewPane"), due, true);
});
const startQuiz = safe(async () => {
  const pane = $("#reviewPane");
  pane.innerHTML = `<span class="spinner"></span> Writing your questions…`;
  const set = await API.makeReview(state.nb.course, "mix", 6);
  if (!set.items?.length) { pane.innerHTML = `<div class="empty-state card ruled"><span class="hand">Not enough to quiz you on yet</span>Save a few notes or finish a lesson first.</div>`; return; }
  runReview(pane, set.items);
});

/* Thẻ ghi nhớ. srs = true: thẻ thật từ server -> nút Again/Hard/Good/Easy gửi POST /api/flashcards/review */
function showFlashcards(box, cards, srs = false) {
  let i = 0, flipped = false;
  const draw = () => {
    if (i >= cards.length) { box.innerHTML = `<div class="empty-state"><span class="hand">All done!</span>See you at the next review.</div>`; if (srs) box.onclick = null; return; }
    const c = cards[i];
    box.innerHTML = `<button type="button" class="flash ${flipped ? "back turn" : ""}" data-flip>${esc(flipped ? c.back : c.front)}</button>
      <p class="muted center small" style="margin-top:8px">${i + 1} / ${cards.length} · tap the card to flip</p>
      ${srs && flipped ? `<div class="rate-row">${["again", "hard", "good", "easy"].map(r => `<button type="button" class="btn small ${r === "good" ? "primary" : ""}" data-rate="${r}">${r[0].toUpperCase() + r.slice(1)}</button>`).join("")}</div>`
        : !srs ? `<div class="rate-row"><button type="button" class="btn small" data-step="-1" aria-label="Previous">${ico("arrow-left")}</button><button type="button" class="btn small" data-step="1" aria-label="Next">${ico("arrow-right")}</button></div>` : ""}`;
  };
  box.onclick = safe(async (e) => {
    if (e.target.closest("[data-flip]")) { flipped = !flipped; return draw(); }
    const st = e.target.closest("[data-step]"); if (st) { i = (i + +st.dataset.step + cards.length) % cards.length; flipped = false; return draw(); }
    const r = e.target.closest("[data-rate]"); if (r) { await API.reviewFlashcard(cards[i].id, r.dataset.rate); i++; flipped = false; draw(); }
  });
  draw();
}

/* Bài luyện: mcq / truefalse / short / connect. Nộp một lần -> server chấm (POST /api/review/grade).
   local = true: quiz do trợ lý tạo trong chat -> chấm ngay tại chỗ (mcq) */
function runReview(box, items, local = false) {
  const answers = items.map(() => null);
  box.innerHTML = items.map((it, i) => `<div class="review-q" data-q="${i}"><b>${i + 1}. ${esc(it.question)}</b>${
      it.type === "mcq" ? it.options.map((o, k) => `<button type="button" class="option" data-ans="${i}" data-val="${k}">${esc(o)}</button>`).join("")
    : it.type === "truefalse" ? `<div class="two">${[true, false].map(v => `<button type="button" class="option" data-ans="${i}" data-val="${v}">${v ? "True" : "False"}</button>`).join("")}</div>`
    : it.type === "short" ? `<label class="field"><span class="sr">Your answer</span><input data-short="${i}" maxlength="300" placeholder="Your answer"></label>`
    : it.terms.map((t, k) => `<div class="connect-row"><span>${esc(t)}</span><select data-conn="${i}:${k}" aria-label="Meaning of ${esc(t)}"><option value="">Pick a meaning…</option>${it.meanings.map((m, x) => `<option value="${x}">${esc(m)}</option>`).join("")}</select></div>`).join("")
    }<div class="q-result"></div></div>`).join("")
    + `<div class="actions"><button type="button" class="btn primary" data-submit-review>${ico("check")}Check my answers</button></div>`;
  box.onclick = safe(async (e) => {
    if (e.target.closest("[data-review-home]")) return renderReviewHome();
    const o = e.target.closest("[data-ans]");
    if (o && !o.disabled) {
      const i = +o.dataset.ans;
      answers[i] = items[i].type === "truefalse" ? o.dataset.val === "true" : +o.dataset.val;
      $$(`[data-ans="${i}"]`, box).forEach(x => x.classList.toggle("picked", x === o));
      return;
    }
    const submitBtn = e.target.closest("[data-submit-review]");
    if (!submitBtn) return;
    items.forEach((it, i) => {
      if (it.type === "short") answers[i] = $(`[data-short="${i}"]`, box).value.trim();
      if (it.type === "connect") answers[i] = it.terms.map((_, k) => { const v = $(`[data-conn="${i}:${k}"]`, box).value; return v === "" ? null : +v; });
    });
    const left = answers.filter(a => a === null || a === "" || (Array.isArray(a) && a.includes(null))).length;
    if (left) return toast(`Answer ${left === 1 ? "the last question" : `the ${left} remaining questions`} first`);
    const hasShort = items.some(it => it.type === "short");
    const prevHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.textContent = hasShort && !local ? "AI grading written answers…" : "Checking…";
    let graded;
    try {
      graded = local ? items.map((it, i) => ({ correct: answers[i] === it.answer_index, explanation: it.explanation }))
                     : (await API.gradeReview(state.nb.course, items, answers)).graded;
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = prevHtml;
      throw err;
    }
    graded.forEach((g, i) => {
      $$(`[data-q="${i}"] button, [data-q="${i}"] input, [data-q="${i}"] select`, box).forEach(x => (x.disabled = true));
      if (items[i].type === "mcq") $$(`[data-ans="${i}"]`, box)[items[i].answer_index]?.classList.add("right");
      const mainMsg = g.graded_by === "ai"
        ? (g.feedback || g.detail || g.explanation || "")
        : (g.explanation || g.feedback || g.detail || "");
      const refHint = g.graded_by === "ai" && !g.correct && g.explanation && g.explanation !== mainMsg
        ? `<br><small class="muted">Reference: ${esc(g.explanation)}</small>` : "";
      const aiBadge = g.graded_by === "ai" ? ` <span class="chip">AI graded</span>` : "";
      $(`[data-q="${i}"] .q-result`, box).innerHTML = `<div class="notice ${g.correct ? "ok" : "warn"}" style="margin-top:8px">${ico(g.correct ? "check" : "alert")}<span><b>${g.correct ? "Correct." : "Not quite."}</b>${aiBadge} ${esc(mainMsg)}${refHint}</span></div>`;
    });
    const score = graded.filter(g => g.correct).length;
    submitBtn.closest(".actions").innerHTML = `<b class="grow">You got ${score} / ${items.length}.</b>${local ? "" : `<button type="button" class="btn" data-review-home>Done</button>`}`;
  });
}
