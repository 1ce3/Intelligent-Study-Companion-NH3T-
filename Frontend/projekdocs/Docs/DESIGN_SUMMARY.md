# Intelligent Study Companion: tóm tắt thiết kế

*CSC10014 Computational Thinking, 2026 · Track A: "Turn deadlines, progress, learning resources, and available time into an adaptive study plan." Ý cốt lõi: scheduling (xếp lịch), ranking (xếp hạng), retrieval (truy xuất), learner modeling (mô hình người học).*

Tài liệu này gom các ý thiết kế chính, lý do chọn, và cách các luồng chạy, để dùng khi viết báo cáo. Lý do chi tiết của từng quyết định nằm ở [DECISIONS.md](DECISIONS.md) (ADR-01 → ADR-29), luồng sử dụng ở [WORKFLOW.md](../../Projek/AI_study_assistant/WORKFLOW.md), hợp đồng với backend ở [shared/api.js](../../Projek/shared/api.js).

---

## 1. Bài toán nhóm chọn

**Người dùng.** Sinh viên đại học (persona: sinh viên năm 2 ngành Khoa học máy tính) học cùng lúc 4–6 môn, môn nào cũng có deadline, slide và ghi chú riêng.

**Vấn đề.** Sinh viên không thiếu thông tin mà thiếu **điểm bắt đầu**. Deadline nằm trên LMS, tài liệu nằm trong thư mục, thời gian rảnh nằm trong đầu. Ghi chú đầu tiên của nhóm viết: *"không biết bắt đầu từ đâu để hiệu quả"*. Kế hoạch tự lập bằng tay hỏng ngay khi lỡ một buổi.

**Hệ thống phải làm gì.** Mỗi ngày trả lời một câu: ***"Nên học gì tiếp, và tuần này còn kịp không?"*** Để trả lời, hệ thống ghép bốn đầu vào:

| Đầu vào | Lấy từ đâu trong hệ thống |
|---|---|
| Deadline | Mục lịch loại `deadline` |
| Tiến độ | Trạng thái mục lịch (todo / in progress / done), buổi học bị lỡ, kết quả quiz (dự kiến) |
| Tài liệu học | Sources tải lên từng notebook môn, và gợi ý từ nguồn đã kiểm duyệt |
| Thời gian rảnh | Lưới thời gian rảnh trong tuần, giới hạn mỗi ngày, độ dài buổi học (Profile → Study plan) |

**Không làm.**
- Không đổi lịch khi người dùng chưa duyệt (người dùng vẫn tự xóa được buổi học và hoạt động của mình).
- Không tự tạo hay xóa môn học.
- Không chấm bài.
- Không thay LMS.
- Không làm audio/video overview hay mind map: tốn kém và không phục vụ R1–R8.

---

## 2. Ánh xạ tư duy máy tính (CT)

Đề bài đưa ra chuỗi *understand → decompose → represent → decide → execute → verify → improve*. Mỗi bước ứng với một phần cụ thể của sản phẩm:

| Bước CT | Nhóm đã làm gì | Nằm ở đâu |
|---|---|---|
| **Understand** | Thu nhu cầu mơ hồ ("giúp tôi học") về một câu hỏi mỗi ngày và bốn đầu vào (mục 1) | Home: dòng dưới lời chào + Up next |
| **Decompose** | Tách trợ lý thành các năng lực: trả lời từ tài liệu (retrieval), lập kế hoạch tuần (scheduling), quyết định việc gấp (ranking), mô hình người học (độ tự tin, tiến độ), gợi ý tài liệu kèm lý do (ranking) | Mỗi việc một màn hình: Home, Notebook, Plan, Profile |
| **Represent** | Mô hình dữ liệu rõ ràng: môn = notebook; mục lịch có `kind`; thời gian rảnh là lưới 7×3; độ tự tin là số nguyên 1–5; kế hoạch là *bản nháp*, khác với mục lịch thật | Hợp đồng trong `shared/api.js` |
| **Decide** | Thuật toán tất định ở chỗ cần đúng (xếp lịch, nhắc việc, xếp hạng); LLM chỉ ở chỗ bài toán là ngôn ngữ (trả lời, tóm tắt, hỏi gợi mở) | Mục 4 |
| **Execute** | Bản nháp → người dùng duyệt → ghi vào lịch. Câu trả lời kèm route, model, trích dẫn | Plan bước 3, chat trong notebook |
| **Verify** | Kiểm tra hợp lệ ở client và server, danh sách "không xếp được", cảnh báo trùng giờ, trích dẫn mở được, cảnh báo nguồn lệch môn, hỏi lại khi tệp tải lên có vẻ sai môn, route từ chối | Mục 6 |
| **Improve** | 👍/👎 lưu kèm route và model; gợi ý bị 👎 bị ẩn và dùng để gợi ý tốt hơn; buổi bị lỡ được đưa vào bản nháp mới | Mục 7 |

