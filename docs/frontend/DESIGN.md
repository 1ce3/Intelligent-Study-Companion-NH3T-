# Thiết kế giao diện – Intelligent Study Companion

> **Phần:** Frontend · **Người viết:** Anoxize · **Mục đích:** quyết định thiết kế giao diện kèm lý do. Mục lục: [docs/README.md](../README.md)

Đồ án CSC10014, Track A: biến deadline, tiến độ, tài liệu và giờ rảnh thành kế hoạch học thích ứng.
Tệp này chỉ ghi **quyết định + lý do** (mỗi dòng một ý). Luồng sử dụng: `WORKFLOW.md`. Cách chạy, cấu trúc: `README.md`.

## Nguyên tắc sản phẩm
- AI đề xuất – người dùng quyết định: lịch chỉ đổi khi bấm Approve → tránh AI tự ý ghi đè (R7).
- Mỗi môn một notebook (nguồn, chat, Studio, trí nhớ) → mọi thứ của môn nằm một chỗ, AI có ngữ cảnh đúng.
- Minh bạch: câu trả lời có nhãn route, model, trích dẫn bấm được → người dùng kiểm chứng được (R3, R5).
- Chủ động: Home nhắc việc gấp và gợi ý tài liệu, luôn kèm "Why" → trợ lý làm việc song song, không chỉ là ô chat.
- Phần tất định (nhắc việc, kiểm tra bản nháp, chấm quest, tiến độ) tách khỏi phần AI → kiểm thử được (R2).

## Hệ thống hình ảnh: kính mờ trên nền cực quang
- Màu chỉ khai báo ở `:root` và `:root[data-theme="dark"]` → đổi chủ đề không chạm quy tắc nào khác.
- Tím `--primary` cho HÀNH ĐỘNG, xanh ngọc `--accent` cho DỮ LIỆU, đỏ/hổ phách chỉ cho cảnh báo → màu mang nghĩa.
- Nền: 1 lớp cố định 3 vùng màu trôi 56s, chỉ `transform` → có chiều sâu cho kính mà không tốn vẽ lại.
- 3 bậc bề mặt: kính thật (blur) / kính mờ không blur / đặc → tối đa ~3 lớp blur cùng lúc, giữ khung hình mượt.
- Blur chỉ ở sidebar, composer, menu, hộp thoại, toast, popover → nơi nội dung trượt bên dưới, nơi kính có ý nghĩa.
- Thứ dính/chồng lên nội dung cuộn dùng màu đặc (`--solid-*`) → chữ không lẫn vào nội dung phía sau.
- Giảm trong suốt: công tắc ở Profile + `prefers-reduced-transparency` + trình duyệt không có `backdrop-filter` → bề mặt đặc.
- `prefers-contrast: more` → bề mặt đặc, viền rõ. Chữ đạt ≥ 4.5:1 ở vùng nền đậm nhất của cả hai chủ đề.
- Bo góc theo cấp: kính lớn 24, thẻ 20, hàng 14, nút tròn → cấp bậc nhìn ra ngay.
- Phông: Instrument Sans (giao diện) + Instrument Serif (chỉ lời chào Home); bộ đổi phông ở Appearance giữ nguyên.

## Chuyển động
- Chỉ để phản hồi hành động, < 300ms, chỉ `transform`/`opacity`; không có màn "trình diễn" khi mở trang.
- Lò xo không nảy (`--ease-spring`, `linear()`) cho hộp thoại, menu, vệt kính → mềm nhưng không "nhún" khó chịu.
- Không bao giờ animate blur → tránh giật trên máy yếu.
- Vệt kính trượt cho mọi nhóm nút chọn-một (`GLIDE_GROUPS`, js/motion.js), bị ngắt giữa chừng vẫn liền mạch.
- Giảm chuyển động: theo hệ điều hành hoặc công tắc ở Profile → tắt hết, kể cả nền trôi.

## Nhân vật mèo
- Vẽ lại theo bản phác thảo (đầu chuông, tai đào, thân mảnh), phong cách vinyl mềm: không viền, gradient, viền sáng.
- Đầu + tai là MỘT đường liền → hết cảm giác "ghép khối". Mặt giữ nét mực sắc → đọc được ở 36px.
- Id vật phẩm không đổi → avatar đã lưu và `REWARD_CATALOG` của backend vẫn khớp.
- Mỗi lần vẽ có hậu tố id gradient riêng → nhiều avatar trên một trang (kể cả view đang ẩn) vẫn đúng màu.
- Bảng tra cứu: [avatar-reference.html](avatar-reference.html) vẽ trực tiếp từ `avatar.js` → không bao giờ lệch hình thật.

