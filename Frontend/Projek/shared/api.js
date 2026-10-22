/* =====================================================================
 * shared/api.js  --  TỆP DUY NHẤT GIAO TIẾP VỚI BACKEND
 * ---------------------------------------------------------------------
 * Giao diện KHÔNG BAO GIỜ gọi fetch() trực tiếp; mọi thứ đi qua đối tượng `API`.
 * Tệp này không chứa code giao diện (HTML/DOM) – phần đó nằm ở version2-dashboard/js/.
 *
 * [BACKEND] Cách nối với backend thật:
 *   1. Đặt CONFIG.USE_MOCK = false
 *   2. Đặt CONFIG.BASE_URL là địa chỉ server (FastAPI / Flask / Express ...)
 *   3. Cài đặt các endpoint trong "HỢP ĐỒNG" bên dưới, trả về đúng dạng JSON.
 *   4. Nếu khác origin: bật CORS. Khi lỗi: trả mã HTTP != 2xx và (tùy chọn)
 *      JSON {"error": "thông báo cho người dùng"} – giao diện sẽ hiện thông báo đó (R7).
 *   5. Khi backend đã chạy ổn, xóa toàn bộ phần "MOCK BACKEND" ở cuối tệp.
 *
 * Quy ước comment trong toàn bộ dự án:
 *   [BACKEND]  = chỗ bên backend cần đọc / nối code
 *   [FRONTEND] = giải thích phần giao diện làm gì và chỉnh ở đâu
 * ===================================================================== */

const CONFIG = {
  USE_MOCK: true,
  BASE_URL: "http://localhost:8000",
  TIMEOUT_MS: 30000,          // [BACKEND] request quá thời gian này sẽ bị hủy và báo lỗi cho người dùng (R7)
};


