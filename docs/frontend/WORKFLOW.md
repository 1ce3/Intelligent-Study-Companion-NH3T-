# Luồng sử dụng

> **Phần:** Frontend · **Người viết:** Anoxize · **Mục đích:** luồng sử dụng từng màn hình, theo góc nhìn người dùng. Mục lục: [docs/README.md](../README.md)

Người dùng: sinh viên đại học nhiều môn. Câu hỏi chính mỗi lần mở app: "hôm nay học gì trước?".
Lý do của từng quyết định: [DESIGN.md](DESIGN.md).

## Bắt đầu (`#/welcome`)
1. Lần đầu mở app → Sign up (tên, email thật, mật khẩu ≥ 8 ký tự) hoặc Log in → vào Home.
2. **Continue as guest** → chat General. Mục khác có ổ khóa; bấm → "Create a free account to use …" (Sign up / Log in / Not now).
3. Đăng xuất: Settings › Account › Log out.

## Home (`#/home`)
1. Lời chào. Chưa có notebook → một thẻ "Start your first notebook".
2. Mặc định 3 widget: **Today** (tick = xong; xong hết trong ngày → streak +1), **Streak** (số ngày + 7 ngày gần nhất), **Continue** (notebook học dở + bài kế tiếp).
3. **Add widget** → Due reviews, Deadlines, Study rhythm, Progress, Recommended material, Group streak. ✕ để bỏ; kéo ⠿ để đổi chỗ (bàn phím: ↑/↓).
4. Bố cục lưu theo tài khoản. "Reset to default" trong menu Add widget.

## Notebooks (`#/notebooks`)
1. Lưới notebook: tên, mục tiêu, số tệp, % bài roadmap đã xong. Tìm theo tên/mục tiêu; sắp xếp Recent / Name / Progress.
2. Ô **＋ New notebook** → nhập tên (+ mục tiêu nếu muốn) → Create → mở notebook. **Không** tự dựng roadmap (chưa có tài liệu thì mọi bài đều là bịa).

## Notebook (`#/nb/<id>`)
1. Thanh trên: **Overview · Chat · Notes · Review**, ＋ chat mới, ≡ chat cũ. Góc trên phải: **Edit goal** và xóa notebook (hỏi lại trước khi xóa).
   - **Overview** (mặc định, kiểu Claude Project): ô bắt đầu chat • **Studio** (Flashcards, Practice quiz, Notes, Knowledge map, Recommended material, Plan this notebook) • chat cũ | **Sources** • **Roadmap** + cách trợ lý đang dạy, chủ đề yếu/mạnh • **Memory** (điều notebook nhớ về bạn; xóa từng mục, bật/tắt) • **Instructions** riêng của notebook.
   - Sources: tệp chưa thuộc notebook nào nằm trong "N unsorted files" → **Add here**. Mỗi tệp có nút xóa. Bấm tên tệp → sang Chat, mở khung xem (màn hẹp: phủ lên trang).
2. Cột phải (trang Chat): **Resources** (＋ thêm tệp; ô tick = dùng để trả lời; bấm tên = xem tệp) và **Roadmap** (● xong · ◉ hiện tại · ○ chưa học). Roadmap trống → **Build roadmap** (mục tiêu + danh sách bài tùy chọn). Chỉ dựng từ tệp của notebook (syllabus / mục lục / danh sách bài) hoặc danh sách dán vào; mỗi bài kèm trích dẫn nguyên văn (bấm tên tệp dưới bài → mở đúng trang). Không đủ tài liệu → báo lý do ngay trong form. Roadmap cũ dựng theo mẫu hiện nhãn "Not based on your files" + **Rebuild from your files**. Trong chat, trợ lý chỉ dựng roadmap khi được nhờ, theo cùng luật trích dẫn.
   - Bấm chấm → đánh dấu xong / chưa. Bấm tên bài → chat mới ở chế độ Tutor, ô chat điền sẵn "Let's start the lesson: …".
   - Nút ⊟ (hoặc phím `]`) thu cột thành dải 2 icon.
