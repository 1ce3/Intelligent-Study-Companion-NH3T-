/* =====================================================================
 * js/notebook.js – chế độ NOTEBOOK của một môn (#/nb/<id>[/<studioTab>])
 *   Cột trái  : Sources (tệp của môn) + danh sách chat của môn
 *   Cột giữa  : hội thoại + ô chat (model, 📎, Answer/Tutor) • 📌 lưu câu trả lời thành ghi chú
 *   Cột phải  : Studio – Quiz · Flashcards · Notes · Resources • "Plan this course" • khung xem trích dẫn
 *   Thanh tiêu đề: nút ẩn/hiện cột Sources và Studio (phím "]" = chế độ tập trung chỉ còn chat), xóa notebook
 *   Dưới mỗi câu trả lời: 📌 lưu ghi chú • 👍/👎 đánh giá (POST /api/feedback – dữ liệu cho R8)
 * Notebook "General" (course = null) = chatbot thường: KHÔNG có Sources, Quiz, Flashcards, "Plan this course".
 *   Câu hỏi theo môn -> banner mở notebook môn đó; câu hỏi lập kế hoạch -> nút mở Plan; còn lại trả lời bình thường.
 * Notebook CỘNG ĐỒNG (#/nb/c<id>, course = "community:<id>", js/community.js): chỉ đọc – tệp + ghi chú bản sao của người đăng,
 *   không thêm tệp, không "Plan this course"; nút Details (đánh giá, báo cáo) và Remove (bỏ khỏi thư viện).
 * [BACKEND] Luồng gửi một tin nhắn (sendMessage):
 *   1. Mỗi tệp đính kèm -> POST /api/attachments -> lấy id
 *   2. POST /api/chat {message, chat_id, course, source_ids, model, mode, attachment_ids}
 *   3. Hiện reply + nhãn route + model + trích dẫn + cảnh báo.
 *      - plan_draft -> thẻ "Review & approve" dẫn sang Plan (KHÔNG tự ghi vào lịch)
 *      - course (khi đang ở General) -> banner đề nghị chuyển chat sang notebook của môn đó (PATCH /api/chats/:id)
 * ===================================================================== */

const messagesEl = $("#messages");
const viewNb = $("#view-notebook");
let msgStore = [];               // các tin nhắn đang hiển thị (để nút "Save to notes" và chip trích dẫn lấy dữ liệu theo vị trí)
let studioTab = "quiz";

const chatComposer = createComposer($("#chatComposer"), {
  placeholder: "Ask about this course, plan your week, or check deadlines…",
  onSubmit: ({ text, attachments }) => sendMessage(text, attachments),
});

/* ---------- tải chế độ ---------- */
async function loadNotebook(id, tab) {
  const nb = notebookById(id);
  if (!nb) { toast("Notebook not found"); return navigate("#/home"); }
  if (state.nb !== nb) {         // đổi notebook -> chat mới, tick sẵn mọi tệp của môn này
    state.nb = nb; startNewChat(); closeCite();
    await loadSources();
    if (nb.community) await loadCommunityCopy(nb);   // tệp + ghi chú bản sao của notebook cộng đồng (js/community.js)
    selectAllVisible();
  }
  if (tab) { studioTab = tab; setPane("studio"); }
  // General: gỡ hẳn phần dựa trên tài liệu (Sources, Quiz, Flashcards) – kể cả khi mở bằng URL #/nb/general/quiz
  const general = !nb.course;
  $(".nb-sources").hidden = general;
  $$('[data-studio-tab="quiz"], [data-studio-tab="flashcards"]').forEach(t => (t.hidden = general));
  $('[data-pane-btn="sources"]').textContent = general ? "Chats" : "Sources";
  if (general && (studioTab === "quiz" || studioTab === "flashcards")) studioTab = "notes";
  $("#chatComposer textarea").placeholder = general ? "Ask anything…" : "Ask about this course, plan your week, or check deadlines…";
  setTitle(nb.name);
  renderNotebookActions();
  $("#planCourseBtn").hidden = general || !!nb.community;   // General và notebook cộng đồng không tạo kế hoạch
  await Promise.all([loadSources(), renderChatList()]);
  renderStudio();
}
loaders.notebook = loadNotebook;

// Chat thuộc notebook nào: folder = tên môn (notebook cộng đồng: "community:<id>"); folder không khớp môn nào (hoặc rỗng) -> General
const chatInNotebook = (c) => state.nb.course ? c.folder === state.nb.course
  : !state.courses.some(x => x.name === c.folder) && !isCommunityCourse(c.folder);