/* ---------------------------------------------------------------------
 * HỢP ĐỒNG CÁC ENDPOINT (những gì backend PHẢI cung cấp)
 * ---------------------------------------------------------------------
 * Ngày luôn là chuỗi "YYYY-MM-DD" theo GIỜ ĐỊA PHƯƠNG của người dùng, giờ là "HH:MM".
 *
 * ── Dashboard ──────────────────────────────────────────────────────────
 * GET    /api/dashboard -> {
 *     user,                                   // tên hiển thị
 *     streak: {current},                      // số ngày học liên tiếp
 *     engagement: {                           // heatmap "Weekly Engagement" – LUÔN gồm TẤT CẢ môn học,
 *       columns: ["8","9",...],               //   không lọc theo môn đang chọn (theo yêu cầu bên frontend)
 *       rows: [{label:"Physics", levels:[0..3, ...]}]   // mỗi môn 1 hàng; levels[i] ứng với columns[i]
 *     },                                      //   mức: 0=Thấp 1=Vừa 2=Cao 3=Tốt nhất
 *     stats: [{id, label, value:"3.78", change:17.8}],  // value đã định dạng sẵn; change = % so với tuần trước
 *                                             //   id đã có icon: session | gpa | tasks | ontime (id khác dùng icon mặc định)
 *     goals: [{id, text, done}],              // mục tiêu hôm nay
 *     progress: {completed, in_progress, todo}
 *   }
 * PATCH  /api/goals/:id          {done} -> {ok:true}
 *
 * GET    /api/me/layout          -> {main:[widgetId...], side:[widgetId...], hidden:[widgetId...]} | null
 * PUT    /api/me/layout          {main, side, hidden} -> {ok:true}
 *        // Thứ tự widget kéo-thả trên Home + các widget người dùng đã ẩn.
 *        // TÙY CHỌN: nếu backend chưa làm, mock lưu ở localStorage.
 *        // widgetId hiện có: upnext | notebooks | today | stats | engagement | progress
 *        // (Widget "Up next" tự tính nhắc nhở từ /api/events ở phía trình duyệt – không cần endpoint riêng.)
 *
 * ── Hồ sơ & tùy chọn học (trang Profile) ──────────────────────────────
 * GET    /api/me/preferences     -> {
 *     profile:    {display_name, program, year},                // display_name dùng cho lời chào ở Home
 *     study: {
 *       availability: [[block...] x 7],                         // THỜI GIAN RẢNH: 7 ngày (0 = Thứ Hai ... 6 = Chủ nhật),
 *                                                               //   mỗi ngày là các khung "morning"|"afternoon"|"evening"
 *                                                               //   (giờ bắt đầu khung: xem PREF_BLOCKS bên dưới)
 *       max_minutes_per_day,                                    // tổng thời gian học tối đa mỗi ngày (60–360)
 *       session_minutes,                                        // độ dài một buổi học (25 | 45 | 60 | 90)
 *       horizon_days,                                           // số ngày lập kế hoạch mặc định (7 | 14)
 *       reminder_days,                                          // "Up next" báo deadline trong N ngày tới (1–7)
 *       spaced_review,                                          // true = thêm buổi ôn lại cách 1 và 3 ngày (học ngắt quãng)
 *       default_mode                                            // "answer" | "tutor" – chế độ mặc định của ô chat
 *     },
 *     confidence: {"<tên môn>": 1..5}                           // MÔ HÌNH NGƯỜI HỌC (bản đơn giản): người dùng tự đánh giá
 *   }                                                           //   độ tự tin từng môn; môn thấp được ưu tiên hơn khi xếp lịch
 * PUT    /api/me/preferences     {cùng dạng} -> {ok:true}
 *        // [BACKEND] Bộ xếp lịch (POST /api/plan/drafts) PHẢI đọc tùy chọn này: chỉ xếp buổi học vào khung rảnh,
 *        //   không vượt max_minutes_per_day, mỗi buổi dài session_minutes, môn tự tin thấp xếp trước (xem mockDraft).
 *        //   Kiểm tra hợp lệ phía server (R7): giá trị ngoài khoảng -> 400 + error.
 *        // GHI CHÚ: Giao diện (theme, phông, cỡ chữ) KHÔNG gửi lên server – lưu theo từng thiết bị (js/appearance.js).
 * GET    /api/me/export          -> {preferences, courses, sources, events, notes, chats, feedback}
 *        // Tải toàn bộ dữ liệu của người dùng dưới dạng JSON (trang Profile -> Data & privacy). Quyền dữ liệu (R7).
 *
 * ── Môn học (= Notebook) & nguồn tài liệu ──────────────────────────────
 * GET    /api/courses           -> [{id, name}]
 *        // Mỗi môn là MỘT notebook ở sidebar (URL #/nb/<id>). Frontend tự thêm notebook "General" (id "general")
 *        // cho câu hỏi không thuộc môn nào; với General, trường course gửi lên là null (chat) hoặc "" (notes).
 * POST   /api/courses           {name} -> {id, name}
 *        // Người dùng tạo notebook bằng nút "＋ New notebook". Backend: tên 1–60 ký tự, không trùng (trả 409 + error).
 * DELETE /api/courses/:id       -> {ok:true}
 *        // Xóa notebook. Backend tự quyết xử lý dữ liệu con (nguồn, chat, ghi chú): xóa hẳn hoặc chuyển về General.
 * GET    /api/sources           -> [{id, name, type, pages, course}]   // course = một name trong /api/courses
 * POST   /api/sources           multipart "file" + "course" -> {id, name, type, pages, course}
 * DELETE /api/sources/:id       -> {ok:true}
 *        // "Sources" = thư viện tài liệu LÂU DÀI của môn học (dùng cho RAG, quiz, lập kế hoạch).
 *
 * ── AI Assistant (chat) ────────────────────────────────────────────────
 * GET    /api/models            -> [{id, label, description, default?}]
 *        // Danh sách model cho ô chọn model trong thanh chat. Backend tự ánh xạ id -> model thật.
 *        // Nên có id "auto" = để bộ định tuyến (router, R5) tự chọn.
 * POST   /api/attachments       multipart "file" -> {id, name, kind:"image"|"file", size, url?}
 *        // Tệp/ảnh đính kèm cho MỘT tin nhắn (khác với Sources). Frontend upload trước, rồi gửi id trong /api/chat.
 *        // Frontend đã chặn: tối đa 5 tệp, mỗi tệp ≤ 10MB, loại: ảnh, pdf, docx, pptx, txt, md.
 *        // Backend VẪN PHẢI kiểm tra lại (kích thước, MIME thật, mã độc) – không tin client (R7).
 * POST   /api/chat              {message, chat_id, course, source_ids:[], model, mode, attachment_ids:[]}
 *        -> {chat_id, reply, route, model?, course?, citations:[{source, page, snippet, source_id?, url?}], warning?, plan_draft?}
 *        // course = tên môn của notebook đang mở; null = notebook General. chat_id = null -> tạo chat mới.
 *        // mode  = "answer" (trả lời thẳng) | "tutor" (hỏi gợi mở từng bước, KHÔNG đưa đáp án ngay – kiểu Socratic)
 *        // route ∈ retrieval | planner | deadline | quiz | clarify | refuse  (hiện thành nhãn trên câu trả lời)
 *        // model  = model THỰC SỰ đã dùng (hữu ích khi người dùng chọn "auto")
 *        // course (trong response) = khi request gửi course:null mà router nhận ra câu hỏi thuộc một môn,
 *        //   trả tên môn đó -> giao diện đề nghị "chuyển chat sang notebook <môn>" (PATCH /api/chats/:id).
 *        // citations: source_id + url (tùy chọn) để người dùng bấm vào trích dẫn và mở đúng tệp/trang.
 *        // warning = chuỗi cảnh báo (vd nguồn không khớp môn học – xem WORKFLOW.md)
 *        // plan_draft = (khi route = "planner") một BẢN NHÁP kế hoạch, cùng dạng với POST /api/plan/drafts.
 *        //   KHÔNG được ghi vào lịch lúc này – người dùng phải duyệt ở trang Plan trước.
 * GET    /api/chats             -> [{id, title, folder, updated}]     // folder = tên môn (null/"" = General)
 * GET    /api/chats/:id         -> {id, title, messages:[{role:"user"|"assistant", text, route?, model?,
 *                                     citations?, warning?, attachments?:[{name, kind, url?}], plan_draft?}]}
 * PATCH  /api/chats/:id         {folder} -> {ok:true}                // chuyển chat sang notebook khác
 *
 * POST   /api/feedback          {chat_id, message_index, useful:true|false, route, model} -> {ok:true}
 *        // Nút 👍/👎 dưới mỗi câu trả lời. Đây là dữ liệu cho tầng "Observability & Evaluation" (R8):
 *        // backend nên LƯU LOG để thống kê tỉ lệ hữu ích theo route/model và tìm lỗi cần cải thiện.
 *
 * ── Ghi chú trong notebook (nút "📌 Save to notes" dưới câu trả lời) ───
 * GET    /api/notes?course=Physics   -> [{id, course, text, citations:[...], chat_id, created}]   // course="" = General
 * POST   /api/notes             {course, text, citations, chat_id} -> note
 * DELETE /api/notes/:id         -> {ok:true}
 *
 * ── Lịch (Plan) ────────────────────────────────────────────────────────
 * GET    /api/events            -> [{id, title, course, date, time, minutes?, description,
 *                                     kind:"deadline"|"study"|"activity", status:"todo"|"in_progress"|"done", plan_id?}]
 *        // MỌI thứ trên lịch: deadline (hạn nộp), study (buổi học do kế hoạch AI tạo, sau khi được duyệt),
 *        // activity (người dùng tự tạo bằng nút "Create Activity").
 * POST   /api/events            {title, course, date, time, description, kind:"activity"} -> event
 * PATCH  /api/events/:id        {status} -> {ok:true}
 *
 * ── Tạo kế hoạch có xác nhận: SOURCES -> AI -> BẢN NHÁP -> NGƯỜI DÙNG DUYỆT -> CẬP NHẬT LỊCH ──
 * POST   /api/plan/drafts       {source_ids:[], course, note, horizon_days, reschedule_event_ids?:[]}
 *        // Thời gian rảnh, độ dài buổi, giới hạn/ngày, độ tự tin từng môn: backend lấy từ /api/me/preferences.
 *        -> {id, summary, items:[{tmp_id, title, course, date, time, minutes, reason, source?, event_id?, from_date?}],
 *            unplaced?:[{title, course, reason}]}
 *        // unplaced = việc KHÔNG xếp được trước hạn (thiếu thời gian rảnh) – giao diện hiện cho người dùng, không bỏ im lặng.
 *        // Chỉ TẠO BẢN NHÁP, lưu tạm phía server. TUYỆT ĐỐI KHÔNG ghi vào /api/events ở bước này.
 *        // course = null -> lập kế hoạch cho mọi môn; có tên môn -> chỉ môn đó (nút "Plan this course" trong notebook).
 *        // note = ràng buộc người dùng gõ (vd "rảnh sau 18h, tối đa 2h/ngày"); horizon_days = số ngày lập kế hoạch.
 *        // reason = vì sao AI đề xuất mục này (hiện cho người dùng để họ quyết định – minh bạch).
 *        // reschedule_event_ids = XẾP LẠI các buổi học bị lỡ (từ widget "Up next"). Khi đó mỗi mục nháp có
 *        //   event_id (event cũ) + from_date (ngày cũ) và date/time MỚI đề xuất.
 * POST   /api/plan/drafts/:id/approve   {items:[{tmp_id, title, course, date, time, minutes, event_id?}]}
 *        -> {created:[event...], updated:[event...]}
 *        // CHỈ các mục người dùng giữ lại (có thể đã sửa ngày/giờ/tiêu đề). Backend kiểm tra hợp lệ rồi:
 *        //   - mục KHÔNG có event_id -> tạo event kind:"study" mới
 *        //   - mục CÓ event_id       -> CẬP NHẬT event đó (dời ngày/giờ), không tạo bản sao
 *        // Sau đó xóa bản nháp.
 * DELETE /api/plan/drafts/:id   -> {ok:true}          // người dùng bỏ bản nháp
 *
 * ── Luyện tập (Practice) ───────────────────────────────────────────────
 * POST   /api/quiz              {source_ids, count} -> [{q, options:[..], answer:index}]   // answer bắt đầu từ 0
 * POST   /api/flashcards        {source_ids, count} -> [{front, back}]
 *
 * ── Gợi ý tài liệu chủ động (widget "Suggested for you" ở Home + tab "Resources" trong Studio) ──
 * GET    /api/recommendations?course=Physics   (bỏ course = mọi môn)
 *        -> [{id, title, type:"video"|"article"|"method"|"site", source, url, course, reason, minutes?}]
 *        // Agent CHỦ ĐỘNG đề xuất video / bài báo / phương pháp học liên quan tới môn, deadline sắp tới,
 *        // chủ đề yếu, nội dung chat gần đây. `reason` = vì sao gợi ý (hiện cho người dùng – minh bạch).
 *        // An toàn (R7): chỉ trả URL https từ nguồn đã kiểm duyệt (whitelist domain); không trả link rút gọn.
 *        // Frontend chỉ mở link khi người dùng bấm, luôn kèm rel="noopener" và hiển thị tên miền.
 * POST   /api/recommendations/:id/feedback  {useful:true|false} -> {ok:true}
 *        // 👍 = giữ lại / ưu tiên loại này; 👎 = ẩn và học để gợi ý tốt hơn (vòng cải thiện cho R8).
 * --------------------------------------------------------------------- */

