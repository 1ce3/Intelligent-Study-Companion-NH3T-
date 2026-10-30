# Luồng sử dụng & lý do thiết kế (Version 2)

## Hành trình của sinh viên

```mermaid
flowchart LR
    H["Home<br/>nhắc nhở + hỏi nhanh"] -->|chọn môn / Ask in| N["Notebook môn học<br/>Sources · Chat · Studio"]
    H -->|Reschedule / Today| P["Plan<br/>duyệt kế hoạch · lịch"]
    N -->|AI đề xuất kế hoạch<br/>hoặc 'Plan this course'| P
    N -->|Quiz / Flashcards / Notes| N
    P -->|buổi học hôm nay| H
    H -->|Ask in: Any notebook| G["General<br/>chatbot thường"]
    G -->|câu hỏi môn học| N
    G -->|câu hỏi kế hoạch| P
```

Home là **bệ phóng**: xem nhanh việc gấp, hỏi nhanh, rồi đi vào một **chế độ**. Sidebar luôn hiện nên đổi chế độ chỉ cần một click, và mỗi chế độ có URL riêng nên nút Back của trình duyệt dùng được.

## Các chế độ

| Chế độ | URL | Nội dung |
|---|---|---|
| **Home** | `#/home` | Lời chào (kèm việc gấp nhất hôm nay) + ô hỏi nhanh (chọn notebook "Ask in", model, Answer/Tutor, đính kèm). Panel kéo-thả/ẩn được. Mặc định chỉ hiện 4 panel: **Up next** (quá hạn, sắp tới hạn trong N ngày, buổi học bị lỡ → *Reschedule*, bản nháp chờ duyệt), **Notebooks** (lối vào từng môn), **Today**, **Study rhythm** (mọi môn × 12 ngày gần nhất). Bật thêm bằng **＋ Panel**: *Suggested for you* (video / bài báo / phương pháp học do agent gợi ý, kèm lý do, Like/Dislike/Bookmark), *This week*, *Progress*. |
| **Notebook** | `#/nb/<id>[/<tab>]` | Mỗi môn một notebook; tạo mới bằng nút **＋** cạnh "My notebooks", xóa bằng 🗑 trên thanh tiêu đề. Trái: Sources của môn + danh sách chat. Giữa: hội thoại (mỗi câu trả lời có 📌, 👍/👎). Phải: **Studio** (Quiz, Flashcards, Notes, Resources, *Plan this course*) và khung xem trích dẫn. Thanh tiêu đề: ẩn/hiện cột Sources, Studio, **Focus** (phím `]`). Màn hẹp: chuyển cột bằng thanh Sources / Chat / Studio. |
| **General** | `#/nb/general` | Chatbot thường, **không** có Sources, Quiz, Flashcards, *Plan this course*. Câu hỏi môn học → banner mời chuyển sang notebook môn; câu hỏi kế hoạch/deadline → nút *Open Plan*; còn lại trả lời bình thường, không trích dẫn. Studio chỉ còn Notes và Resources. |
| **Plan** | `#/plan` | Tạo kế hoạch 4 bước có xác nhận, luôn cho 7 ngày tới; lịch tuần Thứ Hai–Chủ nhật dạng cột thời gian 00:00–24:00 (mỗi mục là một thanh màu theo môn, bản nháp là thanh viền đứt; bấm thanh để xem chi tiết hoặc xóa); nút *Expand* phóng to lịch; danh sách deadline; bộ lọc môn cục bộ. |
| **Profile › Avatar & rewards** | `#/profile/rewards` | Avatar mèo + chọn đồ để mặc (biểu cảm / mũ / áo), thanh *Next box*, hạn mức hộp hôm nay, mở hộp. Xem mục *Gamification* và *Avatar* bên dưới. |
| **Community** | `#/community` | Duyệt notebook người khác chia sẻ (tìm, lọc môn / loại, Top rated / Newest), xem chi tiết, đánh giá, lưu vào thư viện, báo cáo; **Share a notebook**. Notebook đã lưu nằm ở nhóm *Community notebooks* trong sidebar, mở tại `#/nb/c<id>`. |

## Học hỏi từ các study agent hiện hành

