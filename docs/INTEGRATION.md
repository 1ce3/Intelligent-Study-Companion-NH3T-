# Kết nối Backend ↔ Frontend (đợt 1 + 2)

> **Phần:** Kết nối FE ↔ BE · **Người viết:** Anoxize (cùng Claude Code) · **Mục đích:** những gì đã nối, cách chạy, việc còn thiếu ở mỗi bên. Mục lục: [docs/README.md](README.md)
>
> Ngày: 2026-11-13 · Nhánh: `Frontend` · Người đọc: dev trong nhóm (FE, BE, DB, AI) để làm tiếp.
> API của engine: [backend/module-4-agent-orchestrator.md](backend/module-4-agent-orchestrator.md), [backend/module-5-tool-registry.md](backend/module-5-tool-registry.md).
> Phạm vi đợt này: **chỉ nối những gì backend đã có** (Module 4 `agent_orchestrator` + Module 5 `tool_registry`).
> Không viết thêm tính năng backend. Những gì còn thiếu được liệt kê ở mục 5 và 6.
> Đợt 2 (cùng ngày): hiển thị mọi thứ còn lại mà backend đã gửi (trạng thái tool, đồng hồ tập trung, lộ trình, bản đồ kiến thức, minigame, hạn mức token); sửa lỗi Gemini `thought_signature`; dọn cấu trúc thư mục (mục 8).

---

## 1. Tóm tắt

| | Trước | Sau |
|---|---|---|
| Backend | 2 thư viện engine, **không có server**, không có adapter DB/AI | Có `server.js` (Node thuần, không thêm dependency), 1 endpoint chat SSE, client LLM chuẩn OpenAI, storage tạm trong RAM |
| Frontend | 100% mock (`CONFIG.USE_MOCK = true`) | **Chat** đi server thật và hiển thị **mọi loại gói** backend gửi: stream chữ, trạng thái tool, flashcard, quiz, lộ trình, bản đồ kiến thức, minigame, đồng hồ tập trung, hạn mức token. Khoảng 60 endpoint khác **vẫn mock** |
| Test | 7/7 (`npm test` bị hỏng, gọi sai tên file) | 13/13 (`npm test` đã sửa, thêm 6 test end-to-end) |

**Trạng thái web app:** chạy được đầy đủ như trước. Riêng màn chat trong notebook, nếu server agent đang bật thì trả lời bằng LLM thật qua Module 4/5. Nếu server tắt, frontend tự quay về mock chat, trang không vỡ.

---

## 2. Kiến trúc kết nối

```
Trình duyệt (localhost:8765)
  notebook.js  sendMessage()
      │  API.chat(p, onEvent)
      ▼
  shared/api.js
      ├─ CONFIG.LIVE_CHAT = true ──► liveChat()  ── POST /api/v1/sessions/:id/chat ──►  src/module/server.js (127.0.0.1:8000)
      │                               ◄── SSE: status / tool_start / tool_end /           │
      │                                        ui_widget / client_command /               ▼
      │                                        text_delta / done                 runAgentChatTurn()  (Module 4)
      │                                                                              ├─ ports.storage  = dev_adapters/memory_storage.js  (TẠM)
      │                                                                              ├─ ports.aiClient = dev_adapters/openai_compatible_client.js
      │                                                                              ├─ ports.cache    = null (chưa có Redis)
      │                                                                              └─ toolRegistry   = createToolRegistry()  (Module 5)
      └─ mọi endpoint khác ──► mockRequest()  (như cũ)
```

`liveChat()` ghép các gói SSE lại thành **đúng dạng kết quả cũ** của `POST /api/chat` (`{chat_id, reply, route, citations, ...}`), nên phần giao diện gần như không phải sửa.

---

## 3. Cách chạy local

### 3.1 Với LLM thật
```bash
cd src/module
cp .env.example .env        # điền LLM_BASE_URL, LLM_API_KEY, LLM_MODEL (tra tên model ở trang tài liệu của nhà cung cấp)
npm start                   # http://127.0.0.1:8000  (kiểm tra: GET /api/v1/health)

cd Frontend
python -m http.server 8765  # mở http://localhost:8765/AI_study_assistant/
```
Có thể dùng mọi endpoint **tương thích OpenAI Chat Completions**: OpenAI, Gemini (`.../v1beta/openai`), Groq, DeepSeek, Ollama (`http://localhost:11434/v1`). Ví dụ URL có sẵn trong `.env.example`.
`.env` đã nằm trong `.gitignore`. **Không commit key.**

