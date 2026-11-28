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
  // The Node server serves this page and the API from one origin. Only the separate dev file server
  // (python -m http.server 8765) needs the API's full address.
  BASE_URL: location.port === "8765" ? "http://localhost:8000" : "",
  TIMEOUT_MS: 30000,          // [BACKEND] request quá thời gian này sẽ bị hủy và báo lỗi cho người dùng (R7)
  // [BACKEND] Chat đi server agent thật (src/module/server.js, SSE) dù USE_MOCK = true – mọi endpoint khác vẫn mock.
  //   Server không chạy được (lỗi mạng) -> tự quay về mock chat để app không vỡ. Đặt false để dùng mock hoàn toàn.
  //   Chi tiết: docs/INTEGRATION.md
  LIVE_CHAT: true,
  // [BACKEND] Đăng ký / đăng nhập / đăng xuất / me (/api/auth/*) đi server thật (cookie HTTP-only), cũng tự quay về mock
  //   khi server không chạy. Chat của người đã đăng nhập chạy dưới tài khoản đó; khách chỉ chat ở General.
  LIVE_AUTH: true,
  // [BACKEND] Nhóm endpoint đã có ở server thật (src/module/api_routes.js). Bật = đi server thật dù USE_MOCK = true.
  //   KHÔNG còn quay về mock khi server tắt: giao diện báo "Server unreachable" (dữ liệu thật, không dữ liệu giả).
  //   Đặt false để nhóm đó dùng lại mock (chỉ để dev giao diện khi không chạy backend).
  LIVE_PROFILE: true,     // /api/me/preferences · /api/me/layout · /api/me/avatar
  LIVE_NOTEBOOKS: true,   // /api/courses (+ /instructions, /notes, /roadmap) · /api/notes/:id · /api/roadmap/nodes/:id
  LIVE_BOOKMARKS: true,   // /api/bookmarks
  LIVE_SOURCES: true,     // /api/sources (+ /content)
  LIVE_ADMIN: true,       // /api/admin/* (chỉ admin)
};
// Endpoint nào thuộc nhóm live nào. Endpoint KHÔNG có ở đây (dashboard, plan, recall, progress, chats, community…) vẫn là mock.
const LIVE_ROUTES = [
  ["LIVE_AUTH",      /^\/api\/auth\//],
  ["LIVE_CHAT",      /^\/api\/models$/],
  ["LIVE_PROFILE",   /^\/api\/me\/(preferences|layout|avatar)$/],
  ["LIVE_NOTEBOOKS", /^\/api\/courses(\/[^/]+(\/(instructions|notes|roadmap))?)?$/],
  ["LIVE_NOTEBOOKS", /^\/api\/(notes|roadmap\/nodes)\/[^/]+$/],
  ["LIVE_BOOKMARKS", /^\/api\/bookmarks(\/[^/?]+)?(\?.*)?$/],
  ["LIVE_SOURCES",   /^\/api\/sources(\/[^/]+(\/content)?)?(\?.*)?$/],
  ["LIVE_ADMIN",     /^\/api\/admin\//],
];
const isLive = (path) => LIVE_ROUTES.some(([flag, re]) => CONFIG[flag] && re.test(path));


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
 *       columns: ["8","9",...],               //   không lọc theo môn đang chọn. 28 ngày gần nhất, cũ -> mới;
 *                                             //   frontend chỉ hiện số ngày gần nhất vừa với độ rộng panel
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
 *        // widgetId hiện có: upnext | notebooks | resources | today | stats | engagement | progress
 *        // null (người dùng mới) -> frontend dùng DEFAULT_LAYOUT trong js/home.js: chỉ hiện upnext, notebooks, today, engagement.
 *        // (Widget "Up next" tự tính nhắc nhở từ /api/events ở phía trình duyệt – không cần endpoint riêng.)
 *
 * ── Tài khoản: đăng ký / đăng nhập / khách ───────────────────────────
 * POST   /api/auth/signup {display_name, email, password} -> {user:{id, display_name, email}}
 * POST   /api/auth/login  {email, password}               -> {user}
 * POST   /api/auth/logout                                  -> {ok:true}
 * GET    /api/auth/me                                      -> {user:{id, display_name, email, is_admin}} | 401 "Not signed in"
 *   // Lỗi: 400 "Enter a valid email" | "Password must be at least 8 characters" | "Enter your name"
 *   //      400 (chỉ khi đăng ký) "Use a real email address" | "Disposable email addresses are not accepted" | "This email domain can't receive mail"
 *   //      409 "An account with this email already exists" · 401 "Wrong email or password"
 *   // [BACKEND] BẮT BUỘC: băm mật khẩu ở server (bcrypt hoặc argon2), KHÔNG BAO GIỜ lưu / trả mật khẩu gốc.
 *   //   Phiên đăng nhập = cookie HTTP-only, Secure, SameSite=Lax (frontend gửi credentials: "include").
 *   //   KHÁCH (chưa đăng nhập) CHỈ được: POST /api/chat với course = null (không chat_id cũ), GET /api/models,
 *   //   POST /api/attachments, POST /api/feedback, và /api/auth/*. Mọi endpoint khác trả 401. Việc khóa ở giao diện chỉ để dễ dùng – server phải tự chặn.
 *   //   Đăng ký: tạo hồ sơ mặc định (/api/me/preferences) với display_name vừa nhập.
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
 *       horizon_days,                                           // CŨ: luôn là 7 (kế hoạch chỉ 7 ngày). Vẫn nhận 14 để dữ liệu đã lưu không lỗi
 *       reminder_days,                                          // "Up next" báo deadline trong N ngày tới (1–7)
 *       spaced_review,                                          // true = thêm buổi ôn lại cách 1 và 3 ngày (học ngắt quãng)
 *       default_mode                                            // "answer" | "tutor" – chế độ mặc định của ô chat
 *     },
 *     confidence: {"<tên môn>": 1..5},                          // MÔ HÌNH NGƯỜI HỌC (bản đơn giản): người dùng tự đánh giá
 *                                                               //   độ tự tin từng môn; môn thấp được ưu tiên hơn khi xếp lịch
 *     instructions: "..."                                        // MỚI: chỉ dẫn chung cho trợ lý (≤ 2000 ký tự), như custom instructions
 *   }                                                           //   [BACKEND] đưa vào system prompt mọi cuộc chat; chỉ dẫn của notebook ưu tiên hơn khi mâu thuẫn
 * PUT    /api/me/preferences     {cùng dạng} -> {ok:true}
 *        // [BACKEND] Bộ xếp lịch (POST /api/plan/drafts) PHẢI đọc tùy chọn này: chỉ xếp buổi học vào khung rảnh,
 *        //   không vượt max_minutes_per_day, mỗi buổi dài session_minutes, môn tự tin thấp xếp trước (xem mockDraft).
 *        //   Kiểm tra hợp lệ phía server (R7): giá trị ngoài khoảng -> 400 + error.
 *        // GHI CHÚ: Giao diện (theme, phông, cỡ chữ) KHÔNG gửi lên server – lưu theo từng thiết bị (js/appearance.js).
 * GET    /api/me/export          -> {preferences, courses, sources, events, notes, chats, feedback}
 *        // Tải toàn bộ dữ liệu của người dùng dưới dạng JSON (trang Profile -> Data & privacy). Quyền dữ liệu (R7).
 *
 * ── Môn học (= Notebook) & nguồn tài liệu ──────────────────────────────
 * GET    /api/courses           -> [{id, name, source_count, updated}]     // id = UUID; updated = lần đổi gần nhất (notebook/nguồn/chat)
 *        // Mỗi môn là MỘT notebook ở sidebar (URL #/nb/<id>). Frontend tự thêm notebook "General" (id "general")
 *        // cho câu hỏi không thuộc môn nào; với General, trường course gửi lên là null (chat) hoặc "" (notes).
 * POST   /api/courses           {name} -> {id, name}
 *        // Người dùng tạo notebook bằng nút "＋ New notebook". Backend: tên 1–60 ký tự, không trùng (trả 409 + error).
 * DELETE /api/courses/:id       -> {ok:true}
 *        // Xóa notebook: notes, bookmarks, roadmap của nó bị xóa; nguồn và chat chuyển về General (không mất tệp).
 * GET    /api/sources           -> [{id, name, type, pages, course}]   // course = một name trong /api/courses
 * POST   /api/sources           multipart "file" + "course" -> {id, name, type, pages, course, suggested_course?}
 *        // suggested_course = backend đọc tên + nội dung tệp và thấy tệp thuộc MÔN KHÁC (phải là một môn có trong /api/courses).
 *        //   Tệp vẫn được lưu vào môn đã gửi; giao diện hỏi người dùng: chuyển sang môn gợi ý / giữ lại / hủy (xóa tệp).
 *        //   Không chắc thì bỏ trống – hỏi sai còn phiền hơn không hỏi.
 * PATCH  /api/sources/:id       {course} -> {ok:true}                  // chuyển tệp sang môn khác (chỉ khi người dùng bấm "Move")
 * DELETE /api/sources/:id       -> {ok:true}
 *        // "Sources" = thư viện tài liệu LÂU DÀI của môn học (dùng cho RAG, quiz, lập kế hoạch).
 *        // Tệp: pdf | docx | txt | md, tối đa 10 MB (413 nếu lớn hơn, 415 nếu loại khác). course "" = General.
 * GET    /api/sources/:id/content            -> {id, name, type, mime_type, byte_size, pages:[{page, text}]}
 *        // Chữ từng trang để xem trước + tô sáng trích dẫn. docx: pages = [] (chỉ có tệp gốc). Chỉ chủ tệp (404 với người khác).
 * GET    /api/sources/:id/content?format=file -> tệp gốc (Content-Type theo loại, CSP sandbox)
 *
 * ── AI Assistant (chat) ────────────────────────────────────────────────
 * GET    /api/models            -> [{id, label, description, default?}]
 *        // id "auto" (mặc định: server tự chọn model theo câu hỏi) + mỗi vai trò đã cấu hình: default | reasoning | code |
 *        // vision | planning | quiz | research. description = model id đang dùng. Khách gọi được.
 *        // Chat thật: POST /api/v1/sessions/:id/chat {message, course_tag, model} – gói SSE "route" {route, model, provider,
 *        // fallback_used} cho biết model nào trả lời -> kết quả API.chat có thêm model, fallback_used.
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
 *        // route ∈ retrieval | planner | deadline | quiz | clarify | refuse | chat | redirect  (hiện thành nhãn trên câu trả lời)
 *        // GENERAL (course = null) là chatbot thường, KHÔNG dùng tài liệu, KHÔNG tạo quiz hay bản nháp kế hoạch:
 *        //   - câu hỏi thuộc một môn      -> route "redirect" + course = môn đó (giao diện đề nghị mở notebook môn)
 *        //   - hỏi về kế hoạch / lịch / deadline -> route "redirect" + redirect = "plan" (giao diện hiện nút mở trang Plan)
 *        //   - còn lại                     -> route "chat", trả lời như trợ lý bình thường, không citations
 *        //   Frontend gửi source_ids = [] khi ở General.
 *        // model  = model THỰC SỰ đã dùng (hữu ích khi người dùng chọn "auto")
 *        // course (trong response) = khi request gửi course:null mà router nhận ra câu hỏi thuộc một môn,
 *        //   trả tên môn đó -> giao diện đề nghị "chuyển chat sang notebook <môn>" (PATCH /api/chats/:id).
 *        // citations: source_id + url (tùy chọn) để người dùng bấm vào trích dẫn và mở đúng tệp/trang.
 *        // warning = chuỗi cảnh báo (vd nguồn không khớp môn học – xem docs/frontend/WORKFLOW.md)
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
 * ── Bookmarks: mục người dùng tự lưu (trước đây là "notes" /api/notes – ĐÃ ĐỔI) ───
 * GET    /api/bookmarks?course=Physics -> [{id, kind, ref_id, snapshot, course, created}]   // course="" = General; bỏ ?course = mọi notebook
 *        // kind: "quiz" | "answer" | "article" | "source" | "flashcard"; ref_id = id của mục gốc (≤ 200 ký tự, có thể null);
 *        // snapshot = bản chụp JSON của mục lúc lưu (≤ 60 KB), vd answer: {text, citations, chat_id}.
 * POST   /api/bookmarks         {kind, ref_id?, snapshot, course} -> bookmark
 * DELETE /api/bookmarks/:id     -> {ok:true}
 *        // API.listNotes/addNote/deleteNote = bookmark kind "answer" ở dạng note cũ {id, course, text, citations, chat_id, created}.
 *
 * ── Quản trị (chỉ users.is_admin; khách 401, người thường 403) ─────────
 * GET    /api/admin/settings    -> {settings:{llm_providers, llm_routes, quota_defaults?, redis?},
 *                                   secrets:[{name, set:true, masked:"••••abcd", updated_at}], source:"db"|"env"|"none"}
 *        // KHÔNG BAO GIỜ trả giá trị khóa: chỉ 4 ký tự cuối. llm_providers {"<tên>": {kind:"openai_compatible", base_url, secret_name}},
 *        // llm_routes {"<vai trò>": {provider, model, fallback:"<vai trò>"|null}}, quota_defaults {token_limit} (chỉ quota mới).
 * PUT    /api/admin/settings    {llm_providers?, llm_routes?, quota_defaults?, redis?} -> {ok:true, updated:[key]}
 *        // Có hiệu lực ở lượt chat kế tiếp (cache cấu hình ≤ 60 giây, xóa ngay khi lưu) – không cần khởi động lại.
 * PUT    /api/admin/secrets/:name {value} -> {ok:true, name}   // CHỈ GHI vào Supabase Vault; name = provider:<tên>:api_key
 *
 * ── Lịch (Plan) ────────────────────────────────────────────────────────
 * GET    /api/events            -> [{id, title, course, date, time, minutes?, description,
 *                                     kind:"deadline"|"study"|"activity", status:"todo"|"in_progress"|"done", plan_id?}]
 *        // MỌI thứ trên lịch: deadline (hạn nộp), study (buổi học do kế hoạch AI tạo, sau khi được duyệt),
 *        // activity (người dùng tự tạo bằng nút "Create Activity").
 * POST   /api/events            {title, course, date, time, description, kind:"activity"} -> event
 * PATCH  /api/events/:id        {status} -> {ok:true}
 * DELETE /api/events/:id        -> {ok:true}
 *        // Người dùng tự xóa mục của mình: CHỈ kind "study" hoặc "activity".
 *        // Deadline đến từ môn học -> 400 "Deadlines can't be deleted". Không có id -> 404 "Event not found".
 *        // Mock lưu toàn bộ events ở localStorage (khóa "mock.events") để tải lại trang vẫn còn.
 *
 * ── Tạo kế hoạch có xác nhận: SOURCES -> AI -> BẢN NHÁP -> NGƯỜI DÙNG DUYỆT -> CẬP NHẬT LỊCH ──
 * POST   /api/plan/drafts       {source_ids:[], course, note, reschedule_event_ids?:[]}
 *        // Thời gian rảnh, độ dài buổi, giới hạn/ngày, độ tự tin từng môn: backend lấy từ /api/me/preferences.
 *        -> {id, summary, items:[{tmp_id, title, course, date, time, minutes, reason, source?, event_id?, from_date?}],
 *            unplaced?:[{title, course, reason}]}
 *        // unplaced = việc KHÔNG xếp được trước hạn (thiếu thời gian rảnh) – giao diện hiện cho người dùng, không bỏ im lặng.
 *        // Chỉ TẠO BẢN NHÁP, lưu tạm phía server. TUYỆT ĐỐI KHÔNG ghi vào /api/events ở bước này.
 *        // course = null -> lập kế hoạch cho mọi môn; có tên môn -> chỉ môn đó (nút "Plan this course" trong notebook).
 *        // note = ràng buộc người dùng gõ (vd "rảnh sau 18h, tối đa 2h/ngày").
 *        // KỲ KẾ HOẠCH CỐ ĐỊNH 7 NGÀY: mọi mục có date từ hôm nay tới hôm nay+6 (tính cả hai đầu); hôm nay chỉ
 *        //   dùng khung rảnh còn ở phía trước. horizon_days là tham số cũ và bị bỏ qua.
 *        // Approve cũng kiểm tra lại: mục ngoài kỳ 7 ngày -> 400 "Only the next 7 days can be planned".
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
 * ── Trang tổng quan notebook: chỉ dẫn, trí nhớ, tiến độ (:id = id môn trong /api/courses) ─────────
 * GET    /api/courses/:id/instructions -> {text}        PUT {text} -> {ok:true}   // ≤ 2000 ký tự
 *        // [BACKEND] Đưa vào system prompt mọi chat của notebook này; ưu tiên hơn chỉ dẫn chung (/api/me/preferences) khi mâu thuẫn.
 * GET    /api/courses/:id/notes -> {enabled, items:[{id, kind:"concept"|"preference"|"milestone"|"learning_style", text, created}]}
 * PUT    /api/courses/:id/notes {enabled} -> {ok:true}   // tắt = không ghi nhớ thêm (mục cũ vẫn giữ tới khi xóa)
 * DELETE /api/notes/:note_id -> {ok:true}
 *        // ĐÃ ĐỔI từ /api/courses/:id/memory và /api/memory/:id. "Notes" = nhận xét của trợ lý về người học trong notebook
 *        // (tool record_learning_note, chỉ khi enabled); người dùng chỉ XEM và XÓA (không sửa). Đưa vào system prompt mỗi chat.
 * GET    /api/courses/:id/roadmap -> {nodes:[{id, title, description, status:"not_started"|"in_progress"|"done", done_at, x, y}],
 *                                     edges:[{id, from, to}]}     // edge: from là điều kiện tiên quyết của to
 * PUT    /api/courses/:id/roadmap {nodes:[{id, title, description?, status?, x, y}], edges:[{from, to}]} -> roadmap đã lưu
 *        // Thay TOÀN BỘ roadmap; id trong body chỉ là tham chiếu tạm, server cấp UUID mới. ≤ 100 bước, ≤ 300 cạnh.
 * PATCH  /api/roadmap/nodes/:id {status} -> node        // done -> done_at = bây giờ; trạng thái khác -> done_at = null
 * GET    /api/courses/:id/progress -> {
 *     concepts:[{name, status:"not_started"|"learning"|"learned"}],
 *     milestones:[{title, date, done}],            // deadline của môn trên lịch
 *     next: {concept, why} | null                   // khái niệm yếu nhất nên ôn tiếp
 *   }
 *   // [BACKEND] status tính TẤT ĐỊNH từ kết quả Active recall + quest: đúng >= 2 lần -> learned, đã gặp -> learning.
 *
 * ── Studio › Active recall ───────────────────────────────────────────
 * POST   /api/recall {course, source_ids, form:"quiz"|"short"|"connect"|"mix", count:5|10|15} -> {id, items:[
 *     {type:"single",    q, options:[..], answer:index},
 *     {type:"multi",     q, options:[..], answer:[index...]},       // chọn mọi đáp án đúng
 *     {type:"truefalse", q, answer:true|false},
 *     {type:"short",     q, concept},                              // tự luận ngắn, AI chấm (POST /api/recall/grade)
 *     {type:"connect",   terms:[..], meanings:[..], answer:[meaningIndex...]}   // answer[i] = nghĩa đúng của terms[i]
 *   ]}   // form "quiz" = single + multi + truefalse; "mix" = cả ba loại. concept = tên khái niệm để cập nhật tiến độ.
 * POST   /api/recall/grade {recall_id, index, answer:"..."} -> {correct, feedback, model_answer}
 *        // [BACKEND] LLM chấm theo đáp án mẫu. Chỉ dùng cho luyện tập – KHÔNG BAO GIỜ dùng cho phần thưởng.
 * POST   /api/recall/:id/result {score, total, concepts:[{name, correct}]} -> {ok:true}
 * GET    /api/recall?course= -> [{id, created, form, count, score, total}]   // lịch sử, mới nhất trước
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
 *
 * ── Phần thưởng: NHIỆM VỤ ÔN TẬP HẰNG NGÀY (quest) ───────────────────
 * Luồng: mỗi ngày AI tạo 1 quest từ trí nhớ về tiến độ học (môn học hôm nay trước, không có thì khái niệm yếu nhất)
 *        -> người dùng làm (tùy chọn, hết hạn lúc 24:00 giờ địa phương) -> đạt >= PASS_PERCENT -> +1 HỘP
 *        -> mở hộp -> 1 vật phẩm cho avatar. Việc tự tạo / buổi học trên lịch KHÔNG còn cho thưởng.
 * [BACKEND] MỌI quy tắc chạy ở SERVER (tạo câu hỏi, chấm, trao hộp, rút vật phẩm). Trình duyệt chỉ hiển thị.
 *   Quest CHỈ gồm câu trắc nghiệm + nối ý (chấm tất định) – không có câu tự luận do AI chấm, để lỗi chấm của AI không ảnh hưởng phần thưởng.
 *   Con số ở REWARD_RULES trong mock: chuyển sang cấu hình server.
 *
 * GET    /api/rewards -> {boxes_unopened, inventory:[{id, category, name, rarity, acquired}], catalog_left}
 *   // id vd "head-beanie"; category "face"|"head"|"top"; rarity "common"|"rare"|"epic"; catalog_left = số món chưa có
 *
 * GET    /api/rewards/quest -> null | {
 *     id, date:"YYYY-MM-DD", expires:"YYYY-MM-DDT23:59",
 *     courses:["CSC10014"], why:"Based on today's CSC10014 session",
 *     status:"open"|"passed"|"failed",          // failed = hết lượt mà chưa đạt
 *     attempts_left, pass_percent, quiz_questions, connection_pairs, best_percent?
 *   }
 *   // null = không có dữ liệu học để tạo quest (người dùng mới) -> Home hiện lý do.
 *   // [BACKEND] Tạo lười ở lần GET đầu tiên trong ngày; chọn môn: môn có buổi học xong hôm nay, không có thì môn tự tin thấp nhất.
 *
 * POST   /api/rewards/quest/start -> {attempt_id,
 *     questions:[{q, options:[..]}],            // QUIZ_QUESTIONS câu trắc nghiệm, KHÔNG có đáp án
 *     connections:{terms:[..], meanings:[..]}}  // CONNECTION_PAIRS cặp, meanings đã xáo trộn
 *   // Một LƯỢT tính từ lúc bắt đầu (không xem trước câu hỏi rồi bỏ được). Lượt sau sinh câu hỏi MỚI.
 *   // Lỗi: 404 "No quest today" · 409 "You already passed today's quest" | "No attempts left today" | "This quest has expired"
 *
 * POST   /api/rewards/quest/submit {attempt_id, answers:[index...], pairs:[meaningIndex...]}
 *        // pairs[i] = chỉ số meaning người dùng nối với terms[i]
 *        -> {correct:[index...], correct_pairs:[meaningIndex...], score, total, percent, passed, boxes_granted, attempts_left, reason?}
 *   // Chấm: mỗi câu trắc nghiệm 1 điểm; phần nối ý tính CONNECTION_WEIGHT điểm, chia đều cho các cặp.
 *   // Lỗi: 404 "This attempt has expired" · 409 "This attempt was already submitted" · 400 "Answer every question before submitting"
 *
 * POST   /api/rewards/boxes/open -> {item:{id, category, name, rarity, acquired}, boxes_unopened}
 *   // [BACKEND] Rút ngẫu nhiên ở server: chọn độ hiếm theo RARITY_WEIGHTS rồi chọn 1 vật phẩm CHƯA CÓ thuộc độ hiếm đó
 *   //   (độ hiếm đó hết đồ thì rút ở độ hiếm còn đồ). Không bao giờ ra đồ trùng.
 *   // Lỗi: 409 "You have no boxes to open" · 409 "You already own every item"
 *
 * ── Avatar (giai đoạn 2) ───────────────────────────────────────────────
 * Avatar là chú mèo theo bản phác thảo nhân vật (docs/frontend/avatar-reference.html). HÌNH VẼ nằm ở frontend (js/avatar.js) và chọn theo
 * id vật phẩm; backend CHỈ lưu id đang mặc. Avatar hiện ở hàng người dùng (sidebar), Profile › Rewards và thẻ Community.
 * GET    /api/me/avatar         -> {face, head, top}   // id vật phẩm đang mặc; null = không mặc (face null = mặt mặc định)
 * PUT    /api/me/avatar         {face, head, top} -> {face, head, top}
 *   // [BACKEND] Mỗi id phải (1) thuộc kho đồ của người dùng và (2) đúng loại (face cho face, …); null luôn hợp lệ.
 *   //   Sai -> 400 "You don't own that item" / "That item doesn't go there". Không tin client (R7).
 *
 * ── Community: chia sẻ notebook (giai đoạn 3) ──────────────────────────
 * Notebook cộng đồng = BẢN SAO NGỮ CẢNH của một notebook: các tệp Sources + ghi chú (Notes) người đăng chọn,
 * kèm thẻ môn, loại và tags. KHÔNG BAO GIỜ gồm: lịch (events), bản nháp kế hoạch, chat, tùy chọn học, phản hồi 👍/👎.
 * Người khác lưu vào thư viện để hỏi đáp / làm quiz trên tài liệu đó mà không phải tự tải lên và giải thích lại môn học.
 * Ở sidebar: "My notebooks" (của mình) tách riêng với "Community notebooks" (đã lưu từ cộng đồng).
 *
 * GET    /api/community/notebooks?course=&category=&q=&sort=top|new
 *        -> [{id, title, course, category, tags:[..], description, author, author_avatar:{face, head, top},
 *             published:"YYYY-MM-DD", source_count, note_count,
 *             rating:{avg, count, score},       // score = điểm xếp hạng (trung bình Bayes, xem _bayesScore trong mock)
 *             my_rating,                         // 1..5 | null
 *             saved, mine}]                      // saved = đã ở thư viện của tôi; mine = tôi là người đăng
 *   // course: thẻ môn, so khớp KHÔNG phân biệt hoa thường, bỏ khoảng trắng thừa. category ∈ COMMUNITY_CATEGORIES.
 *   // q: tìm trong title / description / tags / course. sort=top: theo rating.score giảm dần; new: theo published.
 *   // [BACKEND] Xếp hạng tất định (R2, "ranking" của Track A): trung bình Bayes kéo các notebook ít đánh giá về
 *   //   mức trung bình chung, để 1 đánh giá 5★ không vượt 40 đánh giá 4.6★.
 * GET    /api/community/courses -> ["CSC10014", ...]   // thẻ môn đang có (ô lọc + gợi ý khi đăng)
 * GET    /api/community/notebooks/:id
 *        -> {...cùng trường như trên, sources:[{id, name, type, pages}], notes:[{id, text, citations}]}
 *   // sources[].id là id của BẢN SAO tệp – dùng được trong source_ids của /api/chat, /api/quiz, /api/flashcards.
 * POST   /api/community/notebooks
 *        {title, course, category, tags:[..], description, source_ids:[..], note_ids:[..], rights_confirmed:true}
 *        -> {id, ...cùng trường như GET danh sách}
 *   // [BACKEND] Chụp BẢN SAO tệp + ghi chú tại thời điểm đăng (sửa/xóa notebook gốc sau đó không ảnh hưởng bản đã đăng).
 *   //   Kiểm tra (R7): source_ids / note_ids thuộc người đăng; rights_confirmed === true; title 3–80 ký tự;
 *   //   description ≤ 500; tối đa 5 tags, mỗi tag ≤ 24 ký tự; có ít nhất 1 tệp hoặc 1 ghi chú; quét mã độc trong tệp;
 *   //   chỉ công khai display_name + avatar của người đăng, không gì khác.
 *   //   Lỗi: 400 + error (vd "Add a title of at least 3 characters", "Confirm you're allowed to share these files").
 * DELETE /api/community/notebooks/:id -> {ok:true}
 *   // Chỉ người đăng (403 nếu không). Gỡ cho MỌI người: các thư viện đã lưu cũng mất mục này.
 * PUT    /api/community/notebooks/:id/rating   {stars: 1..5} -> {rating:{avg, count, score}, my_rating}
 *   // Mỗi người 1 đánh giá (gửi lại = sửa). Không tự đánh giá notebook của mình (403 "You can't rate your own notebook").
 * POST   /api/community/notebooks/:id/save -> {ok:true}     // thêm vào "Community notebooks" ở sidebar
 * DELETE /api/community/notebooks/:id/save -> {ok:true}     // bỏ khỏi thư viện (không ảnh hưởng bản gốc)
 * GET    /api/community/library -> [{id, title, course}]     // các notebook cộng đồng tôi đã lưu (cho sidebar)
 * POST   /api/community/notebooks/:id/report   {reason} -> {ok:true}
 *   // Báo cáo nội dung (vi phạm bản quyền, sai môn, nội dung không phù hợp). Server lưu để kiểm duyệt (R7).
 * Dùng notebook cộng đồng: giao diện mở nó như một notebook (#/nb/c<id>) với giá trị course = "community:<id>":
 *   - POST /api/chat {course:"community:<id>", source_ids:[id bản sao…]} -> [BACKEND] nhận ra tiền tố "community:",
 *     chỉ truy xuất trong các tệp bản sao của notebook đó; chat lưu với folder = "community:<id>".
 *   - GET/POST /api/notes với course = "community:<id>" = ghi chú RIÊNG của tôi trên notebook đó (không sửa bản đăng).
 *   - Không có "Plan this course": notebook cộng đồng không tạo lịch.
 * --------------------------------------------------------------------- */

const API = {
  // dashboard
  dashboard:      ()                => request("GET",    "/api/dashboard"),
  setGoal:        (id, done)        => request("PATCH",  `/api/goals/${id}`, { done }),
  getLayout:      ()                => request("GET",    "/api/me/layout"),
  saveLayout:     (layout)          => request("PUT",    "/api/me/layout", layout),
  // hồ sơ & tùy chọn học
  me:             ()                => request("GET",    "/api/auth/me"),
  // hồ sơ (/api/me/preferences) vẫn là mock: ghi tên vừa đăng ký vào đó như mockSignup làm (lời chào ở Home)
  // server thật tự tạo hồ sơ mặc định khi đăng ký; mock thì ghi tên vào hồ sơ giả
  signup:         (body)            => request("POST",   "/api/auth/signup", body).then(r => (!isLive("/api/me/preferences") && _setPrefsName(body.display_name), r)),
  login:          (body)            => request("POST",   "/api/auth/login", body),
  logout:         ()                => request("POST",   "/api/auth/logout"),
  getPrefs:       ()                => request("GET",    "/api/me/preferences"),
  savePrefs:      (prefs)           => request("PUT",    "/api/me/preferences", prefs),
  exportData:     ()                => request("GET",    "/api/me/export"),
  // môn học & nguồn
  courses:        ()                => request("GET",    "/api/courses"),
  addCourse:      (name)            => request("POST",   "/api/courses", { name }),
  deleteCourse:   (id)              => request("DELETE", `/api/courses/${id}`),
  listSources:    ()                => request("GET",    "/api/sources"),
  uploadSource:   (file, course)    => request("POST",   "/api/sources", formData({ file, course })),
  moveSource:     (id, course)      => request("PATCH",  `/api/sources/${id}`, { course }),
  deleteSource:   (id)              => request("DELETE", `/api/sources/${id}`),
  // chat
  models:         ()                => request("GET",    "/api/models"),
  uploadAttachment: (file)          => request("POST",   "/api/attachments", formData({ file })),
  /** @param {{message:string, chat_id?:number|string, course?:string, source_ids?:number[], model?:string, mode?:"answer"|"tutor", attachment_ids?:string[]}} p
   *  @param {(packet:{type:string,data:Object}, replySoFar:string) => void} [onEvent] gọi với mỗi gói SSE khi chat đi server thật (để hiện chữ dần) */
  chat:           (p, onEvent)      => CONFIG.LIVE_CHAT ? liveChat(p, onEvent) : request("POST", "/api/chat", chatBody(p)),
  listChats:      ()                => request("GET",    "/api/chats"),
  getChat:        (id)              => request("GET",    `/api/chats/${id}`),
  moveChat:       (id, folder)      => request("PATCH",  `/api/chats/${id}`, { folder }),
  feedback:       (f)               => request("POST",   "/api/feedback", f),
  // Bookmarks (mục người dùng lưu). listNotes/addNote/deleteNote = bookmark kind "answer" ở dạng note cũ
  // {id, course, text, citations, chat_id, created} để giao diện "Save to notes" chạy tiếp cho tới khi đổi tên tab.
  bookmarks:      (course, kind)    => request("GET",    "/api/bookmarks" + (course === undefined ? "" : `?course=${encodeURIComponent(course || "")}`))
                                         .then(list => kind ? list.filter(b => b.kind === kind) : list),
  addBookmark:    (b)               => request("POST",   "/api/bookmarks", b),
  deleteBookmark: (id)              => request("DELETE", `/api/bookmarks/${id}`),
  listNotes:      (course)          => API.bookmarks(course || "", "answer").then(list => list.map(_bookmarkToNote)),
  addNote:        (note)            => API.addBookmark({ kind: "answer", course: note.course || "", ref_id: note.chat_id == null ? null : String(note.chat_id),
                                         snapshot: { text: note.text, citations: note.citations || [], chat_id: note.chat_id ?? null } }).then(_bookmarkToNote),
  deleteNote:     (id)              => API.deleteBookmark(id),
  // lịch
  listEvents:     ()                => request("GET",    "/api/events"),
  addEvent:       (ev)              => request("POST",   "/api/events", ev),
  setEventStatus: (id, status)      => request("PATCH",  `/api/events/${id}`, { status }),
  deleteEvent:    (id)              => request("DELETE", `/api/events/${id}`),
  // kế hoạch có xác nhận
  draftPlan:      (p)               => request("POST",   "/api/plan/drafts", p),
  approvePlan:    (draftId, items)  => request("POST",   `/api/plan/drafts/${draftId}/approve`, { items }),
  discardPlan:    (draftId)         => request("DELETE", `/api/plan/drafts/${draftId}`),
  // luyện tập
  quiz:           (source_ids, count = 5) => request("POST", "/api/quiz", { source_ids, count }),
  flashcards:     (source_ids, count = 6) => request("POST", "/api/flashcards", { source_ids, count }),
  getInstructions: (id)            => request("GET",    `/api/courses/${id}/instructions`),
  saveInstructions: (id, text)     => request("PUT",    `/api/courses/${id}/instructions`, { text }),
  // Notes của notebook = course_notes (trợ lý tự ghi; người dùng chỉ xem/xóa). Tên hàm cũ memory* vẫn giữ để giao diện chạy.
  courseNotes:    (id)              => request("GET",    `/api/courses/${id}/notes`),
  setCourseNotesEnabled: (id, enabled) => request("PUT", `/api/courses/${id}/notes`, { enabled }),
  deleteCourseNote: (noteId)        => request("DELETE", `/api/notes/${noteId}`),
  memory:         (id)              => API.courseNotes(id),
  setMemory:      (id, enabled)     => API.setCourseNotesEnabled(id, enabled),
  deleteMemory:   (itemId)          => API.deleteCourseNote(itemId),
  // Roadmap của notebook
  roadmap:        (id)              => request("GET",    `/api/courses/${id}/roadmap`),
  saveRoadmap:    (id, rm)          => request("PUT",    `/api/courses/${id}/roadmap`, rm),
  setRoadmapStatus: (nodeId, status) => request("PATCH", `/api/roadmap/nodes/${nodeId}`, { status }),
  // Xem trước nguồn: chữ từng trang; sourceFileUrl = tệp gốc (mở trong tab/iframe, cookie gửi kèm)
  sourceContent:  (id)              => request("GET",    `/api/sources/${id}/content`),
  sourceFileUrl:  (id)              => `${CONFIG.BASE_URL}/api/sources/${encodeURIComponent(id)}/content?format=file`,
  progress:       (id)              => request("GET",    `/api/courses/${id}/progress`),
  recall:         (body)            => request("POST",   "/api/recall", body),
  gradeShort:     (recall_id, index, answer) => request("POST", "/api/recall/grade", { recall_id, index, answer }),
  recallResult:   (id, body)        => request("POST",   `/api/recall/${id}/result`, body),
  recallHistory:  (course)          => request("GET",    `/api/recall?course=${encodeURIComponent(course)}`),
  recommendations: (course)         => request("GET",    "/api/recommendations" + (course ? `?course=${encodeURIComponent(course)}` : "")),
  recFeedback:    (id, useful)      => request("POST",   `/api/recommendations/${id}/feedback`, { useful }),
  // phần thưởng (gamification)
  rewards:          ()              => request("GET",    "/api/rewards"),
  quest:            ()              => request("GET",    "/api/rewards/quest"),
  startQuest:       ()              => request("POST",   "/api/rewards/quest/start"),
  submitQuest:      (attempt_id, answers, pairs) => request("POST", "/api/rewards/quest/submit", { attempt_id, answers, pairs }),
  openBox:          ()              => request("POST",   "/api/rewards/boxes/open"),
  // quản trị (chỉ admin – xem /api/auth/me -> user.is_admin)
  adminSettings:  ()                => request("GET",    "/api/admin/settings"),
  saveAdminSettings: (patch)        => request("PUT",    "/api/admin/settings", patch),
  setAdminSecret: (name, value)     => request("PUT",    `/api/admin/secrets/${encodeURIComponent(name)}`, { value }),
  // avatar
  getAvatar:        ()              => request("GET",    "/api/me/avatar"),
  saveAvatar:       (a)             => request("PUT",    "/api/me/avatar", a),
  // community
  /** @param {{course?:string, category?:string, q?:string, sort?:"top"|"new"}} f */
  communityList:    (f = {})        => request("GET",    "/api/community/notebooks?" + new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()),
  communityCourses: ()              => request("GET",    "/api/community/courses"),
  communityGet:     (id)            => request("GET",    `/api/community/notebooks/${id}`),
  publishNotebook:  (p)             => request("POST",   "/api/community/notebooks", p),
  unpublishNotebook: (id)           => request("DELETE", `/api/community/notebooks/${id}`),
  rateNotebook:     (id, stars)     => request("PUT",    `/api/community/notebooks/${id}/rating`, { stars }),
  saveCommunity:    (id)            => request("POST",   `/api/community/notebooks/${id}/save`),
  unsaveCommunity:  (id)            => request("DELETE", `/api/community/notebooks/${id}/save`),
  communityLibrary: ()              => request("GET",    "/api/community/library"),
  reportNotebook:   (id, reason)    => request("POST",   `/api/community/notebooks/${id}/report`, { reason }),
};

const _bookmarkToNote = (b) => ({ id: b.id, course: b.course || "", text: b.snapshot?.text || "", citations: b.snapshot?.citations || [],
                                   chat_id: b.snapshot?.chat_id ?? null, created: b.created });
function formData(fields) { const f = new FormData(); for (const k in fields) f.append(k, fields[k]); return f; }
const chatBody = (p) => ({ message: p.message, chat_id: p.chat_id ?? null, course: p.course ?? null,
                           source_ids: p.source_ids || [], model: p.model || "auto", mode: p.mode || "answer",
                           attachment_ids: p.attachment_ids || [] });

/* ---------------------------------------------------------------------
 * CHAT THẬT qua server agent (Module 4 + 5) – POST /api/v1/sessions/:id/chat, trả về stream SSE
 *   gói: data: {"type": status|tool_start|tool_end|ui_widget|client_command|text_delta|done, "data": {...}}
 * Hàm này ghép các gói lại thành ĐÚNG dạng kết quả của POST /api/chat ở trên, nên giao diện không phải đổi:
 *   reply   = nối mọi text_delta
 *   route   = "retrieval" nếu đã gọi search_study_materials, "quiz" nếu tạo quiz/flashcard, còn lại "chat"
 *   citations = từ tool_end của search_study_materials (file, page, excerpt -> source, page, snippet)
 *   widgets = [{kind:"flashcards", topic, cards:[{front,back}]} | {kind:"quiz", topic, set:{id, items}}]  (mới)
 *   model   = gói "route" {route, model, provider, fallback_used}: model đã trả lời (hiện "answered by …")
 * p.model ("auto" | id vai trò trong /api/models) được gửi lên để chọn model.
 * Server agent CHƯA hỗ trợ: mode (Tutor), source_ids, attachment_ids, warning, plan_draft, redirect.
 * --------------------------------------------------------------------- */
async function liveChat(p, onEvent = () => {}) {
  const chatId = p.chat_id ?? (crypto.randomUUID ? crypto.randomUUID() : "c" + Date.now());
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.TIMEOUT_MS);   // chỉ chờ phản hồi đầu tiên; stream sau đó do server giới hạn
  let res;
  try {
    res = await fetch(`${CONFIG.BASE_URL}/api/v1/sessions/${encodeURIComponent(chatId)}/chat`, {
      method: "POST", signal: ctrl.signal, credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: p.message, course_tag: p.course ?? null, model: p.model || "auto" }),
    });
  } catch (e) {
    if (e.name === "AbortError") throw new Error("The server took too long to respond");
    throw new Error(UNREACHABLE);   // không còn chat giả: dữ liệu thật hoặc báo lỗi
  } finally { clearTimeout(timer); }
  if (!res.ok) {
    const msg = await res.json().then(j => j.error || j.message).catch(() => null);
    throw new Error(msg || `Server error ${res.status}`);
  }

  let reply = "", error = null, quota = null, routeInfo = null;
  const tools = new Set(), citations = [], widgets = [];
  const handle = (pkt) => {
    const d = pkt.data || {};
    if (pkt.type === "text_delta") reply += d.delta || "";
    else if (pkt.type === "status" && d.state === "error") error = d.message || "Something went wrong";
    else if (pkt.type === "tool_start") tools.add(d.tool_name);
    else if (pkt.type === "tool_end" && d.tool_name === "search_study_materials" && d.status === "success")
      for (const c of d.result?.chunks || []) citations.push({ source: c.file, page: c.page, snippet: c.excerpt, source_id: c.source_id || undefined });
    else if (pkt.type === "ui_widget") { const w = toWidget(d, p.course); if (w) widgets.push(w); else console.info("[api] widget has no UI yet:", d.widget_type); }
    else if (pkt.type === "done") quota = d.quota || null;
    else if (pkt.type === "route") routeInfo = d;   // gửi lại nếu model dự phòng tiếp quản
    // client_command (start_pomodoro / stop_pomodoro / refresh_dot_map) không phải dữ liệu: giao diện xử lý ngay qua onEvent
    onEvent(pkt, reply);
  };

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let k;
    while ((k = buf.indexOf("\n\n")) >= 0) {
      const line = buf.slice(0, k).split("\n").find(l => l.startsWith("data:"));
      buf = buf.slice(k + 2);
      if (!line) continue;
      try { handle(JSON.parse(line.slice(5))); } catch (e) { console.warn("[api] bad SSE packet", e); }
    }
  }
  if (error && !reply) throw new Error(error);

  const route = tools.has("search_study_materials") ? "retrieval"
              : tools.has("generate_practice_quiz") || tools.has("create_flashcards") ? "quiz" : "chat";
  // quota = {token_limit, tokens_used, remaining_tokens} sau lượt này (gói "done")
  const out = { chat_id: chatId, reply: reply || (widgets.length ? "Here it is:" : "(No answer)"), route, citations, widgets, quota,
                model: routeInfo?.model, fallback_used: !!routeInfo?.fallback_used };
  // Danh sách chat / lịch sử vẫn là mock: ghi chat thật vào đó để sidebar và "mở lại chat" vẫn chạy trong phiên này.
  if (CONFIG.USE_MOCK) {
    if (!p.chat_id) _db.chats.unshift({ id: chatId, title: p.message.slice(0, 60), folder: p.course || null, updated: _d(0) });
    (_db.chatMsgs[chatId] ||= []).push({ role: "user", text: p.message }, { role: "assistant", text: out.reply, route, citations, widgets });
  }
  return out;
}

