# Intelligent Study Companion — Thuyết trình Milestone 2

**Kịch bản thuyết trình 15 phút — lời dẫn và ghi chú, không phải slide**

## Thông điệp chính

Sinh viên không chỉ cần thêm một chatbot. Họ cần biết **nên học gì tiếp theo**, sắp xếp việc học quanh deadline và thời gian rảnh thực tế, đồng thời hiểu tài liệu môn học mà không mất dấu tiến độ.

Prototype của chúng tôi kết nối những nhu cầu đó trong một quy trình: **tổ chức môn học, xây dựng lộ trình, lên lịch học và nhận hỗ trợ trong quá trình học.**

## Phân bổ thời gian

| Thời gian | Nội dung |
|---|---|
| 0:00–1:00 | Vấn đề của sinh viên |
| 1:00–3:00 | Giải pháp và hành trình người dùng |
| 3:00–5:30 | Demo ngắn sản phẩm |
| 5:30–9:30 | Thuật toán 1: lập lịch tuần có xét ràng buộc |
| 9:30–12:00 | Thuật toán 2: xếp hạng roadmap theo quan hệ tiên quyết |
| 12:00–14:30 | AI và thiết kế hệ thống |
| 14:30–15:00 | Kết luận |

## 0:00–1:00 — Vấn đề của sinh viên

**Lời dẫn:**

“Khi học nhiều môn cùng lúc, câu hỏi khó nhất thường không chỉ là *làm sao trả lời câu hỏi này?* mà còn là *tiếp theo nên học gì, và khi nào mình thực sự có thể học?* Deadline chồng chéo, thời gian rảnh có hạn, còn một thư mục đầy tài liệu chưa tự biến thành kế hoạch học hữu ích.

Dự án của chúng tôi hướng đến khoảng trống đó. Intelligent Study Companion chuyển mục tiêu, tài liệu môn học, mức độ tự tin, deadline và thời gian rảnh của sinh viên thành những bước học cụ thể.”

## 1:00–3:00 — Giải pháp và hành trình người dùng

**Lời dẫn:**

“Trải nghiệm được thiết kế theo quy trình học của sinh viên. Người học tạo một notebook cho môn học, thêm tài liệu và đặt mục tiêu. Họ có thể hỏi đáp theo ngữ cảnh, luyện tập bằng quiz hoặc flashcard, và xem roadmap về những nội dung cần học. Ở trang Plan, hệ thống đề xuất các buổi học dựa trên thời gian rảnh và deadline. Sinh viên xem lại đề xuất trước khi thêm vào lịch.

Điểm thiết kế quan trọng là AI hỗ trợ giải thích và tạo lộ trình học, còn logic tất định xử lý các ràng buộc lịch và tính an toàn của calendar. Sinh viên vẫn quyết định kế hoạch cuối cùng.”

## 3:00–5:30 — Demo sản phẩm

**Gợi ý demo:** Chuẩn bị sẵn một notebook môn học cùng một số deadline và thiết lập thời gian rảnh.

1. Mở notebook môn học, giới thiệu tài liệu và chat theo môn.
2. Cho xem roadmap hoặc một hoạt động luyện tập để minh họa cách chia mục tiêu lớn thành các bước học nhỏ.
3. Mở **Plan my week**. Cho xem môn học đã chọn, các buổi học đề xuất và những việc chưa xếp được.
4. Xem lại bản nháp rồi duyệt để thêm các buổi học đã chọn vào lịch.

**Lời dẫn:**

“Điểm quan trọng là bản nháp: hệ thống cho biết việc nào xếp được và việc nào chưa. Không có mục nào tự động được ghi vào lịch. Sinh viên có thể xem lại rồi mới duyệt.”

**Ghi chú cho người thuyết trình:** Một số luồng API trên frontend vẫn đang dùng dữ liệu mock trong milestone này. Nếu demo dùng luồng mock, hãy nói rõ đây là minh họa prototype, không mô tả đó là hệ thống đã triển khai thực tế.

## 5:30–9:30 — Thuật toán 1: lập lịch tuần có xét ràng buộc

**Lời dẫn:**

“Thuật toán đầu tiên mà nhóm tự hào là bộ lập lịch tuần. Thuật toán không chỉ điền vào những ô trống trên calendar; nó kết hợp mức độ ưu tiên của công việc với các giới hạn thực tế trong tuần của sinh viên.”

### Đầu vào và mức độ ưu tiên

Bộ lập lịch nhận:

- Các môn học đã chọn và những bài roadmap chưa hoàn thành tiếp theo.
- Deadline sắp tới và, khi cần, tài liệu học tập được chọn.
- Các sự kiện hiện có trên lịch.
- Thời gian rảnh, thời lượng buổi học mong muốn, giới hạn số phút học mỗi ngày và mức độ tự tin theo từng môn.