### 3.2 Không cần API key (LLM giả theo kịch bản)
```bash
cd src/module
node dev_adapters/fake_openai_server.js                          # 127.0.0.1:8001
LLM_BASE_URL=http://127.0.0.1:8001/v1 LLM_API_KEY=fake LLM_MODEL=fake node server.js
```
LLM giả gọi tool theo từ khóa trong tin nhắn: "roadmap" → `generate_study_roadmap`, "map" → `export_dot_map`, "game" → `start_study_minigame`, "focus" → `manage_focus_session` (1 phút), "flashcard" → `create_flashcards`, "quiz" → `generate_practice_quiz`. Còn lại trả về `Echo: …`.
Muốn thử song song với server thật: chạy server giả ở cổng khác (`PORT=8002 …`), rồi trong Console của trang gõ `CONFIG.BASE_URL = "http://localhost:8002"`.

### 3.3 Test
```bash
cd src/module && npm test       # 7 test cũ (Module 4/5) + 6 test server end-to-end
```

---

## 4. Danh sách thay đổi

### 4.1 Backend (`src/module/`)

| File | Mới/Sửa | Nội dung |
|---|---|---|
| `server.js` | Mới | HTTP adapter bằng `node:http`. Route `POST /api/v1/sessions/:id/chat` (đúng mẫu ở README Module 4 §5) và `GET /api/v1/health`. Có kiểm tra đầu vào: id session `[A-Za-z0-9_-]{1,64}`, body ≤ 64KB, message 1–8000 ký tự. CORS chỉ cho phép `localhost`/`127.0.0.1`. Lỗi trả `{error, error_code, message}` (frontend đọc `error`). Chỉ bind `127.0.0.1`. Export `createAppServer()` để test. |
| `dev_adapters/openai_compatible_client.js` | Mới | `ports.aiClient`: gọi `/chat/completions` với `stream: true` bằng `fetch`, đổi định dạng message của Module 4 sang định dạng OpenAI, ghép `tool_calls` được stream thành nhiều mảnh. Giữ lại `extra_content` của tool call và gửi trả nguyên văn: các model Gemini có "thinking" bắt buộc gửi lại `thought_signature`, nếu không sẽ trả **400 "Function call is missing a thought_signature"**. Timeout 60 giây. Lỗi từ nhà cung cấp chỉ hiện phần `message`, bản đầy đủ ghi ở log server. |
| `dev_adapters/memory_storage.js` | Mới, **TẠM** | `ports.storage` trong RAM: quota (mặc định 200k token mỗi user), lịch sử chat theo session. `searchDocumentChunks` trả `[]`. Khởi động lại server là mất hết. |
| `dev_adapters/fake_openai_server.js` | Mới | LLM giả cho dev/test (xem 3.2). Gọi được cả 7 tool, gửi kèm `thought_signature` giả giống Gemini. |
| `run_server_tests.js` | Mới | 6 test: chat thường; chat có tool (flashcard, kiểm tra `thought_signature` được gửi trả); roadmap/dot-map/minigame/pomodoro; validate/503/CORS/404; hết quota; cắt cửa sổ lịch sử. |
| `package.json` | Sửa | `test` đang trỏ sai (`node -- test run_mock_test.js`), đã sửa thành `node --test run_mock_tests.js run_server_tests.js`. Thêm `start`. |
| `.env.example` | Mới | Mẫu cấu hình `LLM_*`, `PORT`, `DEV_USER_ID`. |
| `../../.gitignore` | Sửa | Thêm `.env`, `node_modules/`. |

**Không sửa** file nào trong `agent_orchestrator/` và `tool_registry/`.

### 4.2 Frontend (`Frontend/`)

Tìm theo tên hàm (số dòng thay đổi liên tục).

