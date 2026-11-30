# Intelligent Study Companion – Giao diện (Front end)

> **Phần:** Frontend · **Người viết:** Anoxize · **Mục đích:** điểm bắt đầu cho dev frontend: cách chạy, cấu trúc code, quy ước, hợp đồng với backend. Mục lục: [docs/README.md](../README.md)

Đồ án CSC10014, Track A. Code giao diện nằm ở [`Frontend/`](../../Frontend/); backend nối qua `Frontend/shared/api.js`.
HTML + CSS + JavaScript thuần: không build, không framework. Thư viện ngoài chỉ dùng theo luật ở mục [Thư viện ngoài](#thư-viện-ngoài).
Đợt 2 (2026-11-28): giao diện làm lại hoàn toàn (kiểu sổ tay, chỉ chế độ sáng) và **mọi màn đọc server thật** (không còn mock).

- Quyết định thiết kế + lý do: [DESIGN.md](DESIGN.md)
- Luồng sử dụng: [WORKFLOW.md](WORKFLOW.md)
- Đề bài (nguồn duy nhất về mục đích sản phẩm): [../project-brief/assignment-2026.txt](../project-brief/assignment-2026.txt)
- Hình dạng JSON của từng endpoint: [../BACKEND_INTEGRATION_HANDOFF.md](../BACKEND_INTEGRATION_HANDOFF.md) mục 2

## Chạy thử
Server Node phục vụ cả trang lẫn API trên một origin:
```bash
cd src/module && npm start          # mở http://127.0.0.1:8000/  (tự chuyển tới /AI_study_assistant/)
```
Không có API key / không muốn chạm database: chạy LLM giả + bộ nhớ RAM (xem [INTEGRATION.md](../INTEGRATION.md) mục 3.2):
```bash
cd src/module
FAKE_LLM_PORT=8011 node dev_adapters/fake_openai_server.js &
PORT=8123 SESSION_SECRET=dev-secret-at-least-32-characters LLM_BASE_URL=http://127.0.0.1:8011/v1 LLM_API_KEY=fake LLM_MODEL=fake node server.js
```
(`node server.js` không đọc `.env` nên không có `DATABASE_URL` → dữ liệu nằm trong RAM. Đăng ký cần email có tên miền thật, ví dụ `@outlook.com`.)
Sửa `index.html` hoặc `style.css` mà không thấy thay đổi: tải lại bằng **Ctrl+Shift+R**.

URL: `#/welcome` · `#/home` · `#/notebooks` · `#/nb/<id>` (= chat) · `#/nb/<id>/notes|review` · `#/plan` ·
`#/community/resources|together` · `#/settings/account|rules|study|data|admin`. Link cũ `#/profile…` tự chuyển sang `#/settings`.
Phím tắt: `[` thu/mở sidebar · `]` thu/mở cột Resources/Roadmap trong notebook · Enter gửi, Shift+Enter xuống dòng.

## Cấu trúc (tính từ `Frontend/`)
```
shared/api.js        DUY NHẤT tệp nói chuyện với backend: đối tượng API, liveChat() (SSE), toWidget(), request()
shared/srs.js        thuật toán SM-2 (tất định); CHƯA dùng – server tự tính lịch ôn
AI_study_assistant/
  index.html         khung (sidebar + trang) + mọi màn hình + bộ icon SVG + hộp thoại dùng chung
  style.css          toàn bộ giao diện; màu ở :root (chỉ chế độ sáng); chuyển động ở cuối
  fonts/             Nunito + Caveat (woff2, SIL OFL) – tự lưu, không tải từ Google lúc chạy
  js/core.js         tiện ích, state, router, sidebar (notebook gần đây, avatar), bộ chọn nguồn, ask() / openSheet()
  js/markdown.js     richText(): Markdown → HTML an toàn; typesetMath(): công thức LaTeX bằng KaTeX
  js/composer.js     ô chat (model, Answer/Tutor)
  js/home.js         Home: widget mặc định + "Add widget", kéo-thả, lưu bố cục
  js/notebooks.js    lưới notebook, tìm, sắp xếp, tạo mới (tên + mục tiêu)
  js/notebook.js     một notebook: Chat (widget từ trợ lý), Notes, Review, cột Resources/Roadmap, xem tệp
  js/plan.js         Plan: lịch tuần, lập kế hoạch có duyệt, deadline, đồng bộ Google, notebook được tính
  js/community.js    Community: kệ chia sẻ (Notes, Rules, Dashboards), shareDialog(), nhóm học, bảng xếp hạng
  js/settings.js     Settings: Account, Assistant rules, Study preferences, Data, Admin
  js/auth.js         #/welcome (đăng ký / đăng nhập), chế độ khách, hộp thoại khóa
  js/main.js         khởi động (hỏi /api/auth/me trước)
tests/markdown.test.js   test richText (gồm cả XSS): node --test Frontend/tests/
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
| [pdf.js](https://mozilla.github.io/pdf.js/) (`pdfjs-dist`) | 4.10.38, Apache-2.0, tự lưu trong `AI_study_assistant/vendor/pdfjs/` (pdf.min.mjs, pdf.worker.min.mjs, standard_fonts) | `js/viewer.js` › `renderPdf()`: khung xem PDF tự làm (canvas + lớp chữ), tô vàng trích dẫn của `cite_sources` | `import()` lần đầu mở một PDF; chỉ vẽ trang gần khung nhìn | 348KB + worker 1.4MB + phông chuẩn 800KB (không có cmaps CJK) | Hiện phần chữ đã trích của tệp (`renderTextPages`), trích dẫn vẫn được tô |
| [d3-force](https://d3js.org/d3-force) + d3-dispatch, d3-quadtree, d3-timer | 3.0.0 / 3.0.1, ISC, tự lưu trong `AI_study_assistant/vendor/d3/d3-force.bundle.min.js` | `js/map.js`: mô phỏng lực của bản đồ kiến thức (tab Map) | Chèn `<script>` lần đầu mở tab Map | 17KB | Xếp vòng tròn tĩnh, vẫn kéo / phóng / bấm được |
| Phông [Nunito](https://fonts.google.com/specimen/Nunito) + [Patrick Hand](https://fonts.google.com/specimen/Patrick+Hand) | Google Fonts, woff2, SIL OFL | `style.css` › `@font-face`: Nunito cho chữ, Patrick Hand cho tiêu đề – cả hai có bộ chữ tiếng Việt (Caveat cũ không có nên chữ có dấu bị vỡ; tệp caveat-*.woff2 không còn dùng) | Tự lưu trong `AI_study_assistant/fonts/` (không tải CDN); trình duyệt chỉ tải bộ ký tự cần (`unicode-range`) | ~190KB tổng | `font-display: swap` → phông hệ thống |

### Đã đánh giá

| Thư viện | Kết luận | Lý do |
|---|---|---|
| highlight.js | **Nên dùng** (chưa cài) | CSC10014 là môn lập trình, nên câu trả lời thường có khối code, và đọc code không tô màu khó hơn hẳn. Đạt đủ 5 điều kiện: bản common 11.12.0 (126KB, khoảng 35 ngôn ngữ, đủ Python/Java/C++/JS/SQL), chỉ tải khi có `<pre><code>`, dự phòng là code monospace như hiện tại. `highlightElement()` đọc `textContent` và tự escape. Màu nên lấy từ token CSS của dự án (khoảng 10 lớp `.hljs-*`) thay cho file theme của thư viện, để tự hợp với light/dark. Cần sửa `richText()` để giữ lại tên ngôn ngữ sau ```` ``` ```` (hiện đang bỏ đi). |
| Chart.js | **Chưa dùng** | Hiện không màn nào cần biểu đồ đường hay cột, và backend không gửi dữ liệu theo thời gian. Biểu đồ vẽ trên canvas thì trình đọc màn hình không đọc được. Dung lượng lớn nhất (205KB). Khi thật sự cần biểu đồ, thử SVG tự viết trước (như `knowledgeMapSVG()`). |


## Kết nối backend
**Mọi màn đọc server thật** (đợt 2 bỏ `CONFIG.USE_MOCK`, `LIVE_*` và khoảng 900 dòng mock). Server tắt → lỗi "Server unreachable" hiện ở toast, trang không vỡ.
- Thêm endpoint: thêm một dòng vào đối tượng `API` trong `shared/api.js`; giao diện chỉ gọi `API.*`.
- Lỗi: server trả mã ≠ 2xx kèm `{"error": "..."}` → giao diện hiện nguyên văn; `err.status` có mã HTTP (vd Plan dùng 400 để biết chưa nối Google).
- Chat: `API.chat(p, onEvent)` gửi `message, course_tag, model, mode, source_ids, lesson_id` lên `POST /api/v1/sessions/:id/chat`.
  `onEvent(packet, replySoFar)` nhận từng gói SSE (chữ hiện dần, trạng thái tool). Kết quả: `{reply, citations, widgets, quota, warning, verification}`.
- Widget từ trợ lý (`toWidget()`): `session_checklist`, `session_goal_reached`, `concept_highlights`, `in_lesson_quick_check`,
  `hallucination_check`, `practice_quiz`, `flashcard_deck`, `study_roadmap`, `dot_map_canvas`. Loại lạ → `console.info`, bỏ qua.
- Server **không** có (nên giao diện đã bỏ): đính kèm tệp vào tin nhắn (`/api/attachments` – thêm tệp ở Resources),
  phần thưởng / quest / hộp (`/api/rewards*`), notebook cộng đồng có đánh giá (`/api/community/notebooks*`), Active recall cũ (`/api/recall`).

## Đối chiếu yêu cầu đồ án
| Yêu cầu | Giao diện thể hiện ở đâu |
|---|---|
| R2 tất định | widget Deadlines (home.js), `checkItem()` + `calRange()` plan.js, streak, chấm quiz ở server |
| R3 truy xuất | Resources theo notebook, `source_ids` mỗi lượt chat, trích dẫn mở đúng trang tệp |
| R4 AI | chat, Tutor, bài học theo roadmap, bản nháp kế hoạch, quick check, khái niệm mới, gợi ý đọc |
| R5 điều phối | model Auto, nhãn model, General cho câu hỏi không thuộc môn |
| R7 an toàn | Approve trước khi đổi lịch, xác nhận trước khi đánh dấu bài xong / xóa, hỏi lại tệp sai môn, escape HTML |
| R8 đánh giá | 👍/👎 câu trả lời, nhãn kiểm tra ảo giác, điểm quiz |

## Sửa nhanh
Màu: `:root` trong `style.css` · Sắc độ notebook: `COURSE_HUES` (core.js) · Widget Home: `WIDGETS`, `DEFAULT_WIDGETS` (home.js) ·
Lịch: `CAL`, `calRange()` (plan.js) · Chữ trạng thái tool: `TOOL_STATUS` (notebook.js) · Loại chia sẻ: `SHARE_TYPES` (community.js) · Màu avatar: `AVATAR_COLORS` (core.js).