Hệ thống tạo danh sách công việc cần xếp. Deadline có độ ưu tiên cao; tiếp theo là các bài roadmap sắp học. Tài liệu được chọn sẽ làm nguồn dự phòng nếu môn học chưa có roadmap. Mức độ tự tin thấp làm tăng ưu tiên của công việc thuộc môn đó. Sau đó, công việc được sắp theo độ ưu tiên; nếu ngang nhau thì deadline gần hơn được xếp trước.

### Cách xếp buổi học

“Với mỗi công việc, bộ lập lịch lần lượt tìm chỗ trong bảy ngày tiếp theo. Thuật toán kiểm tra các khung giờ người học đã thiết lập, bỏ qua khoảng thời gian trùng với sự kiện có sẵn, tuân thủ giới hạn học mỗi ngày và xếp buổi học trước deadline. Riêng hôm nay, thuật toán chỉ xét thời gian sau thời điểm hiện tại.”

Đây là một heuristic tham lam tất định: công việc ưu tiên cao nhất được đưa vào khung giờ khả thi sớm nhất. Nếu không tìm được chỗ trước deadline, hệ thống trả công việc về danh sách **chưa xếp được**, kèm lý do, thay vì che giấu tình trạng thiếu thời gian.

### Vì sao phải có bước tạo nháp và duyệt

“Lịch học mang tính cá nhân và calendar thực tế luôn có thể thay đổi. Vì vậy, hệ thống tạo bản nháp thay vì ghi thẳng vào lịch. Khi người dùng duyệt, server kiểm tra lại ngày giờ và xung đột. Sinh viên có thể xem, chỉnh sửa hoặc bỏ bản nháp.”

**Ví dụ dễ hình dung:** Một sinh viên có bài thi vào thứ Sáu, hai buổi tối rảnh, một sự kiện đã chiếm một buổi và giới hạn thời gian học mỗi ngày. Thuật toán ưu tiên ôn thi, tránh sự kiện trùng lịch, không vượt giới hạn và báo rõ phần việc chưa thể xếp.

**Đánh đổi trong thiết kế:** Cách tham lam dễ giải thích, tất định và nhanh. Thuật toán không đảm bảo tìm ra lịch tối ưu toàn cục; phiên bản sau có thể so sánh nhiều cách xếp hoặc dùng phương pháp tối ưu khi số lượng công việc lớn hơn.

## 9:30–12:00 — Thuật toán 2: Huy + Trung


## 12:00–14:30 — AI và thiết kế hệ thống

**Lời dẫn:**

“Backend tách việc truy cập model khỏi logic sản phẩm. Chat có thể được định tuyến đến model phản hồi nhanh, model suy luận sâu hoặc model hỗ trợ lập kế hoạch. Các công cụ học tập được cung cấp qua tool registry có kiểm soát, còn phản hồi chat được stream về giao diện. Hiểu ảnh và tạo ảnh dùng các API riêng.

API key của nhà cung cấp chỉ lưu ở server. Khi triển khai web trên hosting, API dùng danh sách origin được cho phép và cookie phiên thay vì đưa khóa truy cập vào mã trình duyệt.”

Model và mã model có thể cấu hình qua biến môi trường. Google đã ngừng Imagen 3, nên luồng tạo ảnh hiện dùng Gemini Flash Image; Gemini Flash xử lý việc hiểu ảnh.


## 14:30–15:00 — Kết luận

**Lời dẫn:**

“Intelligent Study Companion tập trung biến ý định học thành một tuần học cụ thể và có thể xem lại. Đóng góp chính là kết hợp bộ lập lịch có xét ràng buộc với roadmap dựa trên quan hệ tiên quyết và mức độ nắm vững, đồng thời để sinh viên nắm quyền quyết định. Nhóm rất mong được trao đổi thêm về các đánh đổi của thuật toán và những gì chúng tôi sẽ đánh giá tiếp theo.”

## Danh sách chuẩn bị nhanh

- Chuẩn bị một notebook môn học, vài bài roadmap, một deadline, một sự kiện trùng lịch và thiết lập thời gian rảnh thực tế.
- Giữ phần demo trực tiếp dưới hai phút rưỡi; dành thời gian đào sâu kỹ thuật cho hai thuật toán.
- Xác nhận luồng API nào đang chạy thật và luồng nào còn dùng mock trong môi trường demo.
- Không đưa ra tuyên bố hiệu năng chưa được kiểm chứng; mô tả bộ lập lịch là heuristic tham lam tất định, không phải thuật toán tối ưu.
