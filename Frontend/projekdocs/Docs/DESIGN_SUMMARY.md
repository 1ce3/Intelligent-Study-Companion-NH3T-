# Intelligent Study Companion: design summary

*CSC10014 Computational Thinking, 2026 · Track A: "Turn deadlines, progress, learning resources, and available time into an adaptive study plan." Core ideas: scheduling, ranking, retrieval, learner modeling.*

This document gathers the main design ideas, the reasoning behind them, and how the workflows run, for use in the engineering report. Detailed decision records are in [DECISIONS.md](DECISIONS.md) (ADR-01 to ADR-14), the user flows are in [WORKFLOW.md](../version2-dashboard/WORKFLOW.md), and the backend contract is in [shared/api.js](../shared/api.js).

---

## 1. The problem we chose

**User.** A university student (our persona: a 2nd-year Computer Science student) taking 4–6 courses at once, each with its own deadlines, slides and notes.

**Pain point.** The student does not lack information; they lack a starting point. Deadlines live in the LMS, materials in folders, and free time in their head. Our team's first notes framed it as *"không biết bắt đầu từ đâu để hiệu quả"*: not knowing where to start in order to be effective. Plans made by hand break the moment a session is missed.

**What the system must do.** Answer one question every day: ***"What should I study next, and is my week still on track?"*** To answer it, the system combines four inputs:

| Input | Where it comes from in our system |
|---|---|
| Deadlines | Calendar events of kind `deadline` |
| Progress | Event status (todo / in progress / done), missed study sessions, quiz results (planned) |
| Learning resources | Sources uploaded to each course notebook, and vetted recommendations |
| Available time | Weekly free-time grid, daily limit and session length (Profile → Study plan) |

**Non-goals.**
- The assistant never changes the calendar without approval.
- It does not create or delete courses on its own.
- It does not grade work.
- It does not replace the LMS.
- It does not give audio/video overviews or mind maps; these are costly and do not serve R1–R8.

---

## 2. Computational-thinking map

The brief's pipeline is *understand → decompose → represent → decide → execute → verify → improve*. Each step maps to concrete parts of the product:

| CT step | What we did | Where it lives |
|---|---|---|
| **Understand** | Reduced a vague need ("help me study") to one daily question and four inputs (section 1) | Home: greeting line + Up next |
| **Decompose** | Split the assistant into capabilities: answer from sources (retrieval), plan a week (scheduling), decide what is urgent (ranking), model the learner (confidence and progress), suggest resources (ranking with reasons) | One screen per job: Home, Notebook, Plan, Profile |
| **Represent** | Explicit data models: course = notebook; event with `kind`; free time as a 7×3 grid; confidence as an integer 1–5; plan as a *draft* that differs from calendar events | `shared/api.js` contract |
| **Decide** | Deterministic algorithms where correctness matters (scheduler, reminders, ranking); the LLM only where language is the problem (answers, summaries, tutor dialogue) | Section 4 |
| **Execute** | Draft → human approval → calendar write. Chat answers carry route, model and citations | Plan step 3, notebook chat |
| **Verify** | Client and server validation, "unplaced" report, clash warnings, citations you can open, source-mismatch warnings, refusal route | Section 6 |
| **Improve** | Thumbs up/down logged with route and model; disliked recommendations hidden and learned from; missed sessions fed back into a new draft | Section 7 |

---

## 3. Decomposition: what the system is made of

```
Home ──────── "what next?"     Up next (ranking rules) · Today · Study rhythm · Progress · Suggested for you
Notebook ──── "help me learn"  Sources (retrieval scope) | Chat (Answer / Tutor) | Studio (quiz, flashcards, notes, resources)
Plan ──────── "fit it in"      Sources → AI draft → You approve → Calendar  ·  deadlines  ·  week calendar
Profile ───── "who am I"       Profile (learner model) · Study plan (available time) · Appearance · Data & privacy
                  │
                  ▼
        shared/api.js   ← the ONLY file that talks to the backend (contract + mock)
```