3. **Chat**: Answer (trả lời thẳng) hoặc Tutor (gợi mở từng bước). Trong câu trả lời có thể có:
   - **Checklist buổi học** (tự tick dần). Tick hết → thanh xanh trên ô chat: **Yes, mark done** (tick roadmap + lịch + lưu tóm tắt vào Notes) hoặc Not yet.
   - **Quick check**: trả lời ngay trong chat → Correct / Not quite.
   - **Khái niệm mới** (chip gạch chấm): bấm → giải thích ngắn → **Save** (vào Notes của notebook đang mở) hoặc **Learn more** (chat Tutor mới).
   - Trích dẫn → mở tệp đúng trang ở cột phải (khung xem PDF tự làm bằng pdf.js, không dùng trình xem của trình duyệt). Trợ lý gọi `cite_sources`: server dò lại từng trích dẫn trong chữ của tệp → chip có dấu ✓ viền vàng = đoạn trích được **tô vàng** đúng chỗ; chip thường = chỉ mở đúng trang (trích dẫn không khớp nguyên văn). Nhãn "Checked against your files" / cảnh báo khi câu trả lời lệch tài liệu.
   - Flashcards, quiz, roadmap, bản đồ kiến thức → nút mở trong hộp thoại.
   - **Hình** (công cụ `create_visual`, vẽ ở `js/visuals.js`): biểu đồ cột / đường / tròn, dòng thời gian, sơ đồ khối – vẽ SVG theo màu của app ngay trong câu trả lời; hình SVG tự do được server lọc rồi đặt trong iframe sandbox (không script, không tải ngoài). Lưu ghi chú → hình thành bảng / danh sách chữ.
   - Dưới câu trả lời: **Save to notes** (gồm cả thẻ / quiz / roadmap đi kèm), 👍/👎. Lỗi mạng → **Try again**. Bôi đen một đoạn → **Save to note** / **Explain more**.
   - Mở lại chat cũ: server chỉ lưu chữ; widget, trích dẫn, trạng thái "Saved" của 12 chat gần nhất được giữ trong trình duyệt (`sc.chatCache`).
4. **Notes**: điều **bạn** chọn giữ (giấy kẻ dòng); xóa từng ghi chú; **Share notes** → Community.
5. **Map** (`js/map.js`, d3-force): bản đồ kiến thức kiểu Obsidian. Nút tròn = **Knowledge node** – điều **trợ lý** cho là đáng nhớ (công cụ `remember_concepts` sau mỗi phần giải thích, cùng tên thì gộp, nhớ chat nào đã nhắc); màu theo mức thành thạo từ quiz / ôn tập (xám chưa kiểm · vàng < 0.6 cần luyện · xanh dương 0.6–0.85 · xanh lá ≥ 0.85 vững – `adaptive/learner_profile.js`). Nút vuông tím = ghi chú của bạn, nối tới khái niệm mà ghi chú nhắc tên. Kéo nền / lăn chuột / kéo nút; bấm nút → tóm tắt, mức thành thạo, chat đã nhắc, **Quiz me on this**. **All notebooks**: gộp mọi notebook, khái niệm trùng tên nối nét đứt vàng. Có danh sách thay thế cho bàn phím / trình đọc màn hình.
   - Phân biệt: **Notes** = bạn chọn giữ · **Knowledge nodes** = trợ lý thấy quan trọng · **Memory** (Overview) = trợ lý biết gì về *cách* bạn học (`record_learning_note`: understanding, preference, milestone, learning style) + hồ sơ thích ứng (độ tự tin, mastery, chiến lược scaffold / balanced / accelerate).
6. **Review**: **Flashcards due** (lật thẻ → Again / Hard / Good / Easy) và **Practice quiz** (trắc nghiệm, đúng/sai, tự luận, nối ý → Check my answers).
7. **General**: chỉ chat; không có Resources, Roadmap, Notes, Review.