async function renderChatList() {
  const list = (await API.listChats()).filter(chatInNotebook);
  $("#chatList").innerHTML = list.map(c => `<li data-chat="${c.id}" class="${state.chatId == c.id ? "on" : ""}">${ico("chat")}${esc(c.title)}</li>`).join("")
    || `<li class="muted">No chats yet</li>`;
}
$("#chatList").addEventListener("click", (e) => { const li = e.target.closest("[data-chat]"); if (li) { openChat(li.dataset.chat); setPane("chat"); } });
$("#newChatBtn").onclick = () => { startNewChat(); renderChatList(); setPane("chat"); chatComposer.focus(); };

/* ---------- ẩn/hiện cột (màn rộng) + xóa notebook ----------
   [FRONTEND] Class .hide-left / .hide-right trên #view-notebook; CSS tự chia lại lưới. Lưu trong localStorage.
   [BACKEND]  Xóa notebook: DELETE /api/courses/:id (General không xóa được). */
const PANES_KEY = "sc.nbPanes";
function applyPanes(p) {
  viewNb.classList.toggle("hide-left", !!p.hideLeft);
  viewNb.classList.toggle("hide-right", !!p.hideRight);
  lsSet(PANES_KEY, JSON.stringify(p));
  $$("[data-toggle-pane]").forEach(b => b.classList.toggle("on", !p[b.dataset.togglePane]));
}
const panes = () => { try { return JSON.parse(lsGet(PANES_KEY)) || {}; } catch { return {}; } };
function toggleFocusMode() {     // phím "]": ẩn cả hai cột phụ, bấm lại để hiện
  const p = panes(), focus = !(p.hideLeft && p.hideRight);
  (typeof pageTransition === "function" ? pageTransition : (f) => f())(() => applyPanes({ hideLeft: focus, hideRight: focus }));
}
function renderNotebookActions() {
  $("#pageActions").innerHTML = `
    <button class="chip" data-toggle-pane="hideLeft" title="Show / hide ${state.nb.course ? "Sources & chats" : "chats"}">${ico("panel")}${state.nb.course ? "Sources" : "Chats"}</button>
    <button class="chip" data-toggle-pane="hideRight" title="Show / hide Studio">${ico("panel")}Studio</button>
    <button class="chip" data-focus title="Focus mode: chat only ( ] )">${ico("focus")}Focus</button>
    ${state.nb.community ? `<button class="chip" data-cdetail="${state.nb.community}" title="Rating, files and author">${ico("people")}Details</button>
        <button class="chip danger" data-unsave-nb title="Remove from your library (the shared notebook is not deleted)">Remove</button>`
      : state.nb.course ? `<button class="chip danger" data-del-nb title="Delete this notebook" aria-label="Delete this notebook">${ico("trash")}</button>` : ""}`;
  applyPanes(panes());
}
$("#pageActions").addEventListener("click", safe(async (e) => {
  if (current.view !== "notebook") return;
  const t = e.target.closest("[data-toggle-pane]");
  if (t) { const p = panes(); p[t.dataset.togglePane] = !p[t.dataset.togglePane]; return pageTransition(() => applyPanes(p)); }
  if (e.target.closest("[data-focus]")) return toggleFocusMode();
  const det = e.target.closest("[data-cdetail]");
  if (det) return openCommunityDetail(+det.dataset.cdetail);
  if (e.target.closest("[data-unsave-nb]")) {        // bỏ notebook cộng đồng khỏi thư viện (bản đăng không bị xóa)
    await API.unsaveCommunity(state.nb.community);
    toast(`Removed “${state.nb.name}” from your library`);
    state.nb = null; await loadLibrary(); return navigate("#/community");
  }
  if (e.target.closest("[data-del-nb]")) {
    if (!confirm(`Delete the “${state.nb.name}” notebook? Its files, chats and notes may be removed.`)) return;
    await API.deleteCourse(state.nb.id);
    toast(`Deleted “${state.nb.name}”`);
    state.nb = null; await loadCourses(); navigate("#/home");
  }
}));
applyPanes(panes());

