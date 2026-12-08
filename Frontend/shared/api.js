/* =====================================================================
 * shared/api.js  --  TỆP DUY NHẤT GIAO TIẾP VỚI BACKEND
 * ---------------------------------------------------------------------
 * Giao diện KHÔNG BAO GIỜ gọi fetch() trực tiếp; mọi thứ đi qua đối tượng `API`.
 * Mọi endpoint đều là server thật (src/module/server.js) – không còn dữ liệu giả.
 * Hình dạng JSON của từng endpoint: docs/BACKEND_INTEGRATION_HANDOFF.md (mục 2).
 * Lỗi: server trả mã != 2xx kèm {"error": "..."} -> giao diện hiện nguyên văn (R7).
 *
 * Quy ước comment trong toàn bộ dự án:
 *   [BACKEND]  = chỗ bên backend cần đọc / nối code
 *   [FRONTEND] = giải thích phần giao diện làm gì và chỉnh ở đâu
 * ===================================================================== */

const CONFIG = {
  // Server Node phục vụ cả trang lẫn API cùng một origin. Chỉ server tệp tĩnh cũ (python -m http.server 8765) mới cần địa chỉ đầy đủ.
  BASE_URL: location.port === "8765" ? "http://localhost:8000" : "",
  TIMEOUT_MS: 30000,          // [BACKEND] request quá thời gian này sẽ bị hủy và báo lỗi cho người dùng (R7)
};

