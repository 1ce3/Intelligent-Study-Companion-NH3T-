# Intelligent Study Companion — Backend Implementation Plan

> **Scope:** Backend-first (`src/module/` only). `Frontend/` remains untouched.  
> **Excluded / Deferred:** Pomodoro Focus Timer, Minigames, XP / Loot-Box points.

---

## 1. Security & Guardrails Baseline (R7 + `auth_and_guardrails` + Supabase)

Every new module, SQL table, tool, and route enforces these non-negotiable controls:

| Layer | Control | Implementation |
| :--- | :--- | :--- |
| **1. Identity & Isolation** | Server-verified `userId` only | Cookie `sc_session` (`HttpOnly; Secure; SameSite=Lax`, HMAC-SHA256). Strip `user_id`/`userId` from all LLM tool schemas & args; inject frozen `context.userId`. Guests (`DEV_USER_ID`) restricted to General chat only; all private routes return `401`. |
| **2. Input Sanitization & Boundary Defense** | Port Module 3.2 `input_sanitizer` to ESM (`src/module/security/guardrails.js`) | Strip ASCII control chars (`\x00-\x08\x0B\x0C\x0E-\x1F\x7F`), reject prompts containing spoofed `<untrusted_document_content>` tags (`400`), enforce strict length/type/UUID/date bounds, validate file uploads (max 10 MB, allowed extension whitelist, path-traversal filename sanitization). |
| **3. Rate Limiting & Token Quota** | Port Module 3.3 `rate_limiter` + Module 4.1 quota gate | Per-user sliding/fixed-window rate limiter (`20 req / 60s` on chat/heavy routes via Redis `cachePort` or in-memory fallback → `429`), existing login brute-force limiter (`10 / 15m` + constant-time `burnPasswordCheck`), and pre-flight/mid-loop token quota gate (`429` before SSE headers). |
| **4. RAG Prompt-Injection Guard** | Module 4.2 `rag_delimiter_guard.js` | Wrap every retrieved document chunk in `<untrusted_document_content>...</untrusted_document_content>` with spoofed closing tags neutralized. |
| **5. Tool Sandbox & Audit Redaction** | Module 5.2 + 5.3 | 5-second timeout sandbox (`Promise.race`), graceful error envelope, redacted `tool_executions` audit logs (`password`, `secret`, `access_token`, `refresh_token`, `api_key`, `authorization` → `[REDACTED]`). |
| **6. Database, OAuth & Sharing Safety** | `schema.sql` + `postgres_storage.js` | `ENABLE ROW LEVEL SECURITY` on **every table** (0 public `anon` policies), indexes on all foreign keys (0 Supabase Advisor warnings), 100% parameterized SQL (`$1..$N`), HMAC-signed `state` for Google OAuth CSRF defense, HTTPS whitelist for recommended links, and ownership verification on all mutations & community shares (never leaking calendars/plans). |

---

## 2. Database Schema Additions ([schema.sql](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/db/schema.sql))

Keep all 13 existing tables intact and add 12 idempotent (`IF NOT EXISTS`) RLS-enabled tables (25 total, all FKs indexed):