| Sản phẩm | Điểm mạnh | Đã áp dụng |
|---|---|---|
| NotebookLM | Notebook theo chủ đề; Sources · Chat · Studio; trích dẫn mở đúng đoạn; lưu câu trả lời thành ghi chú | Notebook theo môn, bố cục 3 cột, khung xem trích dẫn, 📌 Save to notes |
| ChatGPT Projects / Study mode | Ngữ cảnh theo dự án; bật/tắt chế độ học giữa chừng | Nút **Answer ↔ Tutor** trong ô chat |
| Gemini Guided Learning / Claude Learning mode | Hỏi gợi mở; nhưng Socratic quá cứng gây khó chịu | Tutor là tùy chọn, mặc định Answer, nhớ lựa chọn |
| Motion / Reclaim | Tự xếp lịch quanh deadline; **bị chê vì tự xáo trộn lịch** | "Reschedule" chỉ tạo **bản nháp** → người dùng duyệt |
| Google Calendar | Xem tuần bằng thanh theo giờ, thấy ngay ngày nào dày | Lịch Plan dạng thanh; bản nháp hiện thẳng trên lịch trước khi duyệt |
| MyStudyLife | Nhắc deadline | Widget **Up next** theo quy tắc tất định |
| Quizlet Learn / Knowt / Khanmigo | Học thích ứng, lặp lại ngắt quãng, mức thành thạo | *Để giai đoạn sau* (xem cuối tệp) |

### Những gì cố ý KHÔNG làm
- **Màn "chọn chế độ" bắt buộc** – thêm một click mỗi lần mở app; sidebar + Home đã đủ.
- **Bộ lọc môn toàn cục** (bản cũ) – là trạng thái ẩn khiến người dùng tưởng mất dữ liệu. Ngữ cảnh môn giờ đến từ notebook đang mở; Plan có bộ lọc riêng, hiện rõ.
- **Trang Practice riêng** – quiz/flashcards luôn sinh từ nguồn của một môn nên nằm trong Studio của notebook môn.
- **Tài liệu và quiz ở General** – sẽ thành chỗ thứ hai làm cùng việc và trộn tài liệu nhiều môn; General chỉ chỉ đường (ADR-23).
- **Hiện tất cả panel cho người dùng mới** – Home chỉ cần trả lời "hôm nay làm gì trước"; panel khác bật khi cần (ADR-25).
- **Chọn độ dài kế hoạch (7 / 14 ngày)** – kế hoạch dài đặt buổi học vào lúc deadline và giờ rảnh có thể đã đổi; luôn 7 ngày (ADR-26).
- **Audio/video overview, mind map** – tốn kém, không phục vụ yêu cầu R1–R8.

## Tạo kế hoạch có xác nhận

```mermaid
flowchart LR
    S["① Sources<br/>chọn nguồn + ràng buộc"] --> A["② AI draft<br/>POST /api/plan/drafts<br/>7 ngày: hôm nay … hôm nay+6"]
    A --> R["③ You approve<br/>bỏ tick / sửa ngày giờ"]
    R -->|Approve| C["④ Calendar<br/>tạo mới / dời event"]
    R -->|Regenerate| A
    R -->|Discard| S
    CH["Chat trong notebook môn: route planner"] --> R
    NB["Notebook: Plan this course"] --> R
    UN["Home Up next: Reschedule"] --> R
```

- Lịch **chỉ** thay đổi khi bấm *Approve* – AI đề xuất, người dùng quyết định.
- Kế hoạch luôn cho **7 ngày tới**, từ hôm nay tới hôm nay+6; bước ① ghi "Plans the next 7 days: today to <ngày>" (ADR-26).
- Ở bước ③ bản nháp hiện **ngay trên lịch tuần**: mỗi buổi là một thanh viền đứt, đặt theo giờ, cao theo số phút, màu theo môn,
  nằm cạnh lịch thật. Bỏ tick hay sửa giờ trong danh sách thì thanh đổi theo. Lịch tự nhảy tới tuần có ngày đầu tiên của bản nháp;
  nút *Show on calendar* cuộn tới lịch. Duyệt xong, thanh viền đứt thành thanh liền.
- Lịch tuần luôn từ Thứ Hai tới Chủ nhật, khung giờ cố định 00:00–24:00, cuộn dọc bên trong lịch; mở trang hay đổi tuần thì cuộn tới 07:00
  (hoặc mục sớm nhất nếu sớm hơn). Bản nháp vắt sang tuần sau thì bước ③ ghi "Draft continues next week – use › to see the rest." (ADR-27).