/* ---------- cột trên màn hẹp ---------- */
function setPane(p) { viewNb.dataset.pane = p; $$("[data-pane-btn]").forEach(b => b.classList.toggle("on", b.dataset.paneBtn === p)); }
$(".nb-panes-switch").onclick = (e) => { const b = e.target.closest("[data-pane-btn]"); if (b) setPane(b.dataset.paneBtn); };
setPane("chat");

/* =====================================================================
 * CHAT
 * ===================================================================== */
const ROUTE_LABEL = { retrieval: "Document search", planner: "Study planner", deadline: "Deadline tool",
                      quiz: "Quiz generator", clarify: "Needs clarification", refuse: "Declined",
                      chat: "General chat", redirect: "Redirect" };

const emptyNote = () => `<div class="empty-note">${state.nb?.community
  ? `Ask anything about <b>${esc(state.nb.name)}</b>. Answers use the files its author shared – no need to upload or explain the course yourself.`
  : state.nb?.course
  ? `Ask anything about <b>${esc(state.nb.name)}</b>. Answers use the sources ticked on the left.`
  : "Ask anything here. Course questions are sent to that course's notebook, planning questions to the Plan page. This chat doesn't use your files or make quizzes."}<br>
  Switch <b>Tutor</b> on to be guided step by step instead of getting the answer straight away. Use the paperclip ${ico("clip")} to attach a file or image to one message.</div>`;

/* [FRONTEND] HTML của một tin nhắn. i = vị trí trong msgStore (dùng cho nút "Save to notes" và chip trích dẫn). */
function messageHTML(m, i) {
  if (m.role === "user") {
    const atts = (m.attachments || []).map(a => a.url && a.kind === "image"
      ? `<img class="msg-img" src="${esc(a.url)}" alt="${esc(a.name)}">`
      : `<span class="msg-file">${ico("file")}${esc(a.name)}</span>`).join("");
    return `<div class="msg user"><div class="bubble">${atts ? `<div class="msg-atts">${atts}</div>` : ""}${esc(m.text).replace(/\n/g, "<br>")}</div></div>`;
  }
  if (m.typing) return `<div class="msg bot typing"><div class="bubble"><p>Thinking…</p></div></div>`;
  const modelName = state.models.find(x => x.id === m.model)?.label || m.model;
  const meta = (m.route ? `<span class="route route-${esc(m.route)}">${esc(ROUTE_LABEL[m.route] || m.route)}</span>` : "")
             + (m.mode === "tutor" ? `<span class="route">Tutor</span>` : "")
             + (m.model ? `<span class="model-tag" title="Model used">${ico("cpu")}${esc(modelName)}</span>` : "");
  const cites = (m.citations || []).map((c, j) =>
    `<button class="cite" data-cite="${i}:${j}" title="Show this passage">${ico("file")}${esc(c.source)}${c.page ? " · p." + esc(c.page) : ""}</button>`).join("");
  const plan = m.plan_draft ? `<div class="plan-card">
      <b>Draft plan · ${m.plan_draft.items.length} sessions</b><p class="muted">${esc(m.plan_draft.summary)}</p>
      <button class="send" data-open-draft="${i}">Review &amp; approve ${ico("arrow-right")}</button>
      <small class="muted">Nothing is added to your calendar until you approve.</small></div>`
    : m.redirect === "plan" ? `<div class="plan-card"><a class="send" href="#/plan">Open Plan ${ico("arrow-right")}</a></div>` : "";
  const actions = m.route !== "refuse" && !m.error
    ? `<div class="msg-actions"><button data-save-note="${i}" ${m.saved ? "disabled" : ""}>${m.saved ? `${ico("check")}Saved` : `${ico("bookmark")}Save to notes`}</button>
        <button data-fb="${i}:1" class="${m.useful === true ? "on" : ""}" title="Helpful" aria-label="Helpful">${ico("thumb-up")}</button>
        <button data-fb="${i}:0" class="${m.useful === false ? "on" : ""}" title="Not helpful" aria-label="Not helpful">${ico("thumb-down")}</button></div>` : "";
  return `<div class="msg bot"><div class="bubble">${meta ? `<div class="msg-meta">${meta}</div>` : ""}<p>${esc(m.text).replace(/\n/g, "<br>")}</p>
          ${cites ? `<div class="cites">${cites}</div>` : ""}
          ${m.warning ? `<div class="warning">${ico("alert")}<span>${esc(m.warning)}</span></div>` : ""}${plan}${actions}</div></div>`;
}
function renderMessages() {
  messagesEl.innerHTML = msgStore.map(messageHTML).join("") || emptyNote();
  messagesEl.scrollTop = messagesEl.scrollHeight;
}
function addMessage(m) { msgStore.push(m); renderMessages(); return m; }

