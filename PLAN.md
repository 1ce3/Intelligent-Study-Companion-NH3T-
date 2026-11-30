# Kế hoạch thuyết trình Milestone 2

## Intelligent Study Companion

> **Dự án:** CSC10014 — Smart Virtual Assistant  
> **Track:** Intelligent Study Companion  
> **Thời lượng:** 15 phút  
> **Ngôn ngữ:** Tiếng Việt  
> **Thuật toán trọng tâm:** Kahn Topological Sort kết hợp Adaptive Roadmap Ranking

---

## 1. Mục tiêu bài thuyết trình

Bài thuyết trình cần truyền đạt ba ý chính:

1. Hệ thống giải quyết nỗi đau cụ thể của sinh viên: không biết kiến thức nào nên học trước và hôm nay nên làm gì.
2. Hệ thống không chỉ là chatbot; AI được kết hợp với graph, thuật toán xếp hạng và các quy tắc kiểm tra tất định.
3. Một kịch bản demo end-to-end đã hoạt động: hỏi bằng ngôn ngữ tự nhiên → agent định tuyến → tạo roadmap → stream kết quả → người dùng duyệt lịch.

Tính năng chính được lựa chọn để thuyết trình:

- Adaptive study roadmap theo quan hệ prerequisite.
- Xếp hạng chủ đề học dựa trên mastery và deadline.
- Bản đồ kiến thức và phóng to/cắt hợp lý sang từng topic.

Thuật toán trình bày sâu:

- Kahn Topological Sort để xác định thứ tự prerequisite.
- Công thức ưu tiên để xếp hạng topic theo mức độ cần ôn.

---

## 2. Phân bổ thời gian

| Phút | Phần | Nội dung |
|---|---|---|
| 0:00–1:00 | Mở đầu | Problem statement và user |
| 1:00–2:30 | Use cases | Ba nhu cầu quan trọng nhất |
| 2:30–4:30 | Solution overview | Kiến trúc và luồng xử lý |
| 4:30–8:30 | **Algorithm deep dive** | DAG, Kahn sort, priority formula, ví dụ |
| 8:30–10:30 | Tích hợp tính năng | Chat, SSE, notebook, roadmap UI |
| 10:30–12:30 | Demo | Kịch bản end-to-end |
| 12:30–14:15 | Evidence & limitations | Test, reliability, hạn chế hiện tại |
| 14:15–15:00 | Kết luận | Giá trị và next steps |

**Nguyên tắc:**

- Không đọc code.
- Không liệt kê toàn bộ endpoint.
- Mỗi slide chỉ có một thông điệp chính.
- Demo tối đa 2 phút.
- Giải thích thuật toán bằng ví dụ có số, không chỉ trình bày công thức.

---

## 3. Slide 1 — Tiêu đề

### Tên

**Intelligent Study Companion**

**Adaptive Study Roadmap — Từ mục tiêu học tập đến thứ tự ưu tiên**

### Thông tin

- Nhóm:
- Môn: CSC10014 — Computational Thinking
- Người trình bày:

### Nội dung lời mở đầu

> “Sinh viên thường không thiếu tài liệu. Điểm khó là biết nên học kiến thức nào trước, kiến thức nào đang yếu và phải ưu tiên chủ đề nào khi deadline đến gần.”

---

## 4. Slide 2 — Vấn đề người dùng

### Target user

Sinh viên đại học đang học nhiều môn, có deadline, lịch rảnh không cố định và nguồn tài liệu rời rạc.

### Pain points

1. Không biết topic nền tảng và topic phụ thuộc nên học theo thứ tự nào.
2. Nhiều môn và deadline cùng lúc làm người dùng khó chọn việc gấp nhất.
3. Quiz cho kết quả tổng thể nhưng không tự động chuyển kết quả thành kế hoạch học tiếp theo.
4. AI có thể trả lời nhanh nhưng dễ tạo danh sách không có thứ tự hoặc không kiểm chứng prerequisite.

### Bài toán cần giải