---

## 3. Hệ thống gồm những gì

```
Home ──────── "làm gì tiếp?"   Up next (quy tắc xếp hạng) · Notebooks · Today · Study rhythm
                                (ẩn sẵn, bật lại được: Suggested for you · This week · Progress)
Notebook ──── "giúp tôi học"   Sources (phạm vi truy xuất) | Chat (Answer / Tutor) | Studio (quiz, flashcards, notes, resources)
  General ─── chatbot thường   không tài liệu, không quiz; chỉ đường sang notebook môn hoặc Plan
Plan ──────── "xếp vào lịch"   Sources → AI draft → You approve → Calendar (7 ngày tới) · deadline · lịch tuần Thứ Hai–Chủ nhật dạng thanh thời gian
Profile ───── "tôi là ai"      Profile (mô hình người học) · Study plan (thời gian rảnh) · Appearance · Data & privacy
                  │
                  ▼
        shared/api.js   ← tệp DUY NHẤT nói chuyện với backend (hợp đồng + mock)
```

**Vì sao mỗi môn một notebook (ADR-04).** Bản trước có bộ lọc môn chung ở sidebar, là một trạng thái ẩn ("deadline của tôi đâu rồi?"). Chia theo notebook thì ngữ cảnh luôn hiện rõ, và truy xuất chỉ chạy trên tệp của môn đó, nên ít trả lời nhầm nguồn ngay cả trước khi model chạy.

**Vì sao General không có tài liệu (ADR-23).** Nếu General cũng dùng tệp và tạo quiz thì có hai chỗ làm cùng một việc và câu trả lời trộn tài liệu nhiều môn. General chỉ trả lời câu hỏi chung; câu hỏi môn học được mời sang notebook môn, câu hỏi kế hoạch được chỉ sang Plan.

**Vì sao có trang Profile riêng.** Hai đầu vào của Track A là "thời gian rảnh" và "mô hình người học" trước đây không có chỗ trong giao diện; thời gian rảnh chỉ là một ô chữ tự do mà bộ xếp lịch không đọc chắc chắn được. Biến chúng thành dữ liệu có cấu trúc thì "AI đoán" trở thành "ràng buộc tính được".

---

## 4. Decide: thuật toán, và chỗ nào dùng AI

### 4.1 Bộ xếp lịch (R2: tất định, test được)

Bộ xếp lịch nằm ở `mockDraft()` trong `shared/api.js`; backend có thể chép nguyên.

```
INPUT  deadline D, nguồn đã chọn S, tùy chọn P = {availability[7][blocks], max_per_day, session_len, spaced_review},
       độ tự tin C[môn] ∈ 1..5; kỳ kế hoạch cố định 7 ngày: day = 0 (hôm nay) … 6 (ADR-26)
1  TASKS ← mỗi deadline d còn mở trong D: 1 buổi (2 buổi nếu C[d.môn] ≤ 2)
           mỗi nguồn s trong S: 1 buổi học (hạn = cuối kỳ kế hoạch)
2  RANK  ← sắp TASKS theo (hạn tăng dần, rồi C[môn] tăng dần)                    -- EDF, hòa thì môn yếu trước
3  với mỗi task trong RANK:                                                      -- đặt tham lam
       với day trong 0..6 khi day < task.hạn:
           slot ← khung rảnh đầu tiên trong ngày còn đủ session_len,
                  và tổng phút trong ngày + session_len ≤ max_per_day             -- nghỉ 5 hoặc 10 phút giữa các buổi
                  (hôm nay: chỉ khung bắt đầu sau giờ hiện tại)
           nếu có slot: đặt(task, day, slot); dừng
       nếu task là buổi học từ nguồn và bật spaced_review: thử đặt "Recall" ở day+1 và day+3 (nếu còn trong 0..6)
       nếu không đặt được: UNPLACED ← UNPLACED ∪ {task, lý do}                    -- không bao giờ bỏ qua im lặng
4  đặt một buổi quiz ôn tập 30 phút vào khung rảnh cuối cùng của kỳ kế hoạch
OUTPUT bản nháp = {items (mỗi mục có lý do đọc được), unplaced}
```

