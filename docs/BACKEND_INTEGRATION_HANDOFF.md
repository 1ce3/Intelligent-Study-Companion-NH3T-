# Backend Integration Handoff — UI, Database & Core Algorithms

> **Scope & Team Boundaries**
> - **Core Backend Algorithms & API (`src/module/`):** Weekly Planner + Level-3 Session Checklist, Concept Highlighter v2 (Aho-Corasick), 4-Layer Hallucination Checker, RAG Ingestor, Roadmap Generator, Review Engine, Streaks, Google Calendar Sync, Security Guardrails, and REST/SSE routes.
> - **Adaptive Learning (`src/module/adaptive/learner_profile.js`):** Merged cleanly with full closed-loop tests passing (`run_adaptive_tests.js`).
> - **Database (`src/module/db/*`):** Untouched — owned by DB teammate.
> - **Frontend (`Frontend/*`):** Untouched — owned by UI teammate.

---

## 1. Quick Start & Verification

```bash
# Run backend server (default http://127.0.0.1:8000)
cd src/module
node --env-file-if-exists=.env server.js

# Run ALL backend test suites (zero external DB required in dev mode)
node --test run_mock_tests.js run_server_tests.js run_backend_e2e_tests.js run_adaptive_tests.js session_auth.test.js

# Run Frontend markdown tests (from repo root)
node --test Frontend/tests/markdown.test.js
```

**Environment Variables (`src/module/.env`):**
- `LLM_BASE_URL` (e.g. `https://generativelanguage.googleapis.com/v1beta/openai`), `LLM_API_KEY`, `LLM_MODEL`
- `SESSION_SECRET` (random 32+ char hex string so login cookies survive restarts)
- `DATABASE_URL` (optional PostgreSQL; falls back to in-memory storage if unset)
- `FEATURE_STORE_PATH` (optional local JSON snapshot file path for dev persistence across restarts)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (optional for Google Calendar sync)

---

## 2. Handoff for UI Teammate (`Frontend/` Integration)

All private routes authenticate via the HttpOnly `sc_session` cookie (`credentials: "include"`). Guests (`no cookie`) receive `401 SIGN_IN_REQUIRED` on private routes and may only use `POST /api/v1/sessions/:id/chat` (General notebook, `course_tag: null`), `GET /api/models`, `POST /api/feedback`, and `/api/auth/*`.

### 2.1 Chat SSE Stream (`POST /api/v1/sessions/:id/chat`)

**Request Body:**
```json
{
  "message": "Let's start today's OpenGL lesson",
  "course_tag": "OpenGL",
  "lesson_id": "lesson_w1_d1",
  "chat_type": "lesson",
  "mode": "tutor",
  "source_ids": ["src-uuid-1"],
  "model": "auto"
}
```
- `course_tag` + `chat_type !== "fast"` defaults to **`mode: "tutor"`** (Socratic teaching + Level-3 checklist + Coursera Quick Check).
- `chat_type: "fast"` or `mode: "answer"` uses **Fast Answer mode** (concise direct answers, no checklist, no Quick Check interruptions).

**Wire Format:** `data: {"type": "<event>", "data": {...}}\n\n`

#### SSE `ui_widget` Types to Render

