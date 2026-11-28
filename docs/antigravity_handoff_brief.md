# Intelligent Study Companion (`Intelligent-Study-Companion-NH3T-`) — Antigravity Engineering Handoff Brief

> **Purpose:** Complete project context, codebase audit, locked-in product scope, and prioritized backend implementation roadmap so we can immediately write production code in Antigravity.

---

## 1. Current Repository State (Audited from `Intelligent-Study-Companion-NH3T-`)

### Tech Stack & Infrastructure (Live & Verified)
- **Backend Runtime:** Pure **Node.js (ES Modules `.js`)** HTTP server (`src/module/server.js`, zero Express bloat, port `8000`).
- **Database:** **PostgreSQL 17 + `pgvector` on Supabase** (`src/module/db/schema.sql`, `src/module/db/postgres_storage.js`) — 13 tables with Row Level Security enabled and 0 Supabase Advisor warnings.
- **Authentication:** Real session auth (`src/module/session_auth.js`) using `node:crypto` `scrypt` password hashing + HttpOnly/SameSite=Lax HMAC cookie (`sc_session`), login rate limiting (`429`), and guest fallback (`DEV_USER_ID` restricted to General notebook).
- **LLM Client:** OpenAI-compatible streaming client (`src/module/dev_adapters/openai_compatible_client.js`) tested end-to-end with **Gemini (`gemini-flash-lite-latest`)** including `thought_signature` preservation.
- **Frontend:** Vanilla HTML/CSS/JS (`Frontend/AI_study_assistant/` + `Frontend/shared/api.js`, port `8765`) with Markdown + KaTeX rendering, `CONFIG.LIVE_CHAT = true`, and `CONFIG.LIVE_AUTH = true`. ~60 non-chat REST endpoints currently run on `mockRequest()` in `Frontend/shared/api.js`.
- **Current Tests:** `npm test` (23/23), `npm run test:db` (15/15 on Supabase), Frontend markdown tests (6/6).

### Existing Backend Modules (`src/module/`)
- **Wired & Live in `server.js`:**
  - `agent_orchestrator/` (Module 4): `context_hydrator.js`, `rag_delimiter_guard.js`, `sse_stream_emitter.js`, `agent_runner_loop.js` (`MAX_ITERATIONS = 5`, pre-flight 429 quota gate, SSE streaming).
  - `tool_registry/` (Module 5): `schema_catalog.js`, `sandbox_executor.js` (5s timeout, server-side `userId` injection), `tool_audit_logger.js`, `core_tool_handlers.js`.
  - `db/` (`postgres_storage.js`, `redis_cache.js`, `schema.sql`) + `session_auth.js`.
