# Mục lục tài liệu

Mọi tài liệu của đồ án nằm trong thư mục `docs/` này, chia theo phần. **Code không nằm ở đây** (xem cột "Code liên quan").
Không biết bắt đầu từ đâu? Đọc theo thứ tự: **đề bài → frontend/README → INTEGRATION**.

## Danh sách

| Tài liệu | Phần | Người viết (theo git) | Mục đích, đọc khi nào | Code liên quan |
|---|---|---|---|---|
| [project-brief/assignment-2026.txt](project-brief/assignment-2026.txt) | Đề bài | Anoxize | Đề bài gốc CSC10014. **Nguồn duy nhất** về mục đích sản phẩm và tiêu chí chấm (R2–R8). Đọc trước tiên. | — |
| [project-brief/brainstorm.png](project-brief/brainstorm.png) | Đề bài | Anoxize | Bảng brainstorm ban đầu: vấn đề, người dùng, hình thức (webapp/chatbot). | — |
| [frontend/README.md](frontend/README.md) | Frontend | Anoxize | Điểm bắt đầu cho dev FE: cách chạy, cấu trúc file, quy ước comment `[BACKEND]`/`[FRONTEND]`, bảng endpoint mới. | `Frontend/` |
| [frontend/DESIGN.md](frontend/DESIGN.md) | Frontend | Anoxize | Quyết định thiết kế giao diện kèm lý do. Đọc trước khi đổi UI. | `Frontend/AI_study_assistant/` |
| [frontend/WORKFLOW.md](frontend/WORKFLOW.md) | Frontend | Anoxize | Luồng sử dụng từng màn hình, theo góc nhìn người dùng. | `Frontend/AI_study_assistant/js/` |
| [frontend/avatar-reference.html](frontend/avatar-reference.html) | Frontend | Anoxize | Bảng tra cứu nhân vật mèo, vẽ trực tiếp từ `avatar.js`. Mở bằng trình duyệt. | `Frontend/AI_study_assistant/js/avatar.js` |
| [backend/module-4-agent-orchestrator.md](backend/module-4-agent-orchestrator.md) | Backend · Module 4 | 1ce | Tham chiếu API engine chat agent: quota, lịch sử, SSE, vòng lặp 5 bước, các "port" mà DB/AI phải cung cấp. | `src/module/agent_orchestrator/` |
| [backend/module-5-tool-registry.md](backend/module-5-tool-registry.md) | Backend · Module 5 | 1ce | Tham chiếu API 7 tool AI (RAG, flashcard, quiz, pomodoro…), sandbox 5 giây, audit log. | `src/module/tool_registry/` |
| [worklog-2026-11-27.md](worklog-2026-11-27.md) | Backend · DB · Kết nối | Anoxize | Nhật ký 2026-11-27: kiểm chứng backend, lỗi đã sửa, **quyết định database** (Supabase, RLS, Advisors), đăng nhập thật. Đọc để biết vì sao DB và auth được làm như hiện tại. | `src/module/db/`, `src/module/session_auth.js`, `src/module/server.js` |
| [INTEGRATION.md](INTEGRATION.md) | Kết nối FE ↔ BE | Anoxize | Những gì đã nối, cách chạy server và LLM, danh sách thay đổi, **việc backend còn thiếu**, rủi ro. Đọc trước khi làm tiếp phần backend. | `src/module/server.js`, `src/module/dev_adapters/`, `Frontend/shared/api.js` |

Còn một nơi **mang tính tài liệu nhưng nằm trong code** vì nó phải đi cùng code: khối **HỢP ĐỒNG ENDPOINT** ở đầu `Frontend/shared/api.js`. Đó là đặc tả chính thức từng endpoint, từng trường JSON và mã lỗi mà backend phải cung cấp.

## Cấu trúc

```
docs/
  README.md              ← trang này (mục lục)
  INTEGRATION.md         ← kết nối FE ↔ BE (cập nhật mỗi đợt nối)
  project-brief/         ← đề bài, ý tưởng ban đầu (không sửa đề bài)
  frontend/              ← tài liệu giao diện
  backend/               ← tài liệu từng module backend (mỗi module một file)
```

## Quy ước khi thêm hoặc sửa tài liệu

1. **Đặt đúng thư mục theo phần:** `frontend/`, `backend/`, `project-brief/`. Tài liệu chung cả nhóm để ở gốc `docs/`.
2. **Tên file:** chữ thường, nối bằng `-`. Module backend đặt `module-<số>-<tên>.md`.
3. **Dòng đầu trang bắt buộc**, ngay dưới tiêu đề:
   `> **Phần:** … · **Người viết:** … · **Mục đích:** … · Mục lục: [docs/README.md](../README.md)` (đường dẫn tương đối từ vị trí file)
4. **Thêm một dòng vào bảng ở trên** mỗi khi tạo tài liệu mới.
5. **Code chỉ trỏ tới tài liệu bằng đường dẫn từ gốc repo**, ví dụ `docs/frontend/DESIGN.md`, để tìm kiếm được.
6. Mô tả API của module **đi kèm code**: đổi chữ ký hàm thì sửa luôn file `docs/backend/module-…md` trong cùng commit.