- Một ngày có quá 2 mục chồng giờ thì phần dư gom thành "+N more" dưới số ngày; bấm vào ngày để xem đủ danh sách.
- Bước ③ tự kiểm tra (tất định): thiếu tiêu đề / ngày quá khứ / ngày sau hôm nay+6 (chặn), trùng giờ (cảnh báo).
- Bấm (hoặc Tab tới rồi Enter) một thanh để mở ô chi tiết. Buổi học và activity có nút **Delete** ở đó và nút thùng rác ở danh sách dưới lịch;
  xóa luôn hỏi lại. Deadline không xóa được (ADR-28).
- Nút **Expand** mở lịch to hơn trong hộp thoại; **Close** hoặc Esc thu lại, giữ nguyên tuần và giờ đang xem (ADR-29).
- Bản nháp xếp lại buổi lỡ hiện "Moved from … → …" và khi duyệt sẽ **cập nhật** event cũ, không nhân đôi.
- General không tạo bản nháp: hỏi về kế hoạch ở General sẽ được chỉ sang trang Plan.

## Gợi ý tài liệu chủ động ("Suggested for you" / Studio → Resources)
- Agent đề xuất video, bài báo, trang thông tin và **phương pháp học** liên quan tới môn, deadline sắp tới, buổi học bị lỡ.
- Mỗi thẻ: icon + tên loại (Video, Article, Study method, Website), tên miền, thời lượng, **"Why:" lý do gợi ý**.
- Like = ưu tiên loại này · Dislike = ẩn ngay và học để gợi ý tốt hơn · Bookmark = lưu vào ghi chú của notebook môn đó.
- Link chỉ mở khi người dùng bấm (tab mới, `noopener`); backend chỉ trả URL https từ nguồn đã kiểm duyệt.

## Không gian làm việc
- Dùng toàn bộ chiều rộng màn hình.
- **Sidebar** thu thành dải icon: nút thu gọn ở đầu sidebar hoặc phím `[`.
- **Notebook**: ẩn cột Sources / Studio bằng nút trên thanh tiêu đề; **Focus** (phím `]`) chỉ còn khung chat ở giữa.
- Các lựa chọn này được nhớ (localStorage).

## Chuyển động (animation)
Chuyển động chỉ để **phản hồi** (ADR-12): chuyển trang nhẹ (View Transitions), nút "lún" khi bấm, menu/hộp thoại mở,
widget trượt vào chỗ khi thả, tin nhắn mới trượt lên, "đang trả lời" là 3 chấm, hàng mới (kết quả quiz, mục nháp) xuất hiện lần lượt.
Mở Home không có màn "trình diễn". Tất cả dưới 300ms và tự tắt khi hệ điều hành bật *Reduce motion*.
Mã: mục MOTION cuối `style.css` + `js/motion.js`.

## Ô chat (composer)
Dùng chung cho Home và Notebook.
- **Ask in** (chỉ ở Home): *Any notebook* → gửi vào General; câu hỏi môn học sẽ có banner "Move to <môn> notebook", câu hỏi kế hoạch có nút *Open Plan*. Chọn một môn → gửi thẳng vào notebook môn đó.
- **Model**: từ `GET /api/models`; nhớ lựa chọn.
- **Answer / Tutor**: Tutor = hướng dẫn từng bước bằng câu hỏi.
- **Đính kèm**: nút kẹp giấy, kéo-thả, hoặc dán ảnh. Tối đa 5 tệp × 10MB. Đính kèm chỉ cho một tin nhắn; Sources là thư viện lâu dài của môn.

## Panel (Home)
- Kéo bằng tay nắm (6 chấm, chuột/cảm ứng) hoặc phím mũi tên khi focus tay nắm; thả tay thì panel trượt vào chỗ mới; X để ẩn; **＋ Panel** để hiện lại; **Reset layout** về 4 panel mặc định.
- Layout lưu qua `PUT /api/me/layout` (mock: localStorage). Người dùng đã có layout lưu thì giữ nguyên layout đó.

