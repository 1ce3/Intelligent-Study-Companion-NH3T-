# Nhật ký quyết định thiết kế giao diện (ADR rút gọn)

Theo chính sách đồ án: *"Important design changes should be documented briefly (README notes, issues, or lightweight ADR-style records)."*
Mỗi mục gồm: **Bối cảnh → Quyết định → (Không làm) → Hệ quả / đánh đổi**. Mục mới thêm ở cuối; khi một mục sau thay đổi mục cũ,
mục cũ có thêm dòng *Cập nhật theo ADR-xx*.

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
- *Cập nhật theo ADR-26 và ADR-28:* bản nháp chỉ trong 7 ngày tới. Quy tắc "chỉ đổi khi Approve" dành cho thay đổi do AI đề xuất;
  người dùng vẫn tự xóa được buổi học và activity của mình (có hỏi lại trước khi xóa).

### ADR-04 · Mỗi môn một notebook, bỏ bộ lọc môn toàn cục
- **Bối cảnh:** Bộ lọc môn ở sidebar là trạng thái ẩn ("sao mất deadline?"). NotebookLM / ChatGPT Projects dùng ngữ cảnh theo dự án.
- **Quyết định:** Notebook = môn (1:1, nhóm đã chọn) + notebook "General". Trang Plan có bộ lọc riêng, hiện rõ.
- **Hệ quả:** Khớp `/api/courses` sẵn có. Không gộp nhiều môn vào một notebook được (có thể làm sau).
- *Cập nhật theo ADR-23:* General không còn tài liệu, quiz, flashcards; nó chỉ trả lời câu hỏi chung và chỉ đường sang notebook môn hoặc Plan.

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
- **Hệ quả:** Tránh AI tạo notebook rác/trùng; giữ người dùng kiểm soát.
- *Cập nhật theo ADR-24:* khi tệp tải lên có vẻ thuộc một môn khác **đã có**, AI hỏi có chuyển sang notebook đó không.
  AI vẫn không tự tạo notebook mới.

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
- *Cập nhật theo ADR-22:* trên lịch Plan, thanh của mỗi mục mang màu của môn (không dùng teal), để nhìn tuần là biết thời gian chia cho môn nào.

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
- *Cập nhật theo ADR-26:* Study plan không còn ô "độ dài kế hoạch"; kế hoạch luôn là 7 ngày.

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

### ADR-22 · Bản nháp kế hoạch hiện thẳng trên lịch, dạng thanh thời gian
- **Bối cảnh:** Ở bước duyệt, bản nháp chỉ là danh sách ngày, giờ, số phút. Người dùng phải tự hình dung tuần của mình
  từ các con số, khó thấy ngày nào dày, buổi nào sát nhau, buổi nào trùng với lịch đã có.
- **Quyết định:**
  - Lịch tuần ở Plan đổi từ dải 7 ô có chấm màu sang **7 cột thời gian** (giống chế độ xem tuần của Google Calendar).
    Mỗi mục là một thanh: đặt theo giờ bắt đầu, cao theo số phút, màu theo môn, ghi tên môn.
  - Khi đang duyệt (bước 3), các buổi được tick trong bản nháp hiện thành **thanh viền đứt** bên cạnh lịch thật.
    Sửa giờ, bỏ tick trong danh sách thì thanh đổi theo ngay. Bấm *Approve* thì thanh viền đứt thành thanh liền.
  - Deadline là thanh màu mực, activity chỉ có viền, việc đã xong mờ đi.
  - Mỗi ngày tối đa 2 thanh chồng giờ nằm cạnh nhau; còn lại gom thành "+N more". Bấm vào ngày để xem đủ danh sách bên dưới.
  - Khung giờ tự co giãn theo các mục trong tuần (ít nhất 8h–18h). Thanh không bao giờ tràn ra ngoài cột.
- **Không làm:** kéo-thả thanh để đổi giờ (sửa giờ vẫn ở danh sách bên trái, vì ở đó có kiểm tra trùng giờ / ngày quá khứ);
  chế độ xem tháng; hiện chi tiết bản nháp trong danh sách sự kiện của ngày.
- **Hệ quả:** Không thêm endpoint, không đổi dữ liệu. Trên màn hẹp mỗi cột chỉ rộng ~45px nên chữ trên thanh bị cắt;
  tên đầy đủ, giờ và số phút xem khi rê chuột (title) hoặc trong danh sách.
- *Cập nhật theo ADR-27:* tuần luôn từ Thứ Hai tới Chủ nhật (không còn lấy ngày chọn làm giữa tuần); khung giờ cố định 00:00–24:00
  và cuộn dọc bên trong lịch, thay cho khung tự co giãn; "+N more" nằm ở tiêu đề ngày.
