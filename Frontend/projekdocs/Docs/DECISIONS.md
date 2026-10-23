# Nhật ký quyết định thiết kế giao diện (ADR rút gọn)

Theo chính sách đồ án: *"Important design changes should be documented briefly (README notes, issues, or lightweight ADR-style records)."*
Mỗi mục gồm: **Bối cảnh → Quyết định → Hệ quả / đánh đổi**. Mục mới thêm ở cuối.

---

### ADR-01 · Không dùng framework, không build
- **Bối cảnh:** Nhóm 5–7 người, nhiều người chưa quen React/Vue; yêu cầu "reproducible setup".
- **Quyết định:** HTML + CSS + JS thuần, mở file là chạy.
- **Hệ quả:** Dễ chạy, dễ đọc. Đổi lại phải tự viết router nhỏ, tự quản lý state (js/core.js).

### ADR-02 · Một tệp duy nhất giao tiếp với backend
- **Quyết định:** Mọi lời gọi đi qua `shared/api.js`; tệp có khối HỢP ĐỒNG mô tả từng endpoint + mock.
- **Hệ quả:** Frontend chạy độc lập trước khi có backend; backend chỉ cần đọc một tệp. Mock phải được xóa khi nối thật.

### ADR-03 · Kế hoạch do AI tạo phải qua bước duyệt
- **Bối cảnh:** Các app tự xếp lịch (vd Motion) bị chê vì tự xáo trộn lịch người dùng.
- **Quyết định:** AI chỉ tạo **bản nháp**; lịch đổi khi người dùng bấm *Approve*. Áp dụng cả cho "xếp lại buổi bị lỡ".
- **Hệ quả:** Thêm một bước thao tác, nhưng an toàn hơn (R7) và là điểm khác biệt khi demo.

### ADR-04 · Mỗi môn một notebook, bỏ bộ lọc môn toàn cục
- **Bối cảnh:** Bộ lọc môn ở sidebar là trạng thái ẩn ("sao mất deadline?"). NotebookLM / ChatGPT Projects dùng ngữ cảnh theo dự án.
- **Quyết định:** Notebook = môn (1:1, nhóm đã chọn) + notebook "General". Trang Plan có bộ lọc riêng, hiện rõ.
- **Hệ quả:** Khớp `/api/courses` sẵn có. Không gộp nhiều môn vào một notebook được (có thể làm sau).

### ADR-05 · Không có màn "chọn chế độ" bắt buộc
- **Quyết định:** Home là trang mặc định; sidebar luôn có Home / Plan / các notebook; mỗi chế độ có URL hash riêng.
- **Hệ quả:** Đổi chế độ chỉ 1 click; nút Back của trình duyệt dùng được.

### ADR-06 · Tutor là tùy chọn, mặc định Answer
- **Bối cảnh:** Chế độ Socratic giúp học sâu nhưng gây khó chịu khi chỉ cần đáp án nhanh.
- **Quyết định:** Nút Answer ↔ Tutor trong ô chat, nhớ lựa chọn; gửi `mode` cho backend.

### ADR-07 · Tạo notebook là việc của người dùng, AI chỉ gợi ý
- **Bối cảnh:** Câu hỏi của nhóm: "tạo notebook là nhiệm vụ của AI?".
- **Quyết định:** Nút ＋ ở sidebar (POST /api/courses). AI không tự tạo/xóa cấu trúc dữ liệu của người dùng; nó chỉ gợi ý
  (vd banner "chuyển chat sang notebook Physics").
- **Hệ quả:** Tránh AI tạo notebook rác/trùng; giữ người dùng kiểm soát. Có thể thêm sau: AI *đề xuất* tạo notebook khi
  tải lên tệp không khớp môn nào – vẫn cần người dùng bấm xác nhận.

### ADR-08 · Gợi ý tài liệu chủ động có lý do và phản hồi
- **Bối cảnh:** Mục tiêu là agent chủ động song song với người dùng.
- **Quyết định:** Widget *Suggested for you* (Home) + tab *Resources* (Studio) dùng chung `GET /api/recommendations`.
  Mỗi gợi ý có `reason`; 👍/👎 gửi về backend; 👎 ẩn ngay.
- **Hệ quả:** Có dữ liệu để đánh giá chất lượng gợi ý (R8). Backend phải kiểm duyệt nguồn (whitelist domain, chỉ https) – R7.

### ADR-09 · 👍/👎 cho câu trả lời
- **Bối cảnh:** Kiến trúc tham chiếu có tầng *Observability & Evaluation (logs, feedback)*; rubric chấm 10% cho đánh giá.
- **Quyết định:** Nút 👍/👎 dưới mỗi câu trả lời, gửi kèm `route` và `model`.
- **Hệ quả:** Nhóm có số liệu thật cho báo cáo (tỉ lệ hữu ích theo route/model, trước/sau cải tiến). Không thay thế benchmark tự động.