**Vì sao thiết kế như vậy.**
- **EDF (hạn sớm nhất trước)** là quy tắc kinh điển để giảm trễ hạn khi chỉ có một tài nguyên – ở đây là thời gian của sinh viên. Dễ giải thích: "việc này đứng đầu vì hạn sớm nhất."
- **Hòa thì xét độ tự tin** là mô hình người học đơn giản nhất mà vẫn thấy rõ tác dụng: môn yếu được xếp sớm hơn và thêm buổi.
- **Đặt tham lam** chạy khoảng O(số việc × số ngày × số khung), tức thì ở quy mô này. Cùng đầu vào cho cùng kết quả nên test được (R8). Một bộ giải ràng buộc đầy đủ sẽ phức tạp hơn mà người dùng không thấy khác biệt.
- **Danh sách `unplaced`** là bước kiểm chứng: không đủ thời gian thì hệ thống nói rõ và dẫn tới cài đặt cần sửa.
- **`reason` của từng mục** ghi đúng quy tắc đã đặt nó (vd "Due 2026-10-25 · you rated Discrete Math 2/5, so it gets an extra session"). Người dùng kiểm tra được kế hoạch thay vì tin mù quáng.

### 4.2 Các quy tắc tất định khác

| Năng lực | Quy tắc |
|---|---|
| **Up next** (xếp hạng) | Bản nháp chờ duyệt → buổi học bị lỡ → deadline quá hạn → deadline trong *N* ngày tới (N chỉnh ở Profile), hạn gần trước |
| **Kiểm tra trùng giờ** | Mục nháp trùng ngày giờ với mục lịch đã có thì cảnh báo (không chặn); ngày quá khứ, ngày sau hôm nay+6 hoặc thiếu tiêu đề thì chặn duyệt |
| **Kỳ kế hoạch** | Luôn 7 ngày: hôm nay tới hôm nay+6. Chặn ở bộ xếp lịch, khi mở bản nháp, khi sửa ngày và khi duyệt (ADR-26) |
| **Xếp lại buổi lỡ** | Mỗi buổi lỡ dời sang khung rảnh gần nhất, ghi "Moved from X to Y" |
| **Kiểm tra hợp lệ** | Tùy chọn được kiểm tra khoảng giá trị ở client *và* server (buổi ∈ {25,45,60,90}, giới hạn ngày 30–480 phút, độ tự tin 1–5, …) |
| **Vẽ lịch tuần** | Tuần từ Thứ Hai tới Chủ nhật, khung cố định 00:00–24:00, cuộn tới 07:00 hoặc mục sớm nhất. Mỗi mục là một thanh: vị trí theo giờ bắt đầu, chiều cao theo số phút; mục chồng giờ chia làn, tối đa 2 làn mỗi ngày, phần dư gom thành "+N more" (ADR-22, ADR-27) |
| **Xóa mục lịch** | Chỉ buổi học (`study`) và hoạt động (`activity`); deadline không xóa được. Luôn hỏi lại trước khi xóa (ADR-28) |

### 4.3 Chỗ dùng LLM, và vì sao chỉ ở đó (R4)

