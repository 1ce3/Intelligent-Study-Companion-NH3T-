# UX Agent Test: Compiled Report

**App:** Aura Study (AeroStudy frontend + `src/module` API), branch `Frontend` at `633ba9b`, local server against the live Supabase DB.
**Run:** 2026-12-08 to 2026-12-09. The usage limit stopped all 4 agents part-way; they were resumed after the dev fix commit and finished every persona flow.
**Source reports:** `runs/2026-12-09/reports/agent-{a,b,c,d}.md`. Screenshots are in `runs/2026-12-09/shots-{a,b,c,d}/`. IDs below (A-01, B-16…) point to rows in those reports.

| Agent | Persona | Viewport | Findings (rows) | Fixed on re-test | Withdrawn |
|---|---|---|---|---|---|
| A | Impatient first-time high-schooler | 375x812 phone | 24 | A-05, A-16 | A-04 |
| B | Diligent university student, full study loop | 1440x900 | 28 | B-01, B-02, B-03, B-05 (B-07 partly) | — |
| C | Vietnamese-speaking, keyboard-only, low vision | 1280x800 + 200% zoom | 22 | C-01, C-03, C-05 | — |
| D | Chaotic power-clicker | 1024x768, 768x1024 | 20 | D-05 (D-07 partly) | D-02 |

The ~89 open rows reduce to **33 distinct issues** below: **1 Blocker, 10 Major, 15 Minor, 7 Polish**. Severity is the highest any agent gave the issue, adjusted where several personas hit the same problem.

> **Status 2026-12-09 (after this report):**
> - **Logic, fixed by Claude Code** (uncommitted on `Frontend`):
>   - #1 quiz
>   - #2 the graph part (lecture concepts)
>   - #4 the cut-off
>   - #6 the auto-restart cause
>   - #7, #8
>   - #9 delete hook
>   - #10 leave hook
>   - #12 subtitle
>   - #17 grounding badge
>   - #18 sort
>   - #19 chat and plan draft
>   - D-17 alias, D-19
> - **UI work:** handed to Antigravity as Round 3 (`docs/frontend/ANTIGRAVITY_HANDOFF.md` §7 items 24–34, prompt in `ANTIGRAVITY_PROMPT.md`).
> - **Still open, not in either list:**
>   - #2 board readiness counters (B-22): re-check after the quiz fix
>   - #11 flashcard generation quality (B-12/B-13)
>   - #17 junk "Key ideas" words
>   - #19 generated quiz set lost on reload (B-18)
>   - #20 Today streak (B-27)
>   - note editing (D-12 edit)
>   - notebook-delete Undo (D-15)
>   - English-only UI for Vietnamese users (C-07)

---

## 1. Blocker

| # | Issue | Screen | Source IDs | Evidence |
|---|---|---|---|---|
| 1 | **Generated quiz is meaningless.** Every question is the template "Which statement best describes '<X>'?". X is a note title or file title ("CTC 101 Study Note", "Decomposition Decomposition"). All questions reuse the same 4 options: sentence fragments with raw `**`. Regenerating gives the identical set. Feedback says "Expected option index 3." instead of an explanation. | Notebook → Quiz | B-16, B-17 | shots-b/31a-quiz-q1.png, shots-b/33b-quiz-results-q1.png |

## 2. Major