### ADR-10 · Dùng toàn bộ chiều rộng, các vùng phụ ẩn được
- **Bối cảnh:** Bản cũ giới hạn 1500px → hai bên trống trên màn hình lớn.
- **Quyết định:** Bỏ max-width; sidebar thu thành dải icon (phím `[`); notebook ẩn cột Sources / Studio hoặc chế độ tập trung (phím `]`).
  Trạng thái nhớ trong localStorage.
- **Hệ quả:** Màn hình lớn dùng hết diện tích; người dùng tự chọn mức tập trung.

### ADR-11 · Animation bằng API gốc của trình duyệt
- **Quyết định:** View Transitions API (chuyển trang), Web Animations API (đếm số, FLIP khi thả widget, nảy nhẹ),
  CSS keyframes + `@property` (xuất hiện lần lượt, vòng tiến độ, nền aurora, ánh sáng theo con trỏ). Không dùng GSAP/thư viện.
- **Hệ quả:** Không thêm phụ thuộc, chạy offline. Trình duyệt chưa hỗ trợ View Transitions vẫn chạy (fallback fade).
  Tự tắt khi hệ điều hành bật *Reduce motion* (trợ năng).
- *Cập nhật theo ADR-12:* bỏ nền aurora, ánh sáng theo con trỏ, đếm số, vòng tiến độ và hiệu ứng xuất hiện khi mở Home.

### ADR-12 · Đổi giao diện: bỏ "mẫu AI chung chung", sang nền giấy + tờ trắng
- **Bối cảnh:** Bản tối tông tím trông giống mọi dashboard do AI tạo: nền tím, chữ gradient, emoji làm icon, icon trong
  vòng tròn màu trên mỗi thẻ, nền aurora, viền màu bên trái. Ba bộ skill thiết kế dùng để rà soát
  (emilkowalski/skills, pbakaus/impeccable, leonxlnx/taste-skill) đều coi đây là dấu hiệu "AI slop".
  Bộ đo của taste-skill báo 5 lỗi (emoji, gradient, chữ gradient, nút gradient, tiêu đề bị che).
- **Quyết định:** Theo phong cách *Editorial greeting* do taste-skill chọn cho "trang chủ cá nhân":
  - Khung sidebar màu đá xám ấm; nội dung trên một tờ trắng; panel lệch một bậc màu, không bóng đổ.
  - Lời chào là tiêu đề trang (Instrument Serif), dòng dưới nêu việc gấp nhất hôm nay – trả lời câu hỏi của màn hình:
    "Hôm nay học gì trước?". Mọi chữ khác dùng Instrument Sans.
  - Một màu nhấn (teal `#1b6e66`) chỉ dùng cho **dữ liệu học**: ma trận Study rhythm, tiến độ, buổi học đã duyệt trên lịch.
    Nút chính màu mực; màu đỏ chỉ cho việc quá hạn.
  - Mỗi môn có một sắc độ nhạt cố định (`courseHue()` trong js/core.js) để nhận ra môn ở sidebar, thẻ, nguồn, gợi ý.
  - Emoji → một bộ icon SVG nét mảnh (index.html, hàm `ico()`); vòng tiến độ → thanh tỉ lệ thật.
  - Chuyển động chỉ để phản hồi (bấm, menu, tin nhắn mới), dưới 300ms, đường cong ease-out.
- **Hệ quả:** Bộ đo taste-skill: 0 lỗi ở cả Home, Notebook, Plan (1440 / 768 / 390px). Còn 2 cảnh báo cố ý giữ:
  lời chào 44px (đúng thông số phong cách) và màu nhấn nằm ngay dưới màn hình đầu.
  Giữ nguyên ADR-10 (toàn chiều rộng): chỉ lời chào + ô hỏi nằm trong cột 820px ở giữa. Không đổi `shared/api.js`.
  Phông chữ tải từ Google Fonts; không có mạng thì dùng phông hệ thống, giao diện vẫn chạy (ADR-01 vẫn giữ).
  Chế độ tối: xem ADR-13.

### ADR-13 · Chế độ tối theo cài đặt hệ điều hành
- **Bối cảnh:** Sinh viên hay học buổi tối; bản cũ là giao diện tối, ADR-12 chỉ có giao diện sáng.
- **Quyết định:** Mọi màu trong `style.css` là biến ở `:root`; khối `@media (prefers-color-scheme: dark)` ghi đè bộ biến thứ hai.
  Nền xám trung tính hơi ấm (không xanh navy), nâng bậc bằng độ sáng thay vì bóng, teal sáng hơn (`#5cbfb1`) để đủ tương phản,
  nút chính đảo màu (nền sáng, chữ tối), sắc độ môn học chuyển sang nền tối + chữ sáng. `color-scheme: light dark` để ô ngày/giờ,
  checkbox và thanh cuộn của trình duyệt cũng đổi theo.
