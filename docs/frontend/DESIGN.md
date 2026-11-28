# Thiết kế giao diện – Intelligent Study Companion

> **Phần:** Frontend · **Người viết:** Anoxize · **Mục đích:** quyết định thiết kế giao diện kèm lý do. Mục lục: [docs/README.md](../README.md)

Đồ án CSC10014, Track A: biến deadline, tiến độ, tài liệu và giờ rảnh thành kế hoạch học thích ứng.
Tệp này chỉ ghi **quyết định + lý do** (mỗi dòng một ý). Luồng sử dụng: `WORKFLOW.md`. Cách chạy, cấu trúc: `README.md`.
Đợt 2 (2026-11-28): làm lại toàn bộ giao diện theo bản phác thảo trên giấy của nhóm; logic nối backend giữ nguyên.

## Nguyên tắc sản phẩm
- Đơn giản, dễ theo: mỗi màn chỉ hiện thứ cần; phần còn lại người dùng tự thêm (Home "Add widget").
- AI đề xuất – người dùng quyết định: lịch chỉ đổi khi bấm Approve; bài học chỉ đánh dấu xong khi người dùng xác nhận (R7).
- Mỗi môn một notebook (tài liệu, chat, ghi chú, ôn tập, lộ trình) → mọi thứ của môn nằm một chỗ, AI có ngữ cảnh đúng.
- Vòng học: Tài liệu → Notes → Roadmap → lại tài liệu; ba thứ này luôn nhìn thấy cùng lúc trong notebook.
- Minh bạch: trích dẫn bấm được (mở đúng trang tệp), nhãn "Checked against your files" từ bộ kiểm tra ảo giác (R3, R5).
- Phần tất định (kiểm tra bản nháp, deadline sắp tới, khung giờ lịch) tách khỏi phần AI → kiểm thử được (R2).
- Không còn dữ liệu giả: mọi màn đọc server thật; server tắt thì báo lỗi rõ ràng thay vì hiện số giả.

## Hệ thống hình ảnh: sổ tay
- Chỉ chế độ sáng. Màu: trắng (giấy), xanh dương nhạt (chọn, điều hướng, nút chính), xanh lá nhạt (xong, streak, tiến độ).
- Màu chỉ khai báo ở `:root` trong `style.css`; xanh dương = HÀNH ĐỘNG, xanh lá = ĐÃ XONG, đỏ chỉ cho xóa/lỗi → màu mang nghĩa.
- Chữ xanh đậm `--ink` thay đen thuần → dịu mắt mà vẫn ≥ 4.5:1 trên mọi nền đã dùng (đã đo từng cặp).
- Sidebar là "bìa còng": mép phải có hàng lỗ bấm (CSS thuần) → gợi đúng tờ giấy bấm lỗ trong bản phác thảo.
- Giấy kẻ dòng + lề đỏ chỉ ở Notes, xem tệp, thẻ trống → điểm nhấn, không phủ cả app cho khỏi rối.
- Thẻ notebook có gáy màu bên trái; mỗi notebook một sắc độ trong dải xanh dương–xanh lá (`COURSE_HUES`, js/core.js).
- Phông tự lưu trong `fonts/` (không phụ thuộc Google Fonts lúc chạy): Nunito cho chữ, Caveat (viết tay) chỉ cho tiêu đề.
- Nunito có bộ ký tự tiếng Việt; Caveat không có nên chỉ dùng cho tiêu đề (ký tự thiếu tự rơi về phông dự phòng).
- Icon: một bộ SVG nét tròn trong `index.html`, không emoji.

## Chuyển động
- Chỉ CSS, chỉ `transform`/`opacity`, 150–260ms, ease-out → không thêm thư viện, không giật.
- Chỉ animate thứ giải thích một thay đổi: cột phải thu/mở, khung xem tệp trượt vào, chấm roadmap "nảy" khi tick, toast, hộp thoại.
- Không animate chuyển trang, chữ chat, nút bấm thường xuyên → thao tác lặp lại phải tức thì.
- `prefers-reduced-motion` → tắt hết (trừ vòng quay đang tải).

