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

### ADR-15 · Phần thưởng chỉ trao khi qua quiz ôn tập; mọi quy tắc chạy ở server
- **Bối cảnh:** Nhóm muốn thêm hệ thống phần thưởng (hộp → vật phẩm cho avatar) để sinh viên có động lực học đều.
  **Đề bài KHÔNG yêu cầu gamification** – đây là **phần mở rộng của nhóm**. Rủi ro lớn nhất: người dùng tick "xong"
  mà không học, hoặc sửa dữ liệu trong trình duyệt để lấy thưởng.
- **Quyết định:**
  - Tick xong một việc chỉ là "tự khai". Muốn được cộng điểm (điểm đổi ra hộp, ADR-17) phải làm một **quiz ôn tập ngắn**
    về môn đó và đạt ≥ 70%.
  - Câu hỏi do LLM sinh từ Sources của môn (giống Studio → Quiz), nhưng **đáp án không bao giờ gửi về trình duyệt**:
    `POST /api/rewards/quiz` chỉ trả câu hỏi; `POST /api/rewards/quiz/:id/submit` chấm ở server.
  - Tạo câu hỏi, chấm điểm, tính điểm, kiểm tra hạn mức, rút vật phẩm: **tất cả ở server**. Giao diện chỉ hiển thị.
    Bản mock trong `shared/api.js` ghi rõ [BACKEND] "không an toàn, phải chuyển lên server".
- **Căn cứ trong đề bài** (`Docs/2026_Project_Virtual_Assistant_Academic.txt`):
  - **R7** – "Input validation, error handling, … and relevant **misuse** … defenses": không tin client, chống gian lận phần thưởng.
  - **R4** – "AI/ML/LLM capability whose use is technically justified": LLM viết câu hỏi từ tài liệu (ngôn ngữ, tổng hợp);
    còn chấm điểm là việc tất định, theo nguyên tắc "Use deterministic logic where correctness … matter[s] more".
  - **Track A** – "Turn deadlines, **progress**, learning resources, and available time into an adaptive study plan":
    quiz là bằng chứng tiến độ thật, thay cho tick tự khai.
  - Khoa học học tập: *practice testing* là kỹ thuật "high-utility" (Dunlosky 2013, xem DESIGN_SUMMARY §9.2);
    lấp một phần lỗ hổng §9.3 mục 5 (check-in sau buổi học).
- **Hệ quả:** Thêm một bước sau mỗi việc (khoảng 1–2 phút); người dùng có thể bấm "Not now" và nhận sau bằng nút
  *Claim reward* ở Plan. Điểm quiz nên được lưu log – sau này là dữ liệu cho "learner model từ bằng chứng" (§9.3 mục 1).
  Phần mở rộng này không thay thế yêu cầu bắt buộc nào; nếu bị cắt giảm phạm vi thì đây là phần bỏ được trước.

### ADR-16 · Điểm của mỗi việc tính bằng công thức tất định, có giải thích
- **Bối cảnh:** "Việc khó" phải được nhiều điểm hơn, nhưng nếu để LLM chấm độ khó thì không giải thích và không test được.
- **Quyết định:** `points = kẹp(effort + urgency + density, 2, 15)`:
  effort = số phút / 15 (buổi học: `minutes`; deadline: 90 phút ước tính) · urgency = hạn gần (≤1 ngày +3, ≤3 +2, ≤7 +1) ·
  density = tổng trang Sources của môn / 20 (tối đa +3). Điểm góp vào thanh "Next box" (ADR-17), nên việc khó
  làm đầy thanh nhanh hơn.
  Server trả kèm `points_why` (vd "45 min → 3 · deadline in 3 days → +2 · 18 pages of sources → +0") để người dùng thấy lý do.
- **Căn cứ trong đề bài:** **R2** – "rule/algorithm/calculation … that is transparent and testable"; dùng đúng các đầu vào
  của Track A (deadline, thời lượng học, tài liệu). Cùng cách làm minh bạch như `reason` của bộ xếp lịch (ADR-14).
- **Hệ quả:** Cùng đầu vào → cùng điểm, viết test được (R8). Hằng số nằm trong `REWARD_RULES` (một chỗ duy nhất).
  Đánh đổi: công thức thô (chưa biết độ khó thật của nội dung); sau này có thể thêm trọng số deadline (§9.3 mục 4).

### ADR-17 · Điểm đổi ra hộp (~3 việc = 1 hộp), tối đa 1 hộp/ngày, giới hạn lượt làm lại
- **Bối cảnh:** Không có giới hạn thì có thể "cày" hộp bằng nhiều việc nhỏ. Bản đầu (mỗi việc đạt quiz = 1–2 hộp,
  3 hộp/ngày, 12 hộp/tuần) cho hộp quá dễ; **nhóm phản hồi ngày 2026-10-29**: khoảng 3 việc mới được 1 hộp,
  tùy độ khó, và tạm thời chỉ 1 hộp/ngày.