- *Cập nhật theo ADR-28:* thanh là nút; bấm hoặc Enter mở ô chi tiết (thay cho chỉ rê chuột), buổi học và activity có nút Delete ở đó.
- *Cập nhật theo ADR-29:* nút Expand mở lịch to hơn trong hộp thoại, chữ trên thanh đỡ bị cắt hơn.

### ADR-23 · General là chatbot chỉ đường; tài liệu và quiz chỉ có trong notebook môn
- **Bối cảnh:** General từng dùng tệp của mọi môn, tạo được quiz và kế hoạch. Như vậy có hai nơi làm cùng một việc,
  câu trả lời trộn tài liệu nhiều môn, và người dùng không biết nên hỏi ở đâu.
- **Quyết định:**
  - General **không có** cột Sources, tab Quiz, Flashcards, nút *Plan this course*. Mở `#/nb/general/quiz` sẽ về tab Notes.
    Chat ở General gửi `source_ids: []`.
  - Câu hỏi thuộc một môn → backend trả `route: "redirect"` + `course`; giao diện hiện banner mời chuyển chat sang notebook môn đó.
  - Câu hỏi về kế hoạch, lịch, deadline → `route: "redirect"` + `redirect: "plan"`; câu trả lời có nút *Open Plan*.
  - Còn lại → `route: "chat"`, trả lời như trợ lý bình thường, không trích dẫn.
- **Không làm:** tự chuyển người dùng sang notebook khác (luôn hỏi trước); trả lời câu hỏi môn học ngay tại General.
- **Hệ quả:** Mỗi việc chỉ có một chỗ: hỏi theo tài liệu ở notebook môn, lập kế hoạch ở Plan. Ô hỏi nhanh ở Home với "Ask in: Any notebook"
  gửi vào General, nên câu hỏi môn học từ Home giờ cần thêm một bước (bấm chuyển). Muốn hỏi thẳng thì chọn môn ở "Ask in".

### ADR-24 · Tệp tải lên có vẻ sai môn: hỏi người dùng, không tự chuyển
- **Bối cảnh:** Tải nhầm tệp Toán vào notebook Vật lý sẽ làm câu trả lời và quiz của Vật lý lẫn nội dung sai môn.
- **Quyết định:** `POST /api/sources` trả thêm `suggested_course` khi backend đọc tên + nội dung tệp và thấy nó thuộc một môn khác
  đang có. Giao diện mở hộp thoại với ba lựa chọn: **Move to <môn>** (`PATCH /api/sources/:id`, rồi mở notebook đó),
  **Keep here**, **Cancel upload** (`DELETE /api/sources/:id`). Nút được chọn sẵn là *Keep here*; nhấn Esc cũng là giữ lại.
- **Không làm:** tự chuyển hoặc tự xóa tệp; gợi ý tạo notebook mới cho môn chưa có (ADR-07).
- **Hệ quả:** Tệp được lưu trước khi hỏi, nên *Cancel* phải xóa nó. Mock chỉ đoán bằng từ khóa trong tên tệp (và nội dung với .txt/.md);
  backend thật nên phân loại theo nội dung và chỉ trả gợi ý khi đủ chắc – hỏi sai nhiều lần sẽ gây phiền.

### ADR-25 · Home lúc đầu chỉ hiện 4 panel
- **Bối cảnh:** Người dùng mới thấy cả 7 panel cùng lúc, trong khi câu hỏi của Home chỉ là "hôm nay làm gì trước?" (ADR-12).
- **Quyết định:** Mặc định hiện **Up next, Notebooks, Today, Study rhythm**. *Suggested for you*, *This week*, *Progress* ẩn sẵn,
  bật lại bằng nút **＋ Panel**. Layout đã lưu của người dùng cũ vẫn giữ nguyên.
- **Không làm:** chọn panel theo hành vi người dùng; hỏi người dùng chọn panel khi mới vào.
- **Hệ quả:** *Reset layout* cũng trở về 4 panel này. Gợi ý tài liệu chủ động (ADR-08) ít người thấy hơn lúc đầu;
  vẫn có ở tab *Resources* trong mỗi notebook.

### ADR-26 · Kế hoạch luôn chỉ lập cho 7 ngày tới
- **Bối cảnh:** Người dùng chọn được "next 7 days" hoặc "next 14 days" (ở Plan và Profile). Kế hoạch 14 ngày đặt buổi học
  vào tuần sau nữa, khi deadline và thời gian rảnh có thể đã đổi. Mock còn bắt đầu từ ngày mai, nên "7 ngày" thực ra là
  ngày mai tới hôm nay+7.
