# Luồng sử dụng

> **Phần:** Frontend · **Người viết:** Anoxize · **Mục đích:** luồng sử dụng từng màn hình, theo góc nhìn người dùng. Mục lục: [docs/README.md](../README.md)

Người dùng: sinh viên đại học nhiều môn. Câu hỏi chính mỗi lần mở app: "hôm nay học gì trước?".
Lý do của từng quyết định: [DESIGN.md](DESIGN.md).

## Bắt đầu (`#/welcome`)
1. Lần đầu mở app → Sign up (tên, email, mật khẩu ≥ 8 ký tự) hoặc Log in → vào Home.
2. **Continue as guest** → chat General. Mục khác có ổ khóa; bấm → "Create a free account to use …" (Sign up / Log in / Not now).
3. Khách vẫn chỉnh được Appearance (lưu theo thiết bị). Đăng xuất: Profile › Profile › Account › Log out.

## Home (`#/home`)
1. Lời chào + một dòng việc gấp nhất hôm nay.
2. Ô hỏi nhanh: chọn notebook (hoặc Auto → General) → mở màn chat của notebook đó và gửi luôn.
3. Panel (kéo ⠿ để đổi chỗ, ✕ để ẩn, "+ Panel" → Left/Right để thêm lại):
   - **Up next**: quest ôn tập hôm nay → bản nháp chờ duyệt → buổi học bị lỡ (Reschedule) → quá hạn → sắp tới hạn.
   - **Notebooks**, **Today**, **Study rhythm** mặc định; **Suggested for you**, **This week**, **Progress** bật khi cần.
4. Bàn phím trên nút ⠿: ↑/↓ đổi thứ tự, ←/→ đổi cột.

## Quest ôn tập hằng ngày (tùy chọn)
1. Bấm **Start** ở Up next (hoặc Profile › Daily review quest) → hộp thoại giới thiệu: môn, lý do, số lượt còn lại.
2. Start → 4 câu trắc nghiệm + 1 bộ nối ý (bấm thuật ngữ rồi bấm nghĩa; bấm lại để gỡ).
3. Submit → tô đúng/sai, hiện đáp án đúng của cặp sai. ≥ 80% → **+1 hộp** → "Open your box" sang Profile.
4. Chưa đạt → **Try again** với câu mới (2 lượt/ngày). Hết hạn lúc 24:00.

## Notebook (`#/nb/<id>`)
1. **Tổng quan**: gõ vào "Start a new chat…" hoặc **New chat** → vào màn chat. Chat cũ ở cuối trang. Xóa notebook: nút **…**.
2. **Progress**: khái niệm (learned / learning / not started), milestone = deadline của môn, nút luyện khái niệm yếu nhất.
3. Cột phải: **Instructions** (lưu khi rời ô), **Sources** (tick để dùng, Add file), **Memory** (Forget, công tắc tắt).
4. **Màn chat** (`/chat`): cột Sources & chats (ẩn bằng chip Sources hoặc phím `]`) | hội thoại.
   - Dưới câu trả lời: nhãn route + model, chip trích dẫn (mở đoạn nguồn ở cột trái), Save to notes, 👍/👎.
   - Bản nháp kế hoạch trong câu trả lời → **Review & approve** sang Plan.
5. **General**: vào thẳng chat; câu hỏi theo môn → banner "Move to <môn> notebook"; câu hỏi lập kế hoạch → nút Open Plan.

## Studio (chip **Studio** hoặc lưới ở tổng quan)
- **Active recall**: chọn dạng (Mix / Quiz / Short answer / Idea connections), số câu (5/10/15), nguồn → Start.
  - Trắc nghiệm 1 đáp án, đúng/sai: chấm ngay. Nhiều đáp án, nối ý: bấm **Check**.
  - Tự luận: AI chấm, có nhãn *AI-graded* + đáp án mẫu; sai mà mình đúng → **I was right – mark as correct**.
  - Làm hết → **Finish** lưu điểm, cập nhật Progress. "Your past sets" chỉ hiện trong Active recall.
- **Flashcards**: chọn nguồn → Make cards → bấm thẻ để lật. **Notes**: ghi chú đã lưu (xóa được).
- **Resources**: video / bài viết / phương pháp kèm "Why"; 👎 ẩn gợi ý. **Plan this course**: bản nháp chỉ cho môn này.
- Link cũ `#/nb/<id>/quiz` mở thẳng Active recall.

## Plan (`#/plan`)
1. **Show**: lọc theo môn cho cả trang (lịch, deadline, nguồn khi lập kế hoạch).
2. **Lịch tuần** (Thứ Hai–Chủ nhật): mọi mục của tuần hiện đủ, không cuộn. Bấm thanh → chi tiết; bấm ngày → danh sách ngày.
   - **Today**, ‹ ›, **+ Activity**, **Expand** (lịch to, cũng không cuộn; Esc để thu).
3. **Plan my week**: Plan my week → tick nguồn + ghi chú → Draft → AI xếp buổi vào giờ rảnh 7 ngày tới.
4. Duyệt: bản nháp hiện thành thanh viền đứt trên lịch; bỏ tick / sửa tên, ngày, giờ, phút → **Approve** (dính đáy) → lịch cập nhật.
5. **Deadlines**: bấm một hàng → lịch nhảy tới ngày đó. Tự xóa được buổi học và activity, không xóa được deadline.

## Profile (`#/profile/<tab>`)
- **Profile**: tên, ngành, năm • avatar (mặc đồ đã có) • quest hôm nay • mở hộp.
- **Personalize**: chỉ dẫn chung cho trợ lý • độ tự tin từng môn • giờ rảnh • độ dài buổi, giới hạn/ngày • ôn ngắt quãng • nhắc deadline • Answer/Tutor.
- **Appearance** (theo thiết bị): chủ đề, phông, cỡ chữ, giảm chuyển động, giảm trong suốt.
- **Data & privacy**: dữ liệu được lưu, tải JSON, xóa cài đặt trên thiết bị. Link cũ `/study`, `/rewards` vẫn chạy.

## Community (`#/community`)
- Duyệt / tìm / lọc theo môn, xếp hạng Bayes; Save → notebook chỉ đọc ở sidebar; Share a notebook = bản sao tệp + ghi chú.

## Cố ý KHÔNG làm
- Thưởng cho việc tự tạo / tick xong buổi học → dễ "cày"; chỉ quest do AI tạo mới cho hộp.
- Câu tự luận trong quest → AI chấm có thể sai, ảnh hưởng phần thưởng.
- Sửa mục trí nhớ → chỉ xem / xóa là đủ kiểm soát, tránh trình soạn phức tạp.
- Kế hoạch dài hơn 7 ngày → deadline và giờ rảnh đổi quá nhanh.
- Tài liệu, quiz ở General → trùng với notebook môn và trộn tài liệu nhiều môn.