> Hãy chuyển danh sách chủ đề, quan hệ prerequisite, mức mastery và deadline thành một roadmap có thứ tự và thứ hạng ưu tiên, mà người dùng có thể xem và duyệt trước khi áp dụng.

### Tiêu chí thành công

- Roadmap tuân thủ quan hệ prerequisite.
- Chủ đề yếu xuất hiện trước chủ đề đã thuần thục.
- Deadline gần làm tăng mức ưu tiên.
- Có cycle fallback khi dữ liệu sinh ra chu trình.
- Người dùng review và approve thay vì để AI tự sửa lịch.

---

## 5. Slide 3 — Ba use case quan trọng

Chỉ nói ba use case. Không liệt kê đầy đủ tính năng app.

### Use case 1: Lập roadmap theo môn

- Người dùng nhập mục tiêu môn học.
- Hệ thống tạo các bước kiến thức theo thứ tự.
- Roadmap tách thành topic, prerequisite và deadline.

### Use case 2: Xác định nội dung học hôm nay

- Người dùng làm quiz.
- Điểm mastery từng topic được lưu.
- Topic yếu được đẩy lên đầu roadmap.

### Use case 3: Điều chỉnh kế hoạch khi deadline thay đổi

- Nếu kỳ thi còn gần, urgency tăng.
- Roadmap tính lại thứ hạng.
- Người dùng vẫn phải duyệt trước khi lịch được cập nhật.

---

## 6. Slide 4 — Tổng quan hệ thống

```text
User request
    |
    v
Understand / validate
    |
    v
AI Agent Orchestrator
    |
    +--> Knowledge Graph / Roadmap Engine
    +--> Quiz / Study / Gamification Engine
    +--> PostgreSQL/Supabase
    |
    v
Verify / rank / format
    |
    v
SSE stream + UI widget
```

### Điểm nhấn

- LLM xử lý ngôn ngữ và quyết định khi nào gọi tool.
- Graph và ranking xử lý thứ tự học.
- Subject checker và quiz engine xử lý kết quả có tính chính xác.
- Database lưu session, user, quota và lịch.
- Frontend hiển thị roadmap, quiz, flashcard và Pomodoro.

### Lời nói ngắn

> “AI không được xử lý mọi thứ. Phần quan hệ kiến thức và thứ tự ưu tiên dùng thuật toán tất định để kết quả có thể đo, kiểm chứng và tái lập.”

---

## 7. Slide 5 — Thuật toán cốt lõi

**Adaptive Study Roadmap Ranking**

Pipeline gồm hai giai đoạn:

1. Xây dựng prerequisite DAG bằng Kahn Topological Sort.
2. Tính priority score, gán rank `1..N`.

### Input

```text
T = danh sách topic

Prerequisites:
  Variables -> Loops
  Loops -> Functions
  Variables -> Arrays

Mastery:
  Variables = 0.90
  Loops = 0.40
  Functions = 0.20
  Arrays = 0.70

Deadline:
  5 ngày
```

### Output

```text
1. Functions
2. Loops
3. Arrays
4. Variables
```

> Đây là ví dụ minh họa. Số thứ hạng thực tế được tính từ priority score, không phải do LLM tự xếp.

---

## 8. Slide 6 — Giai đoạn 1: Xây dựng prerequisite DAG

Code liên quan:

- [roadmap_ranker.js](/home/brave_rose/Desktop/homeworks/calculational%20thinking/project/Intelligent-Study-Companion-NH3T-/src/module/knowledge_graph/roadmap_ranker.js)

Trong project, hàm `buildPrerequisiteDAG(rawNodes)` thực hiện:

1. Lọc prerequisite trỏ tới chính node.
2. Chỉ giữ prerequisite tồn tại trong roadmap.
3. Tính `inDegree` cho mỗi topic.
4. Tạo `dependents` để biết topic nào phụ thuộc vào topic hiện tại.
5. Đưa topic không có prerequisite vào queue.
6. Duyệt từng topic:
   - Giảm `inDegree` của topic phụ thuộc.
   - Cập nhật `dag_depth`.
   - Khi `inDegree` bằng 0, đưa topic vào queue.

### Ví dụ graph