| File › chỗ sửa | Nội dung | Lý do |
|---|---|---|
| `shared/api.js` › `CONFIG.LIVE_CHAT` | Cờ mới, mặc định `true` | Riêng chat đi server thật, các endpoint khác vẫn mock. Đặt `false` để quay về mock hoàn toàn. |
| `shared/api.js` › `API.chat(p, onEvent)` | Thêm tham số thứ hai (tùy chọn) | Callback nhận từng gói SSE: chữ dần, trạng thái tool, lệnh đồng hồ. Ai gọi `API.chat(p)` như cũ vẫn chạy. |
| `shared/api.js` › `chatBody()` | Tách body của `/api/chat` cũ | Dùng chung với nhánh fallback về mock. |
| `shared/api.js` › `liveChat()` | Gọi SSE, đọc stream bằng `fetch` + `ReadableStream`, ghép thành `{chat_id, reply, route, citations, widgets, quota}` | Giữ nguyên hợp đồng mà giao diện đang dùng. Lỗi mạng (server tắt) thì gọi mock chat. Server trả lỗi thì hiện nguyên văn `error`. |
| `shared/api.js` › `toWidget()` | Đổi `ui_widget` của backend sang dữ liệu giao diện (5 loại, xem 4.3) | Một chỗ duy nhất biết định dạng widget của backend. |
| `shared/api.js` › mock `/api/chats/:id` | Regex `(d+)` → `([w-]+)` | Chat thật có id UUID. Chat mock vẫn dùng id số. |
| `AI_study_assistant/js/notebook.js` › `sendMessage()` › `onEvent` | `text_delta` → chữ hiện dần. `tool_start` → dòng trạng thái trong bong bóng đang gõ. `client_command` → `handleClientCommand()`. Vẽ lại tối đa 1 lần mỗi khung hình | C1, C3, C4 |
| `notebook.js` › `messageHTML()` | Mỗi widget là một thẻ có nút (`data-chat-widget`). Bong bóng đang gõ có thêm `.typing-status` | Hiển thị widget và trạng thái tool |
| `notebook.js` › `TOOL_STATUS`, `GAME`, `WIDGET_UI` | Bảng chữ hiển thị cho từng tool và từng loại widget | Thêm tool hoặc widget mới thì chỉ sửa ở đây |
| `notebook.js` › `openWidget()` | Flashcards → `showFlashcards()`. Quiz → `runRecall()`. Roadmap → danh sách bước. Map → `knowledgeMapSVG()`. Game → mở Active recall với dạng câu gần nhất | Dùng lại màn có sẵn khi được. Điểm quiz vẫn lưu vào Progress |
| `notebook.js` › `knowledgeMapSVG()` | SVG: các khái niệm xếp trên vòng tròn, đường nối = liên kết, tên đầy đủ trong `<title>` | C5 |
| `notebook.js` › `showQuota()` | Dòng "AI usage: … tokens left" dưới ô chat. Dưới 10% thì chuyển màu cảnh báo | C6 |
| `AI_study_assistant/js/markdown.js` (mới) | `richText()`: Markdown → HTML an toàn (escape trước rồi mới thêm thẻ, link chỉ nhận http(s)), gồm tiêu đề, đậm/nghiêng, danh sách lồng, bảng, code, trích dẫn. `typesetMath()`: công thức `$…$`, `$$…$$`, `\(…\)`, `\[…\]` vẽ bằng **KaTeX 0.16.11** (jsDelivr + SRI, chỉ tải khi có công thức, mất mạng thì hiện mã LaTeX) | Gemini trả lời bằng Markdown + LaTeX, trước đây hiện dạng chữ thô. Dùng trong chat (`messageHTML`) và Notes (`showNotes`). Test: `node --test Frontend/tests/markdown.test.js` (6 test, gồm XSS) |
| `AI_study_assistant/js/focus.js` (mới) | Đồng hồ tập trung: `startFocus`, `stopFocus`, `handleClientCommand`. Lưu `localStorage["sc.focus"]` nên tải lại trang vẫn chạy tiếp. Hết giờ thì hiện toast | C4 |
| `AI_study_assistant/index.html` | `#focusTimer` trong `.pagebar` (trước `#pageActions`), `#quotaNote` dưới `#chatComposer`, `<script src="js/focus.js">`, `<script src="js/markdown.js">` | Markup cho C4, C6 |
| `AI_study_assistant/style.css` | Khối "Kết quả từ trợ lý" (trước mục MOTION): `.typing-status`, `.focus-timer`, `.roadmap`, `.kmap`, `.quota-note`. Dùng token màu có sẵn, chạy được cả light và dark | |

