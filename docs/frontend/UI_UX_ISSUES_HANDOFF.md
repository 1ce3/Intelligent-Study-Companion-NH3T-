# AeroStudy (`Aura Study`) — UI/UX Issues & Polish Handoff (Round 2)

> **Purpose:** Dedicated issue tracker & implementation brief for the UI/UX peer after merging `f9895f1` and running live multi-device browser simulations (`1440px`, `1024px`, `768px`, `375px`) with real PDFs, real LLM routes, and real Supabase PostgreSQL.  
> **Scope:** Frontend UI/UX issues in `Frontend/aerostudy/` only. Backend contract notes are marked explicitly under **Backend Dependencies**.

---

## 1. Critical Visual & Layout Bugs (Fix First)

### Issue #1 — Aqua Buddy Popover Snaps to Top-Left & Covers Navbar/Dashboard
- **File:** `Frontend/aerostudy/src/components/mascot/CompanionOverlay.tsx`
- **Observed Bug (confirmed in live screenshot):** Opening Aqua Buddy pins the popover panel to `top: 0; left: 0`, covering the top-left Aura Study logo, navbar, and the left third of the Dashboard with a tall scrollbar and no clear `×` close button or click-outside backdrop. Also, on desktop (`1440px`), the tucked bottom-right tab slightly touches bottom-right action buttons (`Ask`, `Study step`, `Move: Mon`).
- **Expected Fix:**
  - Anchor the open panel cleanly to the **right edge** (popover anchored above the bottom-right trigger on desktop, or a slide-over sheet from the right with a subtle backdrop + clear `×` Close button + `Esc` to dismiss).
  - Add generous bottom-right safe padding on desktop or move the tucked tab slightly higher / into the top bar consistently so it never overlaps bottom buttons.
  - Condense `"Point out a feature (19)"` into **3 collapsible groups** (*Getting Started*, *Study Tools*, *Planning & Progress*) or a quick filter input instead of a long vertical wall of 19 buttons.

### Issue #2 — Weekly Plan 7-Column Calendar Hidden on Standard Laptop / Split-Screen Windows (`<1280px`)
- **File:** `Frontend/aerostudy/src/components/views/WeeklyPlanView.tsx` (lines 429, 563)
- **Observed Bug:** The 7-column calendar grid uses `hidden xl:grid xl:grid-cols-7` (`≥1280px`). On standard 13"–14" laptops and split-screen windows (`1024px–1279px`), users only see single-day tabs (`Mon`–`Sun`) + Morning/Afternoon/Evening slots. When the active day has `0 items` (e.g. Tuesday), the whole calendar looks empty even though the rest of the week is full.
- **Expected Fix:**
  - Lower the desktop 7-column breakpoint to **`lg:grid-cols-7`** (`≥1024px`) or `min-[1100px]:grid-cols-7`.
  - Add an explicit **`Week Grid` / `Day View` toggle pill** in the Weekly Plan header so users on narrower viewports can still inspect the full 7-day grid (with horizontal scroll) at will.

### Issue #3 — Roadmap Builder Preview Modal Clips Footer & Double-Scrolls
- **File:** `Frontend/aerostudy/src/components/views/NotebookBoardPanel.tsx`
- **Observed Bug:** On `1440×900`, the `Build course roadmap` preview modal develops nested scrollbars and partially clips the bottom `Back` / `Save N lessons` action bar at the bottom viewport edge.
- **Expected Fix:** Structure the modal as a flex column (`max-h-[85vh] flex flex-col`) with a fixed header, single `overflow-y-auto flex-1` middle lesson list, and a sticky bottom footer for `Back` / `Save`.

### Issue #4 — Chat Concept Chips Break Bold/Heading Markdown
- **Files:** `Frontend/aerostudy/src/components/views/StudyChatPanel.tsx`, `Frontend/aerostudy/src/utils/renderInlineMarkdown.tsx`
- **Observed Bug:** Highlighting server-detected concepts inside raw markdown prose splits text across React nodes before `**bold**` parsing completes, leaking literal markers like `**Brief [intuition] /formula nudge:**` and `**Định [nghĩa] :**` (plus occasional literal `--- ###` before code blocks).
- **Expected Fix:**
  - Never split raw markdown strings for concept chips; apply concept highlighting **only to plain-text leaf nodes after markdown/KaTeX parsing**, or render detected concepts cleanly in a non-intrusive `"Key concepts"` chip tray beneath the message bubble.
  - Ensure `---` horizontal rules and `###` headings render cleanly before fenced code blocks.

---

## 2. High-Value UX Improvements (User-Requested)

