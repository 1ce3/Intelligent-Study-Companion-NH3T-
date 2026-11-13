# Intelligent Study Companion – Giao diện (Front end)

> **Phần:** Frontend · **Người viết:** Anoxize · **Mục đích:** điểm bắt đầu cho dev frontend: cách chạy, cấu trúc code, quy ước, hợp đồng với backend. Mục lục: [docs/README.md](../README.md)

Đồ án CSC10014, Track A. Code giao diện nằm ở [`Frontend/`](../../Frontend/); backend nối qua `Frontend/shared/api.js`.
HTML + CSS + JavaScript thuần: không build, không framework. Thư viện ngoài chỉ dùng theo luật ở mục [Thư viện ngoài](#thư-viện-ngoài).

- Quyết định thiết kế + lý do: [DESIGN.md](DESIGN.md)
- Luồng sử dụng: [WORKFLOW.md](WORKFLOW.md)
- Đề bài (nguồn duy nhất về mục đích sản phẩm): [../project-brief/assignment-2026.txt](../project-brief/assignment-2026.txt)
- Bảng tra cứu nhân vật mèo (mở trực tiếp bằng trình duyệt): [avatar-reference.html](avatar-reference.html)

## Chạy thử
Trong `Frontend/` chạy `python -m http.server 8765`, mở `http://localhost:8765/AI_study_assistant/`.
Sửa `index.html` hoặc `style.css` mà không thấy thay đổi: tải lại bằng **Ctrl+Shift+R** (server này không chống cache).
Chat thật cần bật thêm backend: xem [INTEGRATION.md](../INTEGRATION.md) mục 3.
URL: `#/welcome` · `#/home` · `#/plan` · `#/nb/<id>` (tổng quan) · `#/nb/<id>/chat` · `#/nb/<id>/recall|flashcards|notes|resources|plan` ·
`#/profile/profile|personalize|appearance|data` · `#/community`.
Phím tắt: `[` thu/mở sidebar · `]` ẩn/hiện cột nguồn ở màn chat · Enter gửi, Shift+Enter xuống dòng.

## Cấu trúc (tính từ `Frontend/`)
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
  js/focus.js        đồng hồ tập trung trong thanh trên (do trợ lý bật qua client_command)
  js/markdown.js     richText(): Markdown → HTML an toàn; typesetMath(): vẽ công thức LaTeX bằng KaTeX
tests/markdown.test.js   test richText (gồm cả XSS): node --test Frontend/tests/markdown.test.js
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

## Thư viện ngoài

**Được dùng** thư viện ngoài nếu nó giúp **hiển thị dữ liệu, câu hỏi hoặc đồ họa đẹp hơn** so với tự viết. Không dùng thư viện cho logic, trạng thái hay bố cục (những phần đó vẫn viết thuần). Thư viện phải đạt **đủ 5 điều kiện**:

1. **Ghim phiên bản + SRI:** URL có số phiên bản cụ thể (`pkg@1.2.3`, không dùng `@latest` hay `@1`), thẻ `<script>`/`<link>` có `integrity="sha256-…"` và `crossOrigin="anonymous"`. Lấy mã băm do jsDelivr công bố: `https://data.jsdelivr.com/v1/packages/npm/<pkg>@<ver>?structure=flat`.
2. **Chỉ tải khi cần:** không đặt thẻ cố định trong `index.html`. Chèn `<script>` bằng JS vào lúc trang thật sự có nội dung cần thư viện, và chỉ tải một lần (xem `loadKatex()` trong `js/markdown.js`).
3. **Có dự phòng khi tải lỗi** (mất mạng, CDN bị chặn, SRI không khớp): nội dung vẫn đọc được ở dạng thô và trang không vỡ. Chỉ ghi `console.warn`, không hiện lỗi cho người dùng.
4. **Không render HTML chưa escape:** dữ liệu từ LLM, người dùng hoặc server luôn qua `esc()` hoặc `richText()` trước. Đưa cho thư viện **chuỗi thô** (`textContent`, `data-*`) để thư viện tự escape, không đưa `innerHTML` do mình ghép. Tắt các tùy chọn cho phép HTML hoặc URL tùy ý (ví dụ KaTeX `trust: false`).
5. **Ghi vào bảng bên dưới** trong cùng commit: tên, phiên bản, dùng ở đâu, tải khi nào, dự phòng.

### Thư viện đang dùng

| Thư viện | Phiên bản | Dùng ở đâu | Tải khi nào | Dung lượng | Dự phòng khi lỗi |
|---|---|---|---|---|---|
| [KaTeX](https://katex.org) | 0.16.11 (jsDelivr, SRI) | `js/markdown.js` › `typesetMath()`: công thức `$…$`, `$$…$$`, `\(…\)`, `\[…\]` trong chat và Notes | Lần đầu trang có phần tử `.math` | 269KB JS + 23KB CSS (+ font khi cần) | Hiện mã LaTeX bằng font monospace |

### Đã đánh giá

| Thư viện | Kết luận | Lý do |
|---|---|---|
| highlight.js | **Nên dùng** (chưa cài) | CSC10014 là môn lập trình, nên câu trả lời thường có khối code, và đọc code không tô màu khó hơn hẳn. Đạt đủ 5 điều kiện: bản common 11.12.0 (126KB, khoảng 35 ngôn ngữ, đủ Python/Java/C++/JS/SQL), chỉ tải khi có `<pre><code>`, dự phòng là code monospace như hiện tại. `highlightElement()` đọc `textContent` và tự escape. Màu nên lấy từ token CSS của dự án (khoảng 10 lớp `.hljs-*`) thay cho file theme của thư viện, để tự hợp với light/dark. Cần sửa `richText()` để giữ lại tên ngôn ngữ sau ```` ``` ```` (hiện đang bỏ đi). |
| Chart.js | **Chưa dùng** | Hiện không màn nào cần biểu đồ đường hay cột, và backend không gửi dữ liệu theo thời gian. Biểu đồ vẽ trên canvas thì trình đọc màn hình không đọc được. Dung lượng lớn nhất (205KB). Khi thật sự cần biểu đồ, thử SVG tự viết trước (như `knowledgeMapSVG()`). |

## Kết nối backend
**Đã nối (đợt 1): màn chat** → server agent `src/module/server.js` (SSE). Xem [docs/INTEGRATION.md](../INTEGRATION.md):
cách chạy, các thay đổi, việc backend còn thiếu.
- `CONFIG.LIVE_CHAT = true` (mặc định): chat đi server thật, server tắt thì tự dùng mock chat. Mọi endpoint khác vẫn mock.
- `API.chat(p, onEvent)`: `onEvent(packet, replySoFar)` nhận từng gói SSE (notebook.js dùng để hiện chữ dần).
- Kết quả chat có thêm `widgets: [{kind:"flashcards"|"quiz"|"roadmap"|"map"|"game", ...}]` → nút mở trong Studio (`openWidget()` ở notebook.js) và `quota` → dòng hạn mức dưới ô chat.
- Gói `client_command` (`start_pomodoro`/`stop_pomodoro`) → `handleClientCommand()` ở `js/focus.js`.

Khi nối các endpoint còn lại:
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