const API = {
  // dashboard
  dashboard:      ()                => request("GET",    "/api/dashboard"),
  setGoal:        (id, done)        => request("PATCH",  `/api/goals/${id}`, { done }),
  getLayout:      ()                => request("GET",    "/api/me/layout"),
  saveLayout:     (layout)          => request("PUT",    "/api/me/layout", layout),
  // hồ sơ & tùy chọn học
  getPrefs:       ()                => request("GET",    "/api/me/preferences"),
  savePrefs:      (prefs)           => request("PUT",    "/api/me/preferences", prefs),
  exportData:     ()                => request("GET",    "/api/me/export"),
  // môn học & nguồn
  courses:        ()                => request("GET",    "/api/courses"),
  addCourse:      (name)            => request("POST",   "/api/courses", { name }),
  deleteCourse:   (id)              => request("DELETE", `/api/courses/${id}`),
  listSources:    ()                => request("GET",    "/api/sources"),
  uploadSource:   (file, course)    => request("POST",   "/api/sources", formData({ file, course })),
  deleteSource:   (id)              => request("DELETE", `/api/sources/${id}`),
  // chat
  models:         ()                => request("GET",    "/api/models"),
  uploadAttachment: (file)          => request("POST",   "/api/attachments", formData({ file })),
  /** @param {{message:string, chat_id?:number, course?:string, source_ids?:number[], model?:string, mode?:"answer"|"tutor", attachment_ids?:string[]}} p */
  chat:           (p)               => request("POST",   "/api/chat", {
                                         message: p.message, chat_id: p.chat_id ?? null, course: p.course ?? null,
                                         source_ids: p.source_ids || [], model: p.model || "auto", mode: p.mode || "answer",
                                         attachment_ids: p.attachment_ids || [] }),
  listChats:      ()                => request("GET",    "/api/chats"),
  getChat:        (id)              => request("GET",    `/api/chats/${id}`),
  moveChat:       (id, folder)      => request("PATCH",  `/api/chats/${id}`, { folder }),
  feedback:       (f)               => request("POST",   "/api/feedback", f),
  // ghi chú notebook
  listNotes:      (course)          => request("GET",    `/api/notes?course=${encodeURIComponent(course || "")}`),
  addNote:        (note)            => request("POST",   "/api/notes", note),
  deleteNote:     (id)              => request("DELETE", `/api/notes/${id}`),
  // lịch
  listEvents:     ()                => request("GET",    "/api/events"),
  addEvent:       (ev)              => request("POST",   "/api/events", ev),
  setEventStatus: (id, status)      => request("PATCH",  `/api/events/${id}`, { status }),
  // kế hoạch có xác nhận
  draftPlan:      (p)               => request("POST",   "/api/plan/drafts", p),
  approvePlan:    (draftId, items)  => request("POST",   `/api/plan/drafts/${draftId}/approve`, { items }),
  discardPlan:    (draftId)         => request("DELETE", `/api/plan/drafts/${draftId}`),
  // luyện tập
  quiz:           (source_ids, count = 5) => request("POST", "/api/quiz", { source_ids, count }),
  flashcards:     (source_ids, count = 6) => request("POST", "/api/flashcards", { source_ids, count }),
  recommendations: (course)         => request("GET",    "/api/recommendations" + (course ? `?course=${encodeURIComponent(course)}` : "")),
  recFeedback:    (id, useful)      => request("POST",   `/api/recommendations/${id}/feedback`, { useful }),
};

