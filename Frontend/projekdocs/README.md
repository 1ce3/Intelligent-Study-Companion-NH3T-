# Intelligent Study Companion – Giao diện (Front end)

> Đồ án CSC10014 – Track A *Intelligent Study Companion*: biến deadline, tiến độ, tài liệu và thời gian rảnh
> thành kế hoạch học thích ứng. Thư mục này là **giao diện**; backend do nhóm khác làm và nối qua `shared/api.js`.

Chỉ dùng **HTML + CSS + JavaScript thuần**. Không cần build, không dùng framework hay thư viện ngoài.

## Định hướng sản phẩm (đọc trước)
1. **Agent làm việc song song với người dùng, không chỉ là ô chat.** Home chủ động nhắc việc gấp (*Up next*)
   và gợi ý tài liệu (*Suggested for you*); mọi đề xuất đều kèm **lý do** để người dùng tự đánh giá.
2. **AI đề xuất – con người quyết định.** Lịch chỉ thay đổi khi người dùng bấm *Approve*; gợi ý có 👍/👎; câu trả lời có 👍/👎.
3. **Mỗi môn một notebook.** Nguồn tài liệu, chat, ghi chú, quiz/flashcards của môn nào nằm trong notebook đó.
   Người dùng tự tạo notebook (nút ＋ ở sidebar); AI chỉ gợi ý (vd chuyển chat sang đúng notebook, hỏi lại khi tệp tải lên có vẻ sai môn).
   Notebook **General** là chatbot thường: không có tài liệu hay quiz, chỉ đường sang notebook môn hoặc trang Plan.
4. **Minh bạch & truy vết.** Câu trả lời hiện nhãn route, model đã dùng, trích dẫn bấm được để xem đoạn nguồn.
5. **Không gian làm việc linh hoạt.** Dùng toàn bộ chiều rộng màn hình; sidebar và các cột phụ ẩn được; chế độ tập trung.

Chi tiết lý do của từng quyết định: [Docs/DECISIONS.md](Docs/DECISIONS.md). Luồng sử dụng: [WORKFLOW.md](../Projek/AI_study_assistant/WORKFLOW.md).

## Cấu trúc
Đường dẫn tính từ thư mục `Frontend/`.
```
Projek/shared/api.js          <- DUY NHẤT tệp giao tiếp với backend (hợp đồng endpoint + dữ liệu mock)
Projek/AI_study_assistant/
  index.html                  <- bố cục 4 chế độ: Home, Notebook (theo môn), Plan, Profile
  style.css                   <- toàn bộ giao diện; đổi màu ở :root (sáng) và :root[data-theme="dark"] (tối); mục MOTION ở cuối tệp
  js/appearance.js            <- nạp trong <head>: chủ đề / phông / cỡ chữ / giảm chuyển động theo từng thiết bị
  js/core.js                  <- state, tiện ích, router (URL hash), notebook (tạo mới), sidebar thu gọn, bộ chọn nguồn
  js/motion.js                <- hiệu ứng chuyển động (View Transitions, Web Animations) – tự tắt khi "Reduce motion"
  js/composer.js              <- ô chat dùng chung: chọn notebook/model, Answer/Tutor, đính kèm tệp/ảnh
  js/home.js                  <- Home: landing, Up next, Suggested for you, Notebooks, ... + kéo-thả/ẩn widget
  js/notebook.js              <- Notebook: Sources | Chat | Studio, xem trích dẫn, 👍/👎, ẩn cột / chế độ tập trung
  js/plan.js                  <- Plan: tạo kế hoạch 7 ngày có xác nhận, xếp lại buổi bị lỡ, lịch tuần Thứ Hai–Chủ nhật dạng thanh (cả bản nháp), xóa mục, phóng to, deadline
  js/avatar.js                <- Avatar mèo vẽ bằng SVG theo id đồ đang mặc (sidebar, Profile, thẻ Community)
  js/rewards.js               <- Phần thưởng: hộp thoại quiz ôn tập sau khi xong việc → điểm → hộp; tab Avatar & rewards nằm trong profile.js
  js/community.js             <- Community: duyệt / lọc / đánh giá / lưu notebook người khác chia sẻ, hộp thoại "Share a notebook"
  js/profile.js               <- Profile: hồ sơ + độ tự tin từng môn, thời gian rảnh & tùy chọn học, giao diện, dữ liệu, phần thưởng
  js/main.js                  <- khởi động
  WORKFLOW.md                 <- luồng sử dụng từng chế độ + những gì cố ý không làm
projekdocs/Docs/DECISIONS.md      <- nhật ký quyết định thiết kế (ADR) + ghi chú dùng công cụ AI
projekdocs/Docs/DESIGN_SUMMARY.md <- tóm tắt ý tưởng thiết kế, thuật toán, luồng, nghiên cứu (dùng cho báo cáo)
```