### Issue #5 — Move Course Confidence (`1–5`) Into Each Notebook (`Board Home`)
- **Files:** `Frontend/aerostudy/src/components/views/NotebookBoardPanel.tsx`, `Frontend/aerostudy/src/components/views/SettingsView.tsx`
- **Problem:** Confidence (`1–5`, which controls that notebook's Adaptive Strategy `SCAFFOLD` / `BALANCED` / `ACCELERATE` and BKT prior) is currently buried in global **Settings**. Students expect to set how confident they feel *inside the course itself*.
- **Expected UX:**
  - Add a compact **Confidence (`1–5`)** 5-step pill/selector directly on **`Board Home`** (inside the *Adaptive Study Focus* card or Course Header right beside the readiness badge), wired to the existing `PUT /api/me/preferences` (`confidence[courseName]`).
  - Keep a read-only summary or secondary control in Settings so nothing breaks.

### Issue #6 — Better Concept Highlighting UX: Manual Text Selection + "Wrong Highlight / Stop Highlighting" Rating
- **File:** `Frontend/aerostudy/src/components/views/StudyChatPanel.tsx`
- **Problem:**
  1. Currently, students can only click server-auto-highlighted terms — there is **no `window.getSelection()` / mouse-highlight popover** to select an arbitrary phrase in a chat reply.
  2. When auto-highlight marks a wrong word (especially broken Vietnamese syllables), the student has no way to dismiss or report it.
- **Expected UX:**
  - **User-driven highlight popover:** Selecting any text inside an assistant bubble shows a compact floating action pill: **`Explain`** · **`Save to Bookmarks`** · **`Make Flashcard`**.
  - **Feedback / Dismiss on auto-highlighted chips:** Inside the concept chip popover (and footer concept list), add a **`👎 Not a concept (hide)`** button. Clicking it immediately stops highlighting that term for the user and sends feedback to the backend so the highlighter improves over time *(backend endpoint TBD in backend grill)*.

### Issue #7 — Duplicate / Robotic Reminder Copy
- **Files:** `Frontend/aerostudy/src/components/views/TodayView.tsx`, `Frontend/aerostudy/src/components/mascot/CompanionOverlay.tsx`
- **Observed Bug (confirmed in live screenshot):** Reminders repeat the lesson title twice:  
  `Các khái niệm cơ bản về chuyển động — Reminder (1 day ahead): Các khái niệm cơ bản về chuyển động tomorrow at 19:00`
- **Expected Fix:** Display clean single-title cards with a compact time badge:  
  `[Tomorrow · 19:00]` **`Các khái niệm cơ bản về chuyển động`**

### Issue #8 — Chat Flow Controls: Stop Generating, Regenerate / Switch Model, & 1-Click Study Loop
- **File:** `Frontend/aerostudy/src/components/views/StudyChatPanel.tsx`
- **Problem:** Students cannot abort a slow streaming response, retry the last reply with a different route (e.g. Fast vs. Reasoning), or jump from an explanation straight into active recall without switching tabs manually.
- **Expected UX:**
  - While streaming, show a **`Stop`** button (wired to `AbortController` — backend `runAgentChatTurn` already supports `signal`).
  - Under the latest completed assistant reply, show compact action buttons:
    - **`Retry`** / **`Try Reasoning`**
    - **`Make 3 Flashcards`** (1-click follow-up)
    - **`Feynman Check`** (switches to Quiz → Feynman Recall with the current topic pre-filled!)

### Issue #9 — 0-Token Browser TTS (`🔊 Listen`) for Language & Self-Study Learners
- **Files:** `Frontend/aerostudy/src/components/views/FlashcardsPanel.tsx`, `Frontend/aerostudy/src/components/views/StudyChatPanel.tsx`
- **Expected UX:** Add a lightweight `🔊` audio button on Flashcard front/back (and optionally Chat replies) using the built-in browser `window.speechSynthesis` API (auto-selecting `ja-JP`, `vi-VN`, `en-US` from text/course language). Costs **0 LLM tokens / \$0** and dramatically improves language self-study (e.g., Japanese N5).

### Issue #10 — Minor Copy Consistency (`SettingsView.tsx`)
- **File:** `Frontend/aerostudy/src/components/views/SettingsView.tsx`
- **Fix:** Rename the profile field label from `Your name` → **`Display name`** to match the updated Sign-Up form (`SignInView.tsx`).

---

## 3. Ready-to-Wire Backend API Contracts & Security Guarantees (Already Live!)
All backend endpoints and security hardening needed by Round 2 UI items are **implemented, security-audited, and live**:
1. **Issue #6 — Rate / Dismiss Bad Concept Highlight:**
   - `POST /api/concepts/feedback` (or alias `POST /api/concepts/dismiss`)
   - Body: `{ "term": "chuyển", "rating": "not_a_concept" | "helpful" }`
   - Response (`200`): `{ "ok": true, "term": "chuyển", "rating": "not_a_concept", "hidden_for_user": true, "globally_suppressed": false, "counts": { "helpful": 0, "not_a_concept": 1 } }`
   - Behavior: Immediately suppresses the term for that user forever; once ≥ 3 unique users rate a term `not_a_concept` (net negative), it is globally suppressed for everyone. Auto-highlights are strictly **discovery-only** (never auto-inserted into Notes or Knowledge Graph!).
2. **Issue #6b — Concept Explain Guest Behavior (`POST /api/concepts/explain`):**
   - Signed-in users get the full waterfall (`saved note → local context → cache → metered LLM`).
   - Guests get **0-token** `local_context` / cache / fallback ONLY (never an un-metered LLM call); when AI lookup is skipped for a guest, response includes `requires_auth_for_ai: true` so the UI can show a subtle *"Sign in for AI glossary"* hint if desired.
3. **Issue #7 — Clean Reminder Copy:**
   - Backend `computeUpcomingReminders()` returns concise time-only `message` (`"Today at 19:00"`, `"Tomorrow at 19:00"`, `"In 2 days (2026-12-10 · 19:00)"`) without repeating `title`.
4. **Optional — Lazy On-Demand Vision OCR for Scanned/Formula PDF Pages (e.g. Page 47):**
   - `POST /api/sources/:id/pages/:page/ocr` (rate-limited to 15 uncached scans / 10 min per user)
   - Body: `{ "image_data_url": "data:image/png;base64,...", "force": false }` (PNG/JPEG/WebP ≤ 4.5 MB rendered from the `pdfjs-dist` `<canvas>`)
   - Response (`200`): `{ "ok": true, "source_id": "...", "page": 47, "text": "[Vision OCR]\n...", "cached": false | true }`
   - Behavior: First call uses the Vault `vision` route, sanitizes extracted text, and persists it into `source_pages` + `document_chunks` in Postgres; all future opens/chats/quizzes reuse it at **0 tokens** (`cached: true`).
5. **Chat Security, Stop Signal, & Language Auto-Match:**
   - **Abort/Stop Support:** `POST /api/v1/sessions/:id/chat` listens to `req.on('close')` and aborts the upstream LLM immediately when the frontend cancels `AbortController` (`Stop` button saves tokens immediately!).
   - **Pre-SSE Ownership & Concurrency Guards:** Posting to another user's session returns clean **`403 FORBIDDEN`** JSON before SSE opens; sending >2 parallel AI requests returns **`429 CONCURRENT_LIMIT`** (`error_code: "CONCURRENT_LIMIT"`) — UI can display the friendly message directly.
   - **Guest Session Isolation:** Guest chats are isolated automatically via signed `sc_guest` HttpOnly cookie so concurrent guests never overwrite each other's chat history.
   - **Strict Message-Language Match:** When user language is `Auto`, English questions inside Vietnamese notebooks (and vice versa) now strictly match the latest message's language while 0-token EN↔VI STEM glossary expansion still retrieves the right slides.
6. **PDF Binary HTTP Caching & Stale Cookie Guard:**
   - `GET /api/sources/:id/content?format=file` serves `ETag` + `Cache-Control: private, max-age=86400` (`304 Not Modified` on repeat opens).
   - Stale deleted-user cookies automatically receive `Clear-Cookie` + `401` cleanly.
   - All prompt-injection boundaries (`<untrusted_document_content>`, `<student_recall>`, `<untrusted_concept_input>`, `<learner_preferences>`) and baseline security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`) are enforced server-side.

---

## 4. Verification Checklist Before Merging Round 2 UI Fixes
1. `cd Frontend/aerostudy && npm run build` exits `0` with **0 TypeScript errors**.
2. Visually verify at **`1440px`**, **`1080px`** (standard laptop), **`768px`**, and **`375px`**:
   - Aqua Buddy opens cleanly on the right with a visible `×` button and never covers the top-left navbar.
   - Weekly Plan displays the 7-column grid at `1080px+` and provides a `Week / Day` toggle on smaller widths.
   - Course Confidence `1–5` is editable right inside `Board Home` and persists across reload.
   - Chat replies show zero broken `**...**` around concept chips, support manual text selection, and show `Stop` while streaming.
   - Roadmap modal footer (`Back` / `Save`) is fully visible without clipping at `900px` viewport height.
   - **0 console errors** and **0 unexpected HTTP ≥ 400 requests**.