| # | Issue | Screen | Source IDs | Evidence |
|---|---|---|---|---|
| 2 | **Learning artifacts are built from titles, not lecture concepts.** The Knowledge Graph has 4 nodes and misses 4 of the 5 lecture concepts. The board shows "0% ready" / "0 Qs" after flashcards + quiz. "Active gaps" are nonsense ("Confused 'CSC10014 Sample Lecture' with 'subway map'"), fed by #1. Confidence is preset to 3/5. Same root cause as #1. | Graph, Board Home | B-21, B-22 | shots-b/40a-graph.png, shots-b/41a-board-full.png |
| 3 | **Two stacked sticky bars eat the screen on small or zoomed viewports.** Header 66px + notebook tool bar 50px; at 200% zoom they cover ~75% of the chat and hide the input. Content scrolls visibly in the gaps. | Notebook Chat (phone, 200% zoom) | A-12, C-12, B-09 | shots-a/17-rt-studychat.png, shots-c/19-retest-zoom-chat.png |
| 4 | **"Save note" stores raw Markdown and truncates the answer.** `**`, `###`, triple backticks and `>` are shown literally, and the note is cut after the first bullet. Notes typed by hand also show raw Markdown/LaTeX, while chat renders them. | Chat → Save note → Bookmarks | C-17, B-04, D-11, C-04 | shots-c/19-retest-bookmarks.png, shots-d/35-note-saved-html-latex.png |
| 5 | **Focus is lost after closing or saving.** Escape on the New notebook dialog or Aqua Buddy, Save to Bookmarks, and keyboard route changes all drop focus to `<body>` instead of the trigger or the new page's heading. | Dialogs, sheets, route changes | C-02, C-22 | c-22/c-24 logs, shots-c/03-after-esc.png |
| 6 | **Guided tour auto-starts wrongly and blocks Aqua Buddy.** "Step 1 of 10: Create your first notebook" starts for accounts that already have one, floats over the open nav drawer, and disables the Aqua Buddy button with no explanation until Esc → "Leave & save". | Today, Aqua Buddy | A-18, A-20 | shots-a/14-nav-menu.png, shots-a/13-after-escape-rt.png |
| 7 | **Notebook URL has no id, so tabs switch notebooks.** `#/course/board` / `#/course/chat` use one shared "current notebook" value. Reloading tab A after opening another notebook in tab B silently swaps A, and notebook links can't be bookmarked or shared. | Notebook routes | D-13 | shots-d/46-tabA-switched-after-reload.png |
| 8 | **Notes can be saved into a deleted notebook.** A stale tab saves a note to a notebook deleted in another tab. The server accepts it and the note becomes an orphan that no screen shows. | Bookmarks (stale tab) | D-14 | shots-d/49-tabB-stale-save-note.png |
| 9 | **Study notes can't be edited or deleted.** There is no control anywhere. | Bookmarks | D-12 | shots-d/37-note-hover.png, shots-d/39-notes-filter.png |
| 10 | **Study groups can't be left or deleted.** Test groups stay on the global leaderboard permanently. | Community → Study Groups | D-18 | shots-d/57-group-created.png, shots-d/58-group-card-clicked.png |
| 11 | **Flashcard generation is thin and mis-cited.** "Make flashcards" gave 2 cards, both on 1 of the 5 topics, citing p. 1 instead of p. 2. Flashcards has no in-place "generate from my file"; it jumps to Chat with a fixed prompt. | Flashcards / Chat | B-12, B-13 | shots-b/11b-chat-flashcards.png |

## 3. Minor

| # | Issue | Source IDs |
|---|---|---|
| 12 | Auto-generated course code ("BIO 101", "CTC 101") is shown instead of the name the user typed: badge, Graph header, Weekly Plan, note titles. A description the user never wrote ("Membranes, transport & energy") appears on the Courses card. | A-10, A-21, B-07 (partly fixed), B-06, C-20 |
| 13 | Account controls are hard to find. The "UA" avatar is a non-interactive div with tooltip-only info, half cut off at 1024px. Sign out sits in the Aqua Buddy help sheet and in a Settings card worded as a dev feature ("test the new-student sign-in screen"). | A-19, C-06, C-19, D-01, D-09, D-10 |
| 14 | Nested scroll boxes on phone: guest chat and Study Chat answers scroll inside a box inside the scrolling page. | A-06, A-14 |
| 15 | Notebook tool bar overflows with no cue: Graph and Bookmarks are off-screen at 375px, and "Bo…" is clipped at zoom. | A-13, C-12 |
| 16 | Floating Aqua Buddy pill and toasts cover content: chat starter prompt, roadmap button, a Weekly Plan "Add" slot, a clipped plan card. | D-03, B-09, B-23 |
| 17 | Grounding badge is wrong: fully cited answers are badged "Check sources", and junk words ("identifies", "diverges") appear as Key ideas. Not fixed by `633ba9b`. | B-10 |
| 18 | Weekly Plan: no dates on day headers and no week navigation, so the next-Monday exam lands on this Monday. Sessions in a slot aren't sorted (8 PM above 7 PM). | B-24, B-25 |
| 19 | Work is lost on reload: an unapproved AI plan draft, an unanswered generated quiz (after a 60 s generation), and the active chat (reload reopens the oldest one). | B-11, B-18, B-26 |
| 20 | Progress doesn't reflect activity: Today shows streak 0 / "Sessions Done 0" after a full study session, and the roadmap card still says "Upload Class Slides/PDF" after an upload. | B-27, B-08 |
| 21 | Keyboard: radio groups (Settings) and Community tabs don't respond to arrow keys; Escape doesn't close the mobile/zoom nav menu. | C-09, C-15, C-13 |
| 22 | Low contrast: glossy highlight band behind white text on selected pills; near-invisible heading icons (gradient SVG fills not rendering); pale nav-menu icons; white-on-pale disabled buttons. | C-11, A-08, C-14, C-16 |
| 23 | Vietnamese: `<html lang="en">` stays English and Vietnamese content has no `lang="vi"`; with study language = Tiếng Việt the UI and suggestion chips stay English or mixed. | C-21, C-07 |
| 24 | First-run clarity: the logged-out landing never says what the app does; the signup CTA sits at y≈1042, below the fold on phone; client-side validation accepts "kid@x" (the server checks MX). | A-01, A-02, A-03 |
| 25 | Small tap targets (20–31px): "Back to Sign in", "View all", avatar colour dots, free-time toggles. | A-07, A-23, A-24 |
| 26 | Destructive actions lack safety: deleting a shared note is one tap on a tiny trash icon with no confirm or undo; notebook delete has no Undo, and its toast mentions a "General" notebook that isn't visible. | D-15, D-16 |