### 4.3 Cách `liveChat` ánh xạ dữ liệu

| Trường giao diện cần | Lấy từ |
|---|---|
| `chat_id` | id UUID do client sinh khi bắt đầu chat mới, dùng làm `sessionId` cho server |
| `reply` | nối mọi `text_delta` |
| `route` | `"retrieval"` nếu có gọi `search_study_materials`. `"quiz"` nếu có gọi tạo quiz/flashcard. Còn lại `"chat"` |
| `citations` | `tool_end` của `search_study_materials`: `chunks[].file/page/excerpt` → `source/page/snippet` |
| `widgets` (mới) | `ui_widget` → `flashcards {cards}` · `quiz {set:{id, items}}` · `roadmap {steps:[{title, after}]}` · `map {nodes:[{id,label}], edges:[{from,to}]}` · `game {game_type, seconds}` |
| `quota` (mới) | gói `done` → `{token_limit, tokens_used, remaining_tokens}` |
| (không trả về) `client_command` | xử lý ngay trong `onEvent`, không lưu vào tin nhắn |
| `model`, `warning`, `plan_draft`, `redirect`, `course` | **không có**: server không trả về |

Chat thật cũng được ghi vào kho mock (`_db.chats`, `_db.chatMsgs`) để sidebar và "mở lại chat" vẫn chạy trong phiên. Tải lại trang thì danh sách chat mất (vì là mock), nhưng server vẫn giữ lịch sử theo `sessionId` cho đến khi server khởi động lại.

---

## 5. Việc BACKEND còn thiếu (frontend đã có, đang chạy mock)

### 5.1 Cần làm để chat chạy đúng nghĩa (ưu tiên cao)

| # | Việc | Ai | Chi tiết |
|---|---|---|---|
| B1 | **Adapter Postgres thật** thay `memory_storage.js` | DB | Đúng tên hàm hiện có: `getUserQuota`, `incrementUserTokens`, `getSessionMessages`, `appendMessage`, `searchDocumentChunks`, (tùy chọn) `saveFlashcards`, `saveQuiz`, `upsertFocusSession`, `getKnowledgeSubgraph`, `logToolExecution`. Truyền vào `createAppServer({ storage })` trong `server.js`. |
| B2 | ✅ **Auth thật** (2026-11-27) | BE | `POST /api/auth/signup|login|logout`, `GET /api/auth/me` trong `server.js` + `session_auth.js`: scrypt, cookie HttpOnly/Secure/SameSite=Lax ký HMAC (`SESSION_SECRET`), giới hạn đăng nhập sai. Chat chạy dưới user đã đăng nhập; khách (`DEV_USER_ID`) chỉ chat General. Postgres lọc session theo chủ. Frontend: `CONFIG.LIVE_AUTH`. Còn lại: policy RLS theo `auth.uid()` (nếu dùng Data API), bảng sessions để thu hồi token. |
| B3 | **RAG: upload + chunk + embedding tài liệu** | BE/DB/AI | `searchDocumentChunks` đang trả `[]`, nên trợ lý không thấy tài liệu nào. Frontend upload qua `POST /api/sources` (multipart `file` + `course`). Cần lưu file, cắt chunk, tạo embedding, và lọc theo `source_ids` mà frontend gửi. |
| B4 | **Nhận thêm tham số chat** | BE | Frontend đã gửi (trong hợp đồng `/api/chat`) nhưng server SSE chưa nhận: `source_ids` (lọc RAG), `mode: "answer"|"tutor"` (đổi system prompt), `model` (id từ `/api/models`), `attachment_ids`. Hiện `liveChat` chỉ gửi `{message, course_tag}`. |
| B5 | **Router / nhãn route** | BE/AI | Frontend hiển thị `route` ∈ `retrieval|planner|deadline|quiz|clarify|refuse|chat|redirect`, cùng `warning`, `redirect`, `course` (gợi ý chuyển notebook) và `plan_draft`. Server nên phát thêm, ví dụ trong gói `done`, rồi `liveChat` đọc thay cho phần đoán từ tên tool. |
| B6 | ✅ **Lỗi 429 không tới được client** (2026-11-27) | BE (Module 4) | Đã sửa: `agent_runner_loop.js` tạo SSE writer **sau** kiểm tra quota, client nhận JSON 429. |
| B7 | **Redis** (`ports.cache`) | DB | Tùy chọn, hiện truyền `null`. |
| B8 | **Knowledge graph** `getKnowledgeSubgraph(userId, courseTag)` → `{nodes, edges}` | DB / Module 6 | Thiếu thì bản đồ kiến thức luôn rỗng. Frontend đọc được node `{id, text|label|title}` và cạnh `{fromNode,toNode}` hoặc `{from,to}` (định dạng Obsidian JSON Canvas). |
| B9 | **Nội dung minigame** | Module 7 | `start_study_minigame` chỉ trả loại game và thời gian. Cần thêm câu hỏi hoặc cặp nối ý trong `ui_widget.state`, khi đó frontend sẽ vẽ game riêng thay cho Active recall (xem `shortcut:` trong `openWidget`). |
| B10 | **REST dừng phiên tập trung** | BE | Nút Stop trên đồng hồ chỉ dừng ở trình duyệt. Cần ví dụ `POST /api/focus/:id/stop` để cập nhật bảng `focus_sessions` (gọi trong `stopFocus()` ở `js/focus.js`). Nên có thêm `GET /api/me/quota` để hiện hạn mức ngay khi mở trang. |