function formData(fields) { const f = new FormData(); for (const k in fields) f.append(k, fields[k]); return f; }

/* Gọi HTTP thật. Lỗi mạng / timeout / mã != 2xx đều được ném ra để giao diện hiện thông báo (R7). */
async function request(method, path, body) {
  if (CONFIG.USE_MOCK) return mockRequest(method, path, body);
  const isForm = body instanceof FormData;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.TIMEOUT_MS);
  try {
    const res = await fetch(CONFIG.BASE_URL + path, {
      method, signal: ctrl.signal,
      headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
      // [BACKEND] nếu dùng cookie đăng nhập, thêm: credentials: "include"
    });
    if (!res.ok) {
      const msg = await res.json().then(j => j.error).catch(() => null);
      throw new Error(msg || `Server error ${res.status}`);
    }
    return res.status === 204 ? { ok: true } : res.json();
  } catch (e) {
    if (e.name === "AbortError") throw new Error("The server took too long to respond");
    throw e;
  } finally { clearTimeout(timer); }
}


/* =====================================================================
 * MOCK BACKEND = BACKEND GIẢ  (xóa toàn bộ phần này khi backend thật đã chạy ổn)
 * Dữ liệu chỉ nằm trong bộ nhớ, tải lại trang là mất (trừ layout lưu ở localStorage).
 * Ngày được tính tương đối so với hôm nay để demo lúc nào cũng có dữ liệu.
 * ===================================================================== */
const _d = (n) => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
const _db = {
  sources: [
    { id: 1, name: "Computational Thinking - Lecture 3.pdf", type: "pdf", pages: 42, course: "CSC10014" },
    { id: 2, name: "Discrete Math Notes.pdf", type: "pdf", pages: 18, course: "Discrete Math" },
    { id: 3, name: "Physics Ch4 - Dynamics.pdf", type: "pdf", pages: 26, course: "Physics" },
  ],
  goals: [
    { id: 1, text: "Review Lecture 3 (30 min)", done: true },
    { id: 2, text: "Finish Math assignment Q1-Q3", done: false },
    { id: 3, text: "Read project guideline", done: false },
  ],
  events: [
    { id: 1, kind: "deadline", title: "Math Assignment 2", course: "Discrete Math", date: _d(3), time: "23:59", description: "Questions 1-6, submit on LMS", status: "in_progress" },
    { id: 2, kind: "deadline", title: "CT Project proposal", course: "CSC10014", date: _d(6), time: "10:00", description: "Problem boundary + 8 use cases", status: "todo" },
    { id: 3, kind: "deadline", title: "Quiz 1", course: "Physics", date: _d(-4), time: "13:00", description: "", status: "done" },
    { id: 6, kind: "deadline", title: "Physics lab report", course: "Physics", date: _d(9), time: "17:00", description: "Lab 3 – friction", status: "todo" },
    { id: 4, kind: "activity", title: "Review Lecture 3", course: "CSC10014", date: _d(0), time: "09:00", description: "Skim slides and note open questions", status: "todo" },
    { id: 5, kind: "activity", title: "Study group", course: "Physics", date: _d(0), time: "15:30", description: "Chapter 4 problem set", status: "todo" },
    // buổi học đã duyệt nhưng bị lỡ (hôm qua, chưa xong) -> widget "Up next" đề nghị xếp lại
    { id: 7, kind: "study", title: "Graphs: practice set", course: "Discrete Math", date: _d(-1), time: "19:00", minutes: 45, description: "", status: "todo", plan_id: 1 },
  ],
  drafts: {},
  notes: [
    { id: 1, course: "CSC10014", text: "Decomposition = split a complex problem into parts that can be solved independently.", citations: [{ source: "Computational Thinking - Lecture 3.pdf", page: 7, snippet: "Decomposition breaks a problem into parts..." }], chat_id: null, created: _d(-2) },
  ],
  chats: [
    { id: 1, title: "How do I start the CT project?", folder: "CSC10014", updated: _d(-1) },
    { id: 2, title: "Explain recursion vs iteration", folder: "CSC10014", updated: _d(-2) },
    { id: 3, title: "Newton's second law", folder: "Physics", updated: _d(-3) },
  ],
  chatMsgs: {
    1: [{ role: "user", text: "How do I start the CT project?" },
        { role: "assistant", route: "planner", model: "balanced", text: "Start by defining the user and 8-12 use cases, then sketch the pipeline.", citations: [{ source: "Project guideline", page: 2, snippet: "R1 Problem boundary" }] }],
  },
  layout: null,
  courses: [{ id: 1, name: "CSC10014" }, { id: 2, name: "Discrete Math" }, { id: 3, name: "Physics" }, { id: 4, name: "English" }],
  dismissedRecs: new Set(),
  feedback: [],          // log 👍/👎 – backend thật nên lưu DB để đánh giá (R8)
  nextId: 1000,
};
const _sleep = (ms) => new Promise(r => setTimeout(r, ms));
const LAYOUT_KEY = "sc.dashboardLayout";

/* Hồ sơ & tùy chọn học (mock: lưu localStorage để tải lại trang không mất). */
const PREFS_KEY = "sc.preferences";
const PREF_BLOCKS = { morning: "08:00", afternoon: "14:00", evening: "19:00" };   // giờ bắt đầu mỗi khung rảnh
const BLOCK_MINUTES = 180;                                                          // mỗi khung dài 3 giờ
const DEFAULT_PREFS = {
  profile: { display_name: "Nguyễn", program: "Computer Science", year: "2nd year" },
  study: {
    // Thứ Hai … Chủ nhật
    availability: [["evening"], ["evening"], ["evening"], ["evening"], ["evening"], ["morning", "afternoon"], ["afternoon"]],
    max_minutes_per_day: 120, session_minutes: 45, horizon_days: 7, reminder_days: 3, spaced_review: true, default_mode: "answer",
  },
  confidence: { "CSC10014": 3, "Discrete Math": 2, "Physics": 3, "English": 4 },
};
function _loadPrefs() {
  let saved = null; try { saved = JSON.parse(localStorage.getItem(PREFS_KEY)); } catch {}
  return { profile: { ...DEFAULT_PREFS.profile, ...saved?.profile }, study: { ...DEFAULT_PREFS.study, ...saved?.study },
           confidence: { ...DEFAULT_PREFS.confidence, ...saved?.confidence } };
}
/* Kiểm tra hợp lệ – backend thật cũng phải làm đúng như vậy (R7): không tin dữ liệu từ trình duyệt. */
function _validatePrefs(p) {
  const s = p?.study, bad = (msg) => { throw new Error(msg); };
  if (!p?.profile || !s || !p.confidence) bad("Preferences are incomplete");
  if (String(p.profile.display_name || "").trim().length > 40) bad("Name must be 40 characters or fewer");
  if (!Array.isArray(s.availability) || s.availability.length !== 7 || s.availability.some(d => !Array.isArray(d) || d.some(b => !(b in PREF_BLOCKS)))) bad("Availability is not valid");
  if (!(s.max_minutes_per_day >= 30 && s.max_minutes_per_day <= 480)) bad("Daily limit must be between 30 minutes and 8 hours");
  if (![25, 45, 60, 90].includes(s.session_minutes)) bad("Session length must be 25, 45, 60 or 90 minutes");
  if (![7, 14].includes(s.horizon_days)) bad("Plan length must be 7 or 14 days");
  if (!(s.reminder_days >= 1 && s.reminder_days <= 7)) bad("Reminder window must be 1–7 days");
  if (!["answer", "tutor"].includes(s.default_mode)) bad("Unknown answer style");
  if (Object.values(p.confidence).some(v => !(v >= 1 && v <= 5))) bad("Confidence must be 1–5");
  return p;
}

