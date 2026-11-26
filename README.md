# Intelligent Study Companion (NH3T)

Đồ án CSC10014, Track A: trợ lý học tập biến deadline, tiến độ, tài liệu và giờ rảnh của sinh viên thành kế hoạch học thích ứng, kèm chat AI theo từng môn.

**Tài liệu:** tất cả nằm trong [`docs/`](docs/README.md). Trang mục lục cho biết từng tài liệu thuộc phần nào, ai viết, và đọc khi nào.

## Cấu trúc repo

```
docs/                       tài liệu (xem docs/README.md)
Frontend/                   giao diện: HTML/CSS/JS thuần, không build
  AI_study_assistant/       ứng dụng (index.html, style.css, js/)
  shared/api.js             lớp duy nhất gọi backend + hợp đồng endpoint + mock
src/module/                 backend: Node.js (ES modules), không dependency
  agent_orchestrator/       Module 4: vòng lặp chat agent, SSE
  tool_registry/            Module 5: 7 tool AI, sandbox
  server.js                 HTTP adapter: POST /api/v1/sessions/:id/chat
  dev_adapters/             adapter tạm (storage RAM, client LLM, LLM giả)
```

## Chạy thử (người mới)

Cần: **Node 22+** và **Python 3** (chỉ để mở web tĩnh). Không cần `npm install` để chạy server hay test.

```bash
git clone <url repo> && cd Intelligent-Study-Companion-NH3T-

# 1. Kiểm tra mọi thứ chạy được trên máy bạn
cd src/module && npm test && cd ../..                    # 13 test backend
node --test Frontend/tests/markdown.test.js              # 6 test frontend

# 2. Chọn MỘT cách chạy backend (terminal 1)
#   a) Có API key: tạo .env từ mẫu rồi điền LLM_API_KEY, LLM_MODEL (Gemini/OpenAI/Groq/Ollama đều được)
#      Có DATABASE_URL (Postgres + pgvector, vd Supabase): chạy `npm run db:setup` MỘT lần để tạo bảng.
#      Không có DATABASE_URL: server lưu trong RAM, tắt là mất.
cd src/module && cp .env.example .env && npm start       # http://127.0.0.1:8000
#   b) Chưa có key: dùng LLM giả (trả lời theo kịch bản, đủ để thử giao diện)
cd src/module && node dev_adapters/fake_openai_server.js &
LLM_BASE_URL=http://127.0.0.1:8001/v1 LLM_API_KEY=fake LLM_MODEL=fake node server.js
#      gõ thử trong chat: "make flashcards", "quiz me", "make roadmap", "start focus"

# 3. Frontend (terminal 2) rồi mở http://localhost:8765/AI_study_assistant/
cd Frontend && python -m http.server 8765
```

- Không bật backend: frontend vẫn chạy, chat dùng câu trả lời mock (nhãn "Fast"/"Balanced"). Hiện chỉ có **chat** đi backend thật, xem [docs/INTEGRATION.md](docs/INTEGRATION.md).
- Sửa HTML/CSS mà không thấy thay đổi: **Ctrl+Shift+R**.
- `.env` chứa key thật, đã nằm trong `.gitignore`. **Không commit file này.**

## Thêm code và test của bạn

- Backend: module mới đặt trong `src/module/<ten_module>/`. Test viết bằng `node:test` + `node:assert` (xem `run_server_tests.js` làm mẫu), rồi **thêm tên file test vào script `test`** trong `src/module/package.json` để `npm test` chạy nó.
- Frontend: test đặt trong `Frontend/tests/*.test.js` (xem `markdown.test.js`: nạp file JS của giao diện bằng `vm`, không cần trình duyệt).
- Tài liệu: đặt trong `docs/` theo quy ước ở [docs/README.md](docs/README.md).
- Làm trên nhánh riêng, chạy `npm test` trước khi mở pull request.