## Plan (`#/plan`)
1. **Lịch tuần** (Thứ Hai–Chủ nhật): mọi mục hiện đủ, không cuộn. Bấm thanh → chi tiết (xóa được buổi học / activity); bấm ngày → danh sách ngày bên dưới. **＋ Add**: deadline / test / activity / study (ngày đã qua → hỏi lại).
2. **Plan my week** (cột phải) + ghi chú tùy chọn → xếp buổi vào giờ rảnh 7 ngày tới (`planner/weekly_scheduler.js`). Lịch tô sọc xanh giờ rảnh của từng ngày và chỉ hiện những giờ đó (± 1 giờ). Luật:
   - Phiên 45 hoặc 90 phút (90 = 45 + nghỉ 10 + 45); giới hạn ngày 90–360 phút, bước 45.
   - A: bài đã có trên lịch không thêm lại · B: buổi đã qua chưa tick → "Catch up: …" xếp trước · C: test / deadline có buổi "Prep" cách 5–3–1 ngày (tự tin 1–2: 3 buổi, 3: 2, 4–5: 1) · D: lấy bài roadmap tới khoảng 80% giờ rảnh còn lại · E: một notebook mỗi buổi, xen kẽ, tối đa 2 buổi / notebook / ngày · F: mỗi mục có "Why".
   - Ôn tập: tối đa một khối **Review** 45 phút / ngày (bài cần nhắc lại sau 1 và 3 ngày, thẻ đến hạn); **Weekly review quiz** 45 phút khi tuần có ≥ 2 bài.
3. Duyệt dưới lịch: thanh viền đứt trên lịch; bỏ tick / sửa tên, ngày, giờ, phút → **Approve & add** → lịch cập nhật. Discard / Regenerate.
4. **Deadlines & sync**: deadline sắp tới (bấm → nhảy tới ngày đó); **Sync to Google Calendar** (lần đầu mở trang cho phép ở tab mới).
5. **Included notebooks**: bỏ tick → notebook đó ẩn khỏi lịch và không vào bản nháp.

## Community (`#/community`)
1. **Resources**: lọc All / Notes / Rules / Dashboards + tìm. **Use**: Notes → chép vào notebook đã chọn; Rules → thay chỉ dẫn cho trợ lý; Dashboards → thay bố cục Home (luôn hỏi trước).
2. Thứ chia sẻ trong nhóm hiện trên thẻ nhóm ở Study together (bấm = **Use**). **Share** (góc trên phải): chọn loại → Notes (chọn notebook + ghi chú) / Rules (chỉ dẫn hiện tại) / Dashboards (bố cục Home) → chia sẻ cho mọi người hoặc một nhóm.
3. **Study together**: tạo nhóm (công khai / riêng) hoặc vào bằng mã mời; mỗi nhóm hiện streak, mã mời (sao chép), thứ đã chia sẻ, **Share to group**. Bên phải: **Top groups**.

## Settings (`#/settings/<tab>`)
- **Account**: tên, ngành, năm • màu avatar • email, Log out.
- **Assistant rules**: chỉ dẫn chung (lưu khi rời ô) • chỉ dẫn riêng từng notebook • Share as a rule pack • Share my Home layout.
- **Study preferences**: độ tự tin từng notebook • giờ rảnh = khoảng giờ mỗi thứ (tối đa 4, "Copy to Tue–Fri"; dữ liệu cũ sáng / chiều / tối tự đổi thành 08–11 / 14–17 / 19–22) • độ dài buổi 45 / 90, giới hạn/ngày bước 45 • ôn ngắt quãng • nhắc deadline • Answer/Tutor mặc định.
- **Data**: dữ liệu được lưu, tải JSON, xóa cài đặt trên thiết bị. **Admin** (chỉ admin): model từng vai trò, khóa nhà cung cấp, quota mặc định.

## Cố ý KHÔNG làm
- Chế độ tối → làm lại sau khi giao diện sáng ổn định.
- Mèo, hộp quà, XP → backend không có, brief đã hoãn; chỉ giữ streak do server tính.
- Đính kèm tệp vào từng tin nhắn → thêm vào Resources để mọi câu trả lời đều dùng được.
- Đồng hồ tập trung, minigame → brief đã bỏ khỏi phạm vi.
- Kế hoạch dài hơn 7 ngày → deadline và giờ rảnh đổi quá nhanh.