/* Bảng định tuyến giả – mỗi dòng tương ứng 1 endpoint trong HỢP ĐỒNG ở trên. */
const _routes = [
  ["GET",    /^\/api\/dashboard$/, () => {
    const ev = _db.events;
    return {
      user: _loadPrefs().profile.display_name || "there", streak: { current: 5 },
      engagement: { columns: Array.from({ length: 12 }, (_, i) => _d(i - 11).slice(8).replace(/^0/, "")), rows: [
        { label: "CSC10014",      levels: [0,1,2,0,1,3,1,0,2,1,3,0] },
        { label: "Discrete Math", levels: [1,1,3,0,1,3,2,1,0,2,1,1] },
        { label: "Physics",       levels: [0,0,2,1,2,3,1,2,2,0,3,0] },
        { label: "English",       levels: [1,0,3,2,2,2,1,1,2,3,0,1] }] },
      stats: [
        { id: "session", label: "Session",    value: "4.8h", change: 28.3 },
        { id: "gpa",     label: "GPA",        value: "3.78", change: 17.8 },
        { id: "tasks",   label: "Tasks done", value: "28",   change: 38.12 },
        { id: "ontime",  label: "On-time",    value: "98%",  change: -5.6 }],
      goals: _db.goals,
      progress: { completed: ev.filter(e => e.status === "done").length, in_progress: ev.filter(e => e.status === "in_progress").length, todo: ev.filter(e => e.status === "todo").length },
    };
  }],
  ["PATCH",  /^\/api\/goals\/(\d+)$/, (b, id) => { _db.goals.find(g => g.id == id).done = b.done; return { ok: true }; }],
  ["GET",    /^\/api\/me\/layout$/, () => { try { return JSON.parse(localStorage.getItem(LAYOUT_KEY)); } catch { return _db.layout; } }],
  ["PUT",    /^\/api\/me\/layout$/, (b) => { _db.layout = b; try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(b)); } catch {} return { ok: true }; }],
  ["GET",    /^\/api\/me\/preferences$/, () => _loadPrefs()],
  ["PUT",    /^\/api\/me\/preferences$/, (b) => { _validatePrefs(b); try { localStorage.setItem(PREFS_KEY, JSON.stringify(b)); } catch {} return { ok: true }; }],
  ["GET",    /^\/api\/me\/export$/, () => ({ exported: new Date().toISOString(), preferences: _loadPrefs(), courses: _db.courses, sources: _db.sources,
                                              events: _db.events, notes: _db.notes, chats: _db.chats, feedback: _db.feedback })],

  ["GET",    /^\/api\/courses$/, () => _db.courses],
  ["POST",   /^\/api\/courses$/, (b) => {
    const name = String(b.name || "").trim();
    if (!name || name.length > 60) throw new Error("Notebook name must be 1–60 characters");
    if (_db.courses.some(c => c.name.toLowerCase() === name.toLowerCase())) throw new Error(`A notebook named "${name}" already exists`);
    const c = { id: _db.nextId++, name }; _db.courses.push(c); return c;
  }],
  ["DELETE", /^\/api\/courses\/(\d+)$/, (b, id) => { _db.courses = _db.courses.filter(c => c.id != id); return { ok: true }; }],
  ["GET",    /^\/api\/sources$/, () => _db.sources],
  ["POST",   /^\/api\/sources$/, (b) => { const f = b.get("file"); const s = { id: _db.nextId++, name: f.name, type: f.name.split(".").pop(), pages: 10, course: b.get("course") }; _db.sources.push(s); return s; }],
  ["DELETE", /^\/api\/sources\/(\d+)$/, (b, id) => { _db.sources = _db.sources.filter(s => s.id != id); return { ok: true }; }],

  ["GET",    /^\/api\/models$/, () => [
    { id: "auto",     label: "Auto",     description: "Router picks the best model for each request", default: true },
    { id: "fast",     label: "Fast",     description: "Quick answers, lower cost" },
    { id: "balanced", label: "Balanced", description: "Good for most study questions" },
    { id: "deep",     label: "Deep",     description: "Slower, better at multi-step reasoning" }]],
  ["POST",   /^\/api\/attachments$/, (b) => { const f = b.get("file"); return { id: "att_" + _db.nextId++, name: f.name, size: f.size, kind: f.type.startsWith("image/") ? "image" : "file" }; }],
  ["POST",   /^\/api\/chat$/, (b) => mockChat(b)],
  ["GET",    /^\/api\/chats$/, () => _db.chats],
  ["GET",    /^\/api\/chats\/(\d+)$/, (b, id) => ({ id: +id, title: _db.chats.find(c => c.id == id)?.title, messages: _db.chatMsgs[id] || [] })],
  ["POST",   /^\/api\/feedback$/, (b) => { _db.feedback.push({ ...b, at: Date.now() }); return { ok: true }; }],
  ["PATCH",  /^\/api\/chats\/(\d+)$/, (b, id) => { const c = _db.chats.find(c => c.id == id); if (c) c.folder = b.folder; return { ok: true }; }],

  ["GET",    /^\/api\/notes\?course=(.*)$/, (b, course) => _db.notes.filter(n => (n.course || "") === decodeURIComponent(course)).reverse()],
  ["POST",   /^\/api\/notes$/, (b) => { const n = { id: _db.nextId++, created: _d(0), ...b }; _db.notes.push(n); return n; }],
  ["DELETE", /^\/api\/notes\/(\d+)$/, (b, id) => { _db.notes = _db.notes.filter(n => n.id != id); return { ok: true }; }],

  ["GET",    /^\/api\/events$/, () => _db.events],
  ["POST",   /^\/api\/events$/, (b) => { const e = { id: _db.nextId++, status: "todo", kind: "activity", ...b }; _db.events.push(e); return e; }],
  ["PATCH",  /^\/api\/events\/(\d+)$/, (b, id) => { _db.events.find(e => e.id == id).status = b.status; return { ok: true }; }],

  ["POST",   /^\/api\/plan\/drafts$/, (b) => mockDraft(b)],
  ["POST",   /^\/api\/plan\/drafts\/(\d+)\/approve$/, (b, id) => {
    if (!_db.drafts[id]) throw new Error("This draft has expired, please generate a new one");
    const created = [], updated = [];
    for (const it of b.items) {
      const old = it.event_id && _db.events.find(e => e.id == it.event_id);
      if (old) { Object.assign(old, { title: it.title, date: it.date, time: it.time, minutes: it.minutes }); updated.push(old); }
      else created.push({ id: _db.nextId++, kind: "study", status: "todo", plan_id: +id, description: it.reason || "",
        title: it.title, course: it.course, date: it.date, time: it.time, minutes: it.minutes });
    }
    _db.events.push(...created); delete _db.drafts[id];
    return { created, updated };
  }],
  ["DELETE", /^\/api\/plan\/drafts\/(\d+)$/, (b, id) => { delete _db.drafts[id]; return { ok: true }; }],

  ["POST",   /^\/api\/quiz$/, () => [
    { q: "Which is NOT a step of the CT pipeline?", options: ["Decompose", "Represent", "Memorize", "Verify"], answer: 2 },
    { q: "When should deterministic logic be preferred over an LLM?", options: ["When correctness must be repeatable", "Always use an LLM", "Never", "For poetry"], answer: 0 },
    { q: "What does 'routing' decide?", options: ["Colors", "Which capability handles a request", "File names", "Database size"], answer: 1 }]],
  ["POST",   /^\/api\/flashcards$/, () => [
    { front: "Decomposition", back: "Breaking a complex problem into smaller, manageable parts." },
    { front: "Abstraction", back: "Hiding irrelevant detail to focus on what matters." },
    { front: "Routing", back: "Choosing which module handles a given request." },
    { front: "Fallback", back: "Safe behaviour when a component fails." }]],
  ["GET",    /^\/api\/recommendations(?:\?course=(.*))?$/, (b, course) => mockRecs(course && decodeURIComponent(course))],
  ["POST",   /^\/api\/recommendations\/(\d+)\/feedback$/, (b, id) => { if (!b.useful) _db.dismissedRecs.add(+id); _db.feedback.push({ rec: +id, useful: b.useful, at: Date.now() }); return { ok: true }; }],
];