```text
Variables
  ├── Loops
  │     └── Functions
  └── Arrays
```

Kahn sort phải xử lý `Variables` trước:

```text
Queue ban đầu: Variables

Sau Variables:
  Loops indegree = 0
  Arrays indegree = 0

Sau Loops:
  Functions indegree = 0
```

---

## 9. Slide 7 — Pseudocode Kahn Topological Sort

```text
indegree = number_of_prerequisites(topic)
dependents = topics_that_depend_on(topic)

queue = all topics with indegree == 0

while queue is not empty:
    topic = remove(queue)
    add topic to topological_order

    for next_topic in dependents[topic]:
        depth[next_topic] =
            max(depth[next_topic], depth[topic] + 1)

        indegree[next_topic] -= 1

        if indegree[next_topic] == 0:
            add next_topic to queue

if some topics were not visited:
    they belong to a cycle
    apply cycle fallback
```

### Vì sao dùng topological sort

- Không dùng thứ tự do AI tự bịa.
- Topic nền tảng luôn xuất hiện trước topic phụ thuộc.
- Dễ xác định `dag_depth`.
- Cạnh cycle không được phép làm topo order vô hạn.

---

## 10. Slide 8 — Cycle handling

Nếu graph có chu trình:

```text
A -> B -> C -> A
```

Ba topic đều không thể vào topo order bình thường vì mỗi topic đều còn indegree.

Project hiện xử lý bằng:

1. Thu thập topic chưa được thăm.
2. Gán thêm vào topo order theo thứ tự fallback.
3. Gán `dag_depth = 1`.
4. Đếm `cyclesRemoved`.
5. Chỉ giữ cạnh prerequisite thỏa mãn thứ tự topo.

### Ý nghĩa

Fallback không chứng minh roadmap có vòng lặp là đúng; nó chỉ bảo đảm ứng dụng không crash và không vẽ dependency sai.

**Khi trình bày:** nêu đây là bảo vệ dữ liệu, không nâng vòng lặp thành thứ tự hợp lý.

---

## 11. Slide 9 — Giai đoạn 2: Priority ranking

Sau khi có depth và mastery, hàm `rankRoadmapPriorities()` tính điểm:

```text
weakness = 1 - mastery

urgencyBoost:
  1.50 nếu còn <= 3 ngày
  1.25 nếu còn <= 7 ngày
  1.00 nếu còn lâu hơn

depthPenalty = dag_depth * 0.18
```

Nếu topic đã mastery `>= 0.85`:

```text
score = 0.10 * weakness - depthPenalty
status = thriving
```

Nếu topic chưa mastery:

```text
score =
  weakness * 100 * urgencyBoost
  / (1 + depthPenalty)
  - topoIndex * 0.5

status:
  mastery < 0.50  -> needs_focus
  mastery 0.50–0.84 -> in_progress
  mastery >= 0.85 -> thriving
```

Sau đó sort giảm dần theo `priority_score` và gán rank `1..N`.

---

## 12. Slide 10 — Ví dụ tính toán

Deadline còn 5 ngày, vì vậy `urgencyBoost = 1.25`.

| Topic | Mastery | Weakness | Depth | Ước tính score |
|---|---:|---:|---:|---:|
| Variables | 0.90 | 0.10 | 0 | Chủ đề thuần thục, score thấp |
| Loops | 0.40 | 0.60 | 1 | Khoảng 50–60 |
| Functions | 0.20 | 0.80 | 2 | Score cao nhất |
| Arrays | 0.70 | 0.30 | 1 | Trung bình |

Kết quả kỳ vọng:

```text
1. Functions  — needs_focus
2. Loops      — needs_focus
3. Arrays     — in_progress
4. Variables  — thriving
```

**Giải thích bằng lời:**

- Topic `Functions` yếu, nằm sâu trong prerequisite chain và deadline gần.
- Topic `Loops` yếu nhưng nền tảng quan trọng.
- Topic `Arrays` đang tiến bộ.
- Topic `Variables` đã thành thạo nên xuống cuối.

