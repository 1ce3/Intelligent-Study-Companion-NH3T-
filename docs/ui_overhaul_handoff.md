# Intelligent Study Companion (`Aura Study` / AeroStudy) — Full Backend & UI Overhaul Handoff

> **Audience:** Frontend / UI peer & Backend teammates continuing visual overhaul, polish, or feature extensions on **AeroStudy** (`Frontend/aerostudy/`) and **Node/Postgres Backend** (`src/module/`).  
> **System Status:** Both the **Backend** (**90/90** unit/contract/adaptive/simulation + live Supabase Postgres tests AND **43/43** real-token stress tests passing — `16,517` total real tokens vs. `~61,800` before overhaul = **`-73.3%`**) and **AeroStudy Frontend** (`tsc --noEmit && vite build` clean, 0 TS errors) are fully wired, token-optimized, and live-verified against real Supabase PostgreSQL + all 8 Vault LLM routes.

---

## 1. Local Development, Environment & Build Commands

### Required `.env` (`src/module/.env`)
- `DATABASE_URL` — Supabase PostgreSQL connection string (`?sslmode=require`)
- `SESSION_SECRET` — Random ≥ 32-char secret for HttpOnly session cookies
- `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` — Fallback provider config (when Supabase Vault routes are configured via Admin panel, all 8 routes load directly from `app_settings` + Vault with a 60s cache)

### Run Backend + Hot-Reload Frontend Together
```bash
# Terminal 1 — Backend API (serves http://127.0.0.1:8000)
cd src/module
node --env-file-if-exists=.env server.js

# Terminal 2 — AeroStudy Vite Dev Server (http://localhost:5173, auto-proxies /api -> :8000)
cd Frontend/aerostudy
npm install
npm run dev
```

### Run Backend Verification Suites
```bash
cd src/module
npm test                                                                     # 80/80 unit + contract + E2E tests
node --env-file=.env --test db/test_app_storage_pg.js                        # Real Supabase Postgres rollback test
node --test run_adaptive_v2_tests.js run_user_simulation.js                  # 9/9 BKT/CAT/DAG/bilingual simulations
```

### Production Build (What Render Deploys via `Dockerfile`)
```bash
cd Frontend/aerostudy
npm run build   # runs `tsc --noEmit && vite build` -> outputs Frontend/aerostudy/dist/
```
- `src/module/server.js` automatically serves `Frontend/aerostudy/dist/` at `/` on the same origin (zero CORS issues, HttpOnly session cookies work out of the box).
- Legacy prototype frontend remains untouched at `Frontend/AI_study_assistant/` (`/AI_study_assistant/`).

### Bundle Code-Splitting (`Frontend/aerostudy/vite.config.ts`)
Keep `manualChunks` intact when adding UI dependencies:
- `vendor-ui`: Radix UI (`@radix-ui/react-dialog`, `@radix-ui/react-popover`), `lucide-react`, `sonner`, `canvas-confetti`
- `vendor-motion`: `motion` (Framer Motion)
- `vendor-math`: `katex` (LaTeX equation rendering)
- `pdf` + `pdf.worker.min.mjs`: lazy-loaded `pdfjs-dist` (only downloaded when opening Visual PDF Viewer)

---

## 2. Backend Architecture & Token-Optimization Overhaul (`src/module/`)

> **Important:** The backend has already been overhauled for real-world token economy, speed, and pedagogical quality. Do **not** revert these optimizations when wiring new UI controls.