## Quyết định theo màn hình
- **Shell**: Home · Plan · Community · Notebooks + 4 notebook gần đây; phím `[` thu sidebar thành dải icon. Điện thoại: thanh icon trên cùng.
- **Home**: mặc định chỉ Today, Streak, Continue; "Add widget" thêm Due reviews, Deadlines, Study rhythm, Progress, Recommended material, Group streak.
- **Home**: bỏ / kéo đổi chỗ (bàn phím: ↑/↓ trên tay nắm), lưu `PUT /api/me/layout` → theo tài khoản, đổi máy vẫn giữ.
- **Notebooks**: lưới ô + tìm + sắp xếp; ô ＋ mở form ngay trong ô (tên + mục tiêu tùy chọn → server tự dựng roadmap).
- **Notebook**: giữa = Chat | Notes | Review; phải = Resources + Roadmap; phím `]` thu cột phải thành dải 2 icon.
- **Notebook › Resources**: ô tick = dùng tệp để trả lời; bấm tên = xem tệp ngay cạnh chat (PDF gốc, hoặc chữ từng trang).
- **Notebook › Roadmap**: ● xong (xanh lá) · ◉ bài hiện tại (xanh dương) · ○ chưa học; bấm tên = học bài đó ở chế độ Tutor.
- **Notebook › Chat**: checklist buổi học, quick check, khái niệm mới (chip → Save / Learn more) hiện ngay trong câu trả lời.
- **Notebook › Chat**: hết checklist → thanh xác nhận trên ô chat; chỉ khi bấm "Yes" server mới tick roadmap + lịch + streak.
- **Notebook › Chat**: bôi đen chữ trong câu trả lời → "Save to note" / "Explain more" (Quick Save trong brief).
- **Notebook › Notes**: danh sách giấy kẻ dòng hoặc đồ thị; "Share notes" chia sẻ lên Community.
- **Notebook › Review**: thẻ đến hạn (SM-2, Again/Hard/Good/Easy) + quiz nhanh do server tạo và chấm → điểm cập nhật roadmap.
- **Plan**: lịch tuần giữ nguyên bố cục cũ (không cuộn, mục chồng nằm cạnh nhau); cột phải = Plan my week, Deadlines & sync, Included notebooks.
- **Plan › Included notebooks** thay bộ lọc môn: notebook bỏ tick thì ẩn khỏi lịch VÀ không vào bản nháp.
- **Plan › bản nháp**: duyệt ngay dưới lịch (thanh nét đứt trên lịch), sửa từng dòng, Approve mới ghi.
- **Community › Resources**: mỗi loại một kệ – Notes, Rules (bộ chỉ dẫn cho trợ lý), Dashboards (bố cục Home); "Use" chép về tài khoản, luôn hỏi trước khi ghi đè.
- **Community › Study together**: nhóm của tôi (tạo / vào bằng mã mời, chia sẻ trong nhóm) + bảng xếp hạng chuỗi ngày của nhóm.
- **Settings**: Account (màu avatar), Assistant rules (chung + từng notebook, chia sẻ), Study preferences, Data, Admin (chỉ admin).

## Tài khoản & khách
- Lần đầu mở → `#/welcome` (Sign up / Log in / Continue as guest).
- Khách chỉ dùng chat General; mục khác hiện kèm ổ khóa, bấm vào mở hộp thoại mời đăng ký.
- Khóa ở giao diện chỉ để dễ dùng; server tự chặn khách (401) → không tin trình duyệt (R7).
- Xóa luôn hỏi lại bằng hộp thoại trong trang (không dùng `confirm()` của trình duyệt).

## Phần thưởng (rút gọn)
- Bỏ mèo, hộp quà, kho đồ, XP: backend không có các endpoint này và brief đã hoãn chúng.
- Giữ những gì server tính: streak cá nhân (tăng khi xong mọi việc trong ngày) và streak nhóm (mọi thành viên cùng xong).
- Avatar = chữ cái đầu trên 1 trong 6 màu nhạt, lưu ở trường `face` của `PUT /api/me/avatar` → không cần endpoint mới.

## Dùng công cụ AI khi làm giao diện
- Skill dùng: ui-ux-pro-max (bảng màu, phông, checklist a11y), emil-design-eng + animate + motion-design (chuyển động),
  web-design-guidelines + review-animations (rà soát). Brief và bản phác thảo của nhóm thắng khi mâu thuẫn.
- Mỗi thay đổi lớn được kiểm tra bằng ảnh chụp ở 1440px và 400px, chạy app thật (server + LLM giả) trước khi giữ lại.
