/* =====================================================================
 * js/notebook.js – NOTEBOOK của một môn (#/nb/<id>[/<sub>])
 *   #/nb/<id>          : TỔNG QUAN – ô bắt đầu chat, Progress, Studio, chat cũ | Instructions, Sources, Memory
 *   #/nb/<id>/chat     : MÀN CHAT – cột Sources + chat cũ (ẩn được, có khung xem trích dẫn) | hội thoại
 *   #/nb/<id>/<module> : tổng quan + mở sẵn một công cụ Studio (recall | flashcards | notes | resources | plan; "quiz" = recall)
 * Notebook "General" (course = null) = chatbot thường: luôn ở màn chat, không Sources / Progress / Memory / Active recall.
 * Notebook CỘNG ĐỒNG (#/nb/c<id>, js/community.js): chỉ đọc – có Sources, chat, Studio; không Instructions / Memory / Progress.
 * Dưới mỗi câu trả lời: lưu ghi chú • 👍/👎 (POST /api/feedback – dữ liệu cho R8).
 * [BACKEND] Gửi tin nhắn: POST /api/attachments (từng tệp) -> POST /api/chat {message, chat_id, course, source_ids, model, mode, attachment_ids}.
 *           Tổng quan: GET/PUT /api/courses/:id/instructions, GET/PUT /api/courses/:id/memory, DELETE /api/memory/:id,
 *           GET /api/courses/:id/progress. Studio: /api/recall*, /api/flashcards, /api/notes, /api/recommendations (xem shared/api.js).
 * ===================================================================== */

const messagesEl = $("#messages");
const viewNb = $("#view-notebook");
let msgStore = [];               // các tin nhắn đang hiển thị (để nút "Save to notes" và chip trích dẫn lấy dữ liệu theo vị trí)

const chatComposer = createComposer($("#chatComposer"), {
  placeholder: "Ask about this course, plan your week, or check deadlines…",
  onSubmit: ({ text, attachments }) => sendMessage(text, attachments),
});
// ô ở trang tổng quan: gửi = mở chat mới rồi gửi luôn (như Claude Project)
const startComposer = createComposer($("#nbStartComposer"), {
  placeholder: "Start a new chat…",
  rows: 2,
  onSubmit: async ({ text, attachments }) => {
    startNewChat();
    await navigate(`#/nb/${state.nb.id}/chat`);
    sendMessage(text, attachments);
  },
});

/* ---------- tải chế độ ---------- */
const MODULE_ALIAS = { quiz: "recall" };   // link cũ #/nb/<id>/quiz vẫn chạy
const isCourseNb = () => !!state.nb?.course && !state.nb.community;   // notebook môn của chính người dùng
async function loadNotebook(id, sub) {
  const nb = notebookById(id);
  if (!nb) { toast("Notebook not found"); return navigate("#/home"); }
  if (state.nb !== nb) {         // đổi notebook -> chat mới, tick sẵn mọi tệp của môn này
    state.nb = nb; startNewChat(); closeCite();
    await loadSources();
    if (nb.community) await loadCommunityCopy(nb);   // tệp + ghi chú bản sao của notebook cộng đồng (js/community.js)
    selectAllVisible();
  }
  const general = !nb.course;
  sub = MODULE_ALIAS[sub] || sub;
  const screen = general || sub === "chat" ? "chat" : "overview";
  viewNb.dataset.screen = screen;
  $(".nb-sources").hidden = general;
  $('[data-pane-btn="sources"]').textContent = general ? "Chats" : "Sources & chats";
  $$("[data-course-only]", viewNb).forEach(el => (el.hidden = !isCourseNb()));
  $("#chatComposer textarea").placeholder = general ? "Ask anything…" : "Ask about this course, plan your week, or check deadlines…";
  setTitle(nb.name);
  renderNotebookActions();
  await Promise.all([loadSources(), renderChatList()]);
  if (screen === "overview") renderOverview();
  if (screen === "chat") { renderMessages(); chatComposer.focus?.(); }
  if (STUDIO_MODULES.some(m => m.id === sub)) openModule(sub);
}
loaders.notebook = loadNotebook;

// Chat thuộc notebook nào: folder = tên môn (notebook cộng đồng: "community:<id>"); folder không khớp môn nào (hoặc rỗng) -> General
const chatInNotebook = (c) => state.nb.course ? c.folder === state.nb.course
  : !state.courses.some(x => x.name === c.folder) && !isCommunityCourse(c.folder);
async function renderChatList() {
  if (isGuest()) {   // khách không có lịch sử chat trên server
    $("#chatList").innerHTML = $("#nbChats").innerHTML = `<li class="muted"><a href="#/welcome">Sign up</a> to keep your chats.</li>`; return;
  }
  const list = (await API.listChats()).filter(chatInNotebook);
  const html = list.map(c => `<li data-chat="${c.id}" class="${state.chatId == c.id ? "on" : ""}" tabindex="0">${ico("chat")}${esc(c.title)}</li>`).join("")
    || `<li class="muted">No chats yet</li>`;
  $("#chatList").innerHTML = html; $("#nbChats").innerHTML = html;
}
// bấm (hoặc Enter) một chat cũ: mở chat đó ở màn chat
const pickChat = async (e) => {
  const li = e.target.closest("[data-chat]"); if (!li || (e.type === "keydown" && e.key !== "Enter")) return;
  if (viewNb.dataset.screen !== "chat") await navigate(`#/nb/${state.nb.id}/chat`);
  await openChat(li.dataset.chat); setPane("chat");
};
["#chatList", "#nbChats"].forEach(s => { $(s).addEventListener("click", pickChat); $(s).addEventListener("keydown", pickChat); });
$("#newChatBtn").onclick = () => { startNewChat(); renderChatList(); setPane("chat"); chatComposer.focus(); };