const enc = encodeURIComponent;
const qs = (o) => { const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")).toString(); return s ? "?" + s : ""; };

const API = {
  // tài khoản
  me:             ()                => request("GET",    "/api/auth/me"),
  signup:         (body)            => request("POST",   "/api/auth/signup", body),
  login:          (body)            => request("POST",   "/api/auth/login", body),
  logout:         ()                => request("POST",   "/api/auth/logout"),
  // hồ sơ, tùy chọn học, bố cục Home, avatar (màu chữ cái đầu lưu ở trường face)
  getPrefs:       ()                => request("GET",    "/api/me/preferences"),
  savePrefs:      (prefs)           => request("PUT",    "/api/me/preferences", prefs),
  getLayout:      ()                => request("GET",    "/api/me/layout"),
  saveLayout:     (layout)          => request("PUT",    "/api/me/layout", layout),
  getAvatar:      ()                => request("GET",    "/api/me/avatar"),
  saveAvatar:     (a)               => request("PUT",    "/api/me/avatar", a),
  exportData:     ()                => request("GET",    "/api/me/export"),
  // Home
  dashboard:      ()                => request("GET",    "/api/dashboard"),
  streak:         ()                => request("GET",    "/api/streaks/me"),
  reminders:      (days = 2)        => request("GET",    `/api/reminders${qs({ days })}`),
  // → {items, refreshing, checked_at}; mục nào cũng đã được server kiểm (link sống, đúng tiêu đề, đúng chủ đề)
  recommendations: (course, refresh) => request("GET",   `/api/recommendations${qs({ course, refresh: refresh ? 1 : undefined })}`),
  recFeedback:    (id, useful)      => request("POST",   `/api/recommendations/${enc(id)}/feedback`, { useful }),
  // notebook = môn học
  courses:        ()                => request("GET",    "/api/courses"),
  addCourse:      (body)            => request("POST",   "/api/courses", body),           // {name, goal?, duration_weeks?}
  updateCourse:   (id, body)        => request("PATCH",  `/api/courses/${enc(id)}`, body),  // {goal?} – server Postgres chưa cho đổi tên
  deleteCourse:   (id)              => request("DELETE", `/api/courses/${enc(id)}`),
  getInstructions: (id)             => request("GET",    `/api/courses/${enc(id)}/instructions`),
  saveInstructions: (id, text)      => request("PUT",    `/api/courses/${enc(id)}/instructions`, { text }),
  progress:       (id)              => request("GET",    `/api/courses/${enc(id)}/progress`),
  roadmap:        (id)              => request("GET",    `/api/courses/${enc(id)}/roadmap`),
  setRoadmapStatus: (nodeId, status) => request("PATCH", `/api/roadmap/nodes/${enc(nodeId)}`, { status }),
  setLessonStatus: (id, lessonId, status) => request("PATCH", `/api/courses/${enc(id)}/roadmap/lessons/${enc(lessonId)}`, { status }),
  graph:          (id)              => request("GET",    `/api/courses/${enc(id)}/graph`),
  // {goal?, lesson_list?, duration_weeks?, days_per_week?, preview?} – AI đọc cả tài liệu nên cho chờ tới 2 phút; 422 = tài liệu không đủ
  generateRoadmap: (id, body)       => request("POST",   `/api/courses/${enc(id)}/roadmap/generate`, body, 120000),
  saveRoadmap:    (id, roadmap)     => request("POST",   `/api/courses/${enc(id)}/roadmap/commit`, roadmap),
  adaptiveProfile: (id)             => request("GET",    `/api/courses/${enc(id)}/adaptive-profile`),
  checklist:      (sessionId)       => request("GET",    `/api/sessions/${enc(sessionId)}/checklist`),
  updateChecklistStep: (sessionId, stepId, body) => request("PATCH", `/api/sessions/${enc(sessionId)}/checklist/${enc(stepId)}`, body),
  // Memory: điều trợ lý tự ghi nhớ về người học trong notebook (course notes) – người dùng chỉ xem / xóa / tắt
  memory:         (id)              => request("GET",    `/api/courses/${enc(id)}/notes`),   // -> {enabled, items:[{id, kind, text}]}
  setMemory:      (id, enabled)     => request("PUT",    `/api/courses/${enc(id)}/notes`, { enabled }),
  forget:         (id, itemId)      => request("DELETE", `/api/courses/${enc(id)}/notes/${enc(itemId)}`),
  // nguồn (tài liệu)
  listSources:    ()                => request("GET",    "/api/sources"),
  uploadSource:   (file, course)    => request("POST",   "/api/sources", formData({ file, course })),
  moveSource:     (id, course)      => request("PATCH",  `/api/sources/${enc(id)}`, { course }),
  deleteSource:   (id)              => request("DELETE", `/api/sources/${enc(id)}`),
  sourceContent:  (id)              => request("GET",    `/api/sources/${enc(id)}/content`),
  sourceFileUrl:  (id)              => `${CONFIG.BASE_URL}/api/sources/${enc(id)}/content?format=file`,
  // chat
  models:         ()                => request("GET",    "/api/models"),
  /** @param {{message:string, chat_id?:string, course?:string, source_ids?:string[], model?:string, mode?:"answer"|"tutor", lesson_id?:string}} p
   *  @param {(packet:{type:string,data:Object}, replySoFar:string) => void} [onEvent] gọi với mỗi gói SSE (chữ hiện dần) */
  chat:           (p, onEvent)      => liveChat(p, onEvent),
  listChats:      ()                => request("GET",    "/api/chats"),
  getChat:        (id)              => request("GET",    `/api/chats/${enc(id)}`),
  moveChat:       (id, folder)      => request("PATCH",  `/api/chats/${enc(id)}`, { folder }),
  feedback:       (f)               => request("POST",   "/api/feedback", f),
  confirmGoal:    (sessionId, confirmed) => request("POST", `/api/sessions/${enc(sessionId)}/confirm-goal`, { confirmed }),
  quickCheck:     (body)            => request("POST",   "/api/recall/quick-check", body, 45000),
  explainConcept: (term, course, context) => request("POST", "/api/concepts/explain", { term, course, context }, 12000),
  discoverConcept: (term, course)   => request("POST",   "/api/concepts/discover", { term, course }),
  saveConcept:    (body)            => request("POST",   "/api/concepts/save", body),   // {term, explanation, notebook}
  // ghi chú (notes có cấu trúc)
  listNotes:      (course)          => request("GET",    `/api/notes${qs({ course })}`),
  addNote:        (note)            => request("POST",   "/api/notes", note),           // {title, text, course, tags?, chat_id?}
  deleteNote:     (id)              => request("DELETE", `/api/notes/${enc(id)}`),
  // ôn tập
  dueFlashcards:  (course)          => request("GET",    `/api/flashcards${qs({ course, due: "true" })}`),
  reviewFlashcard: (card_id, rating) => request("POST",  "/api/flashcards/review", { card_id, rating }),
  makeReview:     (course, form = "mix", count = 6) => request("POST", "/api/review/generate", { course, form, count }),
  gradeReview:    (course, items, answers) => request("POST", "/api/review/grade", { course, items, answers }, 45000),
  // lịch + kế hoạch có xác nhận (lịch CHỈ đổi ở approve)
  listEvents:     ()                => request("GET",    "/api/events"),
  addEvent:       (ev)              => request("POST",   "/api/events", ev),
  updateEvent:    (id, patch)       => request("PATCH",  `/api/events/${enc(id)}`, patch),
  setEventStatus: (id, status)      => request("PATCH",  `/api/events/${enc(id)}`, { status }),
  deleteEvent:    (id)              => request("DELETE", `/api/events/${enc(id)}`),
  draftPlan:      (p)               => request("POST",   "/api/plan/drafts", p),
  approvePlan:    (draftId, items)  => request("POST",   `/api/plan/drafts/${enc(draftId)}/approve`, { items }),
  discardPlan:    (draftId)         => request("DELETE", `/api/plan/drafts/${enc(draftId)}`),
  googleAuthUrl:  ()                => request("GET",    "/api/calendar/google/auth-url"),
  googleSync:     ()                => request("POST",   "/api/calendar/google/sync"),
  // cộng đồng: chia sẻ (notes | agent_rules | dashboard_layouts), nhóm học, bảng xếp hạng
  shares:         (f = {})          => request("GET",    `/api/community/shares${qs(f)}`),
  share:          (body)            => request("POST",   "/api/community/shares", body),
  deleteShare:    (id)              => request("DELETE", `/api/community/shares/${enc(id)}`),
  groups:         ()                => request("GET",    "/api/groups"),
  createGroup:    (name, is_public) => request("POST",   "/api/groups", { name, is_public }),
  joinGroup:      (code)            => request("POST",   `/api/groups/${enc(code)}/join`),
  leaderboard:    (limit = 10)      => request("GET",    `/api/community/leaderboard${qs({ limit })}`),
  // quản trị (chỉ admin – xem /api/auth/me -> user.is_admin)
  adminSettings:  ()                => request("GET",    "/api/admin/settings"),
  saveAdminSettings: (patch)        => request("PUT",    "/api/admin/settings", patch),
  setAdminSecret: (name, value)     => request("PUT",    `/api/admin/secrets/${enc(name)}`, { value }),
};

function formData(fields) { const f = new FormData(); for (const k in fields) f.append(k, fields[k]); return f; }

/* ---------------------------------------------------------------------
 * CHAT – POST /api/v1/sessions/:id/chat, trả về stream SSE
 *   gói: data: {"type": route|status|tool_start|tool_end|ui_widget|client_command|text_delta|done, "data": {...}}
 * Ghép các gói thành {chat_id, reply, route, citations, widgets, quota, model, warning, verification}.
 * --------------------------------------------------------------------- */
async function liveChat(p, onEvent = () => {}) {
  const chatId = p.chat_id ?? (crypto.randomUUID ? crypto.randomUUID() : "c" + Date.now());
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.TIMEOUT_MS);   // chỉ chờ phản hồi đầu tiên; stream sau đó do server giới hạn
  let res;
  try {
    res = await fetch(`${CONFIG.BASE_URL}/api/v1/sessions/${enc(chatId)}/chat`, {
      method: "POST", signal: ctrl.signal, credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: p.message, course_tag: p.course ?? null, model: p.model || "auto", mode: p.mode || "answer",
                             source_ids: p.source_ids || [], lesson_id: p.lesson_id || undefined }),
    });
  } catch (e) {
    if (e.name === "AbortError") throw new Error("The server took too long to respond");
    throw new Error(UNREACHABLE);
  } finally { clearTimeout(timer); }
  if (!res.ok) {
    const msg = await res.json().then(j => j.error || j.message).catch(() => null);
    throw new Error(msg || `Server error ${res.status}`);
  }

  let reply = "", error = null, done = {}, routeInfo = null;
  const tools = new Set(), citations = [], widgets = [];
  let evidence = null;   // cite_sources: bằng chứng trợ lý dùng thật (đã dò lại) – thay cho mọi đoạn tìm được
  const handle = (pkt) => {
    const d = pkt.data || {};
    if (pkt.type === "text_delta") reply += d.delta || "";
    else if (pkt.type === "status" && d.state === "error") error = d.message || "Something went wrong";
    else if (pkt.type === "tool_start") tools.add(d.tool_name);
    else if (pkt.type === "tool_end" && d.tool_name === "search_study_materials" && d.status === "success")
      for (const c of d.result?.chunks || []) {
        if (citations.some(x => x.source === c.file && x.page === c.page)) continue;   // cùng trang tìm thấy nhiều lần -> một chip
        citations.push({ source: c.file, page: c.page, snippet: c.excerpt, source_id: c.source_id || undefined });
      }
    else if (pkt.type === "tool_end" && d.tool_name === "cite_sources" && d.status === "success")
      evidence = (d.result?.citations || []).map(c => ({ source: c.source, page: c.page, source_id: c.source_id, quote: c.quote, match: c.match, claim: c.claim, snippet: c.quote || c.claim }));
    else if (pkt.type === "ui_widget") { const w = toWidget(d); if (w) widgets.push(w); else console.info("[api] widget has no UI yet:", d.widget_type); }
    else if (pkt.type === "done") done = d;
    else if (pkt.type === "route") routeInfo = d;
    onEvent(pkt, reply);
  };

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    buf += value;
    let k;
    while ((k = buf.indexOf("\n\n")) >= 0) {
      const line = buf.slice(0, k).split("\n").find(l => l.startsWith("data:"));
      buf = buf.slice(k + 2);
      if (!line) continue;
      try { handle(JSON.parse(line.slice(5))); } catch (e) { console.warn("[api] bad SSE packet", e); }
    }
  }
  if (error && !reply && !widgets.length) throw new Error(error);   // có widget rồi thì giữ lại, chỉ báo phần chữ bị cắt

  const route = tools.has("search_study_materials") ? "retrieval"
              : tools.has("generate_practice_quiz") || tools.has("create_flashcards") ? "quiz" : "chat";
  return { chat_id: chatId, reply: reply || (widgets.length ? "Here it is:" : "(No answer)"), route, citations: evidence?.length ? evidence : citations, widgets,
           quota: done.quota || null, warning: done.warning || (error ? `The rest of the answer was cut off: ${error}` : null), verification: done.verification || null,
           model: done.model || routeInfo?.model, mode: done.mode };
}