Số liệu này minh họa logic; không khẳng định công thức hiện tại tối ưu tuyệt đối.

---

## 13. Slide 11 — Vì sao đây là thuật toán tốt

### Phù hợp bài toán

- Input không sạch: topic, prerequisite và mastery có thể thiếu.
- Kết quả phải có thứ tự, không chỉ là danh sách.
- Cần xử lý chu trình do dữ liệu LLM tạo.
- Cần giải thích vì sao topic được ưu tiên.

### Phù hợp Computational Thinking

- Decompose: chia thành graph + ranking.
- Abstract: biểu diễn topic bằng node, prerequisite bằng edge.
- Algorithm: topological sort và weighted ranking.
- Verify: kiểm tra cycle, thiếu node và mastery ngoài khoảng 0–1.
- Improve: có thể bổ sung thời lượng rảnh và spaced repetition sau này.

### Ưu điểm

- Đơn giản, dễ test.
- Không phụ thuộc model để xếp thứ tự.
- Có thể tái lập.
- Có thể giải thích từng quyết định.

---

## 14. Slide 12 — Tích hợp với hệ thống

### Agent loop

Backend Module 4 thực hiện tối đa 5 tool iterations trong một lượt chat.

1. Pre-flight quota check.
2. Hydrate sliding-window context.
3. Gửi user prompt và tool schemas cho LLM.
4. LLM trả tool call `generate_study_roadmap`.
5. Tool registry validate tham số và chạy sandbox.
6. Module 6 chạy prerequisite DAG và ranking.
7. Backend phát UI widget `study_roadmap`.

### Tool registry

- Loại `user_id` khỏi public tool schema.
- Xóa `user_id` do model tự gửi trong runtime arguments.
- Inject server-verified user context.
- Chạy tool trong timeout 5 giây.
- Ghi audit log.

### SSE

Người dùng nhìn thấy:

```text
status
tool_start
text_delta
ui_widget
done
```

Frontend chuyển widget thành danh sách bước hoặc bản đồ.

---

## 15. Slide 13 — Kịch bản demo

Thời lượng mong muốn: 2 phút.

### Chuẩn bị trước

- Backend đang chạy.
- Có tài khoản test hoặc fake server.
- Có notebook mục tiêu học.
- Chạy được câu: `make roadmap`.

### Bước 1 — Gửi yêu cầu

Ví dụ:

```text
Create a study roadmap for Loops, Functions and Recursion.
I have 5 days until the exam.
```

### Bước 2 — Quan sát luồng

- Giao diện hiển thị trạng thái `Analyzing query...`.
- Hiển thị `Generating roadmap...`.
- Dữ liệu roadmap xuất hiện từng phần.

### Bước 3 — Giải thích roadmap

Chỉ vào:

- Topic prerequisite.
- Topic cần focus.
- Topic đang tiến bộ.
- Topic đã thành thạo.

### Bước 4 — Gợi ý quiz

Gửi tiếp:

```text
Quiz me on Functions.
```

Giải thích:

- Quiz sinh ra topic mastery mới.
- Mastery score có thể dùng để re-rank roadmap.
- Người dùng duyệt lịch trước khi lưu.

### Kịch bản fallback

Nếu Gemini hoặc mạng không hoạt động:

- Chạy fake OpenAI server.
- Gõ `make roadmap`.
- Dùng ảnh chụp và pseudocode để trình bày.

---

## 16. Slide 14 — Reliability, security và testing

### Reliability

- Agent circuit breaker: tối đa 5 iterations.
- Tool timeout: 5 giây.
- Quota check trước khi mở SSE.
- Hết quota trả HTTP 429 thay vì treo stream.
- Sliding-window chat context.

### Security

- Cookie HTTP-only cho session.
- Server xác minh user.
- Không tin `user_id` do LLM gửi.
- Postgres/Supabase với Row Level Security.
- Audit payload nhạy cảm được redacted.

### Testing

Kiểm tra lại số lượng test trước buổi thuyết trình.

Các test đã có/đang có trong repo:

- Agent circuit breaker `MAX_ITERATIONS = 5`.
- Sandbox timeout.
- Server SSE và tool widgets.
- Auth signup/login/logout.
- Storage contract.
- End-to-end roadmap, quiz, calendar.
- Frontend markdown test.

**Cách diễn đạt an toàn:**

> “Hệ thống có bộ test cho agent loop, auth, tool timeout và data contract. Tỷ lệ test cụ thể sẽ được xác nhận ngay trước buổi demo.”

Không dùng con số nếu chưa chạy lại.

---

## 17. Slide 15 — Evaluation và limitation

### Đã đánh giá

- Test deterministic: topology, cycle, timeout, auth.
- End-to-end: chat → tool → SSE → widget.
- Integration: Postgres/Supabase, Gemini/fake model.

### Improvement cycle đã làm

Ví dụ minh họa:

1. Phát hiện Postgres adapter lệch tên tham số với Module 5.
2. Flashcard/quiz có thể không lưu hoặc mất dữ liệu.
3. Sửa hợp đồng object parameters.
4. Thêm storage contract test để bắt sai từ phòng SQL.

### Giới hạn hiện tại

- Dữ liệu mastery có thể thiếu hoặc chưa đủ nhiều quiz.
- Công thức ranking là baseline, chưa tối ưu bằng dữ liệu người dùng.
- Kahn sort xử lý cycle bằng fallback, không giải bài toán roadmap cycle một cách tối ưu.
- Roadmap chưa kết hợp thời lượng rảnh cụ thể.
- RAG upload/embedding chưa hoàn tất.
- Một số endpoint frontend vẫn đang mock.

---

## 18. Slide 16 — Kết luận

### Giá trị

Intelligent Study Companion biến một request mơ hồ thành một quy trình có thể kiểm chứng:

```text
User need
  -> decompose topics
  -> build prerequisite graph
  -> topological sort
  -> calculate priority
  -> stream roadmap
  -> user approves
```

### Thuật toán tóm tắt

Kahn Topological Sort tạo thứ tự prerequisite.

Adaptive ranking sử dụng:

- Mastery thấp.
- Deadline gần.
- Độ sâu prerequisite.

Hai phần kết hợp thành một roadmap dễ giải thích.

### Câu kết

> “Chúng em sử dụng AI để hiểu ngôn ngữ và tạo nội dung, nhưng thứ tự học, xếp hạng và chu trình fallback được quyết định bằng thuật toán tất định. Sản phẩm không chỉ trả lời; nó biến mục tiêu học thành roadmap có thứ tự.”

---

## 19. Phân công người thuyết trình

Không ghi vai cứng nếu chưa nhóm thống nhất. Đề xuất:

| Người | Phần đảm nhận |
|---|---|
| Presenter 1 | Problem, use cases, solution overview |
| Presenter 2 | DAG, Kahn Topological Sort |
| Presenter 3 | Priority ranking và ví dụ tính toán |
| Presenter 4 | Architecture, integration, reliability |
| Presenter 5 | Demo, test và limitation |

Nếu nhóm chỉ có 3 người:

- Người 1: problem + solution overview.
- Người 2: thuật toán và ví dụ.
- Người 3: architecture + demo + limitation.

---

## 20. Câu hỏi dự kiến

### Tại sao chọn Kahn thay vì DFS?

Kahn tạo topological order đồng thời phát hiện node chưa được thăm do cycle. Dễ gán `dag_depth` bằng queue và dễ fallback.

### Tại sao không để LLM tự xếp rank?

Rank của roadmap phụ thuộc prerequisite, mastery và deadline. Đây là phần cần repeatable và có thể kiểm tra. LLM có thể tổng hợp câu chuyện hoặc tạo topic, nhưng không nên là nguồn duy nhất cho thứ tự.

### Chu trình prerequisite làm sao?

Code append node bị cycle và loại back-edge; người dùng cần xem dữ liệu đó như cảnh báo hoặc sửa dependency. Không có bằng chứng cycle nên thứ tự đúng.

### Complexity của Kahn là gì?

Kahn của đồ thị có `V` node và `E` edge chạy trong `O(V + E)`. Việc tính depth trong một pass, sau đó ranking sort mất `O(V log V)`.