function startNewChat() { state.chatId = null; msgStore = []; $("#moveBanner").hidden = true; renderMessages(); }

const openChat = safe(async (id) => {
  const c = await API.getChat(id);
  state.chatId = c.id; msgStore = c.messages; $("#moveBanner").hidden = true;
  renderMessages(); renderChatList();
});

let sending = false;
async function sendMessage(text, attachments = []) {
  if (sending) return toast("Please wait for the current answer");
  sending = true;
  addMessage({ role: "user", text, attachments: attachments.map(a => ({ name: a.file.name, kind: a.url ? "image" : "file", url: a.url })) });
  const typing = addMessage({ role: "assistant", typing: true });
  const isNew = !state.chatId;
  try {
    const uploaded = await Promise.all(attachments.map(a => API.uploadAttachment(a.file)));
    const r = await API.chat({ message: text, chat_id: state.chatId, course: state.nb.course, source_ids: state.nb.course ? selectedIds() : [],
                               model: state.model, mode: state.mode, attachment_ids: uploaded.map(u => u.id) });
    state.chatId = r.chat_id;
    Object.assign(typing, { typing: false, text: r.reply, route: r.route, model: r.model, mode: state.mode,
                            citations: r.citations, warning: r.warning, plan_draft: r.plan_draft, redirect: r.redirect });
    renderMessages();
    if (r.course && !state.nb.course) showMoveBanner(r.course);
    if (isNew) renderChatList();
  } catch (err) {
    Object.assign(typing, { typing: false, error: true, route: "refuse", text: "Sorry, something went wrong (" + err.message + "). Please try again." });
    renderMessages();
  } finally { sending = false; }
}

/* Banner "chuyển sang notebook môn X" – chỉ hiện ở General khi backend nhận ra môn */
function showMoveBanner(course) {
  const nb = notebookByCourse(course); if (!nb) return;
  const el = $("#moveBanner");
  el.innerHTML = `<span>This looks like a <b>${esc(course)}</b> question.</span>
    <button class="send" data-move="${esc(nb.id)}">Move to ${esc(course)} notebook</button><button class="pill-btn" data-move-dismiss>Keep here</button>`;
  el.hidden = false;
}
$("#moveBanner").onclick = safe(async (e) => {
  if (e.target.closest("[data-move-dismiss]")) return ($("#moveBanner").hidden = true);
  const b = e.target.closest("[data-move]"); if (!b) return;
  const nb = notebookById(b.dataset.move), chatId = state.chatId;
  await API.moveChat(chatId, nb.course);
  await navigate(`#/nb/${nb.id}`);
  await openChat(chatId);
  toast(`Chat moved to ${nb.name}`);
});

/* Các nút bên trong câu trả lời: lưu ghi chú, mở trích dẫn, mở bản nháp kế hoạch */
messagesEl.addEventListener("click", safe(async (e) => {
  const save = e.target.closest("[data-save-note]");
  if (save) {
    const m = msgStore[+save.dataset.saveNote];
    await API.addNote({ course: state.nb.course || "", text: m.text, citations: m.citations || [], chat_id: state.chatId });
    m.saved = true; renderMessages(); toast("Saved to Notes");
    pop($(`[data-studio-tab="notes"]`));
    if (studioTab === "notes") renderStudio();
    return;
  }
  // 👍/👎: ghi log đánh giá câu trả lời (route + model) cho tầng Observability & Evaluation (R8)
  const fb = e.target.closest("[data-fb]");
  if (fb) {
    const [i, v] = fb.dataset.fb.split(":").map(Number), m = msgStore[i];
    m.useful = v === 1;
    await API.feedback({ chat_id: state.chatId, message_index: i, useful: m.useful, route: m.route, model: m.model });
    renderMessages(); toast(m.useful ? "Thanks for the feedback!" : "Thanks – this helps us improve the answers");
    return;
  }
  const cite = e.target.closest("[data-cite]");
  if (cite) { const [i, j] = cite.dataset.cite.split(":").map(Number); return openCite(msgStore[i].citations[j]); }
  const draft = e.target.closest("[data-open-draft]");
  if (draft) openDraft(msgStore[+draft.dataset.openDraft].plan_draft);
}));