### 5.2 Các endpoint frontend gọi mà backend chưa có (đang chạy mock)

Hợp đồng đầy đủ (từng trường JSON, mã lỗi) nằm ở **đầu file `Frontend/shared/api.js`**.

| Nhóm | Endpoint |
|---|---|
| Tài khoản | `GET /api/auth/me`, `POST /api/auth/signup`, `/login`, `/logout` |
| Hồ sơ | `GET/PUT /api/me/preferences`, `GET/PUT /api/me/layout`, `GET /api/me/export`, `GET/PUT /api/me/avatar` |
| Dashboard | `GET /api/dashboard`, `PATCH /api/goals/:id` |
| Môn / tài liệu | `GET/POST /api/courses`, `DELETE /api/courses/:id`, `GET/POST /api/sources`, `PATCH/DELETE /api/sources/:id` |
| Chat phụ trợ | `GET /api/models`, `POST /api/attachments`, `GET /api/chats`, `GET/PATCH /api/chats/:id`, `POST /api/feedback` |
| Ghi chú | `GET /api/notes?course=`, `POST /api/notes`, `DELETE /api/notes/:id` |
| Lịch / kế hoạch | `GET/POST /api/events`, `PATCH/DELETE /api/events/:id`, `POST /api/plan/drafts`, `POST /api/plan/drafts/:id/approve`, `DELETE /api/plan/drafts/:id` |
| Học tập | `POST /api/quiz`, `POST /api/flashcards` (Studio gọi trực tiếp kèm `source_ids`, **khác** luồng tool qua LLM), `POST /api/recall`, `/recall/grade`, `/recall/:id/result`, `GET /api/recall?course=`, `GET /api/courses/:id/progress` |
| Notebook | `GET/PUT /api/courses/:id/instructions`, `GET/PUT /api/courses/:id/memory`, `DELETE /api/memory/:id` |
| Gợi ý | `GET /api/recommendations?course=`, `POST /api/recommendations/:id/feedback` |
| Phần thưởng | `GET /api/rewards`, `GET /api/rewards/quest`, `POST .../quest/start`, `.../quest/submit`, `POST /api/rewards/boxes/open` |
| Cộng đồng | `/api/community/*` (list, courses, get, publish, unpublish, rating, save/unsave, library, report) |