**Why one notebook per course (ADR-04).** An earlier global course filter acted as hidden state ("where did my deadline go?"). Scoping by notebook makes the context visible. It also limits retrieval to that course's files, which reduces wrong-source answers before any model runs.

**Why a separate Profile page.** Track A's inputs "available time" and "learner modeling" had no home in the interface. Before this change, free time was a free-text box the scheduler could not read reliably. Making these inputs explicit and structured turns an AI guess into a computable constraint.

---

## 4. Decide: algorithms and where AI is (and is not) used

### 4.1 The scheduler (R2: deterministic, testable)

The scheduler lives in `mockDraft()` in `shared/api.js`, and the backend can port it unchanged.

```
INPUT  deadlines D, selected sources S, prefs P = {availability[7][blocks], max_per_day, session_len, spaced_review},
       confidence C[course] ∈ 1..5, horizon H days
1  TASKS ← for each open deadline d in D: 1 session (2 if C[d.course] ≤ 2)
           for each source s in S: 1 study session (due = end of horizon)
2  RANK  ← sort TASKS by (due date ascending, then C[course] ascending)          -- EDF, weakest course breaks ties
3  for task in RANK:                                                             -- greedy placement
       for day in 1..H while day < task.due:
           slot ← first free block on day with room for session_len,
                  and day total + session_len ≤ max_per_day                     -- breaks of 5 or 10 min between sessions
           if slot: place(task, day, slot); break
       if task is a source study and spaced_review: try to place "Recall" at day+1 and day+3
       if not placed: UNPLACED ← UNPLACED ∪ {task, reason}                       -- never drop silently
4  place one 30-min review quiz in the last free slot of the horizon
OUTPUT draft = {items (each with a human-readable reason), unplaced}
```

**Why this design.**
- **EDF (earliest deadline first)** is the classic rule for keeping lateness low on a single resource, and here the student's time is that resource. It is easy to explain: "this is first because it is due first."
- **The confidence tie-break** is the simplest learner model that changes behaviour visibly: weak courses get earlier and extra sessions.
- **Greedy placement** runs in about O(tasks × days × blocks), so it is instant at our scale. The result is the same for the same input, which makes it testable (R8). A full constraint solver would add complexity without a visible benefit for the user.
- **An explicit `unplaced` list** is our verification step: when time is insufficient, the system says so and links to the setting that fixes it.
- **Each item's `reason`** shows the rule that placed it (for example, "Due 2026-10-25 · you rated Discrete Math 2/5, so it gets an extra session"). The user can check the plan instead of trusting it blindly.

### 4.2 Other deterministic rules

| Capability | Rule |
|---|---|
| **Up next** (ranking) | Pending draft → missed study sessions → overdue deadlines → deadlines within *N* days (N set in Profile), soonest first |
| **Clash check** | A draft item at the same date and time as an existing event shows a warning (does not block); past dates or empty titles block approval |
| **Reschedule** | Each missed session moves to the next free slot in the student's availability and is marked "Moved from X to Y" |
| **Validation** | Preferences are range-checked on the client *and* the server (session ∈ {25,45,60,90}, daily limit 30–480 min, confidence 1–5, …) |

### 4.3 Where the LLM is used, and why only there (R4)

| Job | Who does it | Why |
|---|---|---|
| Answer questions from the student's sources | LLM + retrieval (RAG) with citations | Language understanding and synthesis are the problem itself |
| Tutor mode (Socratic questions) | LLM | Generating guiding questions needs language |
| Plan summary text, recommendation "why" text | LLM (optional) | Wording only; the *decision* is already made by rules |
| Which slot a session goes in, what is urgent | **Rules** | Must be correct, repeatable and explainable |
| Routing a request (retrieval / planner / deadline / quiz / clarify / refuse) | Router (rules plus a classifier) | Shown as a label on every answer so routing is observable |

This follows the brief's principle: *"AI is one computational component, not the architecture."*

---

## 5. Workflows

### 5.1 Ask a question
1. The student asks from Home ("Any notebook") or inside a course notebook.
2. The router picks a route.
3. Retrieval runs only over the sources ticked in that notebook.
4. The answer shows the route label, the model used, clickable citations, and a warning if the sources do not match the question.
5. The student can save the answer to notes, rate it (thumbs up/down), or move a General chat to the suggested course notebook.