async function mockRequest(method, path, body) {
  await _sleep(250);
  for (const [m, re, fn] of _routes) {
    const match = m === method && path.match(re);
    if (match) return structuredCloneSafe(fn(body, ...match.slice(1)));
  }
  throw new Error("Mock: unknown endpoint " + method + " " + path);
}
// trả bản sao để giao diện không vô tình sửa thẳng vào "database" giả (giống hành vi server thật)
const structuredCloneSafe = (v) => (v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)));

/* Gợi ý tài liệu giả. `reason` được ghép từ deadline sắp tới để minh họa tính "chủ động".
   [BACKEND] Bản thật: xếp hạng (ranking) ứng viên từ nguồn đã kiểm duyệt theo môn, deadline gần, chủ đề yếu (kết quả quiz),
   từ khóa trong chat gần đây; loại bỏ mục bị 👎; có thể dùng LLM để viết `reason`. */
function mockRecs(course) {
  const next = (c) => _db.events.filter(e => e.kind === "deadline" && e.status !== "done" && e.course === c && e.date >= _d(0)).sort((a, b) => a.date.localeCompare(b.date))[0];
  const why = (c, fallback) => { const n = next(c); return n ? `${n.title} is due ${n.date}` : fallback; };
  const all = [
    { id: 1, type: "video",   course: "Physics",       title: "Newton's laws of motion – Khan Academy unit", source: "khanacademy.org", url: "https://www.khanacademy.org/science/physics/forces-newtons-laws", minutes: 25, reason: why("Physics", "Matches your Physics sources") },
    { id: 2, type: "article", course: "Discrete Math", title: "Mathematics for Computer Science (MIT OCW 6.042J)", source: "ocw.mit.edu", url: "https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/", reason: why("Discrete Math", "Covers graphs and proofs from your notes") },
    { id: 3, type: "video",   course: "Discrete Math", title: "Graph theory introductions (YouTube search)", source: "youtube.com", url: "https://www.youtube.com/results?search_query=graph+theory+introduction", minutes: 15, reason: "You missed “Graphs: practice set” – a short video can help you catch up" },
    { id: 4, type: "site",    course: "CSC10014",      title: "Computational thinking – overview", source: "wikipedia.org", url: "https://en.wikipedia.org/wiki/Computational_thinking", reason: why("CSC10014", "Background for your CT lectures") },
    { id: 5, type: "method",  course: null,            title: "Spaced repetition: review at growing intervals", source: "wikipedia.org", url: "https://en.wikipedia.org/wiki/Spaced_repetition", minutes: 5, reason: "You have flashcards in 3 courses – spacing reviews improves recall" },
    { id: 6, type: "method",  course: null,            title: "The testing effect: quiz yourself instead of re-reading", source: "wikipedia.org", url: "https://en.wikipedia.org/wiki/Testing_effect", minutes: 5, reason: "Your plan includes a weekly review quiz" },
    { id: 7, type: "site",    course: "English",       title: "British Council LearnEnglish", source: "britishcouncil.org", url: "https://learnenglish.britishcouncil.org/", reason: "Free practice for your English course" },
    { id: 8, type: "method",  course: null,            title: "Pomodoro technique: 25-minute focus blocks", source: "wikipedia.org", url: "https://en.wikipedia.org/wiki/Pomodoro_Technique", minutes: 3, reason: "Your study sessions are 45–60 minutes – try splitting them" },
  ];
  return all.filter(r => !_db.dismissedRecs.has(r.id) && (!course || r.course === course || r.course === null));
}