/* ---------- khung xem trích dẫn (cột Studio) ----------
   [BACKEND] Hiển thị source, page, snippet; nếu citation có url thì có nút mở tệp gốc (nên kèm #page=N cho PDF). */
function openCite(c) {
  const el = $("#citeViewer");
  el.innerHTML = `<div class="cite-head"><b>${ico("file")}${esc(c.source)}</b><button class="hide-btn" data-close-cite aria-label="Close">${ico("x")}</button></div>
    ${c.page ? `<small class="muted">Page ${esc(c.page)}</small>` : ""}
    <blockquote>${esc(c.snippet || "No excerpt available.")}</blockquote>
    ${c.url ? `<a class="pill-btn" href="${esc(c.url)}" target="_blank" rel="noopener">Open file ${ico("external")}</a>` : `<small class="muted">The original file opens here once the backend provides a link.</small>`}`;
  el.hidden = false; setPane("studio");
}
function closeCite() { $("#citeViewer").hidden = true; }
$("#citeViewer").onclick = (e) => { if (e.target.closest("[data-close-cite]")) closeCite(); };

/* =====================================================================
 * STUDIO (quiz / flashcards / notes / resources)
 * [FRONTEND] Không có gì tự chạy ngầm: quiz/flashcards chỉ tạo khi bấm "Generate".
 * [BACKEND]  POST /api/quiz, POST /api/flashcards (source_ids đang tick), GET/DELETE /api/notes,
 *            GET /api/recommendations?course= (tab Resources – cùng nguồn với widget "Suggested for you" ở Home).
 * ===================================================================== */
$(".nb-studio .tabs").onclick = (e) => {
  const t = e.target.closest("[data-studio-tab]"); if (!t) return;
  e.preventDefault();
  history.replaceState(null, "", `#/nb/${state.nb.id}/${t.dataset.studioTab}`);
  studioTab = t.dataset.studioTab; closeCite(); renderStudio();
};
function renderStudio() {
  $$("[data-studio-tab]").forEach(t => { t.classList.toggle("active", t.dataset.studioTab === studioTab); t.href = `#/nb/${state.nb.id}/${t.dataset.studioTab}`; });
  const body = $("#studioBody");
  body.onclick = null;
  if (studioTab === "quiz" || studioTab === "flashcards") {
    body.innerHTML = `<p class="muted small">Generated from the ${selectedIds().length} source(s) ticked on the left.</p>
      <button class="send" id="generateBtn">Generate ${studioTab === "quiz" ? "quiz" : "flashcards"}</button>
      <div id="studioResult" class="studio-result"></div>`;
    $("#generateBtn").onclick = safe(generate);
  } else if (studioTab === "notes") return showNotes();
  else return showResources();
}
async function generate() {
  if (!state.nb.course) return;   // General không tạo quiz/flashcards
  const ids = selectedIds();
  if (!ids.length) return toast("Tick at least one source first");
  const out = $("#studioResult");
  out.innerHTML = `<div class="empty-note"><span class="spinner"></span> Generating…</div>`;
  studioTab === "quiz" ? showQuiz(await API.quiz(ids, 5)) : showFlashcards(await API.flashcards(ids, 6));
  stagger(out, ".quiz-q", 70);
}

/* Quiz trắc nghiệm – dùng chung cho Studio (luyện tập) và quiz nhận thưởng (js/rewards.js).
   - Câu có `answer` (Studio): chấm ngay khi bấm, như trước.
   - Câu KHÔNG có `answer` (quiz nhận thưởng – chỉ server biết đáp án): ghi lại lựa chọn; chọn đủ thì gọi
     onFinish(choices), hàm này trả về mảng đáp án đúng do server chấm -> tô đúng/sai. */