## "Nếu tải nhầm hoặc tick nhầm tệp thì sao?"
**Tải nhầm môn.** Sau khi tải tệp, nếu backend thấy tệp thuộc một môn khác đang có (`suggested_course`), giao diện hỏi:
**Move to <môn>** (chuyển tệp rồi mở notebook đó) / **Keep here** / **Cancel upload** (xóa tệp vừa tải).
Không có gì bị chuyển hay xóa khi người dùng chưa bấm; Esc = giữ lại. Mock đoán bằng từ khóa trong tên tệp (và nội dung với .txt/.md).

**Tick nhầm khi hỏi.** Giao diện ngăn trường hợp thường gặp (mỗi notebook chỉ thấy tệp của môn đó), nhưng **backend vẫn phải là lưới an toàn** (R5/R7):
1. Chỉ truy xuất trong `source_ids` được gửi (General luôn gửi danh sách rỗng).
2. Nếu câu hỏi lệch chủ đề với nguồn/môn: trả lời kèm `warning`, hoặc `route: "clarify"`.
3. Không trình bày câu trả lời như có căn cứ khi không tìm thấy đoạn liên quan; trả `citations: []` và nói rõ.

Ví dụ có sẵn trong mock: `shared/api.js`, hàm `mockChat` và `POST /api/sources`.

## Gamification (giai đoạn 1): phần thưởng có kiểm chứng bằng quiz
Học xong một việc → chứng minh bằng một quiz ngắn → được cộng điểm → đủ điểm thành hộp → mở hộp ra vật phẩm cho avatar.
Lý do từng quyết định: `Docs/DECISIONS.md` ADR-15 → ADR-18. Hợp đồng endpoint: khối "Phần thưởng" trong `shared/api.js`.

```mermaid
flowchart LR
    D["Tick xong buổi học / deadline<br/>(Plan hoặc Home › Today)"] --> E{"Đủ điều kiện?<br/>study/deadline, có môn,<br/>chưa nhận, còn lượt"}
    E -->|không| X["Không mời<br/>(hoặc báo lý do)"]
    E -->|có| Q["Quiz ôn tập 5 câu<br/>POST /api/rewards/quiz"]
    Q --> S["Server chấm<br/>POST .../submit"]
    S -->|"≥ 70%"| P["+ điểm vào thanh Next box"]
    S -->|"< 70%"| R["Lý do + giờ được làm lại<br/>(tối đa 2 lượt)"]
    R -.->|sau 10 phút| Q
    P -->|"đủ 15 điểm,<br/>chưa nhận hộp hôm nay"| B["+1 hộp"]
    P -->|"đủ 15 điểm,<br/>đã nhận hộp hôm nay"| T["Thanh đầy,<br/>hộp đến ngày mai"]
    B --> O["Profile › Avatar & rewards<br/>Open a box"]
    O --> I["Vật phẩm vào kho → mặc cho avatar"]
```

| Quy tắc | Giá trị | Vì sao |
|---|---|---|
| Ngưỡng đạt | 70% | Đủ để chứng tỏ đã học, không quá khó với quiz 5 câu |
| Điểm mỗi việc | `effort + urgency + density`, kẹp 2–15 (việc thường 4–6, deadline 7–9) | Công thức tất định, có `points_why` (ADR-16) |
| Điểm đổi hộp | 15 điểm = 1 hộp (≈ 3 việc; việc khó nhanh hơn) | Phản hồi của nhóm (ADR-17) |
| Hạn mức | 1 hộp/ngày (giờ địa phương); thanh đầy thì chờ ngày mai, không để dành | Chặn "cày" bằng việc nhỏ (ADR-17) |
| Lượt làm | 2 lượt/việc, chờ 10 phút, lượt tính từ lúc bắt đầu | Không xem trước câu hỏi rồi bỏ được |
| Vật phẩm | 12 món, common/rare/epic = 70/25/5, không trùng | ADR-18 |

Tất cả con số nằm ở `REWARD_RULES` trong `shared/api.js` (mock) – backend chuyển sang server.
Lỡ đóng hộp thoại thì nhận sau bằng nút **Claim reward** trên thẻ việc ở lịch (Plan).