- **Quyết định:**
  - Kỳ kế hoạch cố định: **hôm nay tới hôm nay+6** (tính cả hai đầu). Hôm nay chỉ dùng khung rảnh còn ở phía trước giờ hiện tại.
  - Bỏ ô chọn *Plan for* ở Plan bước 1, thay bằng dòng chữ "Plans the next 7 days: today to <ngày>". Bỏ ô *Plan length* ở Profile → Study plan.
  - Chặn ở ba chỗ: bộ xếp lịch (`mockDraft`) chỉ đặt trong kỳ; `openDraft()` chỉ giữ mục trong kỳ (phòng backend trả thừa);
    khi sửa ngày trong bản nháp, ô ngày có `min`/`max` và `checkItem()` chặn duyệt với lỗi "Only the next 7 days can be planned".
    `POST /api/plan/drafts/:id/approve` kiểm tra lại và trả lỗi cùng câu đó.
  - `horizon_days` trong yêu cầu tạo nháp bị bỏ qua. Trong preferences nó luôn được đọc thành 7; kiểm tra hợp lệ vẫn nhận 14
    để dữ liệu đã lưu từ trước không bị lỗi khi lưu lại.
- **Không làm:** cho chọn số ngày khác; tự lập tiếp tuần sau khi tuần này hết; đổi khóa localStorage `sc.preferences`.
- **Hệ quả / đánh đổi:** Kế hoạch ngắn hơn nên ít buổi bị lỡ vì lịch thay đổi. Deadline xa hơn 7 ngày chỉ có buổi học khi
  người dùng lập kế hoạch lại vào tuần sau. Kỳ 7 ngày thường vắt qua hai tuần lịch (xem ADR-27).

### ADR-27 · Lịch tuần: Thứ Hai tới Chủ nhật, khung giờ cố định 00:00–24:00
- **Bối cảnh:** Lịch cũ lấy ngày đang chọn làm giữa tuần (3 ngày trước, 3 ngày sau), nên cột đầu đổi theo ngày bấm.
  Khung giờ tự co giãn (ít nhất 8h–18h) làm cùng một giờ nằm ở chỗ khác nhau giữa các tuần, và mục lúc 6h sáng làm cả lịch giãn ra.
- **Quyết định:**
  - Tuần luôn bắt đầu Thứ Hai, kết thúc Chủ nhật. Mở Plan là thấy tuần hiện tại (trừ khi đi tới từ nút *Show on calendar*,
    khi đó là tuần chứa ngày được chọn). Nút ‹ › đổi đúng một tuần.
  - Khung giờ luôn là 00:00–24:00, nhãn giờ mỗi 2 tiếng dạng `HH:00`. Vùng ngày cuộn dọc bên trong lịch (thấy khoảng 12 giờ),
    tiêu đề ngày dính ở trên khi cuộn. Trang không cuộn ngang.
  - Khi mở trang hoặc đổi tuần, vùng ngày cuộn tới 07:00, hoặc tới mục sớm nhất của tuần nếu mục đó sớm hơn.
  - "+N more" chuyển lên dưới số ngày ở tiêu đề, vì đáy cột (24:00) thường đang bị cuộn khuất.
  - Bản nháp 7 ngày vắt sang tuần sau: lịch mở ở tuần có ngày đầu của bản nháp; ở bước duyệt có dòng
    "Draft continues next week – use › to see the rest." Bấm › là thấy phần còn lại.
- **Không làm:** chọn ngày đầu tuần là Chủ nhật; xem 7 ngày trượt (luôn khớp bản nháp nhưng cột đầu đổi theo ngày); xem tháng;
  tự chuyển sang tuần sau để hiện phần còn lại của bản nháp.
- **Hệ quả / đánh đổi:** Cột đầu luôn là Thứ Hai và giờ luôn ở cùng một chỗ, dễ so các tuần. Đổi lại phải cuộn để thấy mục
  buổi tối, và xem hết một bản nháp thường phải bấm › một lần.

### ADR-28 · Người dùng tự xóa được buổi học và hoạt động trên lịch
- **Bối cảnh:** Đã duyệt một buổi học hay thêm một activity thì không gỡ được nữa; muốn bỏ chỉ có cách đánh dấu xong, làm sai số liệu tiến độ.
- **Quyết định:**
  - Xóa được: `kind` **study** (buổi học đã duyệt) và **activity** (người dùng tự thêm). **Không** xóa được deadline
    (đến từ môn học; Up next, phần thưởng và bộ xếp lịch dựa vào nó) và thanh bản nháp (bỏ bằng ô tick).
  - Thanh trên lịch giờ là nút. Bấm, chạm, hoặc Tab tới rồi Enter sẽ mở ô chi tiết (tên, loại, môn, ngày giờ, số phút)
    có nút **Delete**. Mỗi dòng xóa được trong danh sách dưới lịch cũng có nút thùng rác. Không phụ thuộc rê chuột.
  - Trước khi xóa hỏi lại bằng `confirm()` (giống xóa notebook): "Delete “<tên>” on <ngày>? This can't be undone."
    Bấm Cancel thì không có gì thay đổi.
  - Thêm `DELETE /api/events/:id` vào hợp đồng; deadline trả lỗi "Deadlines can't be deleted".
  - Xóa xong tải lại `/api/events`: thanh, danh sách, ô deadline cập nhật ngay; Home đọc lại khi mở nên Up next và Today cũng hết mục đó.
  - Mock lưu toàn bộ lịch ở localStorage, khóa **mới** `mock.events`, để xóa và duyệt vẫn còn sau khi tải lại trang.
    Khóa không bắt đầu bằng `sc.` nên nút *Clear settings on this device* không xóa lịch.