function showQuiz(qs, box = $("#studioResult"), onFinish) {
  let answered = 0, correct = 0;
  const choices = [];
  box.innerHTML = qs.map((q, i) => `<div class="quiz-q"><b>${i + 1}. ${esc(q.q)}</b>
    ${q.options.map((o, j) => `<button class="option" data-q="${i}" data-o="${j}">${esc(o)}</button>`).join("")}</div>`).join("")
    + `<div class="empty-note quiz-score"></div>`;
  const score = $(".quiz-score", box);
  box.onclick = async (e) => {
    const b = e.target.closest(".option"); if (!b || b.disabled) return;
    const q = qs[b.dataset.q], sib = $$(`[data-q="${b.dataset.q}"]`, box);
    sib.forEach(s => (s.disabled = true));
    pop(b);
    if (!("answer" in q)) {
      b.classList.add("picked"); choices[b.dataset.q] = +b.dataset.o;
      if (++answered < qs.length) return;
      score.innerHTML = `<span class="spinner"></span> Checking your answers…`;
      const right = await onFinish(choices);
      if (!right) return (score.textContent = "");
      $$(".option", box).forEach(o => { const i = +o.dataset.q, j = +o.dataset.o; o.classList.remove("picked");
        if (j === right[i]) o.classList.add("right"); else if (j === choices[i]) o.classList.add("wrong"); });
      score.textContent = "";
      return;
    }
    sib[q.answer].classList.add("right");
    if (+b.dataset.o !== q.answer) b.classList.add("wrong"); else correct++;
    if (++answered === qs.length) { score.textContent = `Score: ${correct} / ${qs.length}`; pop(score); }
  };
}

function showFlashcards(cards) {
  const box = $("#studioResult");
  let i = 0, flipped = false;
  const draw = () => {
    box.innerHTML = `<button class="flash ${flipped ? "flipped" : ""}" id="card">${esc(flipped ? cards[i].back : cards[i].front)}</button>
      <p class="muted center small">${i + 1} / ${cards.length} · click the card to flip</p>
      <div class="center"><button class="pill-btn" id="prev" aria-label="Previous card">${ico("arrow-left")}</button> <button class="pill-btn" id="next" aria-label="Next card">${ico("arrow-right")}</button></div>`;
    $("#card").onclick = () => { flipped = !flipped; draw(); $("#card").classList.add("turn"); };
    $("#prev").onclick = () => { i = (i - 1 + cards.length) % cards.length; flipped = false; draw(); };
    $("#next").onclick = () => { i = (i + 1) % cards.length; flipped = false; draw(); };
  };
  draw();
}

const showNotes = safe(async () => {
  const notes = await API.listNotes(state.nb.course || "");
  const body = $("#studioBody");
  // notebook cộng đồng: ghi chú của người đăng (chỉ đọc) ở trên, ghi chú riêng của tôi ở dưới
  const shared = state.nb.detail?.notes || [];
  body.innerHTML = (shared.length ? `<p class="muted small">From the author</p>` + shared.map(n => `<div class="note shared"><p>${esc(n.text).replace(/\n/g, "<br>")}</p></div>`).join("")
      + `<p class="muted small">Your notes</p>` : "")
    + notes.map(n => `<div class="note">
      <p>${esc(n.text).replace(/\n/g, "<br>")}</p>
      ${(n.citations || []).length ? `<div class="cites">${n.citations.map(c => `<span class="cite static">${esc(c.source)}${c.page ? " · p." + esc(c.page) : ""}</span>`).join("")}</div>` : ""}
      <div class="note-foot"><small class="muted">${esc(n.created || "")}</small><button class="hide-btn" data-del-note="${n.id}" aria-label="Delete note" title="Delete">${ico("trash")}</button></div>
    </div>`).join("") + (notes.length ? "" : `<div class="empty-note">No notes yet. Press <b>Save to notes</b> under an answer to keep it here.</div>`);
  body.onclick = safe(async (e) => {
    const d = e.target.closest("[data-del-note]"); if (!d) return;
    await API.deleteNote(d.dataset.delNote); showNotes();
  });
});

let studioRecs = [];
const showResources = safe(async () => {
  studioRecs = await API.recommendations(state.nb.tag || state.nb.course);   // notebook cộng đồng: theo thẻ môn thật
  $("#studioBody").innerHTML = `<p class="muted small">Videos, articles and study methods your assistant picked for ${esc(state.nb.name)}. Thumbs-down hides a suggestion.</p>`
    + (studioRecs.map(recCardHTML).join("") || `<div class="empty-note">No suggestions yet.</div>`);
  stagger($("#studioBody"), ".rec", 50);
});

/* "Plan this course": tạo bản nháp chỉ cho môn này -> sang Plan bước duyệt (không có ở General) */
$("#planCourseBtn").onclick = safe(async () => {
  const b = $("#planCourseBtn"); b.disabled = true;
  try {
    const d = await API.draftPlan({ source_ids: selectedIds(), course: state.nb.course, note: "" });
    state.planCourse = state.nb.course;
    openDraft(d);
  } finally { b.disabled = false; }
});