- **Hệ quả:** Không cần JavaScript, tự đổi khi người dùng đổi cài đặt máy. Chưa có nút chuyển thủ công trong app
  (có thể thêm sau: đặt `data-theme` trên `<html>` và lặp lại bộ biến cho `:root[data-theme="dark"]`).
  Thêm màu mới thì phải thêm biến ở **cả hai** khối.
- *Cập nhật theo ADR-14:* có thêm lựa chọn thủ công (System / Light / Dark) trong Profile → Appearance;
  js/appearance.js đặt `data-theme` trên `<html>`, nên bộ biến tối giờ nằm ở `:root[data-theme="dark"]`.

### ADR-14 · Trang Profile: thời gian rảnh và độ tự tin là ĐẦU VÀO của bộ xếp lịch
- **Bối cảnh:** Track A có 4 ý cốt lõi: scheduling, ranking, retrieval, learner modeling. "Available time" và
  "learner modeling" chưa có chỗ trong giao diện – thời gian rảnh chỉ là một ô chữ tự do mà bộ xếp lịch không đọc chắc chắn được.
- **Quyết định:**
  - Trang `#/profile` với 4 tab: Profile (tên, ngành, **độ tự tin 1–5 từng môn**), Study plan (**lưới thời gian rảnh 7 ngày × 3 khung**,
    giới hạn/ngày, độ dài buổi, độ dài kế hoạch, ôn ngắt quãng, nhắc trước N ngày, chế độ trả lời mặc định),
    Appearance (chủ đề, phông, cỡ chữ, giảm chuyển động), Data & privacy (dữ liệu được lưu, tải JSON, xóa thiết bị).
  - Bộ xếp lịch tất định (`mockDraft` trong shared/api.js): tạo việc → xếp hạng EDF, hòa thì môn tự tin thấp trước →
    đặt tham lam vào khung rảnh trong giới hạn/ngày (có giờ nghỉ) → thêm buổi Recall cách 1 và 3 ngày → trả `unplaced` cho việc không xếp được.
  - Mỗi tùy chọn ghi rõ nó ảnh hưởng thuật toán nào ("Scheduling → …", "Learner model → …") và xem trước kết quả.
  - Tùy chọn học lưu ở server (`/api/me/preferences`, kiểm tra hợp lệ hai phía); giao diện lưu theo từng thiết bị.
- **Hệ quả:** Kế hoạch giải thích được từng mục (lý do ghi đúng quy tắc đã dùng), cùng đầu vào → cùng kết quả (test được, R8).
  Độ tự tin là tự đánh giá – bước tiếp theo nên lấy từ kết quả quiz (xem Docs/DESIGN_SUMMARY.md §9.3).
  Mọi `font-size` trong style.css nhân với `--ts` để đổi cỡ chữ; viết CSS mới cũng phải dùng `calc(Npx * var(--ts, 1))`.

---

## Ghi chú sử dụng công cụ AI (theo chính sách đồ án)
- Giao diện được viết cùng trợ lý AI (Claude Code). Nhóm frontend đưa ra ghi chú yêu cầu, duyệt kế hoạch và quyết định
  các lựa chọn (vd notebook 1:1 với môn, phạm vi từng đợt).
- Cách kiểm chứng: sau mỗi đợt chạy kịch bản Chrome headless (DevTools Protocol) bấm qua các luồng chính – gửi chat,
  chuyển notebook, lưu ghi chú, duyệt kế hoạch, xếp lại buổi lỡ, kéo-thả/ẩn widget, tạo notebook trùng tên, phím tắt –
  kiểm tra không có lỗi console, chụp màn hình ở 1440px, 1920px và 390px (điện thoại).
- Phần nghiên cứu so sánh sản phẩm (NotebookLM, ChatGPT Study mode, Gemini Guided Learning, Motion, Quizlet…) dựa trên
  bài viết thứ cấp; chỉ dùng để rút ra mẫu thiết kế, **không** dùng làm bằng chứng kỹ thuật trong báo cáo.
- Dữ liệu trong mock là dữ liệu giả để demo giao diện, **không phải** kết quả đánh giá.
- Đợt đổi giao diện ADR-12: dùng ba bộ skill thiết kế mã nguồn mở cho Claude Code (emilkowalski/skills, pbakaus/impeccable,
  leonxlnx/taste-skill). Kiểm chứng bằng `lint.mjs` + `inspect.mjs` của taste-skill (Chrome headless, 1440/768/390px)
  và bấm thử trong trình duyệt: gửi chat, mở trích dẫn, tạo + duyệt kế hoạch – không có lỗi console.