1. **`courses` (Notebooks):** `course_id`, `user_id`, `name`, `goal` (e.g. *"Learn OpenGL in 3 months"*), `duration_weeks`, `rules` (notebook-specific instructions `<= 2000` chars), `created_at`.
2. **`notebook_roadmaps`:** `roadmap_id`, `course_id` (FK → `courses`), `user_id`, `title`, `total_weeks`, `created_at`, `updated_at`.
3. **`roadmap_lessons`:** `lesson_id`, `roadmap_id` (FK → `notebook_roadmaps`), `user_id`, `course_tag`, `week_number`, `day_number`, `order_index`, `title`, `description`, `prerequisite_ids` (`TEXT[]`), `priority_rank`, `estimated_minutes`, `status` (`'todo' | 'in_progress' | 'done'`), `summary_note_id` (FK → `notes`), `completed_at`.
4. **`user_preferences`:** `user_id`, `preferences` (`JSONB`: availability Mon–Sun, `session_minutes`, `max_minutes_per_day`, `confidence`, global `instructions`), `layout` (`JSONB`).
5. **`notes`:** `note_id`, `user_id`, `notebook_id`, `course_tag`, `title`, `content`, `main_theory`, `formulas` (`JSONB`), `ref_links` (`JSONB`), `citations` (`JSONB`), `tags` (`TEXT[]` — subject tags like `physics`, `math`, `graphics`), `chat_id`, `lesson_id`, `is_finalized`, `created_at`.
6. **`study_events`:** `event_id`, `user_id`, `course_id`, `lesson_id`, `title`, `course_tag`, `event_date`, `event_time`, `minutes`, `description`, `kind` (`'deadline' | 'study' | 'activity' | 'test'`), `status` (`'todo' | 'in_progress' | 'done' | 'missed'`), `plan_id`, `external_calendar_id`.
7. **`plan_drafts`:** `draft_id`, `user_id`, `selected_course_ids` (`TEXT[]`), `summary`, `items` (`JSONB`), `unplaced` (`JSONB`), `created_at`.
8. **`user_streaks`:** `user_id`, `current_streak`, `longest_streak`, `last_completed_date`.
9. **`study_groups`:** `group_id`, `name`, `is_public`, `owner_id`, `invite_code`, `created_at`.
10. **`study_group_members`:** `(group_id, user_id)`, `role`, `joined_at`.
11. **`group_streaks`:** `group_id`, `current_group_streak`, `longest_group_streak`, `last_all_completed_date`.
12. **`community_shares`** (notes, agent rules, dashboard layouts, chats — public or group-scoped) & **`calendar_connections`** (Google OAuth tokens).

Also update [db/setup.js](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/db/setup.js) to verify all 25 tables + RLS, and fix `postgres_storage.js` + `redis_cache.js` to lazy-load optional drivers so unit/contract tests run cleanly everywhere.

---

## 3. Core Backend Engines to Build (Pure Node ESM in `src/module/`)

### A. Security & Guardrails (`src/module/security/guardrails.js`)
- `sanitizePromptInput(rawPrompt, { maxLength = 8000 })` — strips control chars, rejects `<untrusted_document_content>` boundary injection.
- `createPerUserRateLimiter({ cachePort, maxRequests = 20, windowSeconds = 60 })` — Redis-backed with in-memory fallback.
- `validateUploadFile({ fileName, buffer, maxBytes = 10 * 1024 * 1024 })` — extension allowlist & safe filename.
- `signOAuthState(userId, secret)` / `verifyOAuthState(state, secret)` — HMAC CSRF protection for Google Calendar OAuth.

### B. RAG Document Ingestion (`src/module/rag/document_ingestor.js`)
- Pure-Node multipart parser, TXT/MD/code + PDF (`FlateDecode`) text extractor, deterministic ~500-word chunker preserving page numbers, and optional embedding call via `aiClient.generateEmbeddings()`.
- `searchDocumentChunks` filters by `userId`, `courseTag`, and `sourceIds`.

### C. Notebook Goal → Week/Day Roadmap Engine (`src/module/roadmap/roadmap_generator.js`)
- Given a notebook's `goal` (e.g. *"Learn OpenGL in 3 months"*), `duration_weeks`, and uploaded resources:
  - Uses LLM (with deterministic structured fallback if offline/mocked) to decompose the goal into weeks & days/lessons.
  - Passes generated lessons through **Module 6 (`roadmap_ranker.js`)** Kahn's Topological Sort + cycle breaker + priority ranker to guarantee a valid prerequisite DAG.
  - Persists to `notebook_roadmaps` + `roadmap_lessons` + `graph_nodes`/`graph_edges`.

### D. Active Learning Loop, Lesson Completion & Coursera-Style Quick Check
1. **Pruned & Upgraded Tools (`src/module/tool_registry/`):**
   - Remove `manage_focus_session` & `start_study_minigame` from active defaults (keep archived behind `includeArchivedTools: false`).
   - Add **`complete_roadmap_lesson`** tool:
     - Called by the agent when the student finishes a lesson in a learning chat.
     - Backend atomically ticks off `roadmap_lessons.status = 'done'`.
     - Persists a structured **Lesson Summary Note** (`main_theory`, `formulas`, `ref_links`, subject `tags`, `is_finalized: true`).
     - Ingests the summary note + concept edges into the **Knowledge Graph** (Module 6).
     - Emits an SSE `ui_widget` (`lesson_completed`) so the client updates the roadmap checkmark & notes immediately.