/* ui_widget của backend -> dữ liệu cho giao diện (notebook.js › widgetHTML). Trả null = loại chưa biết.
 *   checklist  {session_id, goal_title, items:[{id,title,done}], goal_reached}       (session_checklist)
 *   goal       {session_id, goal_title, banner_message}                              (session_goal_reached)
 *   concepts   {concepts:[{term, short_explanation, default_notebook}]}              (concept_highlights)
 *   quickcheck {check_id, concept, question, question_type, options?, answer_index?, expected_answer, hint, explanation, note_id, node_id, source_course}
 *   verify     {status, grounding_score, summary}                                    (hallucination_check)
 *   flashcards {topic, cards:[{front,back}]}   quiz {topic, questions:[{question, options, answer_index, explanation}]}
 *   roadmap    {topic, steps:[{title, after:[title]}]}   map {topic, nodes:[{id,label}], edges:[{from,to}]} */
function toWidget(d) {
  switch (d.widget_type) {
    case "session_checklist":
      return { kind: "checklist", session_id: d.session_id, goal_title: d.goal_title || "This session", items: d.items || [], goal_reached: !!d.goal_reached };
    case "session_goal_reached":
      return { kind: "goal", session_id: d.session_id, goal_title: d.goal_title, banner_message: d.banner_message || `You finished “${d.goal_title}”.` };
    case "concept_highlights":
      return d.concepts?.length ? { kind: "concepts", concepts: d.concepts } : null;
    case "in_lesson_quick_check":
      return { kind: "quickcheck", ...d };
    case "visual": {   // create_visual: bar | line | pie | timeline | flow | svg (vẽ ở js/visuals.js)
      const { widget_type, ...visual } = d;
      return { kind: "visual", visual };
    }
    case "lesson_completed":   // trợ lý tự đánh dấu xong một bài trên roadmap (tool complete_roadmap_lesson)
      return { kind: "lesson_done", lesson_id: d.lesson_id, title: d.lesson_title || "Lesson", summary_note_id: d.summary_note_id };
    case "hallucination_check":
      return { kind: "verify", status: d.status, grounding_score: d.grounding_score, summary: d.summary || "" };
    case "flashcard_deck":
      return d.cards?.length ? { kind: "flashcards", topic: d.topic || "Flashcards", cards: d.cards.map(c => ({ front: c.front, back: c.back })) } : null;
    case "practice_quiz":
      return d.questions?.length ? { kind: "quiz", topic: d.topic || "Practice quiz", questions: d.questions } : null;
    case "study_roadmap": {
      const nodes = Array.isArray(d.nodes) ? d.nodes : [];
      const title = Object.fromEntries(nodes.map(n => [n.id, n.title || n.id]));
      return { kind: "roadmap", topic: d.topic || d.course_tag || "Study roadmap",
               steps: nodes.map(n => ({ title: n.title || n.id, after: (n.prerequisite_ids || []).map(id => title[id] || id) })) };
    }
    case "dot_map_canvas": {
      // node JSON Canvas có thể dùng text | label | title; cạnh dùng fromNode/toNode (hoặc from/to)
      const nodes = (d.nodes || []).map(n => ({ id: String(n.id), label: String(n.text || n.label || n.title || n.id) }));
      const ids = new Set(nodes.map(n => n.id));
      const edges = (d.edges || []).map(e => ({ from: String(e.fromNode ?? e.from), to: String(e.toNode ?? e.to) }))
                                   .filter(e => ids.has(e.from) && ids.has(e.to));
      return { kind: "map", topic: d.course_tag || "Knowledge map", nodes, edges };
    }
  }
  return null;
}

const UNREACHABLE = "Can't reach the server. Check your connection and try again";
/* Gọi HTTP thật. Lỗi mạng / timeout / mã != 2xx đều được ném ra để giao diện hiện thông báo (R7). */
async function request(method, path, body, timeoutMs = CONFIG.TIMEOUT_MS) {
  const isForm = body instanceof FormData;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(CONFIG.BASE_URL + path, {
      method, signal: ctrl.signal,
      headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
      credentials: "include",   // gửi cookie phiên đăng nhập (HTTP-only)
    });
    if (!res.ok) {
      const msg = await res.json().then(j => j.error || j.message).catch(() => null);
      const err = new Error(msg || `Server error ${res.status}`); err.status = res.status;
      throw err;
    }
    return res.status === 204 ? { ok: true } : res.json();
  } catch (e) {
    if (e.name === "AbortError") throw new Error("The server took too long to respond");
    if (e instanceof TypeError) throw new Error(UNREACHABLE);   // server chưa bật (fetch lỗi mạng)
    throw e;
  } finally { clearTimeout(timer); }
}