/* ---------- TỔNG QUAN: tiến độ, chỉ dẫn, trí nhớ, lưới Studio ---------- */
const STATUS_LABEL = { learned: "Learned", learning: "Learning", not_started: "Not started" };
async function renderOverview() {
  renderStudioGrid($("#studioGrid"));
  if (!isCourseNb()) return;
  const id = state.nb.id;
  const [p, ins, mem] = await Promise.all([API.progress(id), API.getInstructions(id), API.memory(id)]);
  const done = p.concepts.filter(c => c.status === "learned").length;
  $("#nbProgress").innerHTML = `
    <p class="progress-line"><b class="num">${done} / ${p.concepts.length}</b> concepts learned
      ${p.next ? `· next up: <b>${esc(p.next.concept)}</b> <span class="muted">(${esc(p.next.why.toLowerCase())})</span>` : ""}</p>
    <ul class="concepts">${p.concepts.map(c => `<li class="concept c-${c.status}"><i aria-hidden="true"></i>${esc(c.name)}<span class="sr"> – ${STATUS_LABEL[c.status]}</span></li>`).join("")}</ul>
    <p class="legend-line muted small"><span><i class="concept-dot c-learned"></i>Learned</span><span><i class="concept-dot c-learning"></i>Learning</span><span><i class="concept-dot c-not_started"></i>Not started</span></p>
    <p class="muted small">Practise with Active recall to move concepts along.</p>
    ${p.milestones.length ? `<h4 class="sub-title">Milestones</h4><ul class="milestones">${p.milestones.map(m =>
      `<li class="${m.done ? "done" : ""}">${ico(m.done ? "check" : "clock")}<span>${esc(m.title)}</span><small class="muted num">${fmtDate(m.date, { month: "short", day: "numeric" })}</small></li>`).join("")}</ul>` : ""}
    ${p.next ? `<button type="button" class="pill-btn" data-module="recall">${ico("recall")}Practise ${esc(p.next.concept)}</button>` : ""}`;
  const ta = $("#nbInstructions"); if (document.activeElement !== ta) ta.value = ins.text;
  renderMemory(mem);
}
function renderMemory(mem) {
  const sw = $("#nbMemorySwitch");
  sw.setAttribute("aria-checked", mem.enabled); sw.dataset.on = mem.enabled;
  const KIND = { concept: "Understanding", preference: "Preference", milestone: "Milestone", learning_style: "Learning style" };
  $("#nbMemory").innerHTML = (mem.enabled ? "" : `<p class="muted small">Memory is off. The assistant won't remember anything new here.</p>`)
    + (mem.items.length ? `<ul class="memory-list">${mem.items.map(m => `<li><div><small class="muted">${KIND[m.kind] || m.kind}</small><p>${esc(m.text)}</p></div>
        <button type="button" class="hide-btn" data-forget="${m.id}" aria-label="Forget: ${esc(m.text)}" title="Forget">${ico("trash")}</button></li>`).join("")}</ul>`
      : `<p class="muted small">Nothing yet. The assistant notes what you understand and how you like to learn as you chat and practise.</p>`);
}
$("#nbMemory").addEventListener("click", safe(async (e) => {
  const b = e.target.closest("[data-forget]"); if (!b) return;
  await API.deleteMemory(b.dataset.forget); renderMemory(await API.memory(state.nb.id)); toast("Forgotten");
}));
$("#nbMemorySwitch").onclick = safe(async (e) => {
  const on = e.currentTarget.dataset.on !== "true";
  await API.setMemory(state.nb.id, on); renderMemory(await API.memory(state.nb.id));
});
// chỉ dẫn của notebook: lưu khi rời ô
$("#nbInstructions").addEventListener("change", safe(async (e) => {
  const s = $("#nbInstrStamp"); s.textContent = "Saving…";
  try { await API.saveInstructions(state.nb.id, e.target.value.trim()); s.textContent = "Saved"; setTimeout(() => (s.textContent = ""), 2000); }
  catch (err) { s.textContent = ""; throw err; }
}));
$("#nbProgress").addEventListener("click", (e) => { const b = e.target.closest("[data-module]"); if (b) openModule(b.dataset.module); });

/* ---------- thanh tiêu đề: về tổng quan, ẩn/hiện cột nguồn, Studio, xóa notebook ----------
   [FRONTEND] Class .hide-left trên #view-notebook ẩn cột nguồn ở màn chat. Lưu trong localStorage.
   [BACKEND]  Xóa notebook: DELETE /api/courses/:id (General không xóa được). */