| Việc | Ai làm | Vì sao |
|---|---|---|
| Trả lời câu hỏi từ tài liệu của sinh viên | LLM + truy xuất (RAG) có trích dẫn | Hiểu và tổng hợp ngôn ngữ chính là bài toán |
| Chế độ Tutor (hỏi gợi mở) | LLM | Đặt câu hỏi dẫn dắt cần ngôn ngữ |
| Câu trả lời chung ở General | LLM, không truy xuất | Câu hỏi ngoài môn học, không có tài liệu để dựa vào |
| Câu tóm tắt kế hoạch, câu "Why" của gợi ý | LLM (tùy chọn) | Chỉ là cách diễn đạt; *quyết định* đã do quy tắc đưa ra |
| Buổi học vào khung nào, việc nào gấp | **Quy tắc** | Phải đúng, lặp lại được, giải thích được |
| Định tuyến (retrieval / planner / deadline / quiz / clarify / refuse / chat / redirect) | Router (quy tắc + bộ phân loại) | Hiện thành nhãn trên mỗi câu trả lời để quan sát được |
| Đoán môn của tệp tải lên | Bộ phân loại theo tên + nội dung | Chỉ để hỏi lại người dùng, không tự hành động (ADR-24) |

Đúng với nguyên tắc của đề bài: *"AI is one computational component, not the architecture."*

---

## 5. Các luồng

### 5.1 Hỏi một câu
1. Sinh viên hỏi ở Home ("Ask in": *Any notebook* = General, hoặc chọn một môn) hoặc ngay trong notebook môn.
2. Router chọn route.
3. **Trong notebook môn:** truy xuất chỉ chạy trên các nguồn đang tick của notebook đó. Câu trả lời hiện nhãn route, model đã dùng, trích dẫn bấm được, và cảnh báo nếu nguồn không khớp câu hỏi.
4. **Trong General:** không dùng tài liệu. Câu hỏi môn học → banner mời chuyển chat sang notebook môn đó; câu hỏi kế hoạch/deadline → nút *Open Plan*; còn lại trả lời như trợ lý thường.
5. Sinh viên có thể lưu câu trả lời vào ghi chú, đánh giá 👍/👎.

### 5.2 Lập kế hoạch tuần (con người duyệt, ADR-03)
```mermaid
flowchart LR
    P["Profile<br/>thời gian rảnh · giới hạn · độ tự tin"] --> S
    S["① Sources<br/>chọn tệp"] --> A["② Draft<br/>bộ xếp lịch + lý do"]
    A --> R["③ You approve<br/>thanh viền đứt trên lịch · bỏ tick · sửa · xem 'không xếp được'"]
    R -->|Approve| C["④ Calendar<br/>tạo / dời mục lịch, thanh thành nét liền"]
    R -->|Regenerate| A
    R -->|Discard| S
```
Lịch **chỉ** đổi khi bấm Approve. Các app tự xếp lịch hay bị chê vì âm thầm xáo trộn lịch, nên "nháp trước" là thao tác cốt lõi. Ở bước ③ bản nháp hiện thẳng trên lịch tuần thành thanh viền đứt cạnh lịch thật, nên sinh viên thấy ngay ngày nào dày, buổi nào sát nhau, thay vì đọc một danh sách ngày giờ (ADR-22).

Bản nháp luôn cho 7 ngày tới, từ hôm nay tới hôm nay+6 (ADR-26). Lịch tuần chạy từ Thứ Hai tới Chủ nhật, nên trừ khi hôm nay là Thứ Hai, bản nháp vắt sang tuần sau; bước ③ ghi "Draft continues next week – use › to see the rest." (ADR-27).

Sau khi duyệt, sinh viên vẫn tự gỡ được một buổi học hay hoạt động: bấm thanh trên lịch (hoặc nút thùng rác ở danh sách dưới lịch) → **Delete** → xác nhận. Deadline không gỡ được (ADR-28). Nút **Expand** mở lịch to hơn trong hộp thoại; **Close** hoặc Esc thu lại (ADR-29).

### 5.3 Bị chậm rồi bắt kịp (phần "thích ứng")
1. Một buổi học qua ngày mà chưa đánh dấu xong.
2. Up next hiện "1 missed study session".
3. **Reschedule** tạo một *bản nháp* dời buổi đó sang khung rảnh gần nhất.
4. Sinh viên duyệt; mục lịch cũ được cập nhật, không bị nhân đôi.

