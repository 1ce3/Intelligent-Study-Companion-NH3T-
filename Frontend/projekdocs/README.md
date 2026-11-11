# Intelligent Study Companion – Giao diện (Front end)

Đồ án CSC10014, Track A. Thư mục này là **giao diện**; backend nối qua `Projek/shared/api.js`.
HTML + CSS + JavaScript thuần: không build, không framework, không thư viện ngoài.

- Quyết định thiết kế + lý do: [Docs/DESIGN.md](Docs/DESIGN.md)
- Luồng sử dụng: [WORKFLOW.md](../Projek/AI_study_assistant/WORKFLOW.md)
- Đề bài (nguồn duy nhất về mục đích sản phẩm): [Docs/2026_Project_Virtual_Assistant_Academic.txt](Docs/2026_Project_Virtual_Assistant_Academic.txt)
- Bảng tra cứu nhân vật mèo: [avatar/reference.html](avatar/reference.html)

## Chạy thử
Trong `Frontend/Projek/` chạy `python -m http.server 8765`, mở `http://localhost:8765/AI_study_assistant/`.
URL: `#/welcome` · `#/home` · `#/plan` · `#/nb/<id>` (tổng quan) · `#/nb/<id>/chat` · `#/nb/<id>/recall|flashcards|notes|resources|plan` ·
`#/profile/profile|personalize|appearance|data` · `#/community`.
Phím tắt: `[` thu/mở sidebar · `]` ẩn/hiện cột nguồn ở màn chat · Enter gửi, Shift+Enter xuống dòng.

## Cấu trúc (tính từ `Frontend/Projek/`)
```
shared/api.js        DUY NHẤT tệp nói chuyện với backend: HỢP ĐỒNG endpoint (đầu tệp) + mock (cuối tệp)
shared/srs.js        thuật toán lặp lại ngắt quãng SM-2 (tất định); CHƯA nối vào giao diện
AI_study_assistant/
  index.html         bố cục mọi màn hình + bộ icon SVG
  style.css          toàn bộ giao diện; màu ở :root / [data-theme="dark"]; MOTION ở cuối
  js/appearance.js   chủ đề, phông, cỡ chữ, giảm chuyển động / trong suốt (nạp trong <head>)
  js/core.js         state, tiện ích, router, sidebar, bộ chọn nguồn
  js/motion.js       chuyển trang, hiệu ứng nhỏ, vệt kính trượt (GLIDE_GROUPS)
  js/composer.js     ô chat dùng chung (model, Answer/Tutor, đính kèm)
  js/home.js         Home: Up next, panel kéo-thả, Study rhythm
  js/notebook.js     Notebook: tổng quan, màn chat, Studio, Active recall
  js/plan.js         Plan: lập kế hoạch có duyệt, lịch tuần không cuộn, deadline
  js/rewards.js      quest hằng ngày + bộ nối ý dùng chung (mountConnections)
  js/avatar.js       mèo SVG theo id đồ đang mặc
  js/community.js    Community: duyệt, đánh giá, lưu, đăng notebook
  js/profile.js      Profile: 4 tab
  js/auth.js         #/welcome (đăng ký / đăng nhập), chế độ khách, hộp thoại khóa
  js/main.js         khởi động (hỏi /api/auth/me trước)
```

## Quy ước
- Comment trong code bằng **tiếng Việt**; chữ hiển thị cho người dùng bằng tiếng Anh.
- Tìm theo nhãn: **`[BACKEND]`** = chỗ backend cần đọc · **`[FRONTEND]`** = phần giao diện làm gì, sửa ở đâu.
- Icon chỉ dùng SVG trong `index.html` (`ico("ten")` trong JS), không emoji trên giao diện.

## Kết nối backend
1. Trong `shared/api.js`: `CONFIG.USE_MOCK = false`, đặt `CONFIG.BASE_URL`.
2. Cài các endpoint theo khối **HỢP ĐỒNG** ở đầu tệp (mỗi trường JSON đều có mô tả + mã lỗi).
3. Lỗi trả mã ≠ 2xx kèm `{"error": "..."}` → giao diện hiện nguyên văn. Khác origin thì bật CORS.
4. Backend chạy ổn thì xóa khối "MOCK BACKEND" ở cuối `api.js`.

Endpoint mới / đổi trong đợt này (chi tiết ở hợp đồng):

| Nhóm | Endpoint | Ghi chú cho backend |
|---|---|---|
| Tài khoản | `GET /api/auth/me`, `POST /api/auth/signup \| login \| logout` | băm mật khẩu ở server, cookie HTTP-only; khách chỉ chat General (server chặn) |
| Chỉ dẫn chung | trường `instructions` trong `/api/me/preferences` | ≤ 2000 ký tự; đưa vào system prompt mọi chat |
| Chỉ dẫn notebook | `GET/PUT /api/courses/:id/instructions` | thắng chỉ dẫn chung khi mâu thuẫn |
| Trí nhớ | `GET/PUT /api/courses/:id/memory`, `DELETE /api/memory/:id` | trợ lý tự ghi; người dùng chỉ xem/xóa/tắt |
| Tiến độ | `GET /api/courses/:id/progress` | tính tất định từ kết quả Active recall + quest |
| Active recall | `POST /api/recall`, `/recall/grade`, `/recall/:id/result`, `GET /api/recall?course=` | `grade` chỉ cho luyện tập, không cho thưởng |
| Quest | `GET /api/rewards/quest`, `POST .../quest/start`, `POST .../quest/submit` | thay `/api/rewards/quiz*`; chỉ trắc nghiệm + nối ý |
| Phần thưởng | `GET /api/rewards` → `{boxes_unopened, inventory, catalog_left}` | bỏ điểm, hạn mức, `claimed_event_ids` |
| Study rhythm | `engagement` trong `/api/dashboard` | gửi 28 ngày gần nhất |

## Đối chiếu yêu cầu đồ án
| Yêu cầu | Giao diện thể hiện ở đâu |
|---|---|
| R2 tất định | `reminders()` home.js, `checkItem()` + `calRange()` plan.js, chấm quest, tiến độ |
| R3 truy xuất | Sources theo môn, `source_ids` mọi yêu cầu, trích dẫn có trang + đoạn trích |
| R4 AI | chat, Tutor, bản nháp kế hoạch, Active recall, gợi ý tài liệu kèm lý do |
| R5 điều phối | nhãn route, model Auto, General chỉ đường, `clarify` / `refuse` |
| R7 an toàn | xác nhận trước khi đổi lịch/xóa, hỏi lại tệp sai môn, escape HTML, kiểm tra lại ở server |
| R8 đánh giá | 👍/👎 câu trả lời + gợi ý, lịch sử Active recall |

## Sửa nhanh
Màu: `:root` trong `style.css` · Lịch: `CAL`, `calRange()` trong `plan.js` · Panel mặc định: `DEFAULT_LAYOUT` trong `home.js` ·
Công cụ Studio: `STUDIO_MODULES` trong `notebook.js` · Quy tắc quest: `REWARD_RULES` trong `api.js` · Nhóm vệt kính: `GLIDE_GROUPS` trong `motion.js`.