| Module / File | Responsibility | Key Overhaul Improvements Already Shipped |
|---|---|---|
| `server.js` | HTTP server, SSE chat endpoint, session auth, pre-hydrated RAG, Socratic state | • **0-Token Pre-Hydrated RAG** (`preHydrateNotebookRag`): splits multi-topic comparisons (`and`/`vs`/`và`), compresses top 4 chunks to `≤ 360` chars, skips RAG on meta follow-ups (`"Reveal full solution"`).<br>• **Per-Session Socratic State Machine** (`hint_level: 0 → 1 → 2 → 3`) enforcing strict no-spoiler Turn 1 ending with `?` and unlocked worked solutions on `"Reveal full solution"`.<br>• Gates `SESSION PLAN PROTOCOL` to `mode === 'tutor'` with an active lesson/today event (never bloats `answer` mode). |
| `config/llm_router.js` + `i18n/en.js`, `i18n/vi.js` | Multi-provider routing (`default`, `reasoning`, `code`, `vision`, `planning`, `quiz`, `research`, `router`) + fallback | • Expanded EN + VI (accented & accentless) zero-token `routerRules`.<br>• Added `isFastDefaultMessage()` fast-path (skips ~550-token LLM classifier on everyday conceptual/compare/Socratic queries).<br>• Fixed cumulative SSE `usage` counting (`Math.max` instead of `+=`) in both `classify()` and `step()`.<br>• **16s first-token timeout** on non-default routes (`reasoning`, etc.) so slow external models (e.g. OpenRouter DeepSeek-R1) fall back smoothly to `default` (`gemini-flash-lite-latest`) instead of stalling 50s. |
| `dev_adapters/openai_compatible_client.js` | OpenAI-compatible SSE client (Gemini, Groq, Cohere, OpenRouter) | • Bounded `max_tokens` (prevents OpenRouter HTTP `402` credit exhaustion).<br>• Added `firstTokenTimeoutMs` + caller `AbortSignal` cleanup (zero dangling timers). |
| `agent_orchestrator/agent_runner_loop.js` & `context_hydrator.js` | 5-step tool loop, quota gate, sliding window, post-turn citations & hallucination check | • Uses 0-token pre-hydrated RAG chunks directly (`<untrusted_document_content>`) and omits redundant `search_study_materials` tool round-trips (**-66% to -85% tokens** on RAG & Quiz turns!).<br>• `MAX_SEARCHES_PER_TURN = 1`; drops tool schemas (`tools: []`) immediately after a widget tool (`generate_practice_quiz`, `create_flashcards`, `create_visual`, `generate_study_roadmap`, `export_dot_map`) succeeds.<br>• Compacts older `role: 'tool'` and verbose `role: 'assistant'` history (> 2 user turns old).<br>• Strictly matches the language of the student's **latest** message even when excerpts are in another language. |
| `db/postgres_storage.js` | PostgreSQL storage (`sources`, `document_chunks`, `chat_messages`, `roadmaps`, Vault) | • Batched chunk inserts (`INSERT ... SELECT ... FROM unnest(...)`) — **30× faster** 193 KB uploads (`62.5s → 1.7s`) and **3× faster** 53-page PDF uploads (`21.8s → 6.5s`). |
| `roadmap/roadmap_generator.js` | Dual-mode Roadmap Engine + Quality Rubric + Catch-Up Re-Pacer | • **0-token Document-Grounded Roadmaps** (handles spaced PDF headings `1 . 1 .`, filters boilerplate `"Summary & Review"`).<br>• **Doc-Free Self-Study Roadmaps** (`mode: 'self_study'`, ~1.1k tokens for 12 structured lessons with 0 files).<br>• **0-token Quality Rubric** (`evaluateRoadmapQuality` → `0–100` score + Grade A–D) & **0-token Algorithmic Catch-Up Re-Pacer**. |
| `review/question_bank.js` & `adaptive/diagnostic_engine.js` | Tier-1 0-token Question Bank, Tier-2 Lazy-Cached AI, DAG Binary-Search Diagnostic | • Joins soft single-newline PDF slide wraps (`cleanSlideTextToSentences`), filters Wingdings/MathType PUA glyphs & generic slide sub-headers (`Khái niệm`, `Tính chất`, `Ví dụ`).<br>• **Zero-Leak Diagnostic & Reverse-MCQ Stems**: skips raw TOC lines (`"1 . 3 . Gia tốc"`), mines real explanatory sentences from PDF slides, and masks target terms with `_____`. |
| `routes/api_routes.js` & `adaptive/learner_profile.js` | Adaptive BKT/Ebbinghaus, CAT Quiz, Feynman Recall, Typed Flashcards, Planner, Community | • Fixed `loadCourseSourceChunks` Postgres call (`loadRoadmapMaterial({ storage, userId, courseName })`, up to 48 pages) so Diagnostic, CAT Quiz, and Feynman read real uploaded PDF chunks on Postgres.<br>• **Feynman Blank-Sheet Recall** (`POST /api/courses/:id/feynman/evaluate`): LaTeX-safe JSON parser (`safeParseJsonWithLatex`), `maxTokens: 1200` thinking headroom, guaranteed BKT + Knowledge Graph + Roadmap write-back returning non-null `mastery_update: { concept_id, concept, before, after, delta, status_tag }`.<br>• **0-token Typed Flashcard Checker** (`POST /api/recall/check-answer`): strips parentheticals, handles SI units & numeric tolerance.<br>• **Vietnamese + English Multi-Busy-Day Planner** (`planner/weekly_scheduler.js`): parses comma/conjunction-chained busy days (`"bận thứ 3, thứ 5, nghỉ chủ nhật"` → 0 violations).<br>• Stripped path-traversal prefixes on upload (`api_routes.js`) and removed dead pruned `minigame_engine.js` / `pomodoro_controller.js`. |