### 5.4 Cài đặt một lần, kế hoạch tốt hơn
1. Ở Profile → Study plan, sinh viên đánh dấu thời gian rảnh trên lưới 7 ngày × 3 khung. Trang hiện ngay "24 h free per week · the planner will use at most 14 h because of your daily limit".
2. Ở Profile → Profile, sinh viên tự đánh giá độ tự tin từng môn.
3. Plan bước 1 tóm tắt các đầu vào này ("Free on Mon–Sun · 45-min sessions, up to 2 h a day · Extra time for Discrete Math") kèm link để sửa, và ghi rõ kỳ kế hoạch: "Plans the next 7 days: today to <ngày>".

### 5.5 Tải tệp vào notebook
1. Sinh viên bấm *Add file* trong notebook môn.
2. Backend lưu tệp và, nếu thấy tệp thuộc một môn khác đang có, trả `suggested_course`.
3. Giao diện hỏi: **Move to <môn>** / **Keep here** / **Cancel upload**. Không có gì bị chuyển hay xóa khi người dùng chưa bấm (ADR-24).

---

## 6. Độ tin cậy, quyền riêng tư, thiết kế có trách nhiệm (R7)

- **Kiểm tra hai phía.** Frontend không tin chính nó: tùy chọn, tệp đính kèm (tối đa 5 tệp × 10 MB, đúng loại) và mục nháp đều được kiểm tra, backend phải kiểm tra lại.
- **Không lỗi im lặng.** Lỗi API hiện thành thông báo, request quá 30 giây thì hủy, việc không xếp được được liệt kê, không có đoạn trích thì nói rõ thay vì bịa.
- **Có căn cứ.** Câu trả lời trong notebook môn có trích dẫn. Không tìm thấy đoạn liên quan thì backend trả không trích dẫn và nói rõ. Câu hỏi lệch môn thì cảnh báo; tệp tải lên lệch môn thì hỏi lại. General không trích dẫn vì không dùng tài liệu.
- **Chống lạm dụng.** Tin nhắn chèn lệnh (prompt injection) hoặc đòi thông tin đăng nhập đi vào route `refuse`. Gợi ý chỉ là link https từ tên miền đã kiểm duyệt, chỉ mở khi bấm, luôn hiện tên miền.
- **Quyền dữ liệu.** Data & privacy liệt kê dữ liệu được lưu, cho tải JSON một lần bấm, và xóa cài đặt trên thiết bị. Cài đặt giao diện chỉ nằm trên thiết bị, không gửi lên server. Buổi học và hoạt động trên lịch xóa được từng mục, có hỏi lại trước (ADR-28).
- **Trợ năng.**
  - Cỡ chữ phóng to mọi chữ, tới khoảng 1,3 lần.
  - Phông "Readable" dùng Atkinson Hyperlegible, thiết kế cho người thị lực kém.
  - Có chủ đề sáng, tối, theo hệ thống.
  - Giảm chuyển động theo cài đặt hệ điều hành, hoặc bật cứng trong app.
  - Mọi chữ đạt tương phản 4,5:1.

---

## 7. Điểm đo lường (R8)

Thiết kế tạo ra dữ liệu đo được:

| Chỉ số | Lấy từ |
|---|---|
| Tỉ lệ hữu ích theo route và model | Log 👍/👎 (`POST /api/feedback`) |
| Tỉ lệ chấp nhận gợi ý | Phản hồi gợi ý; 👎 thì ẩn |
| Độ khả thi của kế hoạch: % deadline có ít nhất một buổi trước hạn; số việc không xếp được | Đầu ra bộ xếp lịch (tất định, test hồi quy được) |
| Mức chấp nhận kế hoạch: mục giữ lại so với mục bị bỏ tick hoặc sửa trước khi duyệt | Dữ liệu gửi khi Approve so với bản nháp |
| Bắt kịp: buổi lỡ được xếp lại rồi hoàn thành | Lịch sử mục lịch |
| Độ chính xác đoán môn của tệp: số lần người dùng chọn Move so với Keep | Log lựa chọn trong hộp thoại tệp sai môn (cần backend lưu) |