## Chạy thử
Mở `Projek/AI_study_assistant/index.html` trong trình duyệt
(hoặc chạy `python -m http.server` trong thư mục `Projek/` rồi truy cập `/AI_study_assistant/`).
URL: `#/home`, `#/plan`, `#/nb/general`, `#/nb/<id môn>`, `#/nb/<id môn>/quiz|flashcards|notes|resources`,
`#/profile/profile|study|appearance|data`.

Phím tắt: **`[`** thu/mở sidebar · **`]`** chế độ tập trung trong notebook (chỉ còn khung chat) · **Enter** gửi, **Shift+Enter** xuống dòng.

## Quy ước comment
Tìm (Ctrl+Shift+F) theo nhãn:
- **`[BACKEND]`** – chỗ bên backend cần đọc để nối code (endpoint nào, gửi gì, nhận gì, quy tắc phải giữ).
- **`[FRONTEND]`** – phần giao diện này làm gì và muốn sửa thì sửa ở đâu.

## Kết nối backend
1. Mở `shared/api.js`, đặt `CONFIG.USE_MOCK = false` và `CONFIG.BASE_URL`.
2. Cài đặt các endpoint trong khối **HỢP ĐỒNG** ở đầu tệp đó (dạng JSON được mô tả từng trường).
3. Nếu backend chạy ở origin khác, bật CORS. Khi lỗi trả mã ≠ 2xx + `{"error": "..."}` – giao diện hiện thông báo đó.
4. Xóa phần "MOCK BACKEND" ở cuối `api.js` khi backend đã chạy ổn.