| `widget_type` | When emitted | Key fields for UI | User action endpoint |
| :--- | :--- | :--- | :--- |
| **`session_checklist`** | Start of learning session (`set_session_checklist`) and after each step ticked (`update_session_checklist`) | `{ session_id, course_tag, lesson_id, event_id, goal_title, items: [{ id, title, done }], goal_reached, confirmed }` | Reload state anytime via `GET /api/sessions/:id/checklist` |
| **`session_goal_reached`** | **Deterministically when the LAST checklist item is ticked off** (roadmap & calendar are **NOT** mutated yet!) | `{ session_id, course_tag, lesson_id, event_id, goal_title, banner_message, confirm_endpoint, draft_summary }` | Show confirmation box above chat bar → `POST /api/sessions/:id/confirm-goal` with `{ confirmed: true }` (atomically ticks roadmap + today's event + streak + summary note) or `{ confirmed: false }` |
| **`concept_highlights`** | After assistant prose when 1+ new domain concepts are found (Markdown/code-safe offsets) | `{ course_tag, concepts: [{ term, score, start, end, short_explanation, default_notebook }], known_matches: [{ term, concept, note_id, node_id, source_course, cross_course, mastery_score, start, end }] }` | Hover/click underlined term → **Discover More** (`POST /api/concepts/discover`) or **Save** (`POST /api/concepts/save`, defaults to `"Little Facts"`) |
| **`in_lesson_quick_check`** | Tutor mode only, max 1 every **3 assistant turns**, never repeats a concept in a session; matches across ALL notebooks (`cross_course: true` if from another notebook!) | `{ check_id, style: "coursera_inline_check", concept, source_course, cross_course, note_id, node_id, question_type: "mcq"|"short", question, options?, answer_index?, expected_answer, hint, explanation }` | Submit answer → `POST /api/recall/quick-check` with `{ note_id, node_id, course, concept, student_answer?, selected_index?, answer_index?, expected_answer }` |
| **`hallucination_check`** | Emitted **only** when RAG was used OR a warning flag fired (zero noise on clean tutoring!) | `{ status: "verified"|"partial"|"warning", rag_used, grounding_score, flags: [{ code, severity, detail }], summary }` | Render subtle trust pill (`verified`/`partial`) or warning banner (`warning`). Raw streamed prose is never polluted! |
| **`practice_quiz`** | Agent generates a quiz (already pre-verified & auto-corrected by Module 7 Subject Checker) | `{ quiz_id, topic, questions: [{ id, question, options, answer_index, explanation, subject_verified, auto_corrected, verification_warning? }], verification }` | Grade via client or `POST /api/review/grade` |
| **`flashcard_deck`** | Agent creates flashcards | `{ topic, course_tag, cards: [{ id, front, back, difficulty }] }` | Review SM-2 via `POST /api/flashcards/review` |
| **`study_roadmap`** / **`dot_map_canvas`** | Roadmap or Obsidian graph tool runs | `{ course_tag, nodes, edges }` | Also fetchable via `GET /api/courses/:id/roadmap` & `GET /api/courses/:id/graph` |

**`done` SSE Event Payload:**
```json
{
  "finish_reason": "stop",
  "usage": { "prompt_tokens": 120, "completion_tokens": 85, "total_tokens": 205 },
  "quota": { "token_limit": 100000, "tokens_used": 205, "remaining_tokens": 99795 },
  "mode": "tutor",
  "model": "gemini-flash-lite-latest",
  "verification": { "status": "verified", "rag_used": true, "grounding_score": 0.88, "flags": [], "summary": "..." },
  "warning": "Optional top-level warning string ONLY when verification.status === 'warning'"
}
```

### 2.2 Complete REST API Surface Ready for `Frontend/shared/api.js`

| Domain | Endpoints | Notes |
| :--- | :--- | :--- |
| **Auth & Health** | `GET /api/v1/health`, `POST /api/auth/{signup,login,logout}`, `GET /api/auth/me` | HttpOnly cookie `sc_session` |
| **Dashboard & Profile** | `GET /api/dashboard` (includes `engagement` 28-day heatmap, `stats`, `goals`, `progress`, `streak`, `reminders`), `PATCH /api/goals/:id`, `GET/PUT /api/me/preferences`, `GET/PUT /api/me/layout`, `GET /api/me/export` | `PUT /api/me/preferences` validates `availability`, `session_minutes` (`25|45|60|90`), `max_minutes_per_day` (`60-360`), `reminder_days` (`1-7`), `confidence` (`1-5`) |
| **Notebooks & Roadmaps** | `GET/POST /api/courses` (supports `?q=`, `goal`, `duration_weeks`, `rules`), `PATCH/DELETE /api/courses/:id`, `GET/PUT /api/courses/:id/instructions`, `GET /api/courses/:id/roadmap`, `POST /api/courses/:id/roadmap/generate`, `PATCH /api/courses/:id/roadmap/lessons/:lessonId`, `GET /api/courses/:id/graph`, `GET /api/courses/:id/progress`, `GET /api/courses/:id/adaptive-profile` | Creating a notebook with `goal` auto-generates a Week/Day roadmap validated with Kahn's topological sort |
| **Sources (RAG)** | `GET/POST /api/sources` (multipart `file` + `course`, or JSON `{ name, course, content }`), `PATCH/DELETE /api/sources/:id` | Max 10 MB, extension whitelist, path-traversal sanitization |
| **Chats & Feedback** | `GET /api/models`, `POST /api/v1/sessions/:id/chat`, `GET /api/chats`, `GET/PATCH /api/chats/:id`, `GET /api/sessions/:id/checklist`, `POST /api/sessions/:id/confirm-goal`, `POST /api/feedback` | Chat metadata auto-recorded on signed-in turns |
| **Notes & Concepts** | `GET/POST /api/notes` (`?course=&tag=`), `DELETE /api/notes/:id`, `POST /api/concepts/discover`, `POST /api/concepts/save` | Saving notes auto-ingests into Knowledge Graph |
| **Weekly Plan (4-Step)** | `GET/POST /api/events`, `PATCH/DELETE /api/events/:id` (deadlines protected -> `400`), `POST /api/plan/drafts` (`notebook_ids`, `source_ids`, `course`, `note`, `reschedule_event_ids`), `POST /api/plan/drafts/:id/approve`, `DELETE /api/plan/drafts/:id` | Draft NEVER mutates `/api/events`; strictly honors Profile availability (`08:00–11:00`, `14:00–17:00`, `19:00–22:00`), `session_minutes`, `max_minutes_per_day`, `confidence`, `spaced_review`, and Adaptive weak-topic boost |
| **Review, Recall & SRS** | `POST /api/review/pre-lesson`, `POST /api/review/generate` (`mcq`/`truefalse`/`short`/`connect`/`flashcards`/`mix`), `POST /api/review/grade`, `GET /api/recall?course=`, `POST /api/recall/quick-check`, `POST /api/recall/check-answer`, `GET /api/flashcards?course=&due=true`, `POST /api/flashcards/review` | MCQ & Connect answers deterministically shuffled; True/False mixed; grading feeds Adaptive Learning loop |
| **Streaks & Community** | `GET /api/streaks/me`, `GET/POST /api/groups`, `POST /api/groups/:id/join`, `GET /api/community/leaderboard`, `GET/POST/DELETE /api/community/shares` | Group streak increments iff **all** group members complete daily plan |
| **Recommendations & Calendar** | `GET /api/recommendations?course=`, `POST /api/recommendations/:id/feedback`, `GET /api/reminders?days=2`, `GET /api/calendar/google/{auth-url,callback}`, `POST /api/calendar/google/sync` | Academic HTTPS domain whitelist + HMAC OAuth CSRF state |

### 2.3 Quick Checklist to Flip `Frontend/shared/api.js` off Mock Mode
1. Update `liveChat()` in `Frontend/shared/api.js` to forward `mode`, `model`, `source_ids`, `lesson_id`, and `chat_type` in the `POST /api/v1/sessions/:id/chat` JSON body (currently it only sends `message` and `course_tag`).
2. Handle the 4 new `ui_widget` types (`session_checklist`, `session_goal_reached`, `concept_highlights`, `in_lesson_quick_check`, `hallucination_check`) + `done.warning` in `liveChat()`'s `handle(pkt)`.
3. Flip `CONFIG.USE_MOCK = false` once you've wired any remaining optional mock-only panels (e.g. avatar/community-notebook ratings if you decide to keep them).

---

## 3. Handoff for DB Teammate (`src/module/db/` Persistence)

Zero files in `src/module/db/*` were modified. All new domain persistence is isolated behind the clean repository port **`IFeatureStore`** in [src/module/storage/feature_store.js](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/storage/feature_store.js).

To move these domains onto Supabase PostgreSQL with **zero route or algorithm changes**, implement a Postgres adapter matching `createFeatureStore()`'s method signatures and pass it as `featureStore` in [src/module/server.js](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/server.js#L397):

### 3.1 `IFeatureStore` Method Groups & Suggested Tables

| Domain | Suggested Table(s) | `IFeatureStore` Methods |
| :--- | :--- | :--- |
| **Courses / Notebooks** | `courses (id, user_id, name, goal, duration_weeks, rules, created_at)` | `listCourses`, `getCourse`, `createCourse`, `updateCourse`, `deleteCourse` |
| **Roadmaps & Lessons** | `notebook_roadmaps`, `roadmap_lessons (lesson_id, roadmap_id, week_number, day_number, title, prerequisite_ids, priority_rank, mastery_score, status_tag, status, summary_note_id)` | `saveNotebookRoadmap`, `getNotebookRoadmap`, `listAllUserRoadmaps`, `updateRoadmapLessonStatus` |
| **Sources & Chunks** | Existing `documents` + `document_chunks` (add `source_id` filter) | `listSources`, `createSourceWithChunks`, `moveSource`, `deleteSource`, `searchSourceChunks` |
| **Notes** | `notes (id, user_id, notebook_id, course, title, text, main_theory, formulas jsonb, ref_links jsonb, citations jsonb, tags jsonb, chat_id, lesson_id, is_finalized)` | `listNotes`, `getNoteById`, `createNote`, `deleteNote` |
| **Preferences & Layout** | `user_preferences (user_id, preferences jsonb, layout jsonb)` | `getPreferences`, `savePreferences`, `getLayout`, `saveLayout` |
| **Events & Plan Drafts** | `study_events (id, user_id, title, course, course_id, lesson_id, date, time, minutes, description, kind, status, plan_id)`, `plan_drafts (id, user_id, draft jsonb)` | `listEvents`, `createEvent`, `updateEventStatus`, `moveEvent`, `deleteEvent`, `savePlanDraft`, `getPlanDraft`, `deletePlanDraft` |
| **Level-3 Session Checklists** | `session_plans (session_id, user_id, course_tag, lesson_id, event_id, goal_title, items jsonb, draft_summary jsonb, goal_reached, confirmed, summary_note_id)` | `upsertSessionPlan`, `getSessionPlan`, `updateSessionChecklistItem`, `markSessionGoalConfirmed` |
| **Streaks & Study Groups** | `user_streaks`, `study_groups`, `study_group_members`, `group_streaks` | `getUserStreak`, `upsertUserStreak`, `createStudyGroup`, `joinStudyGroup`, `isGroupMember`, `listUserStudyGroups`, `getGroupMemberStreaks`, `upsertGroupStreak`, `getGroupStreakLeaderboard` |
| **Community & Calendar** | `community_shares`, `calendar_connections` | `listCommunityShares`, `createCommunityShare`, `deleteCommunityShare`, `getCalendarConnection`, `saveCalendarConnection` |
| **Flashcards, Review & Feedback** | Existing `flashcards` + `review_history`, `chat_session_meta`, `user_feedback` | `saveFlashcards`, `listFlashcards`, `getFlashcardById`, `updateFlashcard`, `recordReviewAttempt`, `listReviewHistory`, `upsertChatMeta`, `listChatMetas`, `getChatMeta`, `moveChatMeta`, `recordFeedback`, `listFeedback`, `recordRecommendationFeedback` |

### 3.2 One Important Production Sync Note for DB Teammate
- In [src/module/routes/api_routes.js](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/routes/api_routes.js) (`POST /api/recall/quick-check`), `featureStore.updateNodeMastery()` updates the in-memory `featureStore` graph mirror while `applyAdaptiveMasteryUpdate()` writes through `knowledgeGraphEngine` (which uses `graphPort = storage` when Postgres implements `upsertGraphNodesAndEdges`). When implementing Postgres persistence, ensure `updateNodeMastery` / `setNodeMastery` writes to the same `graph_nodes` table as `storagePort.upsertGraphNodesAndEdges`.

---

## 4. Core Deterministic CS Algorithms Built (Project Brief Reference)

| Algorithm | Module | What It Does |
| :--- | :--- | :--- |
| **Preference-Aligned Interval & Bin-Packing Weekly Scheduler** | [weekly_scheduler.js](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/planner/weekly_scheduler.js) | Sweep-line free-interval subtraction inside Profile blocks (`08–11`, `14–17`, `19–22`), `session_minutes` splitting, `max_minutes_per_day` cap, EDF + Adaptive weak-topic priority, prerequisite chaining, load-balanced interleaving, `+1/+3d` spaced review, and honest `unplaced[]`. |
| **Aho-Corasick Concept Highlighter v2 + Quick Check Gate** | [concept_highlighter.js](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/knowledge_graph/concept_highlighter.js) | Markdown-safe prose masking, $O(L + z)$ Aho-Corasick multi-pattern matching with cross-notebook recall & singular/plural variants, precision-first new-concept TF-IDF scoring, and Tutor-only 3-turn cooldown Coursera Quick Checks. |
| **4-Layer Deterministic Hallucination Checker** | [hallucination_checker.js](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/security/hallucination_checker.js) | Pre-publish STEM quiz auto-correction (Module 7 Subject Checker), RAG citation & page verifier, lexical + SI-unit grounding score, and inline arithmetic + academic URL whitelist scanner. |
| **Closed-Loop Adaptive Learning Engine** | [learner_profile.js](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/adaptive/learner_profile.js) | Aggregates mastery, confidence, review scores, and SM-2 due cards → selects `scaffold` / `balanced` / `accelerate` pedagogy → re-ranks roadmap DAG (`roadmap_ranker.js`) & boosts weak topics in planner. |
| **R7 Security Guardrails** | [guardrails.js](file:///home/ice/Documents/Documents/Projects/Intelligent-Study-Companion-NH3T-/src/module/security/guardrails.js) | Control-char & `<untrusted_document_content>` injection blocking (`400`), per-user rate limiting (`429`), upload allowlist & 10 MB cap, HTTPS academic domain whitelist, HMAC OAuth CSRF state, and strict `userId` IDOR isolation. |