Bộ xếp lịch cho cùng kết quả với cùng đầu vào, nên một bộ kịch bản cố định (tuần bình thường, tuần quá tải, không có giờ rảnh, môn yếu) kèm kết quả mong đợi có thể làm bộ benchmark cho planner.

---

## 8. Thiết kế giao diện: vì sao trông như vậy

- **Từ "dashboard AI chung chung" sang công cụ học yên tĩnh (ADR-12).** Nhóm rà bản đầu bằng ba bộ skill thiết kế mã nguồn mở (skills của Emil Kowalski, Impeccable, Taste-skill). Bộ đo tự động tìm ra các dấu hiệu quen thuộc của giao diện do AI sinh: gradient tím, chữ gradient, emoji làm icon, thẻ phát sáng. Nhóm thay bằng phong cách giấy và mực.
- **Một màu nhấn (teal), chỉ dùng cho dữ liệu học:** ma trận Study rhythm, tiến độ, khung giờ rảnh. Màu đỏ chỉ dành cho việc quá hạn.
- **Mỗi môn có một màu nhạt riêng**, như bìa vở màu, để nhận ra môn ở mọi chỗ. Trên lịch Plan, thanh của mỗi mục mang màu môn, nên nhìn tuần là thấy thời gian chia cho môn nào (ADR-22).
- **Lời chào trả lời câu hỏi của màn hình**, vd "Good evening, Nguyễn. Thursday, October 22, 1 missed study session." – không phải lời chào trang trí.
- **Home lúc đầu chỉ có 4 panel** (Up next, Notebooks, Today, Study rhythm); phần còn lại bật bằng *＋ Panel* (ADR-25).
- **Chuyển động chỉ để phản hồi** (bấm nút, menu, tin nhắn mới), luôn dưới 300 ms. Mở Home không có hiệu ứng vì trang này được mở nhiều lần mỗi ngày.
- **Cài đặt nói rõ nó ảnh hưởng gì.** Mỗi cài đặt ở Profile ghi nó tác động tới đâu ("Scheduling → …", "Learner model → …") và xem trước kết quả, để thấy rõ liên hệ giữa giao diện và thuật toán.

---

## 9. Nghiên cứu: so sánh với sản phẩm khác, và các lỗ hổng

### 9.1 Công cụ tham khảo (mẫu đã dùng hoặc bỏ)

| Công cụ | Học được gì | Nhóm làm gì |
|---|---|---|
| NotebookLM, ChatGPT Projects | Ngữ cảnh và nguồn theo dự án | Mỗi môn một notebook; nguồn đang tick = phạm vi truy xuất |
| ChatGPT Study mode, Gemini Guided Learning | Hỏi gợi mở có ích, nhưng ép buộc thì gây khó chịu | Tutor là nút bật/tắt; mặc định chỉnh ở Profile |
| Google Calendar | Xem tuần bằng thanh theo giờ, thấy ngay ngày nào dày | Lịch Plan dạng thanh; bản nháp là thanh viền đứt |
| Motion, Reclaim | Tự xếp lịch quanh deadline; bị chê vì tự xáo trộn lịch | Nháp → duyệt |
| MyStudyLife | Năm học, thời khóa biểu xoay vòng, nhắc nhở | Cài đặt khoảng nhắc; thời khóa biểu lớp học là lỗ hổng (bên dưới) |
| Notion | Ba phông trang (Default / Serif / Mono), "small text", toàn chiều rộng | Default / Readable / Serif và 4 cỡ chữ. Bỏ Mono vì với app này nó chỉ để trang trí |
| Anki (FSRS) | Ôn tập xếp theo tỉ lệ nhớ mục tiêu | Hiện có buổi "Recall" ngắt quãng; xếp lịch flashcard thật là lỗ hổng |

### 9.2 Cơ sở khoa học học tập
- Dunlosky và cộng sự (2013) đánh giá **practice testing** (tự kiểm tra) và **distributed practice** (học ngắt quãng) là hai kỹ thuật duy nhất "high-utility". Tô đậm và đọc lại bị đánh giá thấp. Vì vậy bộ xếp lịch thêm buổi Recall và quiz tự kiểm tra hằng tuần thay vì buổi "đọc lại".
- Buehler, Griffin & Ross (1994): sinh viên làm xong luận văn trung bình sau khoảng 55 ngày so với dự đoán 34 ngày; chỉ khoảng 30% xong đúng ước tính của mình. Ước lượng thời gian của sinh viên cần được hiệu chỉnh (lỗ hổng 3).

