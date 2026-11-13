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

## Chạy nhanh

```bash
# 1. Backend (cần Node 22+). Điền key LLM vào src/module/.env (xem .env.example)
cd src/module && npm start                                         # http://127.0.0.1:8000

# 2. Frontend (terminal khác)
cd Frontend && python -m http.server 8765                          # mở http://localhost:8765/AI_study_assistant/

# Test backend
cd src/module && npm test

# Test frontend (bộ hiển thị Markdown/công thức)
node --test Frontend/tests/markdown.test.js
```

Không bật backend thì frontend vẫn chạy bằng dữ liệu mock. Hiện chỉ có **chat** đi backend thật, xem [docs/INTEGRATION.md](docs/INTEGRATION.md).