/* ui_widget của backend -> dữ liệu cho giao diện (notebook.js › openWidget). Trả null = loại chưa biết.
 *   flashcards {topic, cards:[{front,back}]}         quiz {topic, set:{id, items}}  (bộ Active recall)
 *   roadmap    {topic, steps:[{title, after:[title]}]} (đã xếp theo priority_rank)
 *   map        {topic, nodes:[{id, label}], edges:[{from, to}]}   (dot-map kiến thức, Obsidian JSON Canvas)
 *   game       {topic, game_type, seconds}           backend CHƯA trả nội dung game -> giao diện mở Active recall */
function toWidget(d, course) {
  if (d.widget_type === "study_roadmap") {
    const nodes = Array.isArray(d.nodes) ? d.nodes : [];
    const title = Object.fromEntries(nodes.map(n => [n.id, n.title || n.id]));
    return { kind: "roadmap", topic: d.topic || "Study roadmap",
             steps: nodes.map(n => ({ title: n.title || n.id, after: (n.prerequisite_ids || []).map(id => title[id] || id) })) };
  }
  if (d.widget_type === "dot_map_canvas") {
    // node JSON Canvas có thể dùng text | label | title; cạnh dùng fromNode/toNode (hoặc from/to)
    const nodes = (d.nodes || []).map(n => ({ id: String(n.id), label: String(n.text || n.label || n.title || n.id) }));
    const ids = new Set(nodes.map(n => n.id));
    const edges = (d.edges || []).map(e => ({ from: String(e.fromNode ?? e.from), to: String(e.toNode ?? e.to) }))
                                 .filter(e => ids.has(e.from) && ids.has(e.to));
    return { kind: "map", topic: d.course_tag || course || "Knowledge map", nodes, edges };
  }
  if (d.widget_type === "minigame_card") {
    const s = d.state || {};
    return { kind: "game", topic: s.topic || "Mini game", game_type: d.game_type || s.game_type || "speed_match", seconds: Number(s.time_limit_seconds) || 60 };
  }
  if (d.widget_type === "flashcard_deck" && Array.isArray(d.cards) && d.cards.length)
    return { kind: "flashcards", topic: d.topic || "Flashcards", cards: d.cards.map(c => ({ front: c.front, back: c.back })) };
  if (d.widget_type === "practice_quiz" && Array.isArray(d.questions) && d.questions.length) {
    const items = d.questions.map(q => ({ type: "single", q: q.question, options: q.options || [], answer: Number(q.answer_index ?? 0) }));
    // Nút "Finish" của bộ câu hỏi gọi POST /api/recall/:id/result: mock cần biết bộ này để lưu điểm vào Progress.
    // shortcut: id lấy từ mock; khi có backend recall thật, server phải trả recall id cùng widget.
    const id = CONFIG.USE_MOCK ? _db.nextId++ : d.quiz_id;
    if (CONFIG.USE_MOCK) _db.recallSets[id] = { course: course || null, items };
    return { kind: "quiz", topic: d.topic || "Practice quiz", set: { id, items } };
  }
  return null;
}