- **Không làm:** nút Undo trên thông báo (toast chưa có nút hành động); xóa nhiều mục một lúc; sửa mục từ ô chi tiết;
  lấy lại điểm thưởng của buổi đã xóa.
- **Hệ quả / đánh đổi:** Người dùng sửa được lịch của mình mà không phải đánh dấu xong sai. `confirm()` là hộp thoại của trình duyệt,
  không theo giao diện app. Buổi đã nhận thưởng mà bị xóa thì điểm vẫn giữ. Dữ liệu mẫu của mock giữ nguyên ngày của lần chạy đầu;
  xóa khóa `mock.events` để có lại dữ liệu mẫu theo ngày hôm nay.

### ADR-29 · Phóng to lịch trong hộp thoại
- **Bối cảnh:** Lịch ở Plan là cột bên phải, mỗi ngày rộng khoảng 45–60px, chữ trên thanh bị cắt.
- **Quyết định:** Nút **Expand** ở đầu lịch chuyển chính thẻ lịch vào một `<dialog>` gần toàn màn hình; mỗi giờ cao 44px thay vì 28px.
  Nút đổi thành **Close**; Esc cũng thu lại. Tuần đang xem, bộ lọc môn và giờ đang ở mép trên vùng cuộn được giữ khi phóng to và thu lại.
- **Không làm:** chế độ toàn chiều rộng trên trang (sẽ phải xếp lại cột bản nháp bên trái); hiện tên buổi học trên thanh khi phóng to.
- **Hệ quả / đánh đổi:** Dùng `<dialog>` gốc nên có sẵn Esc, khóa phần nền và giữ focus. Thông báo (toast) nằm dưới lớp nền
  của hộp thoại nên khi đang phóng to khó thấy thông báo "Deleted …".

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
- Đợt lịch dạng thanh + General + tệp sai môn + Home mặc định (ADR-22 → ADR-25), kèm sửa lỗi tên tệp bị cắt và ma trận Study rhythm lệch cột:
  kiểm chứng bằng Chrome DevTools ở 1440px, 1000px và 500px (cửa sổ trình duyệt không thu nhỏ hơn được) – tạo nháp → thanh viền đứt đúng ngày giờ,
  duyệt → thanh liền; 4 mục cùng giờ → 2 thanh + "+2 more", không thanh nào tràn cột; tên tệp 121 ký tự hiện đủ; nhãn ngày nằm đúng giữa ô;
  xóa localStorage → 4 panel, layout đã lưu vẫn giữ 7 panel; General: không có Sources/Quiz, câu hỏi môn → banner, câu hỏi kế hoạch → *Open Plan*;
  tải `graph_theory_proofs.pdf` vào Physics → hộp thoại, thử cả Move / Keep / Cancel. Không có lỗi JavaScript trên console.
- Đợt kế hoạch 7 ngày + lịch Thứ Hai–Chủ nhật 00:00–24:00 + xóa mục lịch + phóng to lịch (ADR-26 → ADR-29): viết cùng Claude Code; nhóm trả lời
  các câu hỏi thiết kế trước khi viết code (xóa được loại nào, hỏi lại bằng confirm, kiểu phóng to). Kiểm chứng bằng Chrome DevTools
  ở 1440px và 375px (giả lập thiết bị; cửa sổ thật không nhỏ hơn 500px): bản nháp không có mục sau hôm nay+6, kể cả khi gửi `horizon_days: 14`;
  cột đầu là Thứ Hai, cột cuối là Chủ nhật ở tuần hiện tại, tuần trước và tuần sau; nhãn 00:00 → 24:00, vùng ngày cuộn bên trong, trang không cuộn ngang;
  xóa bằng ô chi tiết và bằng nút trong danh sách, Cancel thì giữ, tải lại trang vẫn mất, deadline bị từ chối, Up next ở Home hết buổi lỡ đã xóa;
  Expand / Close / Esc giữ tuần và giờ đang xem. Lỗi duy nhất trên console là `favicon.ico` 404 (có từ trước).