### 5.2 Plan the week (human in the loop, ADR-03)
```mermaid
flowchart LR
    P["Profile<br/>free time · limits · confidence"] --> S
    S["① Sources<br/>pick files"] --> A["② Draft<br/>scheduler + reasons"]
    A --> R["③ You approve<br/>untick · edit · see 'did not fit'"]
    R -->|Approve| C["④ Calendar<br/>create / move events"]
    R -->|Regenerate| A
    R -->|Discard| S
```
The calendar changes **only** on Approve. Apps that silently reshuffle a calendar are a common complaint about auto-schedulers, so we made "draft first" the core interaction.

### 5.3 Fall behind, then recover (the "adaptive" part)
1. A study session's date passes and it is not marked done.
2. Up next shows "1 missed study session".
3. **Reschedule** creates a *draft* that moves the session to the next free slot.
4. The student approves, and the old event is updated rather than duplicated.

### 5.4 Set up once, plan better
1. In Profile → Study plan, the student marks free time on a 7-day × 3-block grid. The page immediately shows "24 h free per week · the planner will use at most 14 h because of your daily limit".
2. In Profile → Profile, the student rates confidence per course.
3. Plan step 1 summarises these inputs ("Free on Mon–Sun · 45-min sessions, up to 2 h a day · Extra time for Discrete Math") with a link back to edit them.

---

## 6. Reliability, privacy and responsible design (R7)

- **Validation on both sides.** The frontend never trusts itself: preferences, attachments (max 5 files × 10 MB, allowed types) and draft items are checked, and the backend must check them again.
- **No silent failure.** API errors show as messages, requests time out after 30 s, unplaced tasks are listed, and a missing excerpt says so instead of inventing one.
- **Grounding.** Answers cite their sources. If no relevant passage is found, the backend must return no citations and say so. A course mismatch triggers a warning.
- **Misuse.** Prompt-injection or credential-seeking messages route to `refuse`. Recommendations are https links from vetted domains only, open only on click, and always show their domain.
- **Data rights.** Data & privacy lists what is stored, offers a one-click JSON export, and lets the student clear device settings. Appearance stays on the device and is never uploaded.
- **Accessibility.**
  - Text size scales every font size up to about 1.3×.
  - A "Readable" font option uses Atkinson Hyperlegible, designed for low-vision readers.
  - Light, dark and system themes are available.
  - Reduce motion follows the OS setting and can also be forced on.
  - All text meets 4.5:1 contrast.

---

## 7. Evaluation hooks (R8)

The design produces data that can be measured:

| Metric | Source |
|---|---|
| Helpfulness rate by route and model | Thumbs up/down log (`POST /api/feedback`) |
| Recommendation acceptance | Recommendation feedback; dislikes hide the item |
| Plan feasibility: % of deadlines with at least one session before the due date; number of unplaced tasks | Scheduler output (deterministic, so it can be regression-tested) |
| Plan acceptance: items kept vs unticked or edited before approval | Approve payload vs draft |
| Recovery: missed sessions rescheduled and then completed | Event history |

The scheduler gives the same result for the same input, so a fixed set of input scenarios (normal week, overloaded week, no free time, weak course) with expected outputs can serve as the planner's benchmark.

---

## 8. Visual and interaction design: why it looks the way it does