### Measured Backend Token & Latency Benchmarks (43/43 PASS — Live Supabase Postgres + All 8 Vault LLMs)
- **Total Real Tokens Across Full 43-Test User Journey:** `~61,800` → **`16,517` tokens** (**`-73.3%`** — leaves `183,483 / 200,000` quota remaining after a full multi-course session!)
- **0-token operations:** File upload & 53-page PDF parsing, Document-Grounded Roadmaps, DAG Diagnostic Placement, Algorithmic Catch-Up Re-Pacer, Tier-1 CAT Adaptive Quiz (now grounded in real Postgres PDF slides), Weekly Planner, Typed Flashcard Check, Concept Discover.
- **Real-token Chat / RAG / Quiz / Coach savings (Before vs. After Overhaul):**
  - Vietnamese RAG on 53-page PDF (`T7a`): `4,075` → **`1,436` tokens** (`-65%`)
  - Vietnamese Projectile Motion (`T7b`): `4,092` → **`1,788` tokens** (`-56%`)
  - Hallucination Trap (`T7c`, not in uploaded PDF): `7,390` → **`1,539` tokens** (`-79%`)
  - Multi-Chapter 193 KB Textbook Retrieval (`T8a`): `6,278` → **`978` tokens** (`-84%`)
  - Inline Practice Quiz Generation (`T8b`, `quiz` route): `19,447` → **`3,662` tokens** (`-81%`)
  - Code Generation (`T8d`, `code` route Cohere): `11,133` → **`3,197` tokens** (`-71%`)
  - Socratic Coach Turn 1 & Turn 2 Reveal (`T13a/b`): `9,241` combined (`101s` stall) → **`2,353` combined** (`-75%`, fast 16s fallback + `spoiled=false, asksQ=true` + `has35.3=true`)
  - Feynman Blank-Sheet Recall (`T14a/b`, VI Physics + EN Self-Study): **`1,344` combined** (`grader: "ai"` on both, `90%` Physics recall + real BKT `mastery_update`)

---

## 3. Frontend Architecture Map (`Frontend/aerostudy/src/`)

