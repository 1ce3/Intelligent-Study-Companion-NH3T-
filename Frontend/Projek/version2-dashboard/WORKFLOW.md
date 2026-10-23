# Luồng sử dụng & lý do thiết kế (Version 2)

## Hành trình của sinh viên

```mermaid
flowchart LR
    H["Home<br/>nhắc nhở + hỏi nhanh"] -->|chọn môn / Ask in| N["Notebook môn học<br/>Sources · Chat · Studio"]
    H -->|Reschedule / Today| P["Plan<br/>duyệt kế hoạch · lịch"]
    N -->|AI đề xuất kế hoạch<br/>hoặc 'Plan this course'| P
    N -->|Quiz / Flashcards / Notes| N
    P -->|buổi học hôm nay| H
```

Home là **bệ phóng**: xem nhanh việc gấp, hỏi nhanh, rồi đi vào một **chế độ**. Sidebar luôn hiện nên đổi chế độ chỉ cần một click, và mỗi chế độ có URL riêng nên nút Back của trình duyệt dùng được.

## Các chế độ

| Chế độ | URL | Nội dung |
|---|---|---|
| **Home** | `#/home` | Lời chào (kèm việc gấp nhất hôm nay) + ô hỏi nhanh (chọn notebook "Ask in", model, Answer/Tutor, đính kèm). Widget kéo-thả/ẩn được: **Up next** (quá hạn, sắp tới hạn ≤ 3 ngày, buổi học bị lỡ → *Reschedule*, bản nháp chờ duyệt), **Suggested for you** (video / bài báo / phương pháp học do agent chủ động gợi ý, kèm lý do, Like/Dislike/Bookmark), **Notebooks** (lối vào từng môn), Today, This week, Study rhythm (tất cả môn), Progress. |
| **Notebook** | `#/nb/<id>[/<tab>]` | Mỗi môn một notebook + "General"; tạo mới bằng nút **＋** cạnh "NOTEBOOKS", xóa bằng 🗑 trên thanh tiêu đề. Trái: Sources của môn + danh sách chat. Giữa: hội thoại (mỗi câu trả lời có 📌, 👍/👎). Phải: **Studio** (Quiz, Flashcards, Notes, Resources, *Plan this course*) và khung xem trích dẫn. Thanh tiêu đề: ẩn/hiện cột Sources, Studio, **Focus** (phím `]`). Màn hẹp: chuyển cột bằng thanh Sources / Chat / Studio. |
| **Plan** | `#/plan` | AI study plan 4 bước có xác nhận, lịch tuần (deadline / study / activity), danh sách deadline, bộ lọc môn cục bộ. |

## Học hỏi từ các study agent hiện hành

| Sản phẩm | Điểm mạnh | Đã áp dụng |
|---|---|---|
| NotebookLM | Notebook theo chủ đề; Sources · Chat · Studio; trích dẫn mở đúng đoạn; lưu câu trả lời thành ghi chú | Notebook theo môn, bố cục 3 cột, khung xem trích dẫn, 📌 Save to notes |
| ChatGPT Projects / Study mode | Ngữ cảnh theo dự án; bật/tắt chế độ học giữa chừng | Nút **Answer ↔ Tutor** trong ô chat |
| Gemini Guided Learning / Claude Learning mode | Hỏi gợi mở; nhưng Socratic quá cứng gây khó chịu | Tutor là tùy chọn, mặc định Answer, nhớ lựa chọn |
| Motion / Reclaim | Tự xếp lịch quanh deadline; **bị chê vì tự xáo trộn lịch** | "Reschedule" chỉ tạo **bản nháp** → người dùng duyệt |
| MyStudyLife | Nhắc deadline | Widget **Up next** theo quy tắc tất định |
| Quizlet Learn / Knowt / Khanmigo | Học thích ứng, lặp lại ngắt quãng, mức thành thạo | *Để giai đoạn sau* (xem cuối tệp) |

### Những gì cố ý KHÔNG làm
- **Màn "chọn chế độ" bắt buộc** – thêm một click mỗi lần mở app; sidebar + Home đã đủ.
- **Bộ lọc môn toàn cục** (bản cũ) – là trạng thái ẩn khiến người dùng tưởng mất dữ liệu. Ngữ cảnh môn giờ đến từ notebook đang mở; Plan có bộ lọc riêng, hiện rõ.
- **Trang Practice riêng** – quiz/flashcards luôn sinh từ nguồn của một môn nên nằm trong Studio của notebook.
- **Audio/video overview, mind map** – tốn kém, không phục vụ yêu cầu R1–R8.

## Tạo kế hoạch có xác nhận

```mermaid
flowchart LR
    S["① Sources<br/>chọn nguồn + ràng buộc"] --> A["② AI draft<br/>POST /api/plan/drafts"]
    A --> R["③ You approve<br/>bỏ tick / sửa ngày giờ"]
    R -->|Approve| C["④ Calendar<br/>tạo mới / dời event"]
    R -->|Regenerate| A
    R -->|Discard| S
    CH["Chat route planner"] --> R
    NB["Notebook: Plan this course"] --> R
    UN["Home Up next: Reschedule"] --> R
```

- Lịch **chỉ** thay đổi khi bấm *Approve* – AI đề xuất, người dùng quyết định.
- Bước ③ tự kiểm tra (tất định): thiếu tiêu đề / ngày quá khứ (chặn), trùng giờ (cảnh báo).
- Bản nháp xếp lại buổi lỡ hiện "Moved from … → …" và khi duyệt sẽ **cập nhật** event cũ, không nhân đôi.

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
- **Ask in** (chỉ ở Home): *Any notebook* → gửi vào General; nếu backend nhận ra môn, hiện banner "Move to <môn> notebook".
- **Model**: từ `GET /api/models`; nhớ lựa chọn.
- **Answer / Tutor**: Tutor = hướng dẫn từng bước bằng câu hỏi.
- **Đính kèm**: nút kẹp giấy, kéo-thả, hoặc dán ảnh. Tối đa 5 tệp × 10MB. Đính kèm chỉ cho một tin nhắn; Sources là thư viện lâu dài của môn.

## Widget (Home)
- Kéo bằng tay nắm (6 chấm, chuột/cảm ứng) hoặc phím mũi tên khi focus tay nắm; thả tay thì widget trượt mượt vào chỗ mới; X để ẩn; **＋ Panel** để hiện lại; **Reset layout**.
- Layout lưu qua `PUT /api/me/layout` (mock: localStorage).

## "Nếu tick nhầm tệp thì sao?"
Giao diện ngăn trường hợp thường gặp (mỗi notebook chỉ thấy tệp của môn đó), nhưng **backend vẫn phải là lưới an toàn** (R5/R7):
1. Chỉ truy xuất trong `source_ids` được gửi.
2. Nếu câu hỏi lệch chủ đề với nguồn/môn: trả lời kèm `warning`, hoặc `route: "clarify"`.
3. Không trình bày câu trả lời như có căn cứ khi không tìm thấy đoạn liên quan; trả `citations: []` và nói rõ.

Ví dụ có sẵn trong mock: `shared/api.js`, hàm `mockChat`.

## Giai đoạn sau (đề xuất)
- Flashcard **lặp lại ngắt quãng** (nút Again / Good / Easy, thuật toán tất định kiểu SM-2 – minh chứng tốt cho R2).
- Kết quả quiz → chủ đề yếu → đưa vào bản nháp kế hoạch (`POST /api/quiz/results`).
- Nhắc nhở qua email/push: chuyển quy tắc của `reminders()` lên server.