const PANES_KEY = "sc.nbPanes";
function applyPanes(p) {
  viewNb.classList.toggle("hide-left", !!p.hideLeft);
  lsSet(PANES_KEY, JSON.stringify(p));
  $$("[data-toggle-pane]").forEach(b => b.classList.toggle("on", !p.hideLeft));
}
const panes = () => { try { return JSON.parse(lsGet(PANES_KEY)) || {}; } catch { return {}; } };
function toggleFocusMode() {     // phím "]": ẩn / hiện cột nguồn ở màn chat
  if (viewNb.dataset.screen !== "chat") return;
  const p = panes(); p.hideLeft = !p.hideLeft;
  pageTransition(() => applyPanes(p));
}
function renderNotebookActions() {
  const nb = state.nb, chat = viewNb.dataset.screen === "chat";
  $("#pageActions").innerHTML = (chat && nb.course ? `<a class="chip" href="#/nb/${esc(nb.id)}">${ico("arrow-left")}Overview</a>` : "")
    + (chat ? `<button class="chip" data-toggle-pane="hideLeft" title="Show / hide ${nb.course ? "sources & chats" : "chats"} ( ] )">${ico("panel")}${nb.course ? "Sources" : "Chats"}</button>` : "")
    + (isGuest() ? "" : `<button class="chip" data-open-studio title="Active recall, flashcards, notes and more">${ico("studio")}Studio</button>`)
    + (!chat ? `<button class="send" data-new-chat>${ico("plus")}New chat</button>` : "")
    + (nb.community ? `<button class="chip" data-cdetail="${nb.community}" title="Rating, files and author">${ico("people")}Details</button>` : "")
    // hành động nguy hiểm (xóa / bỏ khỏi thư viện) nằm trong menu "…", không đặt cạnh "New chat" để tránh bấm nhầm
    + (nb.course ? `<span class="menu-wrap"><button class="chip icon-chip" data-nb-more aria-haspopup="menu" aria-expanded="false" aria-controls="nbMoreMenu" aria-label="More notebook actions" title="More">${ico("more")}</button>
        <div class="menu" id="nbMoreMenu" role="menu" hidden>${nb.community
          ? `<button type="button" role="menuitem" data-unsave-nb>Remove from library</button>`
          : `<button type="button" role="menuitem" class="danger-btn" data-del-nb>${ico("trash")}Delete notebook…</button>`}</div></span>` : "");
  applyPanes(panes());
}
// menu "…": Enter/Space (nút thật) mở, Esc hoặc bấm ra ngoài đóng, focus trả về nút "…"
function nbMenu(open, focusBack = true) {
  const btn = $("[data-nb-more]"), menu = $("#nbMoreMenu"); if (!btn || !menu) return;
  menu.hidden = !open; btn.setAttribute("aria-expanded", open);
  if (open) $("[role=menuitem]", menu)?.focus(); else if (focusBack) btn.focus();
}
$("#pageActions").addEventListener("keydown", (e) => { if (e.key === "Escape" && $("#nbMoreMenu") && !$("#nbMoreMenu").hidden) { e.stopPropagation(); nbMenu(false); } });
document.addEventListener("click", (e) => { if ($("#nbMoreMenu") && !$("#nbMoreMenu").hidden && !e.target.closest("#pageActions .menu-wrap")) nbMenu(false, false); });
$("#pageActions").addEventListener("click", safe(async (e) => {
  if (current.view !== "notebook") return;
  if (e.target.closest("[data-nb-more]")) return nbMenu($("#nbMoreMenu").hidden);
  if (e.target.closest("[data-toggle-pane]")) return toggleFocusMode();
  if (e.target.closest("[data-open-studio]")) return openModule(null);
  if (e.target.closest("[data-new-chat]")) { startNewChat(); return navigate(`#/nb/${state.nb.id}/chat`); }
  const det = e.target.closest("[data-cdetail]");
  if (det) return openCommunityDetail(+det.dataset.cdetail);
  if (e.target.closest("[data-unsave-nb]")) {        // bỏ notebook cộng đồng khỏi thư viện (bản đăng không bị xóa)
    await API.unsaveCommunity(state.nb.community);
    toast(`Removed “${state.nb.name}” from your library`);
    state.nb = null; await loadLibrary(); return navigate("#/community");
  }
  if (e.target.closest("[data-del-nb]")) {
    nbMenu(false);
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
  ? `Ask anything about <b>${esc(state.nb.name)}</b>. Answers use the files ticked in Sources.`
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
  if (m.typing) return `<div class="msg bot typing"><div class="bubble"><p>Thinking…</p>${m.status ? `<small class="typing-status">${esc(m.status)}</small>` : ""}</div></div>`;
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
  // kết quả trợ lý tạo (ui_widget từ server agent) – mở trong hộp thoại Studio (openWidget)
  const widgets = (m.widgets || []).map((w, j) => { const ui = WIDGET_UI[w.kind]; return ui ? `<div class="plan-card">
      <b>${esc(ui.title(w))}</b><p class="muted">${esc(w.topic)}</p>
      <button class="send" data-chat-widget="${i}:${j}">${ico(ui.icon)}${ui.btn}</button></div>` : ""; }).join("");
  const actions = m.route !== "refuse" && !m.error
    ? `<div class="msg-actions">${isGuest() ? "" : `<button data-save-note="${i}" ${m.saved ? "disabled" : ""}>${m.saved ? `${ico("check")}Saved` : `${ico("bookmark")}Save to notes`}</button>`}
        <button data-fb="${i}:1" class="${m.useful === true ? "on" : ""}" title="Helpful" aria-label="Helpful">${ico("thumb-up")}</button>
        <button data-fb="${i}:0" class="${m.useful === false ? "on" : ""}" title="Not helpful" aria-label="Not helpful">${ico("thumb-down")}</button></div>` : "";
  return `<div class="msg bot"><div class="bubble">${meta ? `<div class="msg-meta">${meta}</div>` : ""}<div class="md">${richText(m.text)}</div>
          ${cites ? `<div class="cites">${cites}</div>` : ""}
          ${m.warning ? `<div class="warning">${ico("alert")}<span>${esc(m.warning)}</span></div>` : ""}${plan}${widgets}${actions}</div></div>`;
}
function renderMessages() {
  messagesEl.innerHTML = msgStore.map(messageHTML).join("") || emptyNote();
  typesetMath(messagesEl);   // công thức LaTeX trong câu trả lời (js/markdown.js)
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
    // gói SSE từ server agent: chữ hiện dần, trạng thái tool trong bong bóng đang gõ, lệnh đồng hồ tập trung.
    // Vẽ lại tối đa 1 lần mỗi khung hình.
    let frame = 0;
    const onEvent = (pkt, soFar) => {
      if (pkt.type === "client_command") return handleClientCommand(pkt.data);
      if (pkt.type === "tool_start" && typing.typing) typing.status = TOOL_STATUS[pkt.data?.tool_name] || "Using a tool…";
      else if (pkt.type === "text_delta") Object.assign(typing, { typing: false, text: soFar });
      else return;
      frame ||= requestAnimationFrame(() => { frame = 0; renderMessages(); });
    };
    const r = await API.chat({ message: text, chat_id: state.chatId, course: state.nb.course, source_ids: state.nb.course ? selectedIds() : [],
                               model: state.model, mode: state.mode, attachment_ids: uploaded.map(u => u.id) }, onEvent);
    cancelAnimationFrame(frame);
    state.chatId = r.chat_id;
    Object.assign(typing, { typing: false, text: r.reply, route: r.route, model: r.model, mode: state.mode,
                            citations: r.citations, warning: r.warning, plan_draft: r.plan_draft, redirect: r.redirect, widgets: r.widgets });
    renderMessages();
    showQuota(r.quota);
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
  await navigate(`#/nb/${nb.id}/chat`);
  await openChat(chatId);
  toast(`Chat moved to ${nb.name}`);
});

/* Các nút bên trong câu trả lời: lưu ghi chú, mở trích dẫn, mở bản nháp kế hoạch */
messagesEl.addEventListener("click", safe(async (e) => {
  const save = e.target.closest("[data-save-note]");
  if (save) {
    const m = msgStore[+save.dataset.saveNote];
    await API.addNote({ course: state.nb.course || "", text: m.text, citations: m.citations || [], chat_id: state.chatId });
    m.saved = true; renderMessages(); toast("Saved to Notes – find it in Studio");
    pop($("[data-open-studio]"));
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
  const wb = e.target.closest("[data-chat-widget]");
  if (wb) { const [i, j] = wb.dataset.chatWidget.split(":").map(Number); openWidget(msgStore[i].widgets[j]); }
}));

/* ---------- khung xem trích dẫn (cột nguồn ở màn chat) ----------
   [BACKEND] Hiển thị source, page, snippet; nếu citation có url thì có nút mở tệp gốc (nên kèm #page=N cho PDF). */
function openCite(c) {
  const el = $("#citeViewer");
  el.innerHTML = `<div class="cite-head"><b>${ico("file")}${esc(c.source)}</b><button class="hide-btn" data-close-cite aria-label="Close">${ico("x")}</button></div>
    ${c.page ? `<small class="muted">Page ${esc(c.page)}</small>` : ""}
    <blockquote>${esc(c.snippet || "No excerpt available.")}</blockquote>
    ${c.url ? `<a class="pill-btn" href="${esc(c.url)}" target="_blank" rel="noopener">Open file ${ico("external")}</a>` : `<small class="muted">The original file opens here once the backend provides a link.</small>`}`;
  el.hidden = false; setPane("sources");
  if (panes().hideLeft) applyPanes({ ...panes(), hideLeft: false });   // cột nguồn đang ẩn -> mở ra để thấy trích dẫn
}
function closeCite() { $("#citeViewer").hidden = true; }
$("#citeViewer").onclick = (e) => { if (e.target.closest("[data-close-cite]")) closeCite(); };

/* =====================================================================
 * STUDIO – lưới công cụ; mỗi công cụ mở trong hộp thoại #studioDialog
 * [FRONTEND] Không có gì tự chạy ngầm: chỉ tạo câu hỏi / thẻ khi bấm Generate. Lịch sử của công cụ nào chỉ hiện trong công cụ đó.
 * [BACKEND]  POST /api/recall, POST /api/recall/grade, POST /api/recall/:id/result, GET /api/recall?course=,
 *            POST /api/flashcards, GET/DELETE /api/notes, GET /api/recommendations?course=, POST /api/plan/drafts.
 * ===================================================================== */
// need: "course" = cần tài liệu (không có ở General); "own" = chỉ notebook môn của mình (không có ở cộng đồng)
const STUDIO_MODULES = [
  { id: "recall",     name: "Active recall",    icon: "recall",   need: "course", desc: "Quiz, short answers and matching terms from your sources" },
  { id: "flashcards", name: "Flashcards",       icon: "cards",    need: "course", desc: "Flip through key ideas for a quick review" },
  { id: "notes",      name: "Notes",            icon: "bookmark",               desc: "Answers and links you saved" },
  { id: "resources",  name: "Resources",        icon: "globe",                  desc: "Videos, articles and study methods picked for you" },
  { id: "plan",       name: "Plan this course", icon: "calendar", need: "own",   desc: "Draft study sessions for this course only" },
];
const moduleOn = (m) => m.need === "course" ? !!state.nb.course : m.need === "own" ? isCourseNb() : true;
const studioDialog = $("#studioDialog"), studioBody = $("#studioBody");

function renderStudioGrid(box) {
  box.innerHTML = STUDIO_MODULES.filter(moduleOn).map(m => `<button type="button" class="module" data-module="${m.id}">
      <span class="module-ico" aria-hidden="true">${ico(m.icon)}</span><b>${m.name}</b><small class="muted">${m.desc}</small></button>`).join("");
}
$("#studioGrid").addEventListener("click", (e) => { const b = e.target.closest("[data-module]"); if (b) openModule(b.dataset.module); });

/* Mở hộp thoại Studio: id = null -> lưới công cụ; id -> màn của công cụ đó */
function openModule(id) {
  const m = STUDIO_MODULES.find(x => x.id === id && moduleOn(x));
  $("#studioTitle").textContent = m ? m.name : "Studio";
  $("#studioBack").hidden = !m;
  studioBody.onclick = null; studioBody.onchange = null;
  if (!studioDialog.open) studioDialog.showModal();
  if (!m) { renderStudioGrid(studioBody); studioBody.onclick = (e) => { const b = e.target.closest("[data-module]"); if (b) openModule(b.dataset.module); }; return; }
  ({ recall: recallSetup, flashcards: flashSetup, notes: showNotes, resources: showResources, plan: planSetup })[m.id]();
}
/* =====================================================================
 * KẾT QUẢ TỪ TRỢ LÝ (server agent) – xem widgets / quota trong API.chat (shared/api.js › liveChat)
 * [FRONTEND] Mỗi loại một thẻ trong câu trả lời; bấm thì mở trong hộp thoại Studio, dùng lại màn có sẵn khi được.
 * ===================================================================== */
const TOOL_STATUS = {
  search_study_materials: "Searching your files…", create_flashcards: "Making flashcards…", generate_practice_quiz: "Writing a quiz…",
  manage_focus_session: "Setting your focus timer…", export_dot_map: "Mapping what you know…",
  generate_study_roadmap: "Planning a roadmap…", start_study_minigame: "Setting up a mini game…",
};
// game_type của backend -> [tên hiển thị, dạng Active recall gần nhất]
const GAME = { speed_match: ["Speed match", "connect"], boss_quiz: ["Boss quiz", "quiz"], streak_challenge: ["Streak challenge", "mix"] };
const WIDGET_UI = {
  flashcards: { name: "Flashcards",     icon: "cards",       btn: "Open cards",   title: (w) => `Flashcards · ${w.cards.length} cards` },
  quiz:       { name: "Practice quiz",  icon: "recall",      btn: "Start quiz",   title: (w) => `Practice quiz · ${w.set.items.length} questions` },
  roadmap:    { name: "Study roadmap",  icon: "arrow-right", btn: "Open roadmap", title: (w) => `Study roadmap · ${w.steps.length} steps` },
  map:        { name: "Knowledge map",  icon: "globe",       btn: "Open map",     title: (w) => `Knowledge map · ${w.nodes.length} concepts` },
  game:       { name: "Mini game",      icon: "play",        btn: "Play",         title: (w) => `${(GAME[w.game_type] || GAME.speed_match)[0]} · ${w.seconds}s` },
};

function openWidget(w) {
  // shortcut: backend chỉ trả loại game + thời gian, chưa có câu hỏi -> chơi bằng Active recall của môn; khi backend gửi nội dung game thì vẽ riêng
  if (w.kind === "game") {
    if (!state.nb.course) return toast("Open a course notebook to play");
    recallCfg.form = (GAME[w.game_type] || GAME.speed_match)[1];
    return openModule("recall");
  }
  $("#studioTitle").textContent = WIDGET_UI[w.kind].name;
  $("#studioBack").hidden = false;
  studioBody.onclick = null; studioBody.onchange = null;
  if (!studioDialog.open) studioDialog.showModal();
  if (w.kind === "quiz") return runRecall(w.set);
  const head = `<p class="muted small">${esc(w.topic)}</p>`;
  if (w.kind === "flashcards") {
    studioBody.innerHTML = head + `<div class="studio-result"></div>`;
    return showFlashcards(w.cards, $(".studio-result", studioBody));
  }
  if (w.kind === "roadmap") {
    studioBody.innerHTML = head + (w.steps.length ? `<ol class="roadmap">${w.steps.map(s => `<li><b>${esc(s.title)}</b>
        <small class="muted">${s.after.length ? "After: " + esc(s.after.join(", ")) : "Start here"}</small></li>`).join("")}</ol>`
      : `<div class="empty-note">The roadmap came back empty. Ask again with the topics you need to cover.</div>`);
    return stagger(studioBody, ".roadmap li", 40);
  }
  studioBody.innerHTML = head + knowledgeMapSVG(w);   // map
}

/* Bản đồ kiến thức: các khái niệm xếp trên một vòng tròn, đường nối = liên kết. Tên đầy đủ trong <title> (di chuột để xem). */
function knowledgeMapSVG(w) {
  if (!w.nodes.length) return `<div class="empty-note">No linked concepts for ${esc(w.topic)} yet. They appear as you study, save notes and make flashcards.</div>`;
  const n = w.nodes.length, r = n > 1 ? 120 : 0, pos = {};
  w.nodes.forEach((v, k) => { const a = 2 * Math.PI * k / n - Math.PI / 2; pos[v.id] = [200 + r * Math.cos(a), 150 + r * Math.sin(a)]; });
  const lines = w.edges.map(e => `<line x1="${pos[e.from][0]}" y1="${pos[e.from][1]}" x2="${pos[e.to][0]}" y2="${pos[e.to][1]}"/>`).join("");
  const dots = w.nodes.map(v => { const [x, y] = pos[v.id], label = v.label.length > 22 ? v.label.slice(0, 21) + "…" : v.label;
    return `<g><title>${esc(v.label)}</title><circle cx="${x}" cy="${y}" r="6"/><text x="${x}" y="${y + 20}" text-anchor="middle">${esc(label)}</text></g>`; }).join("");
  return `<svg class="kmap" viewBox="0 0 400 310" role="img" aria-label="Knowledge map of ${esc(w.topic)}: ${n} concepts, ${w.edges.length} links">${lines}${dots}</svg>`;
}

/* Hạn mức token AI còn lại (gói "done" của server agent). Dưới 10% thì đổi màu cảnh báo. */
function showQuota(q) {
  if (!q || !(q.token_limit > 0)) return;
  const el = $("#quotaNote");
  el.textContent = `AI usage: ${Number(q.remaining_tokens).toLocaleString("en-US")} of ${Number(q.token_limit).toLocaleString("en-US")} tokens left`;
  el.classList.toggle("low", q.remaining_tokens < q.token_limit * 0.1);
  el.hidden = false;
}
$("#studioBack").onclick = () => openModule(null);
$("#studioClose").onclick = () => studioDialog.close();
// đóng hộp thoại: bỏ "/<module>" khỏi URL; ở tổng quan thì vẽ lại tiến độ (vừa luyện tập xong)
studioDialog.addEventListener("close", () => {
  if (current.view !== "notebook" || !state.nb) return;
  if (current.params[1] && current.params[1] !== "chat") history.replaceState(null, "", `#/nb/${state.nb.id}`);
  if (viewNb.dataset.screen === "overview") renderOverview();
});

// dùng chung: nhóm nút chọn-một (vệt kính trượt tự gắn vào .seg – js/motion.js)
const segHTML = (name, opts, val) => `<div class="seg seg-wide" role="radiogroup" aria-label="${name}">${opts.map(([v, label]) =>
  `<button type="button" role="radio" data-seg="${name}" data-val="${v}" class="${v == val ? "on" : ""}" aria-checked="${v == val}">${label}</button>`).join("")}</div>`;
// gọi trong onclick của khung: trả về true nếu đã xử lý một nút seg
function segClick(e, box, cfg) {
  const b = e.target.closest("[data-seg]"); if (!b) return false;
  cfg[b.dataset.seg] = isNaN(+b.dataset.val) ? b.dataset.val : +b.dataset.val;
  $$(`[data-seg="${b.dataset.seg}"]`, box).forEach(x => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", on); });
  return true;
}

/* ---------- Active recall: chọn dạng câu hỏi + số câu + nguồn -> làm bài ---------- */
const RECALL_FORMS = [["mix", "Mix of all"], ["quiz", "Quiz"], ["short", "Short answer"], ["connect", "Idea connections"]];
const FORM_NOTE = { mix: "A bit of everything.", quiz: "Single choice, multiple choice and true / false. Checked instantly.",
  short: "Answer in your own words. The AI grades it, and you can overrule it.", connect: "Match each term to its meaning. Each set of 4 counts as 2 questions." };
const recallCfg = { form: "mix", count: 5 };
const recallSetup = safe(async () => {
  const hist = await API.recallHistory(state.nb.course);
  const FORM_NAME = Object.fromEntries(RECALL_FORMS);
  studioBody.innerHTML = `
    <div class="field"><span>Question type</span>${segHTML("form", RECALL_FORMS, recallCfg.form)}</div>
    <p class="muted small" id="formNote">${FORM_NOTE[recallCfg.form]}</p>
    <div class="field"><span>How many</span>${segHTML("count", [[5, "5"], [10, "10"], [15, "15"]], recallCfg.count)}</div>
    <div class="field"><span>From these sources</span><div class="src-pick"></div></div>
    <button type="button" class="send" id="recallGo">${ico("recall")}Start</button>
    <h4 class="sub-title">Your past sets</h4>
    ${hist.length ? `<ul class="history">${hist.map(h => `<li><span>${esc(FORM_NAME[h.form] || h.form)} · ${h.count} questions</span>
        <b class="num">${h.score} / ${h.total}</b><small class="muted num">${esc(h.created)}</small></li>`).join("")}</ul>`
      : `<p class="muted small">No sets yet. Your scores show up here.</p>`}`;
  renderSourcePickers();
  studioBody.onclick = (e) => { if (segClick(e, studioBody, recallCfg)) $("#formNote").textContent = FORM_NOTE[recallCfg.form]; };
  $("#recallGo").onclick = safe(async () => {
    const ids = selectedIds();
    if (!ids.length) return toast("Tick at least one source first");
    studioBody.innerHTML = `<div class="empty-note"><span class="spinner"></span> Writing your questions…</div>`;
    runRecall(await API.recall({ course: state.nb.course, source_ids: ids, form: recallCfg.form, count: recallCfg.count }));
  });
});

/* Làm một bộ câu hỏi. Mỗi mục: single / truefalse chấm ngay khi bấm; multi / short / connect bấm "Check".
   Điểm: mỗi câu 1, bộ nối ý 2 (chia đều theo cặp). Làm hết thì "Finish" lưu điểm (cập nhật Progress của notebook). */
function runRecall(set) {
  const pts = (it) => it.type === "connect" ? 2 : 1;
  const res = set.items.map(() => null);          // điểm đạt được của từng mục (null = chưa trả lời)
  const total = set.items.reduce((n, it) => n + pts(it), 0);
  const concepts = [];
  const card = (it, i) => {
    const head = `<b>${i + 1}. ${esc(it.q || "Match each term to its meaning")}</b>`;
    if (it.type === "single") return head + it.options.map((o, j) => `<button type="button" class="option" data-i="${i}" data-o="${j}">${esc(o)}</button>`).join("");
    if (it.type === "truefalse") return head + `<div class="tf"><button type="button" class="option" data-i="${i}" data-tf="1">True</button><button type="button" class="option" data-i="${i}" data-tf="0">False</button></div>`;
    if (it.type === "multi") return head + it.options.map((o, j) => `<button type="button" class="option" data-i="${i}" data-m="${j}" aria-pressed="false">${esc(o)}</button>`).join("")
      + `<button type="button" class="pill-btn check-btn" data-check="${i}">Check</button>`;
    if (it.type === "short") return head + `<label class="field"><span class="sr">Your answer</span><textarea rows="2" data-short="${i}" maxlength="500" placeholder="Type your answer"></textarea></label>
      <button type="button" class="pill-btn check-btn" data-check="${i}">Check</button><div class="short-result" data-sr="${i}"></div>`;
    return head + `<div data-conn="${i}"></div><button type="button" class="pill-btn check-btn" data-check="${i}" disabled>Check</button>`;
  };
  studioBody.innerHTML = `<p class="muted small recall-status" id="recallStatus" aria-live="polite"></p>
    <div class="studio-result">${set.items.map((it, i) => `<div class="quiz-q" data-q="${i}">${card(it, i)}</div>`).join("")}</div>
    <div class="planner-actions"><button type="button" class="pill-btn" id="recallAgain">${ico("refresh")}New set</button>
      <button type="button" class="send" id="recallFinish" disabled>Finish</button></div>`;
  const conns = {};
  set.items.forEach((it, i) => { if (it.type === "connect")
    conns[i] = mountConnections($(`[data-conn="${i}"]`, studioBody), it.terms, it.meanings, (ok) => ($(`[data-check="${i}"]`, studioBody).disabled = !ok)); });
  const status = () => {
    const done = res.filter(r => r !== null).length, got = res.reduce((n, r) => n + (r || 0), 0);
    $("#recallStatus").textContent = `${done} of ${set.items.length} answered · ${Math.round(got * 10) / 10} / ${total} points`;
    $("#recallFinish").disabled = done < set.items.length;
  };
  const lock = (i) => $$(`[data-q="${i}"] button:not([data-override]), [data-q="${i}"] textarea`, studioBody).forEach(x => (x.disabled = true));
  const mark = (i, ok, concept) => { res[i] = ok ? pts(set.items[i]) : 0; if (concept) concepts.push({ name: concept, correct: ok }); lock(i); status(); };
  studioBody.onclick = safe(async (e) => {
    const o = e.target.closest(".option");
    if (o && !o.disabled) {
      const i = +o.dataset.i, it = set.items[i];
      if ("m" in o.dataset) { const on = o.getAttribute("aria-pressed") !== "true"; o.setAttribute("aria-pressed", on); o.classList.toggle("picked", on); return; }
      pop(o);
      if (it.type === "single") {
        $$(`[data-i="${i}"][data-o]`, studioBody)[it.answer].classList.add("right");
        if (+o.dataset.o !== it.answer) o.classList.add("wrong");
        return mark(i, +o.dataset.o === it.answer);
      }
      const pick = o.dataset.tf === "1";
      $(`[data-i="${i}"][data-tf="${it.answer ? 1 : 0}"]`, studioBody).classList.add("right");
      if (pick !== it.answer) o.classList.add("wrong");
      return mark(i, pick === it.answer, it.concept);
    }
    const c = e.target.closest("[data-check]");
    if (c && !c.disabled) {
      const i = +c.dataset.check, it = set.items[i];
      if (it.type === "multi") {
        const picked = $$(`[data-i="${i}"][data-m]`, studioBody).filter(x => x.getAttribute("aria-pressed") === "true").map(x => +x.dataset.m);
        if (!picked.length) return toast("Pick at least one answer");
        $$(`[data-i="${i}"][data-m]`, studioBody).forEach(x => { const j = +x.dataset.m; x.classList.remove("picked");
          if (it.answer.includes(j)) x.classList.add("right"); else if (picked.includes(j)) x.classList.add("wrong"); });
        return mark(i, picked.length === it.answer.length && picked.every(j => it.answer.includes(j)));
      }
      if (it.type === "connect") {
        const got = conns[i].pairs(); conns[i].grade(it.answer);
        const right = got.filter((x, k) => x === it.answer[k]).length;
        it.terms.forEach((t, k) => concepts.push({ name: t, correct: got[k] === it.answer[k] }));
        res[i] = right / it.terms.length * 2; lock(i); return status();
      }
      // tự luận: AI chấm -> nhãn "AI-graded", nhận xét, đáp án mẫu; sai thì cho người dùng "Mark as correct"
      const ans = $(`[data-short="${i}"]`, studioBody).value.trim();
      if (!ans) return toast("Write an answer first");
      c.disabled = true; c.textContent = "Checking…";
      let g;
      try { g = await API.gradeShort(set.id, i, ans); } catch (err) { c.disabled = false; c.textContent = "Check"; throw err; }
      c.remove();
      $(`[data-sr="${i}"]`, studioBody).innerHTML = `<div class="${g.correct ? "success" : "warning"}">${ico(g.correct ? "check" : "alert")}<span>
          <span class="route">AI-graded</span> ${esc(g.feedback)}<br><small>Model answer: ${esc(g.model_answer)}</small></span></div>
        ${g.correct ? "" : `<button type="button" class="pill-btn" data-override="${i}">I was right – mark as correct</button>`}`;
      return mark(i, g.correct, it.concept);
    }
    const ov = e.target.closest("[data-override]");
    if (ov) {                                    // người dùng sửa điểm AI chấm (chỉ luyện tập, không ảnh hưởng phần thưởng)
      const i = +ov.dataset.override; res[i] = 1;
      const c2 = concepts.find(x => x.name === set.items[i].concept); if (c2) c2.correct = true;
      ov.replaceWith(Object.assign(document.createElement("small"), { className: "muted", textContent: "Marked as correct by you." }));
      return status();
    }
    if (e.target.closest("#recallAgain")) return recallSetup();
    if (e.target.closest("#recallFinish")) {
      const score = Math.round(res.reduce((n, r) => n + r, 0) * 10) / 10;
      await API.recallResult(set.id, { score, total, concepts });
      studioBody.innerHTML = `<div class="success">${ico("check")}<span>You scored <b class="num">${score} / ${total}</b>. ${score / total >= .8 ? "Great recall." : "Practise the red ones again soon – spacing helps."}</span></div>
        <div class="planner-actions"><button type="button" class="pill-btn" data-module-back>Done</button><button type="button" class="send" id="recallAgain">${ico("refresh")}New set</button></div>`;
      pop($(".success", studioBody));
    }
    if (e.target.closest("[data-module-back]")) studioDialog.close();
  });
  status();
  stagger(studioBody, ".quiz-q", 50);
}

/* ---------- Flashcards ---------- */
const flashSetup = () => {
  studioBody.innerHTML = `<div class="field"><span>From these sources</span><div class="src-pick"></div></div>
    <button type="button" class="send" id="flashGo">${ico("cards")}Make cards</button><div id="studioResult" class="studio-result"></div>`;
  renderSourcePickers();
  $("#flashGo").onclick = safe(async () => {
    const ids = selectedIds();
    if (!ids.length) return toast("Tick at least one source first");
    showFlashcards(await API.flashcards(ids, 6), $("#studioResult"));
  });
};
function showFlashcards(cards, box) {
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

/* ---------- Notes ---------- */
const showNotes = safe(async () => {
  const notes = await API.listNotes(state.nb.course || "");
  // notebook cộng đồng: ghi chú của người đăng (chỉ đọc) ở trên, ghi chú riêng của tôi ở dưới
  const shared = state.nb.detail?.notes || [];
  // ghi chú thường là câu trả lời của trợ lý -> hiển thị Markdown / công thức như trong chat
  studioBody.innerHTML = (shared.length ? `<p class="muted small">From the author</p>` + shared.map(n => `<div class="note shared"><div class="md">${richText(n.text)}</div></div>`).join("")
      + `<p class="muted small">Your notes</p>` : "")
    + notes.map(n => `<div class="note">
      <div class="md">${richText(n.text)}</div>
      ${(n.citations || []).length ? `<div class="cites">${n.citations.map(c => `<span class="cite static">${esc(c.source)}${c.page ? " · p." + esc(c.page) : ""}</span>`).join("")}</div>` : ""}
      <div class="note-foot"><small class="muted">${esc(n.created || "")}</small><button class="hide-btn" data-del-note="${n.id}" aria-label="Delete note" title="Delete">${ico("trash")}</button></div>
    </div>`).join("") + (notes.length ? "" : `<div class="empty-note">No notes yet. Press <b>Save to notes</b> under an answer to keep it here.</div>`);
  typesetMath(studioBody);
  studioBody.onclick = safe(async (e) => {
    const d = e.target.closest("[data-del-note]"); if (!d) return;
    await API.deleteNote(d.dataset.delNote); showNotes();
  });
});

/* ---------- Resources ---------- */
let studioRecs = [];
const showResources = safe(async () => {
  studioRecs = await API.recommendations(state.nb.tag || state.nb.course);   // notebook cộng đồng: theo thẻ môn thật
  studioBody.innerHTML = `<p class="muted small">Picked for ${esc(state.nb.name)}. Thumbs-down hides a suggestion.</p>`
    + (studioRecs.map(recCardHTML).join("") || `<div class="empty-note">No suggestions yet.</div>`);
  stagger(studioBody, ".rec", 50);
});

/* ---------- Plan this course: bản nháp chỉ cho môn này -> sang Plan bước duyệt ---------- */
function planSetup() {
  studioBody.innerHTML = `<p>Draft study sessions for <b>${esc(state.nb.name)}</b> over the next 7 days, using its ${selectedIds().length} ticked source(s), its deadlines and your free time.</p>
    <p class="muted small">You review every session in Plan before anything is added to your calendar.</p>
    <button type="button" class="send" id="planGo">${ico("calendar")}Draft plan</button>`;
  $("#planGo").onclick = safe(async (e) => {
    e.currentTarget.disabled = true;
    const d = await API.draftPlan({ source_ids: selectedIds(), course: state.nb.course, note: "" });
    state.planCourse = state.nb.course; studioDialog.close();
    openDraft(d);
  });
}