| Path | Responsibility | Safe for UI Overhaul? |
|---|---|---|
| `styles/base.css`, `styles/aero.css` | Global typography, Frutiger Aero glass surfaces, `.aero-*` classes, `a11y-reduced-motion`, `a11y-large-text`, 3D flashcard flip CSS | **Yes — primary styling entry point** |
| `utils/themeTokens.ts` | Centralized class token map (`tc.card`, `tc.cardSoft`, `tc.btnPrimary`, `tc.btnSecondary`, `tc.btnGreen`, `tc.badge*`, `tc.input`, `tc.progressTrack/Fill`) used across every view | **Yes — fastest way to reskin the entire app consistently** |
| `shells/AeroShell.tsx` | Top navigation bar (`Today`, `Courses`, `Weekly Plan`, `Community`, `Settings`), mobile drawer, `+ New` quick action, layout container | **Yes** |
| `components/views/SignInView.tsx` & `GuestChatView.tsx` | Login / New Account form + `"Try General AI chat as guest"` unauthenticated trial | **Yes** |
| `components/views/TodayView.tsx` | Dashboard: greeting, gentle daily checklist, 7-day streak + 28-day heatmap, reminders, deadlines, due flashcards, course launch cards, drag/hide widget customization | **Yes** |
| `components/views/CoursesOverviewView.tsx` | All notebooks grid + create notebook trigger | **Yes** |
| `components/views/CourseWorkspaceView.tsx` | Course header + left/top sub-tab navigation (`Board Home`, `Chat`, `Flashcards`, `Quiz`, `Graph`, `Bookmarks`) + Edit/Delete notebook dialog | **Yes** |
| `components/views/NotebookBoardPanel.tsx` | Course hub: Quick Ask, Studio tool cards, Adaptive Study Focus (Weak/Thriving/Forgetting Alerts/Misconceptions), **Course Roadmap** (`Warm-up`, `Study step`), **Dual-Mode Roadmap Builder** (`From Class Files` vs. `Self-Study Goal` + Quality Rubric + reorderable preview), DAG Diagnostic Placement, Catch-Up Re-Pacer, Recommended Reading, Companion Memory | **Yes — preserve handler calls & state hooks** |
| `components/views/StudyChatPanel.tsx` | Chat UI: Model Picker dropdown, Coach vs. Direct mode toggle, SSE streaming bubbles, **Socratic quick-action chips** (`💡 Give me a hint`, `✅ Check my try`, `🔓 Reveal full solution`), inline Quiz/Flashcards/Visuals/Roadmap/DotMap widgets, Concept Chip popovers (`Save to Bookmarks`, `Walk me through it` via `/api/concepts/discover`), Citation pills (click → jump to PDF page), route/model badge, grounding badge | **Yes — keep SSE rendering & click handlers intact** |
| `components/views/ReadingDrawer.tsx` | Slide-over Class Readings drawer + lazy-loaded `pdfjs-dist` **Visual PDF Page Viewer** (`<canvas>` + Prev/Next + cited page jump) | **Yes — keep `<canvas>` ref & `pdfjs` worker setup** |
| `components/views/FlashcardsPanel.tsx` | SM-2 spaced flashcards (`Due today` / `All cards`), 3D flip card, **Typed Recall mode** (`POST /api/recall/check-answer` 0-token checker before flipping), SM-2 rating buttons | **Yes** |
| `components/views/QuizPanel.tsx` | **Live CAT Adaptive Quiz** (progressive hints, BKT mastery deltas, difficulty badge), **Feynman Blank-Sheet Recall** (memory-only grading + gaps), Batch Review Sets (`MCQ`, `T/F`, `Short`, `Connect`, `Mixed`), Pre-Lesson Check-In, Recall History | **Yes** |
| `components/views/ConceptMapPanel.tsx` | Interactive draggable Knowledge Graph canvas with zoom/pan and mastery coloring | **Yes** |
| `components/views/NotesPanel.tsx` | Bookmarks & saved study notes view | **Yes** |
| `components/views/WeeklyPlanView.tsx` | Deadlines, weekly schedule, busy-day note input (EN/VI), Draft preview & Approve/Discard, Google Calendar sync | **Yes** |
| `components/views/StudyGroupView.tsx` | `Shared Notes` + `Study Groups` (create/join via invite code) + `Group Streak Leaderboard` | **Yes** |
| `components/views/SettingsView.tsx` | Profile, Study Avatar customizer, Language (`Auto / EN / VI`), Study Hours, JSON Data Export, **AI Token Quota meter**, Comfort & Accessibility toggles, **Admin Settings & Vault panel** (`user.is_admin`) | **Yes** |
| `components/mascot/CompanionOverlay.tsx` | Floating Aqua Buddy mascot + interactive Spotlight Tutorial engine | **Yes** |
| `utils/renderInlineMarkdown.tsx` | Renders `**bold**`, `` `code` ``, `###` headings, and **KaTeX** math (`$$...$$`, `\[...\]`, `$...$`, `\(...\)`) | **Modify carefully — keep KaTeX `trust: false` XSS safety** |
| `context/StudyContext.tsx` | Central state, auth session bootstrap, SSE chat orchestration, optimistic updates, localStorage UI persistence | **Logic layer — avoid changing API contracts** |
| `api/client.ts` & `api/adapters.ts` | Typed REST + SSE client and backend-to-UI mappers | **Contract layer — keep aligned with `src/module/routes/api_routes.js`** |