## Quyết định theo màn hình
- **Home**: panel nào cũng tự co giãn, đặt cột nào cũng được ("+ Panel" hỏi Left/Right) → không còn "biến thể dài/ngắn".
- **Home › Study rhythm**: server gửi 28 ngày, panel hiện số ngày vừa khung → cột rộng thêm lịch sử thay vì kéo giãn ô.
- **Home › Up next**: quest hằng ngày đứng đầu; Up next bị ẩn thì lời nhắc chuyển lên dòng chào.
- **Plan**: lịch ở cột rộng, trình lập kế hoạch thu gọn ở cột hẹp → thứ xem nhiều nhất có nhiều chỗ nhất.
- **Plan › lịch**: khung giờ = mục sớm nhất − 1h … muộn nhất + 1h của cả tuần, không cuộn, mục chồng nằm cạnh nhau.
- **Plan › lập kế hoạch**: luôn 7 ngày tới; bước hiện bằng một dòng "Step n of 4"; nút Approve dính đáy khi duyệt.
- **Plan › bộ lọc môn** đặt ở đầu trang → rõ là lọc cả lịch, deadline lẫn nguồn khi lập kế hoạch.
- **Notebook**: trang tổng quan kiểu Claude Project (chat mới, tiến độ, Studio, chat cũ | chỉ dẫn, nguồn, trí nhớ) rồi mới vào chat.
- **Notebook › Progress**: tính tất định từ kết quả Active recall + quest (đúng ≥ 2 lần = learned).
- **Notebook › Memory**: chỉ xem / xóa / tắt, không sửa → đủ kiểm soát riêng tư mà không cần trình soạn.
- **Notebook › General**: vào thẳng chat, không nguồn/tiến độ/trí nhớ → là chatbot chỉ đường sang môn hoặc Plan.
- **Studio**: lưới công cụ, mỗi công cụ mở hộp thoại riêng, lịch sử chỉ hiện trong công cụ đó → không trộn log.
- **Active recall**: 3 dạng (trắc nghiệm 1/nhiều đáp án + đúng/sai, tự luận AI chấm có nút "mark as correct", nối ý) hoặc trộn.
- **Profile**: 4 tab – Profile (thông tin + avatar + hộp), Personalize (chỉ dẫn chung + đầu vào xếp lịch), Appearance, Data & privacy.
- **Chỉ dẫn**: chung ở Personalize, riêng ở từng notebook; mâu thuẫn thì notebook thắng (như Claude Projects).

## Tài khoản & khách
- Lần đầu mở → `#/welcome` (Sign up / Log in / Continue as guest) → người mới hiểu ngay app làm gì và cần gì.
- Khách chỉ dùng chat General; mục khác vẫn hiện kèm ổ khóa, bấm vào mở hộp thoại mời đăng ký → thấy được giá trị của tài khoản.
- Khóa ở giao diện chỉ để dễ dùng; server phải tự chặn khách (401) → không tin trình duyệt (R7).
- Không bao giờ lưu mật khẩu ở trình duyệt; server băm bcrypt/argon2, phiên bằng cookie HTTP-only.
- Xóa notebook nằm trong menu "…" thay vì cạnh "New chat" → tránh bấm nhầm hành động không hoàn tác được.
- Icon riêng cho Studio (lấp lánh) và Active recall (bia ngắm) thay dấu "?" → không bị hiểu nhầm là Help.

## Phần thưởng
- Chỉ quest ôn tập do AI tạo mỗi ngày mới cho hộp; việc người dùng tự tạo không bao giờ được thưởng → điều kiện chuẩn hóa.
- Quest = 4 trắc nghiệm + 1 bộ nối ý 4 cặp (tính 2) → chấm tất định; lỗi chấm của AI không ảnh hưởng phần thưởng.
- Đạt ≥ 80% → 1 hộp; 2 lượt/ngày, lượt sau câu mới; lượt tính từ lúc bắt đầu → không xem trước rồi bỏ.
- Môn của quest: môn đã học hôm nay, nếu không có thì môn tự tin thấp nhất → luôn ôn đúng chỗ cần.
- Mọi quy tắc chạy ở server; mock trong `api.js` chỉ để demo (sửa được bằng DevTools).

## Dùng công cụ AI khi làm giao diện
- Hướng thiết kế lấy từ các skill frontend-design, apple-design, emil-design-eng, impeccable, animate; brief của nhóm thắng
  khi mâu thuẫn (vd skill cấm kính và màu tím, nhưng nhóm chọn đúng hai thứ đó).
- Mỗi thay đổi lớn được kiểm tra bằng ảnh chụp sáng/tối ở 1440px và 375px trước khi giữ lại.