- **Written, Not Yet Wired to `server.js`:**
  - `knowledge_graph/` (Module 6): `node_edge_manager.js`, `json_canvas_exporter.js` (Obsidian JSON Canvas 1.0), `roadmap_ranker.js` (Kahn's Topological Sort DAG + priority ranker), `auto_linker.js`.
  - `study_and_gamification/` (Module 7): `flashcard_srs.js` (SM-2), `quiz_and_diagnostic.js` (Math/Algebra/Physics SI-unit Subject Checker + diagnostic grader).
  - TypeScript reference modules (`core_contracts/`, `system_bootstrap/`, `auth_and_guardrails/`, `external_hub/`).

### How the Plan Feature Currently Works (`Frontend/AI_study_assistant/js/plan.js`)
The Frontend already implements a complete **4-Step Confirmed Planning Flow** (currently backed by mocks in `Frontend/shared/api.js`):
1. **Step 1 — Sources & Constraints (`planner.step = 1`):** User filters by course (`All` or specific notebook), ticks sources, adds optional weekly constraints (`planNote`), and pulls Profile preferences (free days, session minutes, max hours/day, weak-course confidence).
2. **Step 2 — AI Draft (`POST /api/plan/drafts`):** Always plans a **7-day window** (`today .. today + 6`), merging multi-course notebook plans into daily sessions.
3. **Step 3 — Review & Edit (`planner.step = 3`):** Draft sessions render as dashed bars on the Mon–Sun calendar. User can untick items or edit title, date, time, and minutes. Deterministic client checks warn on missing titles, past dates, or time clashes. Items carrying `event_id` represent **rescheduling** an existing missed session (moves instead of duplicating).
4. **Step 4 — Approve (`POST /api/plan/drafts/:id/approve`):** **Strict Rule:** `/api/events` (the real calendar) is ONLY mutated on `approve`, never on `draft`. Backend must re-validate date bounds and time clashes on approval.

---

## 2. Locked-In Product Scope (Updated 2026-11-27)

### Explicitly REMOVED / DEFERRED for Now
- ❌ **Pomodoro Focus Timer** (`manage_focus_session`, `focus.js`, `pomodoro_controller.js` — remove from active AI tool list & UI priorities for now).
- ❌ **Minigames** (`start_study_minigame`, `minigame_engine.js`).
- ❌ **XP / Loot-Box Points (`exp`)** (do not build XP leveling or point-shop rewards right now).

### Core Active Features to Build & Wire
1. **Notebook-Centric Workspace (`Chats` + `Notes`):**
   - Each course notebook holds **Chats** (study sessions) and **Notes** (knowledge pieces + finalized lesson summaries, tagged by category/field, viewable in **Dual Mode: List View OR Obsidian Dot Graph**).
   - **Lesson Finalization Rule:** Lesson summary notes are committed when a lesson is completed (based on main chat topic).
   - **Quick Save:** Selecting text in an AI reply lets the user either **Save** (append to current lesson note) or **Ask agent to explain further**.
2. **Active Learning Loop (Guided Pedagogy + Highlighter + Active Recall):**
   - **Modes (`answer` / `tutor`):** Guided Socratic intro + hinted questions + curriculum solving style + citations to published documents/sources (`source_ids` toggle).
   - **Algorithmic Concept Highlighter (Giải pháp 7):** Uses **TF-IDF + Trie matching** filtered against the student's Knowledge Graph to underline *new* concepts. Click/hover shows short explanation + **Discover More** (new chat) and **Save** (saves to *Little Facts* default notebook or chosen notebook + adds `related_topic` edge on Obsidian graph).
   - **Active Recall Pop-up:** When a *previously learned* concept reappears, triggers a quick recall quiz pop-up (preferred) or short explanation check.
   - **Multi-Format Review & Subject Checker:** Flashcards (SM-2), Node Matching, Short Answer, and Quizzes verified by the deterministic Math/Algebra/Physics SI-unit Subject Checker.
   - **Pre-Lesson Roadmap Check-in (< 10 mins):** Optional quick review test on prior prerequisite lessons before starting a new roadmap lesson.
3. **Hierarchical Weekly Planner, Google Calendar Sync & Reminders:**
   - Synthesizes larger per-notebook plans into the 7-day **Draft → Approve** weekly calendar (`GET/POST/PATCH/DELETE /api/events`, `POST /api/plan/drafts`, `POST /api/plan/drafts/:id/approve`, `DELETE /api/plan/drafts/:id`).
   - **Google Calendar OAuth 2.0 Sync** (export approved weekly study sessions to Google Calendar; keep Supabase Postgres as primary DB) + reminders **1–2 days before deadlines/sessions**.
4. **Customizable Modular Feed & Article Stream:**
   - Widget-based Home dashboard (`GET /api/dashboard`, `GET/PUT /api/me/layout`) showing progress, plans, and todos + related **Article Feed** (`GET /api/recommendations`).
5. **Streaks, Study Groups & Group-Streak Leaderboard (Community):**
   - **Personal Daily Streak:** Increments when the user completes all scheduled daily plan items for that day.
   - **Group Streak Leaderboard:** Ranks **Study Groups** by the **longest active Group Streak** — a group's streak increments for a day **if and only if every member in the group completes their daily plan**.
   - **Community & Group Sharing:** Public sharing and public/private Study Group sharing for **Notes**, **Agent Rule Packs**, **Feed Dashboard Layouts**, and **Chats**.

---

## 3. Deterministic CS Algorithms (Non-AI Core to Highlight)

1. **Kahn's Topological Sort & Cycle Breaker ($O(V + E)$):** `knowledge_graph/roadmap_ranker.js` (orders prerequisite topics and removes cycles).
2. **Multi-Factor Priority Scoring Heuristic:** `knowledge_graph/roadmap_ranker.js` (ranks topics by mastery gap, DAG depth, and deadline urgency).
3. **SM-2 Spaced Repetition:** `study_and_gamification/flashcard_srs.js` (computes `next_review_at` & ease factors).
4. **Neuro-Symbolic Subject Checker:** `study_and_gamification/quiz_and_diagnostic.js` (SI unit dimensional reduction + multi-point algebraic equivalence).
5. **2D Spatial Layout & Vector Anchor Routing:** `knowledge_graph/json_canvas_exporter.js` (Obsidian `.canvas` coordinates & sides).
6. **TF-IDF + Trie Multi-Pattern Matcher *(Next to Build)*:** Linear-time $O(L)$ concept highlighting & active-recall term detection.
7. **Interval Conflict & Bin-Packing Weekly Scheduler *(Next to Build)*:** Deterministic clash detection & free-slot packing for `/api/plan/drafts` and `/approve`.

---

## 4. Prioritized Coding Roadmap for Antigravity

### Sprint 1 — Wire Real Chat Parameters, RAG Upload & Cleanup (Unblocks Core AI)
1. **Prune Removed Tools:** Remove `manage_focus_session` and `start_study_minigame` from default active schemas in `src/module/tool_registry/schema_catalog.js` and `core_tool_handlers.js` (keep code archived or feature-flagged off).
2. **B4 — Chat Parameters (`server.js` + `agent_runner_loop.js`):** Accept `source_ids`, `mode` (`"answer" | "tutor"`), and `model` in `POST /api/v1/sessions/:id/chat`; inject Socratic/Tutor system prompt rules when `mode === "tutor"`.
3. **B3 — Document Upload & RAG Pipeline (`POST /api/sources`, `GET/DELETE /api/sources`):** Extract text (PDF/TXT/code), chunk (~500 words), generate embeddings via `aiClient.generateEmbeddings()`, insert into `sources`/`documents`/`document_chunks`, and filter `searchDocumentChunks` by `source_ids`.

### Sprint 2 — Real Weekly Plan Engine & Streaks (`plan.js` ↔ Supabase)
4. **Add SQL Tables (`src/module/db/schema.sql`):**
   - `courses`, `notes` (with `notebook_id`, `tags`, `is_finalized`), `study_events` (date, time, minutes, status `'todo'|'done'|'missed'`), `plan_drafts`.
   - `user_streaks` (`user_id`, `current_streak`, `longest_streak`, `last_completed_date`).
   - `study_groups`, `study_group_members`, `group_streaks` (`group_id`, `current_group_streak`, `longest_group_streak`, `last_all_completed_date`).
5. **Plan Endpoints (`server.js`):** Build `GET/POST /api/events`, `PATCH/DELETE /api/events/:id`, `POST /api/plan/drafts` (deterministic free-slot packer + LLM topic assignment), `POST /api/plan/drafts/:id/approve` (server-side clash validation + atomic insert/move), and `DELETE /api/plan/drafts/:id`.
6. **Daily Streak & Group Streak Evaluator:** Whenever a user marks their last daily plan event `'done'` (`PATCH /api/events/:id`), atomically update `user_streaks` and check whether all members of each of their `study_groups` have completed today's plan to increment `group_streaks`. Expose `GET /api/community/leaderboard` ordered by `current_group_streak DESC, longest_group_streak DESC`.

### Sprint 3 — Knowledge Graph, Concept Highlighter & Active Recall
7. **B8 — Wire Module 6 (`knowledge_graph`) to `server.js` & `postgres_storage.js`:** Persist `graph_nodes` & `graph_edges` whenever notes are saved, lessons are finalized, or `buildStudyRoadmap()` runs.
8. **Build `knowledge_graph/concept_highlighter.js`:** Implement TF-IDF + Trie matching against `graph_nodes` to emit `concept_highlights` (new terms) and `active_recall_prompt` (known terms), plus `POST /api/concepts/discover` and `POST /api/concepts/save` (default `"little_facts"` notebook + `related_topic` graph edge).

### Sprint 4 — Community Sharing, Modular Layout & Google Calendar Sync
9. **Modular Feed & Sharing Endpoints:** `GET /api/dashboard`, `GET/PUT /api/me/layout`, and `/api/community/*` for sharing `notes`, `agent_rules`, `dashboard_layouts`, and `chats` publicly or inside `study_groups`.
10. **Google Calendar OAuth 2.0 Export & 1–2 Day Reminders:** Connect `external_hub/schedule_optimizer` + `reminder_dispatcher` to sync approved `study_events` to Google Calendar.