/* =====================================================================
 * BỘ XẾP LỊCH TẤT ĐỊNH (R2) – lõi của track "Intelligent Study Companion"
 *   Đầu vào : deadline (lịch), nguồn đã chọn, THỜI GIAN RẢNH + giới hạn/ngày + độ dài buổi (preferences),
 *             ĐỘ TỰ TIN từng môn (mô hình người học đơn giản).
 *   Bước 1 – TẠO VIỆC   : mỗi deadline -> 1 buổi (2 buổi nếu môn tự tin ≤ 2/5); mỗi nguồn đã chọn -> 1 buổi đọc;
 *                         1 buổi quiz tự kiểm tra cuối kỳ kế hoạch (practice testing).
 *   Bước 2 – XẾP HẠNG   : hạn sớm nhất trước (EDF – Earliest Deadline First); hòa thì môn tự tin thấp trước.
 *   Bước 3 – ĐẶT CHỖ    : tham lam (greedy) – duyệt từng ngày, từng khung rảnh; đặt việc hạng cao nhất còn lại nếu
 *                         ngày chưa vượt giới hạn và buổi kết thúc trước hạn của việc đó. Giữa các buổi có giờ nghỉ.
 *   Bước 4 – ÔN NGẮT QUÃNG (tùy chọn): sau mỗi buổi đọc nguồn, thêm buổi "Recall" ngắn cách 1 và 3 ngày (distributed practice).
 *   Bước 5 – KIỂM TRA   : việc không đặt được trước hạn -> trả trong `unplaced` kèm lý do (không im lặng bỏ qua).
 *   Mỗi mục có `reason` nêu đúng các yếu tố đã dùng để xếp -> người dùng kiểm chứng được (minh bạch).
 *   Cùng đầu vào -> cùng kết quả: dễ viết test (R8).
 * [BACKEND] Có thể giữ nguyên thuật toán này bên server; LLM (R4) chỉ nên viết `summary` cho tự nhiên, không quyết định lịch.
 * ===================================================================== */