2. **Full Notebook Context Hydration (`agent_orchestrator/context_hydrator.js` + `agent_runner_loop.js`):**
   - Automatically injects the notebook's **active roadmap** (current lesson + completed/upcoming lessons), **notebook rules + global instructions** (notebook wins on conflict), and available **source list** into every chat inside that notebook.
   - **Chat Modes:** Learning chats (`chat_type: 'lesson'` or default in a course notebook) default to `mode: 'tutor'` (Socratic guided teaching following the current roadmap lesson). Fast chats (`chat_type: 'fast'` or `mode: 'answer'`) answer directly.
   - Accepts `mode`, `source_ids`, `model`, and `lesson_id`.
3. **TF-IDF + Trie Concept Highlighter + Coursera-Style In-Lesson Quick Check (`src/module/knowledge_graph/concept_highlighter.js`):**
   - Builds a linear-time $O(L)$ **Trie** from the student's **saved Notes** & **Knowledge Graph nodes** + extracts candidate new concepts via **TF-IDF**.
   - **New concepts** → emits `concept_highlights` SSE widget (term, short explanation, Discover More, Save to *Little Facts* or chosen notebook + `related_topic` graph edge).
   - **Previously learned concepts (matched from saved Notes)** → emits **`in_lesson_quick_check`** SSE widget (Coursera-style inline question box):
     - Generated from the student's saved note (`main_theory` / `formulas` / `content`), supporting either quick MCQ or short-answer input box.
     - Graded via `POST /api/recall/quick-check` using exact/MCQ check + **Module 7 Subject Checker** (SI units & algebraic equivalence) + theory match, returning instant feedback (`correct`, `explanation`, `reference_note_id`) and updating concept mastery in the Knowledge Graph.

### E. Hierarchical Weekly Planner (`src/module/planner/weekly_scheduler.js`)
- Reads **`notebook_ids` / `course_ids` selected by the student** in the Plan tab (allowing them to toggle which notebooks to study this week).
- Pulls the **next uncompleted `roadmap_lessons`** (in week/day/DAG order) from each selected notebook + upcoming deadlines + user preferences (`availability`, `session_minutes`, `max_minutes_per_day`, `confidence`).
- Deterministic 7-day (`today..today+6`) **Interval Conflict & Bin-Packing Scheduler** places sessions into non-overlapping free slots; unplaceable items go into `unplaced`.
- **Strict 4-step Draft → Approve:** `POST /api/plan/drafts` never mutates `/api/events`; `POST /api/plan/drafts/:id/approve` re-validates 7-day bounds & clashes server-side, creating new events or moving rescheduled `event_id`s without duplication.

### F. 3-Trigger Review & Testing Engine (`src/module/review/review_generator.js`)
- Supports all 3 triggers:
  1. **Pre-lesson check-in** (`POST /api/review/pre-lesson` — pulls prerequisite completed lessons/notes for the next roadmap lesson, capped to < 10 min / 3–5 questions).
  2. **Planned test** (linked to roadmap milestones / scheduled `kind: 'test'` events).
  3. **User-initiated review** (`POST /api/review/generate`):
     - User picks a single form (`mcq`, `truefalse`, `short`, `connect`, `flashcards`) **OR** `form: 'mix'` which generates a deterministic **defined-ratio mix** (default: **50% MCQ/TF, 25% Matching/Connect, 25% Short Answer**, customizable via `ratio`).
- Grading (`POST /api/review/grade` & `POST /api/recall/quick-check`) uses **Module 7 `quiz_and_diagnostic.js`** (SI-unit & algebraic **Subject Checker**) and **Module 7 `flashcard_srs.js`** (SM-2) to update concept mastery and re-rank weak roadmap priorities.

### G. Streaks, Study Groups, Community Sharing & Google Calendar Sync
- **Streaks (`src/module/streaks/streak_evaluator.js`):** Triggered when a user marks daily plan items `'done'` (`PATCH /api/events/:id`). Increments `user_streaks` when all scheduled daily work is done, then increments `group_streaks` **if and only if every member** of that study group completed today's plan.
- **Google Calendar & 1–2 Day Reminders (`src/module/external_hub/google_calendar_sync.js`):** OAuth 2.0 export of approved study sessions (with signed CSRF `state`) + deterministic 1–2 day ahead reminders (`GET /api/reminders`).

---

## 4. Complete Backend REST API Surface (`src/module/routes/api_routes.js` + `server.js`)