Khi một nhóm endpoint đã có thật: đặt `CONFIG.USE_MOCK = false` thì **mọi** endpoint sẽ đi `CONFIG.BASE_URL`. Nếu muốn bật dần từng nhóm, nên làm cờ theo nhóm như `LIVE_CHAT`.

---

## 6. Backend đã có → frontend hiển thị (trạng thái)

| # | Khả năng backend | Trạng thái FE | Đề xuất |
|---|---|---|---|
| C1 | Stream chữ (`text_delta`) | ✅ **Đã làm** | — |
| C2 | Widget `flashcard_deck`, `practice_quiz` | ✅ **Đã làm** (mở trong Studio) | Lưu thẻ vào thư viện Flashcards khi có `saveFlashcards` thật |
| C3 | Trạng thái tool (`tool_start`) | ✅ **Đã làm**: "Searching your files…", "Making flashcards…", … trong bong bóng đang gõ | — |
| C4 | Pomodoro (`client_command` `start_pomodoro`/`stop_pomodoro`) | ✅ **Đã làm**: đồng hồ trong thanh trên, có nút Stop, nhớ qua lần tải lại trang | Nút Stop chỉ dừng ở trình duyệt (B10) |
| C5a | `study_roadmap` | ✅ **Đã làm**: danh sách bước theo thứ tự ưu tiên, ghi "After: …" | — |
| C5b | `dot_map_canvas` | ✅ **Đã làm**: bản đồ SVG | Hiện **luôn rỗng** vì storage chưa có `getKnowledgeSubgraph` (B8) |
| C5c | `minigame_card` | ✅ **Đã làm**: thẻ có nút Play mở Active recall (speed_match → nối ý, boss_quiz → quiz, streak_challenge → mix) | Backend chưa gửi nội dung game (B9) |
| C6 | Quota token (`done.quota`) | ✅ **Đã làm**: dòng dưới ô chat | Chỉ biết sau lượt chat đầu, chưa có `GET` quota |
| C7 | Audit log tool (`toolRegistry.getAuditLogs()`) | Không làm | Dữ liệu cho admin/debug, không phải cho người dùng. Cần thì thêm endpoint admin có auth |
| — | `client_command` `refresh_dot_map` | Bỏ qua (ghi console) | Bản đồ chỉ vẽ khi mở thẻ, không có màn nào cần làm mới |

---

## 7. Rủi ro và hạn chế đã biết

- **Không có auth:** server tin mọi request là `DEV_USER_ID`. Chỉ bind `127.0.0.1`, **không deploy** ở trạng thái này.
- **Storage trong RAM:** khởi động lại server là mất lịch sử chat và quota.
- **Chat mock và chat thật lẫn nhau:** mở một chat mock cũ (id số) rồi gửi tiếp thì server bắt đầu lịch sử mới cho id đó, vì không có các tin mock trước.
- **Chế độ Tutor, chọn model, file đính kèm, nguồn đã tick:** không có tác dụng khi chat đi server thật (B4). File đính kèm vẫn được "upload" lên mock nhưng server không nhận.
- **General notebook:** server không chặn hay chuyển hướng câu hỏi theo môn như mock làm (B5).
- **Quiz trong chat:** id bộ câu hỏi lấy từ mock để nút Finish lưu được điểm. Khi có backend recall thật, server phải trả recall id cùng widget (xem chú thích `shortcut:` trong `toWidget`).
- **Gemini (đã thử với key thật, free tier):** đang dùng `LLM_MODEL=gemini-flash-lite-latest`. Ngày 2026-11-13: `gemini-flash-latest` báo 503 (quá tải), `gemini-3.8-flash` quá 60 giây không trả lời, `gemini-2.5-flash` báo 404 (đã ngừng cho người dùng mới). Muốn đổi model thì chỉ sửa `.env`. Gemini stream `tool_calls` **không có `index`** và có kèm `extra_content.google.thought_signature`, client đã xử lý cả hai.
- **Đọc tài liệu đã upload:** chưa được. Trợ lý vẫn gọi tool `search_study_materials`, nhưng `searchDocumentChunks` trả rỗng nên nó trả lời bằng kiến thức chung và nói là không tìm thấy trong tài liệu. Cần làm B3.
- **Cache trình duyệt:** `python -m http.server` không gửi header chống cache, nên sau khi sửa `index.html` hoặc `style.css`, trình duyệt có thể vẫn dùng bản cũ (thiếu phần tử mới, CSS không áp dụng). Luôn tải lại bằng **Ctrl+Shift+R**, hoặc bật "Disable cache" trong DevTools khi phát triển.
- **Server phải đang chạy:** nếu nhãn câu trả lời có "Balanced", "Fast" hoặc "Deep" thì đó là **mock** (server thật không gửi nhãn model). Nghĩa là `npm start` chưa chạy, hoặc trang không được mở từ `http://localhost`/`127.0.0.1`.