### 9.3 Lỗ hổng: các ý cốt lõi mới làm được một phần

Xếp theo giá trị cho Track A và rubric:

| # | Còn thiếu | Ý cốt lõi | Vì sao quan trọng | Cách làm đề xuất |
|---|---|---|---|---|
| 1 | **Mô hình người học từ bằng chứng**, không chỉ tự đánh giá | Learner modeling | Tự đánh giá dễ lệch; kết quả quiz là bằng chứng thật | Lưu kết quả quiz theo môn/chủ đề, cập nhật mức thành thạo sau mỗi câu (trung bình trượt trước; Bayesian Knowledge Tracing nếu kịp). Dùng thay, hoặc trộn với, độ tự tin khi xét hòa |
| 2 | **Flashcard lặp lại ngắt quãng** (Again / Good / Easy) | Scheduling + learner modeling | Học ngắt quãng là kỹ thuật high-utility; flashcard hiện không có "trí nhớ" | SM-2 tất định: khoảng cách tăng sau mỗi "Good". Ví dụ R2 rất tốt, có unit test |
| 3 | **Ước lượng công sức và hiệu chỉnh "planning fallacy"** | Scheduling | Deadline nào cũng được 1–2 buổi bất kể lớn nhỏ | Hỏi "mất bao nhiêu giờ?" cho mỗi deadline; ghi thời gian thật so với ước tính; nhân ước tính sau với tỉ lệ riêng của sinh viên |
| 4 | **Trọng số deadline** (vd % điểm) | Ranking | Quiz 5% và đồ án 40% cùng hạn hiện bị xếp ngang nhau | Giữ EDF làm khóa chính; trọng số làm khóa phụ trước độ tự tin. Tổng có trọng số thuần có thể đẩy việc gấp xuống dưới việc quan trọng nhưng còn xa |
| 5 | **Điểm danh sau mỗi buổi** (xong / một phần / bỏ) | Vòng thích ứng | "Thích ứng" hiện chỉ là xếp lại buổi lỡ | Một chạm để điểm danh; "một phần" tạo việc tiếp theo trong bản nháp sau |
| 6 | **Giờ bận cố định** (thời khóa biểu, đi làm) | Ràng buộc xếp lịch | Lưới thời gian rảnh còn thô; giờ học trên lớp lặp lại | Mục bận lặp lại, trừ khỏi khung rảnh (xoay vòng kiểu MyStudyLife là tùy chọn) |
| 7 | **Nhập deadline** (LMS / iCal) | Truy xuất dữ liệu có cấu trúc | Gõ tay deadline dễ sai; LMS có trong ghi chú ban đầu của nhóm | Nhập tệp `.ics` thành mục `deadline`, hiện nguồn gốc |
| 8 | **Bộ benchmark cho planner** | Đánh giá (R8) | Rubric dành 10% cho kiểm thử | 10–15 kịch bản cố định kèm bản nháp mong đợi; chạy sau mỗi thay đổi |

Mục 1–4 cho nhiều bằng chứng "tư duy máy tính" nhất với ít code nhất, vì mỗi mục là một thuật toán nhỏ, giải thích được, đầu vào đầu ra rõ ràng.

### 9.4 Gamification (giai đoạn 1)

Đây là **phần mở rộng của nhóm**, đề bài không yêu cầu. Ý chính:
- Xong một buổi học hoặc deadline → làm **quiz ôn tập ngắn** về môn đó → đạt ≥ 70% thì được cộng điểm → đủ điểm thành hộp → mở hộp ra vật phẩm cho avatar.
  Quiz là *practice testing* (§9.2) và là bằng chứng tiến độ thật, lấp một phần lỗ hổng §9.3 mục 5.