---

## 4. Priority UI/UX Overhaul Backlog (Observed in Real-User Testing)

These are real visual & UX rough edges discovered during live E2E browser testing—great starting points for the overhaul:

### High-Impact Layout & Responsive Fixes
1. **Floating Aqua Buddy Overlap (`CompanionOverlay.tsx`):** On smaller viewports or long modals, the bottom-right Aqua Buddy button can sit over bottom-right action controls (e.g., Diagnostic `Close` button or Chat model dropdown). Consider docking it cleanly on mobile, making it collapsible/draggable, or increasing safe-area spacing.
2. **Course Workspace Sub-Tab Bar (`CourseWorkspaceView.tsx`):** At medium widths (`768px–1024px`), the horizontal tool pill bar wraps into 2 rows and can sit slightly close to the sticky top nav when scrolling. A refined sticky sub-header or compact icon+label bar will feel much cleaner.
3. **Weekly Planner Desktop Grid (`WeeklyPlanView.tsx`):** At `1280px` width, parts of the Weekly Plan still lean on stacked mobile daily tabs rather than a spacious 7-column desktop calendar grid.
4. **Chat Message Rhythm & KaTeX Typography (`StudyChatPanel.tsx`, `renderInlineMarkdown.tsx`):**
   - Style bulleted/numbered lists (`- ...`, `1. ...`) and fenced code blocks (` ```python ... ``` `) with syntax-friendly monospace cards + copy button (currently code blocks render as plain text).
   - Polish spacing around display KaTeX blocks (`$$...$$`) inside chat bubbles so long physics/math derivations scroll cleanly on narrow screens.

### Visual Polish & Micro-Interactions
5. **Sign-Up Form Copy (`SignInView.tsx`):** Label reads `Your name` (consider clarifying to `Display name` and adding inline password strength / hint feedback).
6. **Roadmap Quality Rubric & Lesson Cards (`NotebookBoardPanel.tsx`):** Make the new `Score 100/100 (Grade A)` quality card and `Document-Grounded` vs. `Self-Study Plan` pill visually distinct; consider drag-and-drop reordering in addition to the working `↑ / ↓` buttons.
7. **Feynman Blank-Sheet Recall (`QuizPanel.tsx`):** Give Feynman Recall a distraction-free "Blank Sheet" visual treatment (e.g., soft lined paper card, word-count indicator, clear visual split between `Remembered Well` and `Gaps to Review`, plus a 1-click *"Retry after peeking"* button).
8. **Empty States & Self-Study Onboarding (`TodayView.tsx`, `NotebookBoardPanel.tsx`):** Highlight the dual path right on a new student's first notebook: **"Upload Class Slides/PDF"** *or* **"Self-Study Any Skill (No Files Needed)"**.
9. **PDF Viewer Controls (`ReadingDrawer.tsx`):** Add zoom (`- / 100% / +`) and direct page jump input (`Go to page [__]`) alongside the existing Prev/Next buttons and citation-click auto-jump.
10. **Theme Polish (`aero.css` & `themeTokens.ts`):** Notice `WebcoreShell` was removed so AeroStudy (`Aura Study`) is the single cohesive theme; any leftover `activeTheme === 'webcore'` conditional branches in view components can be progressively simplified as you overhaul each view.