const UNREACHABLE = "Server unreachable – start the backend (cd src/module && npm start) and try again";
/* Gọi HTTP thật. Lỗi mạng / timeout / mã != 2xx đều được ném ra để giao diện hiện thông báo (R7). */
async function request(method, path, body) {
  const live = isLive(path);   // nhóm đã có ở server thật (LIVE_ROUTES) đi server dù USE_MOCK = true
  if (CONFIG.USE_MOCK && !live) return mockRequest(method, path, body);
  const isForm = body instanceof FormData;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.TIMEOUT_MS);
  try {
    const res = await fetch(CONFIG.BASE_URL + path, {
      method, signal: ctrl.signal,
      headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
      credentials: "include",   // gửi cookie phiên đăng nhập (HTTP-only) – backend bật CORS kèm Access-Control-Allow-Credentials
    });
    if (!res.ok) {
      const msg = await res.json().then(j => j.error).catch(() => null);
      throw new Error(msg || `Server error ${res.status}`);
    }
    return res.status === 204 ? { ok: true } : res.json();
  } catch (e) {
    if (e.name === "AbortError") throw new Error("The server took too long to respond");
    // server chưa bật (fetch lỗi mạng = TypeError): báo lỗi thật, KHÔNG dùng dữ liệu giả
    if (e instanceof TypeError) throw new Error(UNREACHABLE);
    throw e;
  } finally { clearTimeout(timer); }
}