### Thuật toán ranking có học từ người dùng không?

Phiên bản hiện tại sử dụng mastery nhập thủ công hoặc từ quiz. Chưa dùng machine learning. Có thể cải thiện bằng lịch sử learning, SRS và thời gian rảnh.

### Có thực sự hoạt động trong demo không?

Roadmap engine là code thật. Phiên giao diện có thể dùng fake server nếu service AI ngoài mạng lỗi.

### Hệ thống có hiểu hết deadline và giờ rảnh không?

Phiên bản có deadline cho ranking. Kết nối giờ rảnh và lịch approve đã có ở phía frontend/backend open plan, nhưng chưa phải phần giải thích sâu của thuật toán hiện tại.

---

## 21. Checklist chuẩn bị 1 ngày trước

- [ ] Chọn 10 slide cuối cùng.
- [ ] Chạy backend và fake server.
- [ ] Chạy bộ test backend.
- [ ] Chạy test frontend.
- [ ] Chụp màn hình roadmap và quiz.
- [ ] Kiểm tra URL local không cần API key.
- [ ] Ghi lại con số test thật.
- [ ] Luyện phần thuật toán trong tối đa 4 phút.
- [ ] Luyện phần ví dụ bằng bảng topic/mastery/depth.
- [ ] Luyện demo trong tối đa 2 phút.
- [ ] Chuẩn bị fallback bằng ảnh chụp.
- [ ] Kiểm tra slide không lộ `.env`, database URL hoặc secret.
- [ ] Mỗi người đọc lại code phần mình phụ trách.

---

## 22. Checklist kiểm tra ngay trước buổi thuyết trình

- [ ] Backend chạy trên `127.0.0.1:8000`.
- [ ] Frontend chạy bằng static server.
- [ ] Fake server chạy nếu không có key.
- [ ] Browser đã mở đúng trang.
- [ ] Đăng nhập hoặc guest mode đã được chuẩn bị.
- [ ] Notebook test và roadmap mẫu còn tồn tại.
- [ ] Không mở Data & privacy chứa dữ liệu bí mật.
- [ ] Slide deck không chứa số test chưa xác nhận.
- [ ] Đồng hồ và bút chỉ trình bày.
- [ ] Từ khóa demo đơn giản: `make roadmap`, `quiz me`.

---

## 23. Kịch bản lời nói chi tiết

### Mở đầu

> “Sinh viên đại học thường có nhiều môn, deadline và tài liệu. Chatbot có thể trả lời câu hỏi, nhưng không tự biết hôm nay nên học gì trước.”

### Tổng quan

> “Hệ thống của chúng em chia bài toán thành: quản lý môn học và nguồn; agent định tuyến yêu cầu; graph lưu prerequisite; ranking tính độ ưu tiên; quiz cập nhật mastery.”

### Thuật toán

> “Chúng em biểu diễn roadmap bằng DAG. DAG là đồ thị có hướng không vòng lặp. Mỗi topic là một node, mỗi prerequisite là một edge.”

> “Kahn Topological Sort bắt đầu từ các topic không có prerequisite. Sau mỗi topic, hệ thống giảm indegree của các topic phụ thuộc và gán độ sâu. Kết quả là thứ tự kiến thức hợp lý.”

> “Sau đó, mỗi topic được tính weakness bằng `1 - mastery`. Deadline gần tạo urgency boost, topic có độ sâu cao bị điều chỉnh depth penalty. Hệ thống sort theo score rồi gán rank.”

### Tích hợp

> “LLM xử lý yêu cầu làm roadmap, nhưng thứ tự và rank không do LLM sinh ngẫu nhiên. Roadmap được Module 6 tính bằng graph và công thức tất định, sau đó gửi về frontend qua SSE.”

### Kết luận

> “Chúng em không chỉ xây một chatbot. Chúng em xây một quy trình computational: từ nhu cầu mơ hồ, chuyển thành graph, thực hiện sorting và ranking, kiểm tra cycle, stream kết quả và để người dùng duyệt.”