- **Quyết định:**
  - Đạt quiz → cộng điểm (ADR-16) vào thanh **Next box**; đủ **15 điểm** → 1 hộp, điểm dư giữ lại.
    Việc thường 4–6 điểm, deadline 7–9 điểm → khoảng 3 việc thường hoặc 2 deadline thì được 1 hộp.
  - Tối đa **1 hộp/ngày** (giờ địa phương). Đã nhận hộp hôm nay thì vẫn được cộng điểm, nhưng thanh dừng ở mức **đầy**
    (không để dành nhiều hộp); hộp đầy được trao vào ngày hôm sau. Bỏ giới hạn tuần (1 hộp/ngày đã chặt hơn).
  - Mỗi việc **2 lượt** quiz; lượt tính từ lúc **bắt đầu** (không thể mở xem câu hỏi rồi bỏ); làm lại phải chờ **10 phút** và có câu hỏi mới.
  - **Activity không bao giờ được thưởng** – người dùng tự tạo được, nên là cách cày dễ nhất. Chỉ `study` (từ kế hoạch đã duyệt)
    và `deadline` có môn mới đủ điều kiện.
- **Căn cứ trong đề bài:** **R7** – phòng chống lạm dụng (misuse defenses) và hành vi rõ ràng khi bị từ chối
  (mỗi lỗi có thông báo cụ thể: hết hạn mức, đang chờ, hết lượt).
- **Hệ quả:** Người học chăm vẫn chỉ được 1 hộp/ngày – chấp nhận vì mục tiêu là học đều, không phải học dồn.
  Các con số (15 điểm/hộp, 1 hộp/ngày) nằm ở `REWARD_RULES` và là ước lượng ban đầu, cần chỉnh sau khi có dữ liệu dùng thật.

### ADR-18 · Hộp có độ hiếm, không bao giờ ra đồ trùng
- **Bối cảnh:** Mở hộp cần có chút bất ngờ, nhưng ra đồ trùng thì hộp trở nên vô nghĩa.
- **Quyết định:** 12 vật phẩm (4 biểu cảm, 4 mũ, 4 áo); độ hiếm common / rare / epic với tỉ lệ 70 / 25 / 5;
  chỉ rút trong các món **chưa có**. Có đủ bộ thì nút "Open a box" bị khóa và giải thích. Điểm tích lũy chỉ để hiển thị –
  **chưa có cửa hàng** (để quyết định ở giai đoạn 2 cùng avatar).
- **Căn cứ trong đề bài:** **Không có yêu cầu nào** – đây là quyết định sản phẩm của nhóm (phần mở rộng, xem ADR-15).
- **Hệ quả:** Danh mục nhỏ nên người dùng chăm có thể sưu tầm đủ trong vài tuần; giai đoạn 2 cần thêm vật phẩm.
  `id` vật phẩm cố định (vd `head-crown`) để giai đoạn 2 ghép với hình avatar.

### ADR-19 · Avatar mèo vẽ bằng SVG ở frontend, server chỉ lưu id đồ đang mặc
- **Bối cảnh:** Giai đoạn 2: người dùng mặc đồ lấy từ hộp cho avatar. Bản phác thảo nhân vật (`projekdocs/avatar/`)
  chỉ là MỘT ảnh xem trước, chưa có các lớp hình rời (mặt, mũ, áo) để ghép.
- **Quyết định:**
  - Vẽ avatar bằng SVG trong `js/avatar.js` theo bản phác thảo: mèo trắng, tai lót cam đào, má hồng; 3 biểu cảm trong bản phác thảo
    (cute small mouth = mặt mặc định, happy open smile, laughing closed eyes) + 2 biểu cảm thêm. Ghép theo lớp:
    thân → áo → tai → đầu → mặt → đồ đội đầu.
  - Server chỉ lưu `{face, head, top}` (`GET/PUT /api/me/avatar`) và **kiểm tra người dùng có món đó và đúng loại** (R7).
  - Avatar thay vòng tròn chữ cái ở sidebar, hiện ở Profile › Avatar & rewards và trên thẻ notebook ở Community.
- **Căn cứ trong đề bài:** **Không có yêu cầu nào** – phần mở rộng của nhóm (ADR-15). Riêng việc server kiểm tra sở hữu thuộc **R7**.
- **Hệ quả:** Không cần tệp ảnh, nhẹ, rõ nét ở mọi cỡ, đúng ở cả chế độ sáng/tối. Đánh đổi: nét vẽ đơn giản hơn ảnh 3D tham khảo;
  khi có hình lớp rời thật, chỉ cần thay hàm vẽ theo id trong `avatar.js`. **Lưu ý bản quyền:** nhân vật tham khảo trông rất giống
  một linh vật đã có thương hiệu – nhóm cần kiểm tra quyền sử dụng trước khi công khai sản phẩm.