/* =====================================================================
 * MOCK BACKEND = BACKEND GIẢ  (xóa toàn bộ phần này khi backend thật đã chạy ổn)
 * Dữ liệu chỉ nằm trong bộ nhớ, tải lại trang là mất – trừ layout, preferences và lịch (events) lưu ở localStorage.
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
  // phần thưởng: grants = các lần nhận hộp {date, boxes} (để tính hạn mức ngày/tuần);
  // tries = theo event_id {used, last, claimed, seen}; quizzes = quiz đang mở kèm ĐÁP ÁN (chỉ server được biết)
  // progress = điểm đang góp cho hộp tiếp theo
  rewards: { boxes: 0, inventory: [], quest: null },
  instructions: {}, memory: {}, roadmaps: {},          // theo id môn: chỉ dẫn riêng của notebook, trí nhớ của trợ lý
  recallSets: {}, recallLog: {}, mastery: {},   // bộ Active recall đang mở; lịch sử theo môn; số lần đúng theo khái niệm   // quest = quest hôm nay (_todayQuest)
  avatar: { face: null, head: null, top: null },
  // community: xem _COMMUNITY_SEED ở cuối tệp. reports = báo cáo nội dung chờ kiểm duyệt.
  community: [], library: new Set(), reports: [],
  nextId: 1000,
};
const _sleep = (ms) => new Promise(r => setTimeout(r, ms));
const LAYOUT_KEY = "sc.dashboardLayout";

/* Lịch (events) lưu localStorage để xóa / duyệt kế hoạch còn sau khi tải lại trang.
   Khóa "mock." (không phải "sc.") vì đây là dữ liệu "server": nút "Clear settings on this device" không được xóa nó.
   shortcut: ngày của dữ liệu mẫu cố định từ lần chạy đầu; xóa khóa "mock.events" để có lại dữ liệu mẫu mới. */
const EVENTS_KEY = "mock.events";
try { const saved = JSON.parse(localStorage.getItem(EVENTS_KEY)); if (Array.isArray(saved)) _db.events = saved; } catch {}
_db.nextId = Math.max(_db.nextId, ..._db.events.map(e => e.id + 1));   // id mới không trùng event đã lưu
const _saveEvents = () => { try { localStorage.setItem(EVENTS_KEY, JSON.stringify(_db.events)); } catch {} };

/* Kỳ kế hoạch cố định: hôm nay … hôm nay+6 */
const PLAN_DAYS = 7;
const _inPlanWindow = (date) => date >= _d(0) && date <= _d(PLAN_DAYS - 1);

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
  instructions: "",
};
function _loadPrefs() {
  let saved = null; try { saved = JSON.parse(localStorage.getItem(PREFS_KEY)); } catch {}
  return { profile: { ...DEFAULT_PREFS.profile, ...saved?.profile },
           study: { ...DEFAULT_PREFS.study, ...saved?.study, horizon_days: PLAN_DAYS },   // giá trị 14 lưu từ trước được đọc thành 7
           confidence: { ...DEFAULT_PREFS.confidence, ...saved?.confidence },
           instructions: typeof saved?.instructions === "string" ? saved.instructions : "" };
}
// hồ sơ mặc định mang tên vừa đăng ký (như backend thật làm khi tạo tài khoản)
function _setPrefsName(name) {
  const prefs = _loadPrefs(); prefs.profile.display_name = String(name || "").trim();
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {}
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
  if (p.instructions != null && (typeof p.instructions !== "string" || p.instructions.length > 2000)) bad("Instructions must be 2000 characters or fewer");
  return p;
}


/* ---------- Tài khoản giả ----------
   KHÔNG BAO GIỜ lưu mật khẩu: chỉ lưu muối + băm PBKDF2-SHA256 (Web Crypto) trong "mock.users" để đăng nhập lại được sau khi tải trang.
   Phiên = "mock.session" chỉ chứa thông tin công khai {id, display_name, email}.
   [BACKEND] Bản thật: bcrypt/argon2 ở server, phiên bằng cookie HTTP-only – trình duyệt không giữ gì liên quan mật khẩu. */
const SESSION_KEY = "mock.session", USERS_KEY = "mock.users";
const _session = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; } };
const _usersLoad = () => { try { return JSON.parse(localStorage.getItem(USERS_KEY)) || {}; } catch { return {}; } };
const _usersSave = (u) => { try { localStorage.setItem(USERS_KEY, JSON.stringify(u)); } catch {} };
const _hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
async function _hashPw(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/../g).map(h => parseInt(h, 16)));
  return _hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256));
}
function _checkCreds(email, password) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim())) throw new Error("Enter a valid email");
  if (String(password || "").length < 8) throw new Error("Password must be at least 8 characters");
}
function _startSession(user) { try { localStorage.setItem(SESSION_KEY, JSON.stringify({ user })); } catch {} return { user }; }
async function mockSignup({ display_name, email, password } = {}) {
  const name = String(display_name || "").trim();
  if (!name || name.length > 40) throw new Error("Enter your name");
  _checkCreds(email, password);
  const key = email.trim().toLowerCase(), users = _usersLoad();
  if (users[key]) throw new Error("An account with this email already exists");
  const user = { id: Date.now(), display_name: name, email: key };
  const salt = _hex(crypto.getRandomValues(new Uint8Array(16)));
  users[key] = { user, salt, hash: await _hashPw(password, salt) };
  _usersSave(users);
  _setPrefsName(name);
  return _startSession(user);
}
async function mockLogin({ email, password } = {}) {
  _checkCreds(email, password);
  const acc = _usersLoad()[email.trim().toLowerCase()];
  if (!acc || acc.hash !== await _hashPw(password, acc.salt)) throw new Error("Wrong email or password");
  return _startSession(acc.user);
}