- **From "generic AI dashboard" to a calm study tool (ADR-12).** We audited the first design with three open-source design skill sets (Emil Kowalski's skills, Impeccable, Taste-skill). Their automated checker found the typical signs of generated UIs: violet gradients, gradient text, emoji as icons, glowing cards. We replaced them with a paper-and-ink look.
- **One accent colour (teal), used only on study data**: the study-rhythm grid, progress, approved sessions and free-time slots. Red is reserved for overdue items.
- **Each course has its own pale identity colour**, like coloured notebook covers, so a course is recognisable everywhere.
- **The greeting answers the screen's question**, for example "Good evening, Nguyễn. Thursday, October 22, 1 missed study session." It is not a decorative welcome.
- **Motion is feedback only** (button presses, menus, new messages), always under 300 ms. Opening Home has no animation, because it is opened many times a day.
- **Settings tell you what they do.** Every Profile setting says what it affects ("Scheduling → …", "Learner model → …") and previews the result, so the link between interface and algorithm is visible.

---

## 9. Research: what we compared against, and gaps we found

### 9.1 Reference tools (patterns adopted or rejected)

| Tool | What we learned | Our response |
|---|---|---|
| NotebookLM, ChatGPT Projects | Per-project context and sources | One notebook per course; ticked sources = retrieval scope |
| ChatGPT Study mode, Gemini Guided Learning | Socratic tutoring helps, but forcing it annoys | Tutor is a toggle; the default is set in Profile |
| Motion, Reclaim | Auto-scheduling around deadlines; criticised for reshuffling calendars | Draft → approve |
| MyStudyLife | Academic years, rotation timetables, reminders | Reminder window setting; a class timetable is a gap (below) |
| Notion | Three page fonts (Default / Serif / Mono), "small text", full width | Default / Readable / Serif and 4 text sizes. We left out Mono; for us it would be decoration, not function |
| Anki (FSRS) | Reviews scheduled around a target retention | Spaced "Recall" sessions now; real flashcard scheduling is a gap |

### 9.2 Learning-science grounding
- Dunlosky et al. (2013) rated **practice testing** and **distributed practice** as the only two "high-utility" techniques. Highlighting and rereading were rated low. This is why the planner adds Recall sessions and a weekly self-quiz instead of "re-read" sessions.
- Buehler, Griffin & Ross (1994) found students finished their theses in about 55 days against a predicted 34. Only about 30% finished by their own estimate. Time estimates from students therefore need correction (gap 3).

### 9.3 Gaps: core concepts we cover only partly

Ranked by value for Track A and the rubric:

| # | Missing piece | Core idea | Why it matters | Suggested approach |
|---|---|---|---|---|
| 1 | **Learner model from evidence**, not only self-rating | Learner modeling | Self-ratings drift; quiz results are real evidence | Store quiz results per course/topic and update a mastery estimate after each answer (simple moving average first; Bayesian Knowledge Tracing if time allows). Feed it into the tie-break instead of, or blended with, confidence |
| 2 | **Flashcard spaced repetition** (Again / Good / Easy) | Scheduling + learner modeling | Distributed practice is high-utility; flashcards currently have no memory | Deterministic SM-2: interval grows with each "Good". A perfect R2 example with unit tests |
| 3 | **Effort estimates and planning-fallacy correction** | Scheduling | Every deadline gets 1–2 sessions regardless of size | Ask "how many hours?" per deadline; track actual vs estimated; multiply future estimates by the student's personal ratio |
| 4 | **Deadline weight / importance** (e.g. % of grade) | Ranking | A 5% quiz and a 40% project with the same due date are tied today | Keep EDF as the primary key; use weight as the secondary key before confidence. A pure weighted sum can push an urgent task below a distant important one |
| 5 | **Progress check-in after each session** (done / partly / skipped) | Adaptive loop | "Adaptive" currently means only rescheduling missed sessions | A one-tap check-in; "partly" creates a follow-up task in the next draft |
| 6 | **Fixed busy time** (class timetable, work) | Scheduling constraints | The free-time grid is coarse; classes recur | Recurring busy events subtracted from free blocks (MyStudyLife-style rotation optional) |
| 7 | **Deadline import** (LMS / iCal) | Retrieval of structured data | Typing deadlines by hand is error-prone; the LMS is a stakeholder in our original notes | Import an `.ics` feed into `deadline` events, with provenance shown |
| 8 | **Planner benchmark suite** | Evaluation (R8) | The rubric weights testing at 10% | 10–15 fixed scenarios with expected drafts; run on every change |

Items 1–4 add the most "computational thinking" evidence for the least code, because each is a small, explainable algorithm with clear inputs and outputs.

### 9.4 Gamification (Giai đoạn 1)
*Phần này viết bằng tiếng Việt theo yêu cầu của nhóm.*

Đây là **phần mở rộng của nhóm**, đề bài không yêu cầu. Ý chính:
- Xong một buổi học hoặc deadline → làm **quiz ôn tập ngắn** về môn đó → đạt ≥ 70% thì nhận hộp → mở hộp ra vật phẩm cho avatar.
  Quiz là *practice testing* (§9.2) và là bằng chứng tiến độ thật, một phần lấp lỗ hổng §9.3 mục 5.
- **Mọi quy tắc chạy ở server** (R7): đáp án không gửi về trình duyệt, server chấm, tính điểm, giữ hạn mức. — [ADR-15](DECISIONS.md)
- **Điểm theo công thức tất định** (R2) từ thời lượng, độ gần hạn và lượng tài liệu, kèm lời giải thích `points_why`. — [ADR-16](DECISIONS.md)
- **Điểm dồn thành hộp: 15 điểm (≈ 3 việc) = 1 hộp, tối đa 1 hộp/ngày; 2 lượt quiz mỗi việc; activity không được thưởng** (R7, chống lạm dụng). — [ADR-17](DECISIONS.md)
- **Hộp có độ hiếm, không ra đồ trùng; chưa có cửa hàng.** — [ADR-18](DECISIONS.md)

### 9.5 Avatar và Community (Giai đoạn 2–3)
*Phần này viết bằng tiếng Việt theo yêu cầu của nhóm.*
- **Avatar mèo** vẽ bằng SVG theo bản phác thảo nhân vật; người dùng mặc đồ lấy từ hộp. Server chỉ lưu id đồ đang mặc và kiểm tra sở hữu (R7). — [ADR-19](DECISIONS.md)
- **Community**: chia sẻ **bản sao** tệp + ghi chú của một notebook (có tác giả, ngày, thẻ môn, loại – provenance theo R3),
  không bao giờ kèm lịch/kế hoạch/chat. Người khác lưu về nhóm *Community notebooks* và hỏi đáp / làm quiz trên đó mà không phải tải lại tài liệu. — [ADR-20](DECISIONS.md)
- **Top rated** dùng trung bình Bayes – một công thức xếp hạng tất định, test được (R2, ý "ranking" của Track A). — [ADR-21](DECISIONS.md)

---

## 10. Limitations
- All data in the frontend comes from a mock backend (`shared/api.js`). The planner logic is real; the chat answers are canned.
- The free-time grid has three fixed 3-hour blocks per day, which is coarse by design for the first version.
- Confidence is self-reported (gap 1).
- No notifications outside the app yet.

## Sources
- Dunlosky, J. et al. (2013). *Improving Students' Learning With Effective Learning Techniques.* Psychological Science in the Public Interest. DOI 10.1177/1529100612453266. Summary: [APS press release](https://www.psychologicalscience.org/news/releases/which-study-strategies-make-the-grade.html)
- Buehler, R., Griffin, D., Ross, M. (1994). *Exploring the "planning fallacy".* [PDF](https://bear.warrington.ufl.edu/brenner/mar7588/Papers/buehler-et-al-1994.pdf) · [overview](https://en.wikipedia.org/wiki/Planning_fallacy)
- Bayesian Knowledge Tracing: [pyBKT paper](https://arxiv.org/pdf/2105.00385)
- FSRS / desired retention: [fsrs4anki wiki](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-optimal-retention)
- Deadline-first vs weighted priority: [Taskwarrior urgency](https://taskwarrior.org/docs/urgency/)
- Atkinson Hyperlegible: [Wikipedia](https://en.wikipedia.org/wiki/Atkinson_Hyperlegible)
- Notion page font styles: [Notion help](https://www.notion.com/he/help/customize-and-style-your-content)
- MyStudyLife rotation schedules: [help centre](https://care.mystudylife.com/en/articles/9502625-how-to-set-up-a-rotating-schedule-in-mystudylife)
- WCAG 1.4.12 Text Spacing: [Deque](https://dequeuniversity.com/resources/wcag2.1/1.4.12-text-spacing)