## 4. Polish

| # | Issue | Source IDs |
|---|---|---|
| 27 | Jargon and internals shown to students: "SM-2", "0 tokens", model ids ("default · gemini-flash-lite-latest", "code · north-mini-code-1.0"), and raw quota "2,147,480,829 remaining" instead of "Unlimited". | A-09, A-11, A-17, B-15, C-08 |
| 28 | Interrupted-reply placeholder ("No answer was saved yet… Retry") still offers Make flashcards / Feynman / Bookmark for a non-answer. | D-07 (partly fixed) |
| 29 | Input limits are silent: a 60-char notebook name is cut without warning; group names are cut server-side with no counter; a 5,000-char message gets no counter or collapse. | D-04, D-08, D-20 |
| 30 | Header "+ New" only opens New notebook (no menu); `#/community` is a 404 (the route is `#/group`); authors see "Add to my Bookmarks" on their own note. | D-06, D-17 |
| 31 | Joining a group you're already in shows a success toast; "1 members". | D-19 |
| 32 | Quiz panel: stray teal rectangle over the chips; two modes look selected at once. | B-19, B-20 |
| 33 | Misc layout: clipped display equation with no scroll cue; "Drag & drop" wording on touch; cramped Study Avatar header on mobile; "0% READY" in a green success badge; long Vietnamese group name cut mid-syllable. | A-15, A-22, A-23, B-28, C-16 |

---

## 5. Fix verification (dev commit `633ba9b`)

| ID | Result | Evidence |
|---|---|---|
| B-01 citations lost on reload | **Fixed** for new messages (older messages stay plain) | shots-b/23b-new-chat-after-reload.png |
| B-02 clicking file name pauses it | **Fixed** | shots-b/20b-retest-click-filename.png |
| B-03 paused state not saved | **Fixed** | shots-b/21a-retest-pause-after-reload.png |
| B-05 answer lost when leaving mid-reply | **Fixed** | shots-b/23b-new-chat-after-reload.png |
| B-07 invented course code | **Partly fixed**: the prompt and drawer use the name; the "CTC 101" badge and Graph header remain (#12) | shots-b/20a-retest-board-header.png |
| B-10 grounding badge / junk key ideas | **Still present** (#17) | shots-b/22a-retest-grounded-answer.png |
| C-01 skip link → 404 | **Fixed** | shots-c/18-retest-skip.png |
| C-03 Vietnamese course code | **Fixed**; one old bookmark is still titled "GTOH 101" | shots-c/18-retest-code.png |
| D-05 nonsense URLs | **Fixed** (redirect to `/`) | shots-d/28-retest-url_xyz.png |
| D-07 reload mid-stream | **Partly fixed**: Stop + Retry exist; the placeholder still shows answer actions (#28) | shots-d/30-retest-reload-midstream.png |
| Also fixed by the new build | A-05/A-16 guest-chat LaTeX, C-05 "finished every item" with 0 items | shots-a/17-rt-guest-answer.png |

## 6. What held up well (all personas)
- Security and robustness: `<script>`, `<img onerror>` and `javascript:` text never ran anywhere. Triple-clicking every create/send button sent exactly one request. After sign out, Back/Forward/deep links show sign-in and the API returns 401. No console errors or HTTP ≥ 400 responses in any logged-in flow.
- Grounded Study Chat: answers cite the right page and are honest about off-scope questions. Vietnamese answers are fluent, with KaTeX math.
- Upload and PDF viewer are fast and correct. Weekly Plan → Today checklist works, and ticks persist.
- Focus outlines are strong and consistent, icon-only buttons have good accessible names, settings auto-save and persist, and "Larger text" works immediately.
- Empty states explain the next step. The 768x1024 layout is clean.

## 7. Not covered
Build roadmap, Feynman Recall, Pre-lesson check-in, True/False / Short answer / Match quiz types, drag-and-drop in Weekly Plan, Google Calendar sync, joining another user's group, real screen-reader testing, and server-side signup validation (it would create accounts). Theme switching and password change don't exist in the UI.

## 8. Test data left in the live DB (kept by decision)
Accounts `aerostudy.uxagent.{a,b,c,d}@gmail.com`: unlimited quota, not admin. They own several notebooks, chats, flashcards and bookmarks. Study groups "Nhóm ôn thi Giải tích…" (C) and "UX-D Chaos Squad ZZZ…" (D, code 25112FF1) are on the **public leaderboard**, and D left an orphan note in deleted notebook "Delete Me Tab Test". The UI can't remove these (#9, #10); remove them with SQL if they shouldn't be visible to real users.