---

## 5. Contracts & Behaviours You MUST Preserve During Overhaul

- **Zero-Token Algorithmic Flows:** Never add automatic background `POST /api/review/generate` or LLM calls on page mount (we intentionally removed auto-review generation from `loadCourse()` so opening a notebook consumes **0 tokens**).
- **Accessibility Persisted State:** Keep `reducedMotion`, `largeText`, and `soundEnabled` wired through `useStudy()` (persisted in `localStorage` under `study_companion_ui_v3` and applied via `.a11y-reduced-motion` / `.a11y-large-text` on `<html>` + `<MotionConfig>`).
- **Quota Progressbar A11y:** Preserve `role="progressbar"` + `aria-valuenow/min/max` on the AI Token Quota meter in `SettingsView.tsx`.
- **Spotlight Tour Targets:** If you keep the interactive walkthrough (`CompanionOverlay.tsx`), preserve `data-tour="..."` attributes on key buttons/containers (or update `src/data/tutorialSteps.ts` to match renamed selectors).
- **API Endpoints Reference (All Live & Verified):**
  - Auth: `GET /api/auth/me`, `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`
  - Models & Quota: `GET /api/models`, `GET /api/me/quota`, `GET /api/me/preferences`, `PUT /api/me/preferences`
  - Courses & Files: `GET/POST /api/courses`, `POST /api/sources` (`multipart/form-data`), `GET /api/sources/:id/content`, `GET /api/sources/:id/content?format=file` (raw PDF binary for `pdfjs-dist`)
  - Roadmaps: `POST /api/courses/:id/roadmap/generate` (`mode: 'grounded' | 'self_study'`), `POST /api/courses/:id/roadmap/commit`, `POST /api/courses/:id/roadmap/repace`
  - Chat & Concepts: `POST /api/v1/sessions/:id/chat` (SSE stream), `POST /api/concepts/explain`, `POST /api/concepts/save`, `POST /api/concepts/discover`
  - Active Recall & Quizzes: `POST /api/adaptive/quiz/start|/:id/hint|/:id/answer`, `POST /api/courses/:id/diagnostic/start|/:id/answer|/:id/apply`, `POST /api/courses/:id/feynman/evaluate`, `POST /api/recall/check-answer`, `POST /api/quizzes/grade`, `GET /api/review/pre-lesson`, `POST /api/flashcards/review`
  - Planner & Community: `POST /api/plan/drafts`, `POST /api/plan/drafts/:id/approve`, `GET/POST /api/community/shares`, `GET/POST /api/groups`, `GET /api/community/leaderboard`
  - Admin: `GET/PUT /api/admin/settings`, `GET/PUT/DELETE /api/admin/secrets` (only rendered when `user.is_admin === true`)

---

## 6. Pre-PR Verification Checklist for UI & Backend Changes

Before opening a PR or pushing to Render:
1. Run `cd Frontend/aerostudy && npm run build` — must exit `0` with **0 TypeScript errors**.
2. Verify **0 console errors** and **0 unexpected HTTP ≥ 400 requests** in DevTools while checking:
   - Guest General AI chat → Sign up / Sign in
   - Upload a PDF → Open **Visual PDF Viewer** → Click a citation pill in Chat and confirm page jump
   - Create a 0-file notebook → Preview **Self-Study Goal** roadmap → Check Quality Rubric & reorder → Save
   - Ask a math/physics question in **Step-by-Step Coach** → Confirm KaTeX renders cleanly and Socratic chips work
   - Run **Feynman Recall** and **Typed Flashcards** (`Type answer` → `Check & flip`)
   - Toggle **Reduced motion** in Settings → Reload page → Confirm setting & session persist
3. Run `cd src/module && npm test` if any shared API adapter/route was touched.