| Tính năng | Endpoint | Ghi chú |
|---|---|---|
| Notebook | `GET/POST /api/courses`, `DELETE /api/courses/:id` | Mỗi môn = 1 notebook; "General" do frontend tự thêm (`course: null`). Trùng tên → 409. |
| Chọn model | `GET /api/models`, `model` trong `POST /api/chat` | Nên có id `"auto"` = router tự chọn. Trả về `model` thực sự đã dùng. |
| Answer / Tutor | `mode` trong `POST /api/chat` | `tutor` = hỏi gợi mở từng bước, không đưa đáp án ngay. |
| General (chatbot thường) | `course: null`, `source_ids: []` trong `POST /api/chat` → `route: "chat" \| "redirect"` | Không truy xuất, không quiz, không bản nháp. Câu hỏi môn học → `course` trong response + `PATCH /api/chats/:id` để chuyển chat; câu hỏi kế hoạch → `redirect: "plan"`. Lý do: ADR-23. |
| Tệp tải lên sai môn | `suggested_course` trong response `POST /api/sources`, `PATCH /api/sources/:id {course}`, `DELETE /api/sources/:id` | Chỉ gợi ý khi đủ chắc; giao diện hỏi Move / Keep / Cancel, không tự chuyển. Lý do: ADR-24. |
| Trích dẫn bấm được | `citations[].source_id`, `.url` | Mở đúng tệp/trang gốc. |
| 👍/👎 câu trả lời | `POST /api/feedback` | **Lưu log** để đo tỉ lệ hữu ích theo route/model (R8). |
| Gợi ý tài liệu | `GET /api/recommendations?course=`, `POST .../:id/feedback` | Chỉ URL https từ nguồn đã kiểm duyệt; luôn kèm `reason`. |
| Ghi chú | `GET/POST /api/notes`, `DELETE /api/notes/:id` | Nút 📌 dưới câu trả lời và trên thẻ gợi ý. |
| Đính kèm tệp/ảnh | `POST /api/attachments` → `attachment_ids` | Khác **Sources**. Backend phải tự kiểm tra lại tệp. |
| Kế hoạch có xác nhận | `POST /api/plan/drafts` → `POST .../approve` | **Không ghi vào lịch khi tạo nháp.** Mục có `event_id` = dời buổi cũ. Mọi mục phải nằm trong 7 ngày tới (hôm nay … hôm nay+6); approve kiểm tra lại. `horizon_days` cũ bị bỏ qua. Lý do: ADR-26. |
| Lịch | `GET/POST/PATCH/DELETE /api/events` | `kind`: `deadline` / `study` / `activity`. `DELETE` chỉ cho `study` và `activity`; deadline trả lỗi. Mock lưu lịch ở localStorage (`mock.events`). Lý do: ADR-28. |
| Layout panel Home | `GET/PUT /api/me/layout` | Tùy chọn – mặc định lưu localStorage. Chưa có layout → 4 panel mặc định (ADR-25). |
| Hồ sơ & tùy chọn học | `GET/PUT /api/me/preferences`, `GET /api/me/export` | Thời gian rảnh, giới hạn/ngày, độ dài buổi, độ tự tin từng môn. **Bộ xếp lịch phải đọc** (xem `mockDraft`). Kiểm tra hợp lệ phía server. |
| Phần thưởng (gamification) | `GET /api/rewards`, `POST /api/rewards/quiz`, `POST .../quiz/:id/submit`, `POST /api/rewards/boxes/open` | **Mọi quy tắc chạy ở server**: sinh câu hỏi (LLM), chấm điểm, tính điểm, đổi 15 điểm ra 1 hộp, tối đa 1 hộp/ngày, rút vật phẩm. Không gửi đáp án về client. Con số ở `REWARD_RULES`; chi tiết + mã lỗi trong khối "Phần thưởng" của hợp đồng. Lý do: ADR-15 → 18. |
| Avatar | `GET/PUT /api/me/avatar` | Chỉ lưu id đồ đang mặc `{face, head, top}`; **kiểm tra người dùng có món đó và đúng loại**. Hình vẽ ở frontend. Lý do: ADR-19. |
| Community | `/api/community/notebooks` (+ `/:id`, `/rating`, `/save`, `/report`), `/api/community/courses`, `/api/community/library` | Đăng = **bản sao** tệp + ghi chú, không bao giờ kèm lịch/kế hoạch/chat. `course = "community:<id>"` trong `/api/chat` và `/api/notes` = notebook cộng đồng. Xếp hạng Bayes (`COMMUNITY_RULES`). Kiểm tra quyền chia sẻ, chuẩn hóa thẻ môn, quét tệp, lưu báo cáo. Lý do: ADR-20, 21. |

## Đối chiếu yêu cầu đồ án
Giao diện được thiết kế để **phơi bày** những gì rubric chấm, giúp nhóm có bằng chứng khi demo/viết báo cáo.

| Yêu cầu | Giao diện hỗ trợ thế nào | Ở đâu |
|---|---|---|
| **R1** Problem boundary | Người dùng rõ ràng (sinh viên); 3 chế độ ứng với các nhóm use case: hỏi kiến thức, lập kế hoạch, theo dõi deadline, luyện tập | WORKFLOW.md |
| **R2** Deterministic capability | Quy tắc nhắc nhở *Up next* (quá hạn / ≤3 ngày / buổi bị lỡ); kiểm tra bản nháp (thiếu tiêu đề, ngày quá khứ, trùng giờ); xếp lại buổi lỡ sang ô trống gần nhất (mock) | `reminders()` home.js, `checkItem()` plan.js |
| **R3** Data / retrieval | Sources theo môn, `source_ids` gửi kèm mọi yêu cầu, trích dẫn có trang + đoạn trích, khung xem nguồn | notebook.js, core.js |
| **R4** AI capability | Chat, Tutor mode, bản nháp kế hoạch, quiz/flashcards, gợi ý tài liệu kèm lý do | notebook.js, home.js |
| **R5** Routing / orchestration | Nhãn `route` trên câu trả lời, model "Auto" do router chọn, General chỉ đường sang notebook môn / Plan (`route: redirect`), `route: clarify` / `refuse` | notebook.js |
| **R6** End-to-end interface | Toàn bộ giao diện; chỉ cần đổi `USE_MOCK = false` để nối backend thật | api.js |
| **R7** Reliability & safeguards | Timeout + thông báo lỗi; giới hạn tệp; xác nhận trước khi đổi lịch / xóa notebook; cảnh báo nguồn lệch môn; hỏi lại khi tệp tải lên sai môn; link ngoài `noopener` + hiển thị tên miền; escape mọi HTML | api.js, composer.js, plan.js |
| **R8** Evaluation | 👍/👎 câu trả lời (kèm route/model) và 👍/👎 gợi ý → log để đo và cải thiện | `POST /api/feedback`, `.../recommendations/:id/feedback` |
| Kiến trúc tham chiếu: *Observability & Evaluation* | Feedback log ở trên | — |
| Chính sách: ghi lại thay đổi thiết kế | [Docs/DECISIONS.md](Docs/DECISIONS.md) | — |