- **Mọi quy tắc chạy ở server** (R7): đáp án không gửi về trình duyệt; server chấm, tính điểm, giữ hạn mức. — [ADR-15](DECISIONS.md)
- **Điểm theo công thức tất định** (R2) từ thời lượng, độ gần hạn và lượng tài liệu, kèm lời giải thích `points_why`. — [ADR-16](DECISIONS.md)
- **15 điểm (≈ 3 việc) = 1 hộp, tối đa 1 hộp/ngày; 2 lượt quiz mỗi việc; activity không được thưởng** (R7, chống lạm dụng). — [ADR-17](DECISIONS.md)
- **Hộp có độ hiếm, không ra đồ trùng; chưa có cửa hàng.** — [ADR-18](DECISIONS.md)

### 9.5 Avatar và Community (giai đoạn 2–3)
- **Avatar mèo** vẽ bằng SVG theo bản phác thảo nhân vật; người dùng mặc đồ lấy từ hộp. Server chỉ lưu id đồ đang mặc và kiểm tra sở hữu (R7). — [ADR-19](DECISIONS.md)
- **Community**: chia sẻ **bản sao** tệp + ghi chú của một notebook (có tác giả, ngày, thẻ môn, loại – nguồn gốc theo R3),
  không bao giờ kèm lịch/kế hoạch/chat. Người khác lưu về nhóm *Community notebooks* và hỏi đáp / làm quiz trên đó mà không phải tải lại tài liệu. — [ADR-20](DECISIONS.md)
- **Top rated** dùng trung bình Bayes – công thức xếp hạng tất định, test được (R2, ý "ranking" của Track A). — [ADR-21](DECISIONS.md)

---

## 10. Giới hạn
- Mọi dữ liệu ở frontend đến từ backend giả (`shared/api.js`). Logic xếp lịch là thật; câu trả lời chat là câu viết sẵn; đoán môn của tệp chỉ dựa vào từ khóa.
- Lưới thời gian rảnh có ba khung 3 giờ cố định mỗi ngày – cố ý làm thô cho bản đầu.
- Độ tự tin là tự đánh giá (lỗ hổng 1).
- Chưa có thông báo ngoài app.
- Lịch Plan chỉ có chế độ xem tuần; trên màn hẹp chữ trên thanh bị cắt (bấm thanh để xem chi tiết, hoặc dùng *Expand*).
- Kế hoạch chỉ 7 ngày; deadline xa hơn chỉ có buổi học khi lập kế hoạch lại tuần sau.
- Mock lưu lịch ở localStorage (`mock.events`), cùng với tùy chọn học và layout Home; các dữ liệu khác của mock (chat, ghi chú, phần thưởng…) vẫn mất khi tải lại trang.

## Nguồn
- Dunlosky, J. et al. (2013). *Improving Students' Learning With Effective Learning Techniques.* Psychological Science in the Public Interest. DOI 10.1177/1529100612453266. Tóm tắt: [APS press release](https://www.psychologicalscience.org/news/releases/which-study-strategies-make-the-grade.html)
- Buehler, R., Griffin, D., Ross, M. (1994). *Exploring the "planning fallacy".* [PDF](https://bear.warrington.ufl.edu/brenner/mar7588/Papers/buehler-et-al-1994.pdf) · [tổng quan](https://en.wikipedia.org/wiki/Planning_fallacy)
- Bayesian Knowledge Tracing: [pyBKT paper](https://arxiv.org/pdf/2105.00385)
- FSRS / tỉ lệ nhớ mục tiêu: [fsrs4anki wiki](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-optimal-retention)
- Hạn sớm trước so với ưu tiên có trọng số: [Taskwarrior urgency](https://taskwarrior.org/docs/urgency/)
- Atkinson Hyperlegible: [Wikipedia](https://en.wikipedia.org/wiki/Atkinson_Hyperlegible)
- Kiểu phông trang của Notion: [Notion help](https://www.notion.com/he/help/customize-and-style-your-content)
- Thời khóa biểu xoay vòng của MyStudyLife: [help centre](https://care.mystudylife.com/en/articles/9502625-how-to-set-up-a-rotating-schedule-in-mystudylife)
- WCAG 1.4.12 Text Spacing: [Deque](https://dequeuniversity.com/resources/wcag2.1/1.4.12-text-spacing)