---

## 8. Cấu trúc thư mục đã đổi (đợt 2)

| Trước | Sau | Ghi chú |
|---|---|---|
| `Frontend/Projek/AI_study_assistant/` | `Frontend/AI_study_assistant/` | Bỏ một lớp thư mục thừa. Đường dẫn tương đối trong HTML (`../shared/api.js`) giữ nguyên |
| `Frontend/Projek/shared/` | `Frontend/shared/` | |
| `Frontend/projekdocs/` (tài liệu) | `docs/` | Xem [docs/README.md](README.md) |
| `Frontend/projekdocs/.claude`, `.vscode` | `Frontend/ClaudePersonal/` | Cấu hình editor cá nhân, **git bỏ qua**. Đã gỡ khỏi repo (`git rm --cached`); file vẫn còn trên máy |

Chạy frontend: `cd Frontend && python -m http.server 8765` (thay cho `cd Frontend/Projek`).

## 9. Bằng chứng kiểm thử

- `npm test` (Node v24.14.1): **12 pass / 0 fail** (trước khi sửa: 7/7 khi chạy trực tiếp `node run_mock_tests.js`).
- Trình duyệt (Chrome, `localhost:8765` + `server.js` + LLM giả), notebook CSC10014:
  - "hello from the browser" → `Echo: hello from the browser`, nhãn "General chat", chat id dạng UUID.
  - "make flashcards…" → 2 gói `text_delta` qua `onEvent`. Thẻ "Flashcards · 2 cards". Mở được, lật thẻ đúng mặt sau.
  - "quiz me" → thẻ "Practice quiz · 2 questions". Trả lời 2/2, Finish báo "You scored 2 / 2".
  - Mở lại chat từ danh sách: đủ 4 tin, 2 widget.
  - Tắt server, gửi tin nhắn → trả lời của mock (chat id `1007`). Console chỉ có một cảnh báo `[api] Agent server unreachable … using mock chat`.
- Gemini thật (`gemini-flash-lite-latest`) qua `server.js`:
  - "whats the biggest country?" → stream câu trả lời về Nga.
  - "whats decomposition? search my materials" (CSC10014) → gọi `search_study_materials` 2 lần, cả 2 `success`, sau đó trả lời. Trước khi sửa `thought_signature`, câu này lỗi 400. Test hồi quy: `run_server_tests.js` kiểm tra `extra_content` được gửi trả.
- Đợt 2 (Chrome, LLM giả ở cổng 8002, notebook CSC10014):
  - "make roadmap" → thẻ "Study roadmap · 3 steps", mở ra: "Variables · Start here", "Loops · After: Variables", "Functions · After: Variables, Loops" (đã xếp theo `priority_rank`).
  - "show map" → thẻ "Knowledge map · 0 concepts", mở ra hiện đúng thông báo rỗng.
  - "play game" → thẻ "Boss quiz · 60s". Bấm Play mở Active recall với dạng `quiz`.
  - "start focus" → đồng hồ hiện ở thanh trên, đếm ngược, `sc.focus` được lưu. Tải lại trang vẫn chạy tiếp. Ở Home nằm góc phải, không làm lệch tiêu đề. Stop → ẩn đồng hồ, xóa `sc.focus`, hiện toast.
  - "make flashcards" → bong bóng đang gõ hiện "Making flashcards…".
  - Dòng "AI usage: 199,200 of 200,000 tokens left" dưới ô chat.
  - Console không có lỗi. `npm test`: **13/13**.