## Chỗ cần sửa
| Muốn thay đổi… | Tệp |
|---|---|
| Màu sắc | `:root` đầu `style.css` |
| Hiệu ứng chuyển động | mục MOTION cuối `style.css` + `js/motion.js` |
| Bố cục, thêm/bớt panel, panel hiện mặc định | `index.html` (+ `DEFAULT_LAYOUT` trong `js/home.js`) |
| Lịch tuần (chiều cao mỗi giờ, giờ cuộn tới khi mở, số làn, phóng to) | `CAL`, `renderCalendar()` và `setCalExpanded()` trong `js/plan.js` |
| Quy tắc nhắc nhở "Up next" | `reminders()` trong `js/home.js` |
| Cách hiển thị thẻ gợi ý | `recCardHTML()` trong `js/home.js` |
| Thêm chế độ / URL mới | `ROUTES` trong `js/core.js` |
| Giới hạn tệp đính kèm | `ATTACH` trong `js/composer.js` |
| Dữ liệu / API | `shared/api.js` |

## Nhật ký thay đổi giao diện
| Đợt | Thay đổi chính |
|---|---|
| 1 | Dashboard theo bản phác thảo: prompt, heatmap, thống kê, Today, lịch, quiz/flashcards |
| 2 | Theo ghi chú nhóm frontend: Weekly Engagement sang phải, bỏ Recent chats, landing quanh ô hỏi, kéo-thả widget, kế hoạch có xác nhận, chọn model + đính kèm tệp/ảnh |
| 3 | Học từ NotebookLM / ChatGPT / Gemini / Motion: Home + notebook theo môn + Plan; Answer/Tutor; trích dẫn bấm được; lưu ghi chú; Up next + xếp lại buổi lỡ; ẩn/hiện widget |
| 4 | Tạo/xóa notebook; dùng toàn bộ chiều rộng, sidebar thu gọn, ẩn cột notebook + chế độ tập trung; widget *Suggested for you* (gợi ý chủ động) + tab Resources; 👍/👎 cho câu trả lời; hệ thống animation |
| 5 | Gamification giai đoạn 1: xong buổi học/deadline → quiz ôn tập (server chấm) → hộp → vật phẩm cho avatar; hạn mức ngày/tuần; tab Profile › Rewards; nút *Claim reward* ở Plan (ADR-15 → 18) |
| 6 | Theo phản hồi: điểm dồn ~3 việc = 1 hộp, tối đa 1 hộp/ngày (ADR-17 sửa). Giai đoạn 2: avatar mèo SVG + mặc đồ, hiện ở sidebar (ADR-19). Giai đoạn 3: trang **Community** (duyệt, lọc, đánh giá, lưu, báo cáo, đăng notebook), sidebar tách *My notebooks* / *Community notebooks* (ADR-20, 21) |
| 7 | Lịch Plan dạng thanh theo giờ, bản nháp hiện thẳng trên lịch (ADR-22); General thành chatbot chỉ đường, bỏ Sources/Quiz (ADR-23); hỏi lại khi tệp tải lên sai môn (ADR-24); Home mặc định 4 panel (ADR-25); tên tệp dài hiện đủ; sửa nhãn ngày lệch cột ở Study rhythm |
| 8 | Kế hoạch luôn cho 7 ngày tới, bỏ ô chọn 7/14 ngày (ADR-26); lịch tuần Thứ Hai–Chủ nhật, khung cố định 00:00–24:00 cuộn bên trong lịch (ADR-27); bấm thanh để xem chi tiết, tự xóa buổi học và activity, lịch lưu qua tải lại trang (ADR-28); nút *Expand* phóng to lịch (ADR-29) |