| Domain | Endpoints |
| :--- | :--- |
| **Health & Auth** | `GET /api/v1/health`, `POST /api/auth/{signup,login,logout}`, `GET /api/auth/me` |
| **Notebooks & Roadmaps** | `GET/POST /api/courses` (with `goal`, `duration_weeks`, `rules`), `PATCH/DELETE /api/courses/:id`, `GET /api/courses/:id/roadmap`, `POST /api/courses/:id/roadmap/generate`, `PATCH /api/courses/:id/roadmap/lessons/:lessonId`, `GET /api/courses/:id/graph` |
| **Sources (RAG)** | `GET/POST /api/sources` (multipart + JSON), `PATCH/DELETE /api/sources/:id` |
| **Chat (Tutor / Fast)** | `POST /api/v1/sessions/:id/chat` (`message`, `course_tag`, `lesson_id`, `chat_type`, `mode`, `source_ids`, `model`), `GET /api/models` |
| **Notes & Concepts** | `GET/POST /api/notes`, `DELETE /api/notes/:id`, `POST /api/concepts/discover`, `POST /api/concepts/save` |
| **Weekly Plan** | `GET/POST /api/events`, `PATCH/DELETE /api/events/:id`, `POST /api/plan/drafts` (`notebook_ids` / `course_ids`, `source_ids`, `note`, `reschedule_event_ids`), `POST /api/plan/drafts/:id/approve`, `DELETE /api/plan/drafts/:id` |
| **Review & Quick Check** | `POST /api/review/pre-lesson`, `POST /api/review/generate` (form or defined-ratio mix), `POST /api/review/grade`, `POST /api/recall/quick-check` (Coursera-style inline check), `POST /api/flashcards/review` (SM-2) |
| **Streaks & Community** | `GET /api/streaks/me`, `GET/POST /api/groups`, `POST /api/groups/:id/join`, `GET /api/community/leaderboard`, `GET/POST/DELETE /api/community/shares` |
| **Profile, Feed & Calendar** | `GET/PUT /api/me/preferences`, `GET/PUT /api/me/layout`, `GET /api/dashboard`, `GET /api/recommendations`, `GET /api/reminders`, `GET /api/calendar/google/{auth-url,callback}`, `POST /api/calendar/google/sync` |

---

## 5. Verification Plan (Automated Tests & Security Red-Team Suite)

Run via `node --test` inside `src/module/`:
1. **Existing suites (must remain 100% green):** `run_mock_tests.js`, `run_server_tests.js`, `db/test_storage_contract.js`, `session_auth.test.js`, plus `Frontend/tests/markdown.test.js`.
2. **New comprehensive backend test suite (`run_backend_e2e_tests.js`):**
   - **Notebook → Roadmap → Tutor Chat → Lesson Completion:** Create `"Learn OpenGL in 3 months"` notebook → generate week/day roadmap → chat defaults to `tutor` mode with roadmap + rules + resources in system prompt → fast chat uses `answer` mode → `complete_roadmap_lesson` tool ticks off roadmap item + saves structured summary note (theory, formulas, ref links, tags) + updates Knowledge Graph.
   - **Coursera-Style In-Lesson Quick Check & Concept Highlighter:** Learned concept from Notes triggers inline quick-check box (`POST /api/recall/quick-check` verified with Subject Checker) while new concept emits `concept_highlights` (`POST /api/concepts/save` → *Little Facts* + graph edge).
   - **Weekly Plan from Selected Notebooks:** Select subset of notebooks → `POST /api/plan/drafts` pulls only those notebooks' next uncompleted roadmap lessons without mutating `/api/events` → `approve` validates 7-day bounds & creates/moves events.
   - **3-Trigger Review:** Pre-lesson prerequisite check-in + defined-ratio mixed test (50/25/25) + SI-unit/algebraic Subject Checker + SM-2 flashcard review.
   - **Streaks & Group Leaderboard:** Personal streak + Group streak (increments iff **all** members complete today's work).
   - **Security Red-Team Tests (R7):** Boundary injection (`</untrusted_document_content>` rejected `400`), control-char stripping, guest blocked (`401`) on all private routes, cross-user IDOR isolation (User B cannot read/modify/delete User A's notebooks, roadmaps, notes, drafts, or events), rate limiting (`429`), pruned tools excluded, and dead-end deadline deletion rejected (`400`).