const _weekday = (date) => (new Date(date + "T00:00:00").getDay() + 6) % 7;   // 0 = Thứ Hai
const _addMin = (hhmm, m) => { const [h, mm] = hhmm.split(":").map(Number), t = h * 60 + mm + m; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

function _makeSlotFinder(prefs) {
  const used = {};   // used[date] = {total, morning, afternoon, evening} – số phút đã xếp
  // phút đã bận sẵn do lịch hiện có (deadline không tính – chỉ là một mốc giờ)
  _db.events.filter(e => e.kind !== "deadline" && e.status !== "done").forEach(e => {
    const u = (used[e.date] ||= { total: 0 }); u.total += e.minutes || 60;
    const blk = Object.keys(PREF_BLOCKS).reverse().find(b => (e.time || "") >= PREF_BLOCKS[b]);
    if (blk) u[blk] = (u[blk] || 0) + (e.minutes || 60);
  });
  // tìm khung rảnh đầu tiên trong ngày `date` chứa được `minutes` phút -> giờ bắt đầu, hoặc null.
  // Giữa hai buổi liền nhau có giờ nghỉ: 5 phút sau buổi ≤ 25 phút (Pomodoro), 10 phút sau buổi dài hơn.
  return (date, minutes) => {
    const u = (used[date] ||= { total: 0 });
    if (u.total + minutes > prefs.study.max_minutes_per_day) return null;
    for (const blk of Object.keys(PREF_BLOCKS)) {
      if (!prefs.study.availability[_weekday(date)].includes(blk)) continue;
      const taken = u[blk] || 0;
      if (taken + minutes > BLOCK_MINUTES) continue;
      u[blk] = taken + minutes + (minutes <= 25 ? 5 : 10); u.total += minutes;
      return _addMin(PREF_BLOCKS[blk], taken);
    }
    return null;
  };
}

function mockDraft({ source_ids = [], course = null, note = "", horizon_days = 7, reschedule_event_ids = [] }) {
  const prefs = _loadPrefs(), sess = prefs.study.session_minutes;
  const conf = (c) => prefs.confidence[c] ?? 3;
  const freeSlot = _makeSlotFinder(prefs);
  const items = [], unplaced = [];
  const push = (it) => items.push({ tmp_id: "t" + _db.nextId++, minutes: sess, ...it });
  const blocksText = "your free time in Profile";

  if (reschedule_event_ids.length) {
    // Dời buổi bị lỡ sang khung rảnh gần nhất (bắt đầu từ ngày mai)
    _db.events.filter(e => reschedule_event_ids.includes(e.id)).forEach(e => {
      for (let day = 1; day <= horizon_days; day++) {
        const date = _d(day), time = freeSlot(date, e.minutes || sess);
        if (time) return push({ event_id: e.id, from_date: e.date, title: e.title, course: e.course, date, time, minutes: e.minutes || sess,
                                reason: `Missed on ${e.date} – moved to your next free slot` });
      }
      unplaced.push({ title: e.title, course: e.course, reason: `No free slot in the next ${horizon_days} days – add more free time in Profile` });
    });
  } else {
    const end = _d(horizon_days + 1);   // việc không có hạn: phải xong trong kỳ kế hoạch
    // Bước 1 – tạo việc
    const tasks = [];
    _db.events.filter(e => e.kind === "deadline" && e.status !== "done" && (!course || e.course === course) && e.date > _d(0))
      .forEach(dl => {
        const n = conf(dl.course) <= 2 ? 2 : 1;
        for (let i = 1; i <= n; i++) tasks.push({ title: `Work on: ${dl.title}` + (n > 1 ? ` (part ${i}/${n})` : ""), course: dl.course, due: dl.date,
          why: `Due ${dl.date}` + (n > 1 ? ` · you rated ${dl.course} ${conf(dl.course)}/5, so it gets an extra session` : "") });
      });
    _db.sources.filter(s => source_ids.includes(s.id) && (!course || s.course === course)).forEach(s =>
      tasks.push({ title: `Study ${s.name.replace(/\.\w+$/, "")}`, course: s.course, due: end, source: s.name, review: true,
                   why: `From your selected source · ${s.course} confidence ${conf(s.course)}/5` }));
    // Bước 2 – xếp hạng: EDF, hòa thì môn tự tin thấp trước
    tasks.sort((a, b) => a.due.localeCompare(b.due) || conf(a.course) - conf(b.course));
    // Bước 3 – đặt chỗ tham lam
    for (const t of tasks) {
      let placed = false;
      for (let day = 1; day <= horizon_days && _d(day) < t.due && !placed; day++) {
        const date = _d(day), time = freeSlot(date, sess);
        if (!time) continue;
        push({ title: t.title, course: t.course, date, time, source: t.source, reason: t.why });
        placed = true;
        // Bước 4 – ôn ngắt quãng sau buổi đọc nguồn
        if (t.review && prefs.study.spaced_review) [1, 3].forEach(gap => {
          const rDate = _d(day + gap), rMin = Math.max(20, Math.round(sess / 2 / 5) * 5);
          const rTime = day + gap <= horizon_days && freeSlot(rDate, rMin);
          if (rTime) push({ title: `Recall: ${t.title.replace(/^Study /, "")}`, course: t.course, date: rDate, time: rTime, minutes: rMin,
                            reason: `Spaced review ${gap} day${gap > 1 ? "s" : ""} after studying it – testing yourself beats re-reading` });
        });
      }
      // Bước 5 – báo việc không xếp được
      if (!placed) unplaced.push({ title: t.title, course: t.course, reason: `No free slot before ${t.due} – add more free time or raise your daily limit in Profile` });
    }
    // buổi quiz tự kiểm tra ở khung rảnh cuối cùng của kỳ kế hoạch
    for (let day = horizon_days; day >= 1; day--) {
      const time = freeSlot(_d(day), 30);
      if (time) { push({ title: "Weekly review quiz", course: course || "CSC10014", date: _d(day), time, minutes: 30, reason: "Practice testing: quiz yourself on this week's topics" }); break; }
    }
    items.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }
  const id = _db.nextId++;
  const summary = reschedule_event_ids.length
    ? `Reschedule ${items.length} missed session${items.length === 1 ? "" : "s"}`
    : `${items.length} study sessions over the next ${horizon_days} days, placed in ${blocksText}` + (course ? ` for ${course}` : "") + (note ? ` (also considering: "${note}")` : "");
  const draft = { id, summary, items, unplaced };
  _db.drafts[id] = draft;
  return draft;
}

function mockChat({ message, chat_id, course, source_ids = [], model = "auto", mode = "answer", attachment_ids = [] }) {
  // Mock cơ chế bảo vệ mà backend thật nên triển khai: cảnh báo khi nguồn/môn không khớp câu hỏi
  const topics = { "Physics": /physic|force|energy|velocity|newton/i, "Discrete Math": /graph|set|logic|proof|math/i, "CSC10014": /decompos|abstraction|algorithm|recursion|computational/i };
  let warning = null, detected = null;
  const srcCourses = _db.sources.filter(s => source_ids.includes(s.id)).map(s => s.course);
  for (const [name, re] of Object.entries(topics)) {
    if (re.test(message)) detected = detected || name;
    if (re.test(message) && course && srcCourses.length && !srcCourses.includes(name)) warning = `This looks like a ${name} question, but the selected sources are from ${[...new Set(srcCourses)].join(", ")}. Check your sources.`;
  }
  const m = message.toLowerCase();
  let route = "retrieval", reply, citations = [], plan_draft = null;
  if (message.trim().length < 3) { route = "clarify"; reply = "Could you tell me a bit more about what you need?"; }
  else if (/ignore (all|previous)|password|api key/.test(m)) { route = "refuse"; reply = "I can't help with that request."; }
  else if (/deadline|due|hạn/.test(m)) {
    route = "deadline";
    reply = "Upcoming: " + _db.events.filter(e => e.kind === "deadline" && e.status !== "done" && e.date >= _d(0) && (!course || e.course === course)).map(e => `${e.title} (${e.date})`).join(", ") + ".";
  }
  else if (/plan|schedule|kế hoạch|start|bắt đầu|lịch/.test(m)) {
    route = "planner";
    plan_draft = mockDraft({ source_ids, course, note: "", horizon_days: 7 });
    reply = "I drafted a study plan for the next 7 days based on your deadlines and selected sources. Review it before anything is added to your calendar.";
  }
  else if (/quiz|test/.test(m)) { route = "quiz"; reply = "Open the Quiz tab in Studio (right panel) to generate questions from your selected sources."; }
  else {
    const src = _db.sources.find(s => source_ids.includes(s.id)) || _db.sources[0];
    citations = src ? [{ source: src.name, source_id: src.id, page: 7, snippet: "Decomposition breaks a problem into parts that can each be solved and tested on their own, then combined." }] : [];
    reply = mode === "tutor"
      ? "Let's work it out together. Think of a big task you did recently, like organising an event.\n1) What smaller jobs did you split it into?\n2) Could each job be done by a different person without waiting for the others?\nTell me your answer and we'll connect it to the idea in your notes."
      : "Based on your sources: decomposition means splitting a complex problem into smaller parts that can be solved independently.";
  }
  if (attachment_ids.length) reply += `\n\n(Received ${attachment_ids.length} attachment${attachment_ids.length > 1 ? "s" : ""}.)`;
  const used = model === "auto" ? (route === "planner" || mode === "tutor" ? "deep" : "fast") : model;
  const id = chat_id || _db.nextId++;
  if (!chat_id) _db.chats.unshift({ id, title: message.slice(0, 60), folder: course || null, updated: _d(0) });
  const res = { chat_id: id, reply, route, model: used, citations, warning, plan_draft };
  // lưu lịch sử để GET /api/chats/:id trả lại được (vd sau khi chuyển chat sang notebook khác)
  (_db.chatMsgs[id] ||= []).push({ role: "user", text: message }, { role: "assistant", text: reply, route, model: used, mode, citations, warning, plan_draft });
  // chỉ gợi ý chuyển notebook khi đang ở General (course = null) và nhận ra môn
  return { ...res, course: course ? undefined : detected || undefined };
}