### Những gì cố ý KHÔNG làm (gamification)
- **Chấm quiz ở trình duyệt** – đáp án sẽ lộ trong DevTools; quiz nhận thưởng không gửi đáp án về client.
- **Thưởng cho activity** – người dùng tự tạo được, là cách cày dễ nhất.
- **Mỗi việc = một hộp** – hộp quá dễ có; điểm dồn qua nhiều việc mới thành hộp.
- **Cửa hàng mua bằng điểm** – điểm dùng để làm đầy thanh hộp, chưa dùng để mua.
- **Bảng xếp hạng / so sánh với người khác** – thuộc giai đoạn 3 (Community), và dễ tạo áp lực không lành mạnh.
- **Quiz bắt buộc** – luôn có "Not now"; việc vẫn được đánh dấu xong dù không làm quiz.

## Avatar (giai đoạn 2)
- Chú mèo theo bản phác thảo nhân vật, vẽ bằng SVG (`js/avatar.js`). Mặt mặc định = "cute small mouth"; đồ mặc theo 3 loại: **Face**, **Head**, **Top**.
- Mặc đồ ở **Profile › Avatar & rewards**: mỗi loại có "Default"/"None" + các món đã có; bấm là lưu (`PUT /api/me/avatar`, server kiểm tra sở hữu).
- Avatar hiện ở hàng người dùng (sidebar; trên điện thoại là vòng tròn góc trên phải) và trên thẻ notebook mình đăng ở Community.
- Lý do: ADR-19.

## Community (giai đoạn 3): chia sẻ notebook
```mermaid
flowchart LR
    A["My notebook<br/>(tệp + ghi chú + lịch + chat)"] -->|"Share a notebook:<br/>tick tệp + ghi chú,<br/>môn / loại / tags,<br/>xác nhận quyền chia sẻ"| C["Bản sao trên Community<br/>(CHỈ tệp + ghi chú)"]
    C --> B["Người khác duyệt:<br/>tìm, lọc, Top rated"]
    B -->|"★ đánh giá · Report"| C
    B -->|Save| L["Sidebar › Community notebooks"]
    L --> N["Notebook cộng đồng: hỏi đáp, quiz, flashcards<br/>trên tệp của người đăng<br/>(chỉ đọc, không Plan)"]
```
- **Không bao giờ chia sẻ** lịch, kế hoạch, chat, tùy chọn học – hộp thoại đăng chỉ liệt kê tệp và ghi chú.
- Bản đăng là **bản sao**: sửa notebook gốc sau đó không ảnh hưởng; muốn cập nhật thì đăng lại. Người đăng gỡ bài thì mọi thư viện mất mục đó.
- Notebook cộng đồng mở như notebook thường nhưng: không thêm tệp được, không có *Plan this course*, nút **Details** (đánh giá, báo cáo) và **Remove** (bỏ khỏi thư viện).
  Ghi chú *Save to notes* là ghi chú riêng của mình; tab Notes hiện ghi chú của người đăng ở trên.
- Tệp bản sao chỉ hiện trong notebook cộng đồng đó – không lẫn vào General, Plan hay bộ xếp lịch.
- **Top rated** = trung bình Bayes (ADR-21); mỗi người 1 đánh giá, không tự đánh giá bài của mình.
- Lý do: ADR-20, ADR-21. Hợp đồng endpoint: khối "Community" trong `shared/api.js`.

### Những gì cố ý KHÔNG làm (avatar + community)
- **Bình luận / nhắn tin giữa người dùng** – cần kiểm duyệt nhiều; đánh giá sao + báo cáo là đủ cho bản đầu.
- **Bảng xếp hạng người dùng / khoe avatar** – dễ tạo áp lực; avatar chỉ hiện cạnh tên và bài đăng.
- **Đồng bộ notebook gốc với bản đăng** – bản sao đơn giản, dễ hiểu quyền riêng tư; cập nhật bằng cách đăng lại.
- **Cửa hàng mua đồ bằng điểm** – vẫn để sau; hiện chỉ có hộp.

## Giai đoạn sau (đề xuất)
- Flashcard **lặp lại ngắt quãng** (nút Again / Good / Easy, thuật toán tất định kiểu SM-2 – minh chứng tốt cho R2).
- Kết quả quiz → chủ đề yếu → đưa vào bản nháp kế hoạch (`POST /api/quiz/results`).
- Nhắc nhở qua email/push: chuyển quy tắc của `reminders()` lên server.