/* Bảng định tuyến giả – mỗi dòng tương ứng 1 endpoint trong HỢP ĐỒNG ở trên. */
const _routes = [
  ["GET",    /^\/api\/dashboard$/, () => {
    const ev = _db.events;
    return {
      user: _loadPrefs().profile.display_name || "there", streak: { current: 5 },
      // 28 ngày gần nhất; mức giả lặp theo mẫu cố định để ảnh chụp màn hình ổn định
      engagement: { columns: Array.from({ length: 28 }, (_, i) => _d(i - 27).slice(8).replace(/^0/, "")), rows: [
        ["CSC10014",      [0,1,2,0,1,3,1]], ["Discrete Math", [1,1,3,0,1,3,2]],
        ["Physics",       [0,0,2,1,2,3,1]], ["English",       [1,0,3,2,2,2,1]],
      ].map(([label, p], r) => ({ label, levels: Array.from({ length: 28 }, (_, i) => p[(i + r * 2 + Math.floor(i / 7)) % 7]) })) },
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
  ["GET",    /^\/api\/auth\/me$/, () => { const s = _session(); if (!s?.user) throw new Error("Not signed in"); return s; }],
  ["POST",   /^\/api\/auth\/signup$/, (b) => mockSignup(b)],
  ["POST",   /^\/api\/auth\/login$/, (b) => mockLogin(b)],
  ["POST",   /^\/api\/auth\/logout$/, () => { try { localStorage.removeItem(SESSION_KEY); } catch {} return { ok: true }; }],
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
  ["POST",   /^\/api\/sources$/, async (b) => {
    const f = b.get("file"), course = b.get("course");
    const s = { id: _db.nextId++, name: f.name, type: f.name.split(".").pop(), pages: 10, course };
    _db.sources.push(s);
    // mock đọc được nội dung tệp chữ (.txt/.md); tệp khác chỉ xét theo tên. [BACKEND] bản thật đọc cả PDF/slide.
    const text = /\.(txt|md)$/i.test(f.name) ? (await f.text()).slice(0, 5000) : "";
    const guess = _detectCourse(f.name.replace(/[_\-.]/g, " ") + " " + text);
    return guess && guess !== course && _db.courses.some(c => c.name === guess) ? { ...s, suggested_course: guess } : s;
  }],
  ["PATCH",  /^\/api\/sources\/(\d+)$/, (b, id) => { const s = _db.sources.find(s => s.id == id); if (s) s.course = b.course; return { ok: true }; }],
  ["DELETE", /^\/api\/sources\/(\d+)$/, (b, id) => { _db.sources = _db.sources.filter(s => s.id != id); return { ok: true }; }],

  ["GET",    /^\/api\/models$/, () => [
    { id: "auto",     label: "Auto",     description: "Router picks the best model for each request", default: true },
    { id: "fast",     label: "Fast",     description: "Quick answers, lower cost" },
    { id: "balanced", label: "Balanced", description: "Good for most study questions" },
    { id: "deep",     label: "Deep",     description: "Slower, better at multi-step reasoning" }]],
  ["POST",   /^\/api\/attachments$/, (b) => { const f = b.get("file"); return { id: "att_" + _db.nextId++, name: f.name, size: f.size, kind: f.type.startsWith("image/") ? "image" : "file" }; }],
  ["POST",   /^\/api\/chat$/, (b) => mockChat(b)],
  ["GET",    /^\/api\/chats$/, () => _db.chats],
  // id dạng số = chat mock; dạng UUID = chat thật từ server agent (liveChat)
  ["GET",    /^\/api\/chats\/([\w-]+)$/, (b, id) => ({ id: /^\d+$/.test(id) ? +id : id, title: _db.chats.find(c => c.id == id)?.title, messages: _db.chatMsgs[id] || [] })],
  ["POST",   /^\/api\/feedback$/, (b) => { _db.feedback.push({ ...b, at: Date.now() }); return { ok: true }; }],
  ["PATCH",  /^\/api\/chats\/([\w-]+)$/, (b, id) => { const c = _db.chats.find(c => c.id == id); if (c) c.folder = b.folder; return { ok: true }; }],

  // Bookmarks giả (chỉ khi LIVE_BOOKMARKS = false). Ghi chú cũ trong _db.notes hiện như bookmark kind "answer".
  ["GET",    /^\/api\/bookmarks(?:\?course=(.*))?$/, (b, course) => _db.notes
      .filter(n => course === undefined || (n.course || "") === decodeURIComponent(course)).slice().reverse()
      .map(n => ({ id: n.id, kind: n.kind || "answer", ref_id: n.ref_id ?? null, course: n.course || "", created: n.created,
                   snapshot: n.snapshot || { text: n.text, citations: n.citations || [], chat_id: n.chat_id ?? null } }))],
  ["POST",   /^\/api\/bookmarks$/, (b) => { const n = { id: _db.nextId++, created: _d(0), kind: b.kind, ref_id: b.ref_id ?? null, course: b.course || "", snapshot: b.snapshot,
                                                  text: b.snapshot?.text, citations: b.snapshot?.citations || [], chat_id: b.snapshot?.chat_id ?? null };
                                       _db.notes.push(n); return { id: n.id, kind: n.kind, ref_id: n.ref_id, course: n.course, created: n.created, snapshot: n.snapshot }; }],
  ["DELETE", /^\/api\/bookmarks\/(\d+)$/, (b, id) => { _db.notes = _db.notes.filter(n => n.id != id); return { ok: true }; }],

  ["GET",    /^\/api\/events$/, () => _db.events],
  ["POST",   /^\/api\/events$/, (b) => { const e = { id: _db.nextId++, status: "todo", kind: "activity", ...b }; _db.events.push(e); return e; }],
  ["PATCH",  /^\/api\/events\/(\d+)$/, (b, id) => { _db.events.find(e => e.id == id).status = b.status; return { ok: true }; }],
  ["DELETE", /^\/api\/events\/(\d+)$/, (b, id) => {
    const e = _db.events.find(e => e.id == id);
    if (!e) throw new Error("Event not found");
    if (e.kind === "deadline") throw new Error("Deadlines can't be deleted");
    _db.events = _db.events.filter(x => x !== e); return { ok: true };
  }],

  ["POST",   /^\/api\/plan\/drafts$/, (b) => mockDraft(b)],
  ["POST",   /^\/api\/plan\/drafts\/(\d+)\/approve$/, (b, id) => {
    if (!_db.drafts[id]) throw new Error("This draft has expired, please generate a new one");
    if (b.items.some(it => !_inPlanWindow(it.date))) throw new Error("Only the next 7 days can be planned");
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
  ["GET",    /^\/api\/courses\/(\d+)\/instructions$/, (b, id) => ({ text: _db.instructions[id] || "" })],
  ["PUT",    /^\/api\/courses\/(\d+)\/instructions$/, (b, id) => { const t = String(b?.text ?? ""); if (t.length > 2000) throw new Error("Instructions must be 2000 characters or fewer"); _db.instructions[id] = t; return { ok: true }; }],
  ["GET",    /^\/api\/courses\/(\d+)\/notes$/, (b, id) => _memoryOf(id)],
  ["PUT",    /^\/api\/courses\/(\d+)\/notes$/, (b, id) => { _memoryOf(id).enabled = !!b?.enabled; return { ok: true }; }],
  ["DELETE", /^\/api\/notes\/(\d+)$/, (b, itemId) => { Object.values(_db.memory).forEach(m => (m.items = m.items.filter(x => x.id != itemId))); return { ok: true }; }],
  ["GET",    /^\/api\/courses\/(\d+)\/roadmap$/, (b, id) => _db.roadmaps[id] || { nodes: [], edges: [] }],
  ["PUT",    /^\/api\/courses\/(\d+)\/roadmap$/, (b, id) => { const ids = {}; const nodes = (b.nodes || []).map(n => (ids[n.id] = { ...n, id: String(_db.nextId++), done_at: n.status === "done" ? new Date().toISOString() : null }));
                                                    _db.roadmaps[id] = { nodes, edges: (b.edges || []).filter(e => ids[e.from] && ids[e.to]).map(e => ({ id: String(_db.nextId++), from: ids[e.from].id, to: ids[e.to].id })) };
                                                    return _db.roadmaps[id]; }],
  ["PATCH",  /^\/api\/roadmap\/nodes\/(\d+)$/, (b, nodeId) => { const n = Object.values(_db.roadmaps).flatMap(r => r.nodes).find(x => x.id == nodeId);
                                                   if (!n) throw new Error("Roadmap step not found"); n.status = b.status; n.done_at = b.status === "done" ? new Date().toISOString() : null; return n; }],
  ["GET",    /^\/api\/sources\/(\d+)\/content$/, (b, id) => { const s = _db.sources.find(x => x.id == id); if (!s) throw new Error("Source not found");
                                                   return { id: s.id, name: s.name, type: s.type, pages: [{ page: 1, text: "(Mock source – start the backend to preview real file content.)" }] }; }],
  // Tiến độ vẫn là mock. Notebook thật (id UUID) chưa có dữ liệu tiến độ -> trả rỗng thay vì lỗi.
  ["GET",    /^\/api\/courses\/([\w-]+)\/progress$/, (b, id) => (_courseName(id) ? mockProgress(id) : { concepts: [], milestones: [], next: null })],
  ["POST",   /^\/api\/recall$/, (b) => mockRecall(b)],
  ["POST",   /^\/api\/recall\/grade$/, (b) => mockGradeShort(b)],
  ["POST",   /^\/api\/recall\/(\d+)\/result$/, (b, id) => mockRecallResult(id, b)],
  ["GET",    /^\/api\/recall\?course=(.*)$/, (b, c) => _db.recallLog[decodeURIComponent(c)] || []],
  ["POST",   /^\/api\/flashcards$/, () => [
    { front: "Decomposition", back: "Breaking a complex problem into smaller, manageable parts." },
    { front: "Abstraction", back: "Hiding irrelevant detail to focus on what matters." },
    { front: "Routing", back: "Choosing which module handles a given request." },
    { front: "Fallback", back: "Safe behaviour when a component fails." }]],
  ["GET",    /^\/api\/recommendations(?:\?course=(.*))?$/, (b, course) => mockRecs(course && decodeURIComponent(course))],
  ["POST",   /^\/api\/recommendations\/(\d+)\/feedback$/, (b, id) => { if (!b.useful) _db.dismissedRecs.add(+id); _db.feedback.push({ rec: +id, useful: b.useful, at: Date.now() }); return { ok: true }; }],

  ["GET",    /^\/api\/rewards$/, () => _rewardSummary()],
  ["GET",    /^\/api\/rewards\/quest$/, () => _questView(_todayQuest())],
  ["POST",   /^\/api\/rewards\/quest\/start$/, () => mockQuestStart()],
  ["POST",   /^\/api\/rewards\/quest\/submit$/, (b) => mockQuestSubmit(b)],
  ["POST",   /^\/api\/rewards\/boxes\/open$/, () => mockOpenBox()],

  ["GET",    /^\/api\/me\/avatar$/, () => _db.avatar],
  ["PUT",    /^\/api\/me\/avatar$/, (b) => mockSaveAvatar(b)],

  ["GET",    /^\/api\/community\/notebooks(?:\?(.*))?$/, (b, qs) => mockCommunityList(new URLSearchParams(qs || ""))],
  // gộp thẻ môn chỉ khác hoa/thường ("Discrete Math" = "discrete math"), giữ cách viết gặp đầu tiên
  ["GET",    /^\/api\/community\/courses$/, () => { const m = new Map(); _db.community.forEach(c => m.has(_normCourse(c.course)) || m.set(_normCourse(c.course), c.course)); return [...m.values()].sort(); }],
  ["GET",    /^\/api\/community\/notebooks\/(\d+)$/, (b, id) => { const c = _communityFind(id); return { ..._communityCard(c), sources: c.sources, notes: c.notes }; }],
  ["POST",   /^\/api\/community\/notebooks$/, (b) => mockPublish(b)],
  ["DELETE", /^\/api\/community\/notebooks\/(\d+)$/, (b, id) => {
    const c = _communityFind(id);
    if (!c.mine) throw new Error("Only the author can remove this notebook");
    _db.community = _db.community.filter(x => x !== c); _db.library.delete(c.id); return { ok: true };
  }],
  ["PUT",    /^\/api\/community\/notebooks\/(\d+)\/rating$/, (b, id) => mockRate(id, b)],
  ["POST",   /^\/api\/community\/notebooks\/(\d+)\/save$/, (b, id) => { _db.library.add(_communityFind(id).id); return { ok: true }; }],
  ["DELETE", /^\/api\/community\/notebooks\/(\d+)\/save$/, (b, id) => { _db.library.delete(+id); return { ok: true }; }],
  ["GET",    /^\/api\/community\/library$/, () => _db.community.filter(c => _db.library.has(c.id)).map(c => ({ id: c.id, title: c.title, course: c.course }))],
  ["POST",   /^\/api\/community\/notebooks\/(\d+)\/report$/, (b, id) => {
    _communityFind(id);
    if (!String(b?.reason || "").trim()) throw new Error("Tell us what is wrong with this notebook");
    _db.reports.push({ notebook: +id, reason: String(b.reason).slice(0, 300), at: Date.now() }); return { ok: true };
  }],
];

async function mockRequest(method, path, body) {
  await _sleep(250);
  for (const [m, re, fn] of _routes) {
    const match = m === method && path.match(re);
    if (!match) continue;
    const out = structuredCloneSafe(await fn(body, ...match.slice(1)));
    if (method !== "GET") _saveEvents();   // mọi thao tác ghi đều có thể đổi lịch (status, approve, xóa, phần thưởng)
    return out;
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
const _nowHHMM = () => { const t = new Date(); return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`; };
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
      const taken = u[blk] || 0, start = _addMin(PREF_BLOCKS[blk], taken);
      if (taken + minutes > BLOCK_MINUTES) continue;
      if (date === _d(0) && start <= _nowHHMM()) continue;   // hôm nay: chỉ khung còn ở phía trước
      u[blk] = taken + minutes + (minutes <= 25 ? 5 : 10); u.total += minutes;
      return start;
    }
    return null;
  };
}

function mockDraft({ source_ids = [], course = null, note = "", reschedule_event_ids = [] }) {   // horizon_days cũ: bỏ qua, luôn PLAN_DAYS
  const prefs = _loadPrefs(), sess = prefs.study.session_minutes;
  const conf = (c) => prefs.confidence[c] ?? 3;
  const freeSlot = _makeSlotFinder(prefs);
  const items = [], unplaced = [];
  const push = (it) => items.push({ tmp_id: "t" + _db.nextId++, minutes: sess, ...it });
  const blocksText = "your free time in Profile";

  if (reschedule_event_ids.length) {
    // Dời buổi bị lỡ sang khung rảnh gần nhất (từ khung còn lại của hôm nay)
    _db.events.filter(e => reschedule_event_ids.includes(e.id)).forEach(e => {
      for (let day = 0; day < PLAN_DAYS; day++) {
        const date = _d(day), time = freeSlot(date, e.minutes || sess);
        if (time) return push({ event_id: e.id, from_date: e.date, title: e.title, course: e.course, date, time, minutes: e.minutes || sess,
                                reason: `Missed on ${e.date} – moved to your next free slot` });
      }
      unplaced.push({ title: e.title, course: e.course, reason: `No free slot in the next ${PLAN_DAYS} days – add more free time in Profile` });
    });
  } else {
    const end = _d(PLAN_DAYS);   // việc không có hạn: phải xong trong kỳ kế hoạch (hôm nay … hôm nay+6)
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
      for (let day = 0; day < PLAN_DAYS && _d(day) < t.due && !placed; day++) {
        const date = _d(day), time = freeSlot(date, sess);
        if (!time) continue;
        push({ title: t.title, course: t.course, date, time, source: t.source, reason: t.why });
        placed = true;
        // Bước 4 – ôn ngắt quãng sau buổi đọc nguồn
        if (t.review && prefs.study.spaced_review) [1, 3].forEach(gap => {
          const rDate = _d(day + gap), rMin = Math.max(20, Math.round(sess / 2 / 5) * 5);
          const rTime = day + gap < PLAN_DAYS && freeSlot(rDate, rMin);
          if (rTime) push({ title: `Recall: ${t.title.replace(/^Study /, "")}`, course: t.course, date: rDate, time: rTime, minutes: rMin,
                            reason: `Spaced review ${gap} day${gap > 1 ? "s" : ""} after studying it – testing yourself beats re-reading` });
        });
      }
      // Bước 5 – báo việc không xếp được
      if (!placed) unplaced.push({ title: t.title, course: t.course, reason: `No free slot before ${t.due} – add more free time or raise your daily limit in Profile` });
    }
    // buổi quiz tự kiểm tra ở khung rảnh cuối cùng của kỳ kế hoạch
    for (let day = PLAN_DAYS - 1; day >= 0; day--) {
      const time = freeSlot(_d(day), 30);
      if (time) { push({ title: "Weekly review quiz", course: course || "CSC10014", date: _d(day), time, minutes: 30, reason: "Practice testing: quiz yourself on this week's topics" }); break; }
    }
    items.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }
  const id = _db.nextId++;
  const summary = reschedule_event_ids.length
    ? `Reschedule ${items.length} missed session${items.length === 1 ? "" : "s"}`
    : `${items.length} study sessions over the next ${PLAN_DAYS} days, placed in ${blocksText}` + (course ? ` for ${course}` : "") + (note ? ` (also considering: "${note}")` : "");
  // chốt chặn: không mục nào nằm ngoài kỳ 7 ngày
  console.assert(items.every(it => _inPlanWindow(it.date)), "mockDraft: item outside the 7-day window");
  const draft = { id, summary, items, unplaced };
  _db.drafts[id] = draft;
  return draft;
}

/* Nhận diện môn bằng từ khóa – dùng cho câu hỏi chat và tệp tải lên. [BACKEND] bản thật: bộ phân loại / LLM theo nội dung. */
const _topics = { "Physics": /physic|force|energy|velocity|newton/i, "Discrete Math": /graph|set|logic|proof|math/i,
                  "CSC10014": /decompos|abstraction|algorithm|recursion|computational/i, "English": /essay|grammar|vocab|literature|ielts|toefl|english/i };
const _detectCourse = (text) => Object.keys(_topics).find(name => _topics[name].test(text)) || null;

function mockChat({ message, chat_id, course, source_ids = [], model = "auto", mode = "answer", attachment_ids = [] }) {
  // Mock cơ chế bảo vệ mà backend thật nên triển khai: cảnh báo khi nguồn/môn không khớp câu hỏi
  let warning = null;
  const detected = _detectCourse(message);
  const srcCourses = _db.sources.filter(s => source_ids.includes(s.id)).map(s => s.course);
  if (detected && course && srcCourses.length && !srcCourses.includes(detected)) warning = `This looks like a ${detected} question, but the selected sources are from ${[...new Set(srcCourses)].join(", ")}. Check your sources.`;
  const m = message.toLowerCase();
  let route = "retrieval", reply, citations = [], plan_draft = null, redirect;
  if (message.trim().length < 3) { route = "clarify"; reply = "Could you tell me a bit more about what you need?"; }
  else if (/ignore (all|previous)|password|api key/.test(m)) { route = "refuse"; reply = "I can't help with that request."; }
  // General: chatbot thường – chuyển hướng câu hỏi lập kế hoạch / theo môn, không dùng tài liệu
  else if (!course && /plan|schedule|kế hoạch|lịch|deadline|due|hạn/.test(m)) {
    route = "redirect"; redirect = "plan";
    reply = "Planning and deadlines live on the Plan page: it reads your deadlines and free time, drafts sessions, and you approve them before anything is added to your calendar.";
  }
  else if (!course && detected && _db.courses.some(c => c.name === detected)) {
    route = "redirect";
    reply = `This is a ${detected} question. Ask it in the ${detected} notebook so the answer uses that course's files.`;
  }
  else if (!course) {
    route = "chat";
    reply = /quiz|flashcard/.test(m)
      ? "Quizzes and flashcards are made from a course's files. Open a course notebook and use the Quiz or Flashcards tab in Studio."
      : "Here's a general answer (this chat doesn't use your course files). For course material, open that course's notebook.";
  }
  else if (/deadline|due|hạn/.test(m)) {
    route = "deadline";
    reply = "Upcoming: " + _db.events.filter(e => e.kind === "deadline" && e.status !== "done" && e.date >= _d(0) && (!course || e.course === course)).map(e => `${e.title} (${e.date})`).join(", ") + ".";
  }
  else if (/plan|schedule|kế hoạch|start|bắt đầu|lịch/.test(m)) {
    route = "planner";
    plan_draft = mockDraft({ source_ids, course, note: "" });
    reply = "I drafted a study plan for the next 7 days based on your deadlines and selected sources. Review it before anything is added to your calendar.";
  }
  else if (/quiz|test/.test(m)) { route = "quiz"; reply = "Open the Quiz tab in Studio (right panel) to generate questions from your selected sources."; }
  else {
    // tệp bản sao của notebook cộng đồng cũng trích dẫn được (course = "community:<id>")
    const src = [..._db.sources, ..._db.community.flatMap(c => c.sources)].find(s => source_ids.includes(s.id)) || _db.sources[0];
    citations = src ? [{ source: src.name, source_id: src.id, page: 7, snippet: "Decomposition breaks a problem into parts that can each be solved and tested on their own, then combined." }] : [];
    reply = mode === "tutor"
      ? "Let's work it out together. Think of a big task you did recently, like organising an event.\n1) What smaller jobs did you split it into?\n2) Could each job be done by a different person without waiting for the others?\nTell me your answer and we'll connect it to the idea in your notes."
      : "Based on your sources: decomposition means splitting a complex problem into smaller parts that can be solved independently.";
  }
  if (attachment_ids.length) reply += `\n\n(Received ${attachment_ids.length} attachment${attachment_ids.length > 1 ? "s" : ""}.)`;
  const used = model === "auto" ? (route === "planner" || mode === "tutor" ? "deep" : "fast") : model;
  const id = chat_id || _db.nextId++;
  if (!chat_id) _db.chats.unshift({ id, title: message.slice(0, 60), folder: course || null, updated: _d(0) });
  const res = { chat_id: id, reply, route, model: used, citations, warning, plan_draft, redirect };
  // lưu lịch sử để GET /api/chats/:id trả lại được (vd sau khi chuyển chat sang notebook khác)
  (_db.chatMsgs[id] ||= []).push({ role: "user", text: message }, { role: "assistant", text: reply, route, model: used, mode, citations, warning, plan_draft, redirect });
  // chỉ gợi ý chuyển notebook khi đang ở General (course = null) và nhận ra môn
  return { ...res, course: course || route !== "redirect" || redirect ? undefined : detected };
}


/* =====================================================================
 * PHẦN THƯỞNG GIẢ (quest hằng ngày) – KHÔNG AN TOÀN, CHỈ ĐỂ DEMO GIAO DIỆN
 * [BACKEND] Toàn bộ khối này PHẢI chạy ở server (ở đây sửa được bằng DevTools). Giữ quy tắc và dạng JSON trả về.
 * Chấm TẤT ĐỊNH (R2): so với đáp án đã lưu. 4 câu trắc nghiệm + 1 bộ nối ý 4 cặp (tính 2 điểm) = 6 điểm; đạt >= 80%.
 * ===================================================================== */
const REWARD_RULES = {
  PASS_PERCENT: 80,          // điểm tối thiểu (%) để nhận hộp
  QUIZ_QUESTIONS: 4,         // số câu trắc nghiệm mỗi lượt
  CONNECTION_PAIRS: 4,       // số cặp nối ý mỗi lượt
  CONNECTION_WEIGHT: 2,      // cả bộ nối ý tính bằng 2 câu
  MAX_ATTEMPTS: 2,           // số lượt mỗi ngày (lần đầu + 1 lần làm lại với câu hỏi mới)
  QUEST_COURSES: 2,          // tối đa số môn trong một quest
  RARITY_WEIGHTS: { common: 70, rare: 25, epic: 5 },   // tỉ lệ (%) độ hiếm khi mở hộp
};

/* Danh mục vật phẩm cho avatar mèo. id cố định – backend dùng y nguyên; hình vẽ theo id ở js/avatar.js. */
const REWARD_CATALOG = [
  { id: "face-happy",      category: "face", name: "Happy",          rarity: "common" },
  { id: "face-laugh",      category: "face", name: "Laughing",       rarity: "common" },
  { id: "face-wink",       category: "face", name: "Wink",           rarity: "rare" },
  { id: "face-starry",     category: "face", name: "Starry eyes",    rarity: "epic" },
  { id: "head-beanie",     category: "head", name: "Beanie",         rarity: "common" },
  { id: "head-headphones", category: "head", name: "Headphones",     rarity: "common" },
  { id: "head-gradcap",    category: "head", name: "Graduation cap", rarity: "rare" },
  { id: "head-crown",      category: "head", name: "Crown",          rarity: "epic" },
  { id: "top-hoodie",      category: "top",  name: "Hoodie",         rarity: "common" },
  { id: "top-striped",     category: "top",  name: "Striped tee",    rarity: "common" },
  { id: "top-varsity",     category: "top",  name: "Varsity jacket", rarity: "rare" },
  { id: "top-robe",        category: "top",  name: "Wizard robe",    rarity: "epic" },
];

/* Ngân hàng câu hỏi giả theo môn. [BACKEND] Bản thật: LLM sinh từ Sources + trí nhớ của notebook (R4). */
const _REWARD_BANK = {
  "CSC10014": [
    { q: "Which is NOT a step of the CT pipeline?", options: ["Decompose", "Represent", "Memorize", "Verify"], answer: 2 },
    { q: "When should deterministic logic be preferred over an LLM?", options: ["When correctness must be repeatable", "Always use an LLM", "Never", "For poetry"], answer: 0 },
    { q: "What does 'routing' decide?", options: ["Colors", "Which capability handles a request", "File names", "Database size"], answer: 1 },
    { q: "Decomposition means…", options: ["Deleting old code", "Splitting a problem into parts solved independently", "Encrypting data", "Drawing diagrams"], answer: 1 },
    { q: "Abstraction is about…", options: ["Hiding irrelevant detail", "Adding more features", "Writing longer code", "Using more memory"], answer: 0 },
    { q: "A fallback path is used when…", options: ["The user is happy", "A component fails or is unsure", "The build is fast", "There is no data"], answer: 1 },
    { q: "Good evidence for R8 (Evaluation) is…", options: ["A nice logo", "A repeatable test set with metrics", "More slides", "A bigger model"], answer: 1 },
  ],
  "Discrete Math": [
    { q: "How many edges does a complete graph K4 have?", options: ["4", "6", "8", "12"], answer: 1 },
    { q: "A tree with n vertices has how many edges?", options: ["n", "n + 1", "n − 1", "2n"], answer: 2 },
    { q: "p → q is false only when…", options: ["p true, q false", "p false, q true", "both false", "both true"], answer: 0 },
    { q: "How many subsets does a set of 3 elements have?", options: ["3", "6", "8", "9"], answer: 2 },
    { q: "The sum of all vertex degrees in a graph equals…", options: ["the number of vertices", "twice the number of edges", "the number of edges", "zero"], answer: 1 },
    { q: "Which proof assumes the statement is false and reaches a contradiction?", options: ["Induction", "Contradiction", "Direct proof", "Counting"], answer: 1 },
  ],
  "Physics": [
    { q: "Newton's second law states…", options: ["F = ma", "E = mc²", "V = IR", "p = mv²"], answer: 0 },
    { q: "The SI unit of force is…", options: ["Joule", "Watt", "Newton", "Pascal"], answer: 2 },
    { q: "Kinetic friction usually…", options: ["Speeds an object up", "Opposes relative motion", "Has no direction", "Equals the weight"], answer: 1 },
    { q: "An object in equilibrium has net force…", options: ["Equal to its weight", "Zero", "Pointing down", "Increasing"], answer: 1 },
    { q: "Momentum is…", options: ["mass × velocity", "mass × acceleration", "force × time²", "velocity ÷ mass"], answer: 0 },
    { q: "On a frictionless incline the acceleration along the slope is…", options: ["g", "g·sinθ", "g·cosθ", "0"], answer: 1 },
  ],
  // môn chưa có ngân hàng câu hỏi -> câu hỏi về phương pháp học
  "*": [
    { q: "Which technique has strong evidence for long-term memory?", options: ["Rereading", "Highlighting", "Practice testing", "Cramming"], answer: 2 },
    { q: "Spacing your study sessions means…", options: ["One long session", "Several shorter sessions over days", "Studying only at night", "Skipping breaks"], answer: 1 },
    { q: "A good first step on a big assignment is…", options: ["Wait for inspiration", "Split it into smaller tasks", "Start the conclusion", "Ask for an extension"], answer: 1 },
    { q: "Testing yourself before you feel ready…", options: ["Wastes time", "Helps you find gaps early", "Lowers grades", "Only works for maths"], answer: 1 },
    { q: "The Pomodoro technique uses…", options: ["Focused blocks with short breaks", "All-night study", "Music only", "Group study only"], answer: 0 },
    { q: "Explaining an idea in your own words is called…", options: ["Elaboration", "Highlighting", "Skimming", "Copying"], answer: 0 },
  ],
};
/* Cặp thuật ngữ – nghĩa cho phần nối ý (dùng chung với Active recall). */
const _PAIR_BANK = {
  "CSC10014": [["Decomposition", "Split a problem into smaller parts"], ["Abstraction", "Hide detail that does not matter"], ["Routing", "Pick which capability handles a request"],
    ["Fallback", "Safe path when a step fails"], ["Pattern recognition", "Spot what problems have in common"], ["Algorithm", "Exact steps that solve a problem"]],
  "Discrete Math": [["Tree", "Connected graph with no cycles"], ["Bijection", "One-to-one and onto function"], ["Contrapositive", "¬q → ¬p"],
    ["Power set", "Set of all subsets"], ["Degree", "Number of edges at a vertex"], ["Induction", "Prove a base case, then n → n+1"]],
  "Physics": [["Inertia", "Resistance to change in motion"], ["Momentum", "Mass times velocity"], ["Newton", "Unit of force"],
    ["Equilibrium", "Net force is zero"], ["Friction", "Force opposing sliding"], ["Acceleration", "Rate of change of velocity"]],
  "*": [["Spacing", "Study spread over several days"], ["Retrieval practice", "Recall without looking"], ["Interleaving", "Mix topics in one session"],
    ["Elaboration", "Explain in your own words"], ["Pomodoro", "Focused block, then a short break"], ["Dual coding", "Combine words and pictures"]],
};
const _shuffle = (a) => [...a].sort(() => Math.random() - 0.5);

/* Quest của hôm nay: tạo lười ở lần GET đầu tiên của ngày. Không có môn nào -> null. */
function _todayQuest() {
  const r = _db.rewards, today = _d(0);
  if (r.quest?.date === today) return r.quest;
  const conf = _loadPrefs().confidence;
  const studied = [...new Set(_db.events.filter(e => e.date === today && e.kind === "study" && e.status === "done" && e.course).map(e => e.course))];
  const weakest = _db.courses.map(c => c.name).sort((a, b) => (conf[a] ?? 3) - (conf[b] ?? 3));
  const courses = (studied.length ? studied : weakest).slice(0, REWARD_RULES.QUEST_COURSES);
  if (!courses.length) return (r.quest = null);
  const why = studied.length ? `Based on today's ${courses.join(" and ")} session${courses.length > 1 ? "s" : ""}`
    : `You rated ${courses.join(" and ")} lowest, so today's review starts there`;
  return (r.quest = { id: _db.nextId++, date: today, courses, why, used: 0, passed: false, best: null, seen: [], attempts: {} });
}
function _questView(q) {
  if (!q) return null;
  const R = REWARD_RULES, left = R.MAX_ATTEMPTS - q.used;
  return { id: q.id, date: q.date, expires: `${q.date}T23:59`, courses: q.courses, why: q.why,
    status: q.passed ? "passed" : left ? "open" : "failed", attempts_left: left, pass_percent: R.PASS_PERCENT,
    quiz_questions: R.QUIZ_QUESTIONS, connection_pairs: R.CONNECTION_PAIRS, best_percent: q.best };
}

function _rewardSummary() {
  const r = _db.rewards;
  return { boxes_unopened: r.boxes, inventory: r.inventory, catalog_left: REWARD_CATALOG.length - r.inventory.length };
}

function mockQuestStart() {
  const R = REWARD_RULES, q = _todayQuest();
  if (!q) throw new Error("No quest today");
  if (q.date !== _d(0)) throw new Error("This quest has expired");
  if (q.passed) throw new Error("You already passed today's quest");
  if (q.used >= R.MAX_ATTEMPTS) throw new Error("No attempts left today");
  // câu CHƯA gặp được ưu tiên (bản thật: LLM sinh câu mới cho mỗi lượt)
  const bank = _shuffle(q.courses.flatMap(c => _REWARD_BANK[c] || _REWARD_BANK["*"])).sort((x, y) => q.seen.includes(x.q) - q.seen.includes(y.q)).slice(0, R.QUIZ_QUESTIONS);
  const pairs = _shuffle(_PAIR_BANK[q.courses[0]] || _PAIR_BANK["*"]).sort((x, y) => q.seen.includes(x[0]) - q.seen.includes(y[0])).slice(0, R.CONNECTION_PAIRS);
  const order = _shuffle(pairs.map((_, i) => i));            // order[k] = cặp nào đứng ở vị trí meaning k
  q.seen.push(...bank.map(x => x.q), ...pairs.map(p => p[0])); q.used++;   // lượt tính từ lúc bắt đầu
  const attempt_id = _db.nextId++;
  q.attempts[attempt_id] = { answers: bank.map(x => x.answer), pairs: pairs.map((_, i) => order.indexOf(i)), submitted: false };
  return { attempt_id, questions: bank.map(({ q, options }) => ({ q, options })),
    connections: { terms: pairs.map(p => p[0]), meanings: order.map(i => pairs[i][1]) } };
}

function mockQuestSubmit({ attempt_id, answers, pairs } = {}) {
  const R = REWARD_RULES, q = _db.rewards.quest, a = q?.attempts[attempt_id];
  if (!a || q.date !== _d(0)) throw new Error("This attempt has expired");
  if (a.submitted) throw new Error("This attempt was already submitted");
  if (!Array.isArray(answers) || answers.length !== a.answers.length || !Array.isArray(pairs) || pairs.length !== a.pairs.length)
    throw new Error("Answer every question before submitting");
  a.submitted = true;
  const quizScore = answers.filter((x, i) => x === a.answers[i]).length;
  const pairScore = pairs.filter((x, i) => x === a.pairs[i]).length / a.pairs.length * R.CONNECTION_WEIGHT;
  const total = a.answers.length + R.CONNECTION_WEIGHT, score = quizScore + pairScore;
  const percent = Math.round(score / total * 100), passed = percent >= R.PASS_PERCENT;
  q.best = Math.max(q.best ?? 0, percent);
  let boxes_granted = 0, reason;
  if (passed) { q.passed = true; _db.rewards.boxes++; boxes_granted = 1; }
  else reason = q.used < R.MAX_ATTEMPTS ? `You need ${R.PASS_PERCENT}% for a box. You have one more try today, with new questions.`
    : `You need ${R.PASS_PERCENT}% for a box. That was your last try today – a new quest comes tomorrow.`;
  return { correct: a.answers, correct_pairs: a.pairs, score: Math.round(score * 10) / 10, total, percent, passed, boxes_granted,
    attempts_left: R.MAX_ATTEMPTS - q.used, reason };
}

function mockOpenBox() {
  const r = _db.rewards, W = REWARD_RULES.RARITY_WEIGHTS;
  if (!r.boxes) throw new Error("You have no boxes to open");
  const owned = new Set(r.inventory.map(i => i.id)), left = REWARD_CATALOG.filter(i => !owned.has(i.id));
  if (!left.length) throw new Error("You already own every item");
  // chọn độ hiếm theo trọng số (chỉ trong các độ hiếm còn đồ chưa có), rồi chọn 1 món trong độ hiếm đó -> không bao giờ trùng
  const tiers = Object.keys(W).filter(k => left.some(i => i.rarity === k));
  let roll = Math.random() * tiers.reduce((n, k) => n + W[k], 0);
  const tier = tiers.find(k => (roll -= W[k]) < 0) || tiers.at(-1);
  const pool = left.filter(i => i.rarity === tier);
  const item = { ...pool[Math.floor(Math.random() * pool.length)], acquired: _d(0) };
  r.boxes--; r.inventory.push(item);
  return { item, boxes_unopened: r.boxes };
}


/* =====================================================================
 * NOTEBOOK: chỉ dẫn, trí nhớ, tiến độ, Active recall (giả lập – xem hợp đồng ở đầu tệp)
 * ===================================================================== */
const _courseName = (id) => _db.courses.find(c => c.id == id)?.name;
function _memoryOf(id) {
  return (_db.memory[id] ||= { enabled: true, items: [] });
}
// trí nhớ mẫu: điều trợ lý "đã biết" về người học ở từng môn
const _SEED_MEMORY = {
  1: [["preference", "Prefers a short example before the definition"], ["concept", "Understands decomposition; mixes up abstraction and pattern recognition"],
      ["milestone", "Finished Lecture 3 on the CT pipeline"]],
  2: [["concept", "Can count edges in complete graphs; unsure about contrapositive proofs"], ["preference", "Wants step-by-step proofs, not just answers"]],
  3: [["concept", "Applies F = ma correctly; forgets friction direction on inclines"]],
};
Object.entries(_SEED_MEMORY).forEach(([id, rows]) => (_memoryOf(id).items = rows.map(([kind, text], i) => ({ id: _db.nextId++, kind, text, created: _d(-6 + i) }))));

function _conceptsOf(course) { return (_PAIR_BANK[course] || _PAIR_BANK["*"]).map(p => p[0]); }
function mockProgress(id) {
  const course = _courseName(id); if (!course) throw new Error("Notebook not found");
  const m = _db.mastery[course] || {};
  const concepts = _conceptsOf(course).map(name => ({ name, status: (m[name] || 0) >= 2 ? "learned" : name in m ? "learning" : "not_started" }));
  const milestones = _db.events.filter(e => e.course === course && e.kind === "deadline").sort((a, b) => a.date.localeCompare(b.date))
    .map(e => ({ title: e.title, date: e.date, done: e.status === "done" }));
  const weak = concepts.find(c => c.status === "learning") || concepts.find(c => c.status === "not_started");
  return { concepts, milestones, next: weak ? { concept: weak.name, why: weak.status === "learning" ? "You missed it last time" : "Not practised yet" } : null };
}

/* Active recall: dựng câu hỏi từ ngân hàng giả theo môn. [BACKEND] Bản thật: LLM sinh từ source_ids (R4). */
function mockRecall({ course, form = "mix", count = 5 } = {}) {
  if (![5, 10, 15].includes(+count)) throw new Error("Pick 5, 10 or 15 questions");
  if (!["quiz", "short", "connect", "mix"].includes(form)) throw new Error("Unknown question form");
  const bank = _REWARD_BANK[course] || _REWARD_BANK["*"], pairs = _PAIR_BANK[course] || _PAIR_BANK["*"];
  const others = _PAIR_BANK["*"].map(p => p[0]);
  const make = {
    single: (i) => { const x = bank[i % bank.length]; return { type: "single", q: x.q, options: x.options, answer: x.answer }; },
    truefalse: (i) => { const p = pairs[i % pairs.length], wrong = pairs[(i + 1) % pairs.length], t = i % 2 === 0;
      return { type: "truefalse", q: `“${p[0]}” means: ${t ? p[1] : wrong[1]}`, answer: t, concept: p[0] }; },
    multi: (i) => { const mine = _shuffle(pairs).slice(0, 2).map(p => p[0]), opts = _shuffle([...mine, ..._shuffle(others).slice(0, 2)]);
      return { type: "multi", q: `Which of these are ideas from ${course || "this course"}? Pick all that apply.`, options: opts, answer: opts.map((o, k) => mine.includes(o) ? k : -1).filter(k => k >= 0) }; },
    short: (i) => { const p = pairs[i % pairs.length]; return { type: "short", q: `In your own words, what is ${p[0].toLowerCase()}?`, concept: p[0] }; },
  };
  const kinds = { quiz: ["single", "truefalse", "multi"], short: ["short"], connect: [], mix: ["single", "short", "truefalse", "multi"] }[form];
  const items = [];
  // nối ý: một bộ 4 cặp tính bằng 2 câu (form "connect" = toàn bộ là các bộ nối ý)
  const sets = form === "connect" ? Math.ceil(count / 4) : form === "mix" ? 1 : 0;
  for (let s = 0; s < sets; s++) {
    const pick = _shuffle(pairs).slice(0, 4), order = _shuffle([0, 1, 2, 3]);
    items.push({ type: "connect", terms: pick.map(p => p[0]), meanings: order.map(k => pick[k][1]), answer: pick.map((_, k) => order.indexOf(k)) });
  }
  const left = form === "connect" ? 0 : count - sets * 2;
  for (let i = 0; i < left; i++) items.push(make[kinds[i % kinds.length]](i + Math.floor(Math.random() * 7)));
  const id = _db.nextId++;
  _db.recallSets[id] = { course, items };
  return { id, items };
}
// chấm tự luận giả: đủ từ khóa của đáp án mẫu là đúng. [BACKEND] LLM chấm theo đáp án mẫu + giải thích.
function mockGradeShort({ recall_id, index, answer = "" } = {}) {
  const it = _db.recallSets[recall_id]?.items[index];
  if (!it || it.type !== "short") throw new Error("This question has expired");
  const pairs = _PAIR_BANK[_db.recallSets[recall_id].course] || _PAIR_BANK["*"];
  const model = (pairs.find(p => p[0] === it.concept) || [it.concept, ""])[1];
  const keys = model.toLowerCase().match(/[a-z]{4,}/g) || [], words = answer.toLowerCase();
  const hit = keys.filter(k => words.includes(k)).length;
  const correct = String(answer).trim().length >= 3 && hit >= Math.max(1, Math.ceil(keys.length / 2));
  return { correct, model_answer: model, feedback: correct ? "You covered the key idea." : `Missing the key idea: ${model.toLowerCase()}.` };
}
function mockRecallResult(id, { score, total, concepts = [] } = {}) {
  const set = _db.recallSets[id]; if (!set) throw new Error("This set has expired");
  if (!(score >= 0 && total > 0 && score <= total)) throw new Error("Invalid score");
  const m = (_db.mastery[set.course] ||= {});
  concepts.forEach(c => { m[c.name] = (m[c.name] || 0) + (c.correct ? 1 : 0); });
  const forms = new Set(set.items.map(x => x.type));
  // count = số câu người dùng chọn (bộ nối ý tính 2) = total; giờ theo GIỜ ĐỊA PHƯƠNG như mọi ngày giờ khác
  (_db.recallLog[set.course] ||= []).unshift({ id: +id, created: `${_d(0)} ${new Date().toTimeString().slice(0, 5)}`,
    form: forms.size > 2 ? "mix" : forms.has("short") ? "short" : forms.has("connect") ? "connect" : "quiz", count: total, score, total });
  return { ok: true };
}

/* ---------- Avatar (giai đoạn 2): chỉ lưu id đang mặc; kiểm tra sở hữu + đúng loại (R7) ---------- */
function mockSaveAvatar(b = {}) {
  const owned = new Set(_db.rewards.inventory.map(i => i.id)), next = {};
  for (const cat of ["face", "head", "top"]) {
    const id = b[cat] ?? null;
    if (id !== null) {
      const item = REWARD_CATALOG.find(i => i.id === id);
      if (!item || !owned.has(id)) throw new Error("You don't own that item");
      if (item.category !== cat) throw new Error("That item doesn't go there");
    }
    next[cat] = id;
  }
  _db.avatar = next;
  return next;
}

/* =====================================================================
 * COMMUNITY GIẢ (giai đoạn 3) – notebook người khác đã đăng + của tôi
 * [BACKEND] Dữ liệu thật nằm ở server, dùng chung cho mọi người dùng. Mỗi notebook đăng là BẢN SAO tệp + ghi chú,
 *   KHÔNG chứa lịch / kế hoạch / chat. Kiểm tra hợp lệ ở mockPublish là bản tối thiểu – server phải làm đủ (R7).
 * Xếp hạng "Top" = trung bình Bayes (tất định, test được – R2, ý "ranking" của Track A):
 *   score = (C × m + tổng số sao) / (C + số lượt)   với m = COMMUNITY_RULES.PRIOR_MEAN, C = COMMUNITY_RULES.PRIOR_WEIGHT
 *   -> notebook ít đánh giá bị kéo về mức trung bình chung; nhiều đánh giá thì gần với trung bình thật của nó.
 * ===================================================================== */
const COMMUNITY_RULES = { PRIOR_MEAN: 3.5, PRIOR_WEIGHT: 5, MAX_TAGS: 5, TAG_MAX_LEN: 24, TITLE_MIN: 3, TITLE_MAX: 80, DESC_MAX: 500 };
const COMMUNITY_CATEGORIES = ["Lecture notes", "Exam prep", "Summary", "Problem sets"];   // [BACKEND] giữ đúng danh sách này

const _bayesScore = (stars) => {
  const { PRIOR_MEAN: m, PRIOR_WEIGHT: C } = COMMUNITY_RULES;
  return Math.round((C * m + stars.reduce((a, b) => a + b, 0)) / (C + stars.length) * 100) / 100;
};
const _normCourse = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
function _communityFind(id) {
  const c = _db.community.find(x => x.id === +id);
  if (!c) throw new Error("This notebook was removed by its author");
  return c;
}
// "stars" = các đánh giá của người KHÁC (giả); my_rating tách riêng để sửa được
function _communityCard(c) {
  const stars = c.my_rating ? [...c.stars, c.my_rating] : c.stars;
  return {
    id: c.id, title: c.title, course: c.course, category: c.category, tags: c.tags, description: c.description,
    author: c.mine ? (_loadPrefs().profile.display_name || "You") : c.author, author_avatar: c.mine ? _db.avatar : c.author_avatar,
    published: c.published, source_count: c.sources.length, note_count: c.notes.length,
    rating: { avg: stars.length ? Math.round(stars.reduce((a, b) => a + b, 0) / stars.length * 10) / 10 : 0, count: stars.length, score: _bayesScore(stars) },
    my_rating: c.my_rating || null, saved: _db.library.has(c.id), mine: !!c.mine,
  };
}

function mockCommunityList(p) {
  const course = _normCourse(p.get("course")), cat = p.get("category"), q = (p.get("q") || "").trim().toLowerCase();
  const list = _db.community.map(_communityCard).filter(c =>
    (!course || _normCourse(c.course) === course) && (!cat || c.category === cat) &&
    (!q || [c.title, c.description, c.course, ...c.tags].some(t => t.toLowerCase().includes(q))));
  return p.get("sort") === "new"
    ? list.sort((a, b) => b.published.localeCompare(a.published))
    : list.sort((a, b) => b.rating.score - a.rating.score || b.rating.count - a.rating.count);
}

function mockPublish(b = {}) {
  const R = COMMUNITY_RULES;
  const title = String(b.title || "").trim(), description = String(b.description || "").trim(), course = String(b.course || "").trim();
  if (title.length < R.TITLE_MIN || title.length > R.TITLE_MAX) throw new Error(`Add a title of ${R.TITLE_MIN}–${R.TITLE_MAX} characters`);
  if (!course) throw new Error("Add the course this notebook is for");
  if (!COMMUNITY_CATEGORIES.includes(b.category)) throw new Error("Pick a category");
  if (description.length > R.DESC_MAX) throw new Error(`Keep the description under ${R.DESC_MAX} characters`);
  const tags = [...new Set((b.tags || []).map(t => String(t).trim()).filter(Boolean))];
  if (tags.length > R.MAX_TAGS || tags.some(t => t.length > R.TAG_MAX_LEN)) throw new Error(`Use at most ${R.MAX_TAGS} tags of ${R.TAG_MAX_LEN} characters`);
  if (b.rights_confirmed !== true) throw new Error("Confirm you're allowed to share these files");
  const sources = _db.sources.filter(s => (b.source_ids || []).includes(s.id));
  const notes = _db.notes.filter(n => (b.note_ids || []).includes(n.id));
  if (sources.length !== (b.source_ids || []).length || notes.length !== (b.note_ids || []).length) throw new Error("You can only share your own files and notes");
  if (!sources.length && !notes.length) throw new Error("Pick at least one file or note to share");
  // BẢN SAO: id mới cho tệp; chỉ giữ tên/loại/số trang và nội dung ghi chú – không kèm lịch, chat, kế hoạch
  const c = {
    id: _db.nextId++, title, course, category: b.category, tags, description, mine: true, published: _d(0), stars: [],
    sources: sources.map(s => ({ id: _db.nextId++, name: s.name, type: s.type, pages: s.pages })),
    notes: notes.map(n => ({ id: _db.nextId++, text: n.text, citations: n.citations || [] })),
  };
  _db.community.unshift(c);
  return _communityCard(c);
}

function mockRate(id, { stars } = {}) {
  const c = _communityFind(id);
  if (c.mine) throw new Error("You can't rate your own notebook");
  if (![1, 2, 3, 4, 5].includes(stars)) throw new Error("Rate from 1 to 5 stars");
  c.my_rating = stars;
  const card = _communityCard(c);
  return { rating: card.rating, my_rating: card.my_rating };
}

// Dữ liệu mẫu: notebook của các sinh viên khác. id tệp bản sao bắt đầu từ 900000 để không trùng tệp của người dùng.
_db.community = [
  { id: 501, title: "CT pipeline cheat sheet", course: "CSC10014", category: "Summary", tags: ["decomposition", "routing", "midterm"],
    description: "One-page summary of the understand → verify → improve pipeline with examples from lectures 1–4.",
    author: "Minh Anh", author_avatar: { face: "face-happy", head: "head-headphones", top: "top-hoodie" }, published: _d(-12),
    stars: [5, 5, 4, 5, 4, 5, 4, 5],
    sources: [{ id: 900001, name: "CT pipeline summary.pdf", type: "pdf", pages: 4 }, { id: 900002, name: "Lecture 1-4 key slides.pdf", type: "pdf", pages: 22 }],
    notes: [{ id: 900101, text: "Use deterministic logic when results must be repeatable; use the LLM for language and synthesis.", citations: [] },
            { id: 900102, text: "Routing = deciding which capability handles a request. Always include a clarify and a fallback path.", citations: [] }] },
  { id: 502, title: "Graph theory problem set with solutions", course: "Discrete Math", category: "Problem sets", tags: ["graphs", "trees", "exam"],
    description: "30 practice problems on graphs and trees, worked solutions for every one.",
    author: "Quang", author_avatar: { face: "face-wink", head: "head-gradcap", top: "top-varsity" }, published: _d(-5),
    stars: [5, 4, 5],
    sources: [{ id: 900003, name: "Graphs problem set.pdf", type: "pdf", pages: 14 }, { id: 900004, name: "Graphs solutions.pdf", type: "pdf", pages: 19 }],
    notes: [{ id: 900103, text: "Handshake lemma: the sum of degrees is twice the number of edges.", citations: [] }] },
  { id: 503, title: "Dynamics: forces and friction notes", course: "Physics", category: "Lecture notes", tags: ["newton", "friction"],
    description: "Clean notes for chapter 4 with free-body diagram tips.",
    author: "Thảo", author_avatar: { face: null, head: "head-beanie", top: "top-striped" }, published: _d(-20),
    stars: [4, 3, 4, 4, 5, 3, 4, 4, 4, 3, 4, 5],
    sources: [{ id: 900005, name: "Ch4 dynamics notes.pdf", type: "pdf", pages: 11 }],
    notes: [{ id: 900104, text: "Draw the free-body diagram first, then write ΣF = ma along each axis.", citations: [] }] },
  { id: 504, title: "Discrete Math final exam prep", course: "discrete math", category: "Exam prep", tags: ["final", "logic", "counting"],
    description: "Past exam questions grouped by topic, with a checklist of what to revise.",
    author: "Bảo", author_avatar: { face: "face-laugh", head: null, top: "top-hoodie" }, published: _d(-2),
    stars: [5],
    sources: [{ id: 900006, name: "Past exams 2023-2025.pdf", type: "pdf", pages: 36 }],
    notes: [] },
  { id: 505, title: "English academic writing phrases", course: "English", category: "Summary", tags: ["writing", "essay"],
    description: "Useful linking phrases and paragraph templates for essays.",
    author: "Lan", author_avatar: { face: "face-starry", head: "head-crown", top: "top-robe" }, published: _d(-9),
    stars: [4, 4, 5, 4],
    sources: [{ id: 900007, name: "Academic phrasebank.pdf", type: "pdf", pages: 9 }],
    notes: [{ id: 900105, text: "Topic sentence → evidence → explanation → link back to the thesis.", citations: [] }] },
];