### ADR-20 · Community: chia sẻ BẢN SAO ngữ cảnh (tệp + ghi chú), không bao giờ chia sẻ lịch/kế hoạch
- **Bối cảnh:** Giai đoạn 3: sinh viên muốn dùng notebook của người khác cho cùng môn mà không phải tự tải tài liệu
  và giải thích lại môn học. Lịch và kế hoạch là dữ liệu cá nhân, không có ý nghĩa với người khác.
- **Quyết định:**
  - Đăng = chụp **bản sao** các tệp + ghi chú được tick, kèm thẻ môn, loại (Lecture notes / Exam prep / Summary / Problem sets)
    và tối đa 5 tags. Hộp thoại đăng không có lựa chọn nào cho lịch, kế hoạch, chat.
  - Người dùng phải tick "tôi được phép chia sẻ các tệp này"; mỗi notebook có nút **Report** (R7).
  - Lưu notebook cộng đồng → hiện ở nhóm **Community notebooks** trong sidebar, tách khỏi **My notebooks**. Mở ra như notebook thường
    (hỏi đáp, quiz, flashcards trên tệp của người đăng; ghi chú riêng của mình) nhưng **chỉ đọc** và **không có "Plan this course"**.
  - Giao diện dùng giá trị `course = "community:<id>"` để backend nhận ra; tệp bản sao chỉ hiện trong notebook đó,
    không lẫn vào General hay Plan.
- **Căn cứ trong đề bài:** **R3** – nguồn dữ liệu có **provenance và metadata** (tác giả, ngày đăng, thẻ môn, loại);
  **R7** – quyền riêng tư (chỉ công khai tên hiển thị + avatar) và chống lạm dụng (xác nhận quyền chia sẻ, báo cáo).
  Bản thân tính năng cộng đồng là **phần mở rộng của nhóm**.
- **Hệ quả:** Người đăng sửa notebook gốc thì bản đã đăng không đổi (phải đăng lại). Gỡ bài thì mọi thư viện đã lưu cũng mất mục đó.
  Tên môn mỗi người gõ khác nhau → server phải chuẩn hóa thẻ môn (mock: không phân biệt hoa thường).

### ADR-21 · Xếp hạng "Top rated" bằng trung bình Bayes
- **Bối cảnh:** Xếp theo trung bình sao thô thì notebook có 1 đánh giá 5★ đứng trên notebook có 40 đánh giá 4,6★.
- **Quyết định:** `score = (C × m + tổng sao) / (C + số lượt)` với m = 3,5 (mức trung bình giả định), C = 5.
  Mỗi người 1 đánh giá (gửi lại = sửa), không tự đánh giá notebook của mình. "Newest" xếp theo ngày đăng.
- **Căn cứ trong đề bài:** **R2** – công thức minh bạch, test được; ý cốt lõi **ranking** của Track A.
- **Hệ quả:** Ví dụ trong mock: 8 lượt trung bình 4,6 → 4,19; 1 lượt 5★ → 3,75 (xếp sau). m và C nằm ở `COMMUNITY_RULES`,
  nên chỉnh lại theo dữ liệu thật (vd m = trung bình sao toàn hệ thống).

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
- Đợt gamification ADR-15 → ADR-18: viết cùng Claude Code; nhóm đưa ra yêu cầu và duyệt kế hoạch trước khi viết code.
  Kiểm chứng bằng Chrome DevTools: tick xong buổi học → quiz → đạt/trượt → chờ làm lại → hết lượt → activity bị từ chối →
  hết hạn mức ngày → mở hộp; so điểm với tính tay; quiz ở Studio vẫn chạy như cũ; không lỗi console; chụp màn hình 1440px và 390px.
  Câu hỏi quiz trong mock là câu viết sẵn, **không phải** đầu ra LLM.
- Đợt avatar + Community (ADR-17 sửa, ADR-19 → ADR-21): kiểm chứng bằng Chrome DevTools – cộng điểm qua nhiều việc → đủ 15 điểm ra hộp;
  thanh đầy chờ sang ngày mới khi đã nhận hộp hôm nay; mở hộp → mặc đồ → avatar ở sidebar; server từ chối đồ chưa có / sai chỗ;
  Community: lọc theo môn (không phân biệt hoa thường), loại, tìm kiếm, xếp hạng Bayes so với tính tay; đánh giá, lưu, mở notebook cộng đồng
  (chat chỉ gửi id tệp bản sao), tệp bản sao không lẫn vào General / Plan; đăng (lỗi khi chưa xác nhận quyền), gỡ bài; không lỗi console;
  1440px và 390px. Notebook cộng đồng trong mock là dữ liệu giả.
