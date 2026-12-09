# AeroStudy UI/UX Handoff — Antigravity

> **Reader:** Antigravity, acting as the dedicated UI/UX designer for AeroStudy (`Frontend/aerostudy/`).
> **Logic owner:** Claude Code. Every data, state, API, or backend change goes through Claude Code, never through you.
> **Background:** [../ui_overhaul_handoff.md](../ui_overhaul_handoff.md) §3 (file map) and §5 (contracts); [UI_UX_ISSUES_HANDOFF.md](UI_UX_ISSUES_HANDOFF.md) (backend dev's Round 2 issue list, full detail per issue). This file overrides both where they differ.
> **Current round:** Round 3, the **final round** (§7 items 24–34). It comes from the 4-persona UX agent test: [agent_test_master/REPORT.md](agent_test_master/REPORT.md) (IDs like `A-12`, `C-17` point to rows in `agent_test_master/runs/2026-12-09/reports/agent-*.md`, with screenshots). Rounds 1–2 (items 1–23) are done and merged.

---

## 1. Your role

You change how AeroStudy **looks and feels**: layout, spacing, typography, color, motion, responsive behavior, copy, empty states, accessibility of markup. You do **not** change what data the app loads, how it loads it, or what happens when a handler runs.

If a design needs data or behavior that does not exist yet, **do not build it**. Stub it and request it (§5).

## 2. File scope

**You MAY edit**

| Path (under `Frontend/aerostudy/src/`) | Notes |
|---|---|
| `styles/base.css`, `styles/aero.css` | Primary styling entry point |
| `utils/themeTokens.ts` | Shared class tokens (`tc.card`, `tc.btnPrimary`, …). Reskin here first |
| `components/views/*.tsx` | JSX structure, classes, copy. Keep every existing handler call, hook, and prop wiring exactly as is |
| `shells/AeroShell.tsx` | Nav, drawer, layout container |
| `components/mascot/*`, `components/icons/*` | Visuals only |
| New files under `components/` | Purely presentational components (props in, JSX out, no fetching, no `useStudy()` writes) |

**You MUST NOT edit**

- `context/StudyContext.tsx`, `api/client.ts`, `api/adapters.ts`: logic and API contract layer
- Anything in `src/module/` (backend)
- `vite.config.ts` `manualChunks`
- `utils/renderInlineMarkdown.tsx` KaTeX options; `trust: false` stays (XSS safety). Styling of its output via CSS is fine
- `package.json` dependencies (see §4)

**Ignore** the Vietnamese docs `docs/frontend/DESIGN.md`, `README.md`, `WORKFLOW.md`. They describe the legacy prototype `Frontend/AI_study_assistant/`, not AeroStudy. Also ignore `docs/report-package/` (report work, unrelated to UI).

## 3. Contracts to preserve

- **0 tokens on page load.** Never add LLM or `POST /api/review/generate` calls on mount or in effects.
- **Accessibility state.** `reducedMotion`, `largeText`, `soundEnabled` stay wired through `useStudy()`; `.a11y-reduced-motion` / `.a11y-large-text` on `<html>` and `<MotionConfig>` keep working. All new motion must respect reduced motion.
- **Quota meter** in `SettingsView.tsx` keeps `role="progressbar"` + `aria-valuenow/min/max`.
- **Tour targets.** Keep every `data-tour="..."` attribute. If you must move one, update `src/data/tutorialSteps.ts` to match.
- **Single theme.** AeroStudy (Aura Study, Frutiger Aero glass) is the only theme. While reskinning a view, remove its leftover `activeTheme === 'webcore'` branches (JSX/class only).

## 4. Working rules

1. **Work autonomously through the whole backlog.** Do every `Open` item in §7, in order, without stopping for approval between items. Write a short implementation-plan artifact per item for the record, then proceed. One commit per item.
2. **Dependencies.** Use what is installed first: Tailwind, `@radix-ui/react-dialog`, `@radix-ui/react-popover`, `lucide-react`, `motion`, `sonner`, `canvas-confetti`. Adding any npm package requires asking the user first.
3. **Git.** Commit on branch `ui/antigravity` (create it from `Frontend` if missing). Never commit to `Frontend` or `main`. Never force-push.
4. **Ask before** deleting any file, running destructive terminal commands, or touching anything in the MUST NOT list.

## 5. Requesting logic from Claude Code

When a design needs new data, a new handler, or a changed API shape:

1. Render the UI against a prop or placeholder value, and mark the spot:
   ```tsx
   {/* TODO(logic): needs `pdfZoom` state + setter from useStudy(); placeholder 100 for now */}
   ```
2. Append an entry to **§8 Logic requests** below. One row per request, newest last.

Do not implement the logic yourself, even if it looks small.

## 6. Done criteria (every change)

1. `cd Frontend/aerostudy && npm run build` exits 0 with **0 TypeScript errors**.
2. Browser agent check of each changed view at **375px, 768px, 1080px, 1440px** (1080px = standard laptop), and at **900px viewport height** for any modal.
3. Re-check with **Reduced motion** and **Large text** toggled on (Settings → Comfort & Accessibility).
4. **0 console errors** on the changed views.
5. Report: files changed, screenshots at the 4 widths, any new `TODO(logic)` rows added.

The full end-to-end flows (upload, chat, Feynman, etc.) need the live backend and are verified by Claude Code, not you. For UI-only checks, `npm run dev` is enough; views that need backend data may show empty states.

## 7. Backlog (work in this order)

Round 1 (items 1–10: Aqua Buddy dock, sub-tab bar, weekly grid, chat markdown, sign-up copy, roadmap cards, Feynman sheet, onboarding, PDF controls, theme polish) is **done and merged** (`f9895f1`). Do not redo it.

**Round 2.** Full problem statements, file:line pointers and acceptance criteria are in [UI_UX_ISSUES_HANDOFF.md](UI_UX_ISSUES_HANDOFF.md) (`#N` = its issue number). Logic you need already exists: use the hooks in §8 instead of stubbing. When you finish an item, set its **Status** to `Done (<commit sha>)` in the same commit. Take the first `Open` row.

| # | Item | Files | What done looks like | Status |
|---|---|---|---|---|
| 11 | **Aqua Buddy panel placement** (#1) | `CompanionOverlay.tsx` | Open panel anchors to the right edge (popover above the trigger or right slide-over), visible `×` + `Esc` + click-outside close, never covers the top-left nav; tucked tab never overlaps bottom-right buttons at 1440px; the 19 "Point out a feature" buttons grouped into 3 collapsible groups (Getting Started / Study Tools / Planning & Progress) | Done (`49abc33`) |
| 12 | **Weekly grid from 1024px + Week/Day toggle** (#2) | `WeeklyPlanView.tsx` | 7-column grid shows at ≥1024px; header `Week` / `Day` toggle pill lets narrower screens see the full week (horizontal scroll) | Done (`9e0d732`) |
| 13 | **Roadmap builder modal layout** (#3) | `NotebookBoardPanel.tsx` | `max-h-[85vh] flex flex-col`: fixed header, one scrolling lesson list, sticky footer; `Back` / `Save N lessons` fully visible at 900px height; no nested scrollbars. Keep the drag grip + ↑/↓ wiring | Done (`2281f89`) |
| 14 | **Concept chips must not break markdown** (#4) | `StudyChatPanel.tsx`, `components/chat/ChatMessageContent.tsx`, CSS | No literal `**`, `###` or `---` leaks around concept chips (test with a reply containing `**Định nghĩa:**` and a highlighted word inside bold). Apply chip highlighting to plain-text leaves after markdown parsing, or move chips to a "Key concepts" tray under the bubble. Do not change KaTeX options | Done (`abece90`) |
| 15 | **Course confidence 1–5 on Board Home** (#5) | `NotebookBoardPanel.tsx`, `SettingsView.tsx` | 5-step selector on Board Home (Adaptive Study Focus card or course header) reading `preferences.confidence[activeCourse.title]` and saving via `updatePreferences({ confidence: { ...preferences.confidence, [title]: n } })` (same call Settings uses); persists across reload; Settings keeps a control or read-only summary | Done (`4fc3ea2`) |
| 16 | **Concept chip feedback + manual text-selection popover** (#6) | `StudyChatPanel.tsx` | (a) Concept chip popover + footer concept list get `👎 Not a concept (hide)` → `rateConcept(term, 'not_a_concept')` (chip disappears immediately everywhere) and optional `👍 Helpful` → `rateConcept(term, 'helpful')`. (b) Selecting text inside an assistant bubble shows a floating pill: `Explain` → `sendMessage('Explain "<selection>" simply with an example.')`; `Save to Bookmarks` → `addCustomNote(sel.slice(0, 60), sel, 'Chat selection')`; `Make Flashcard` → `sendMessage('Make one flashcard for "<selection>".')`. Pill closes on outside click / `Esc`; keyboard reachable | Done (`6ac3870`) |
| 17 | **Reminder copy** (#7) | `TodayView.tsx`, `CompanionOverlay.tsx` | Single title + compact time badge: `[Tomorrow · 19:00] **Title**`. Backend `reminder.message` is now time-only (`"Today at 19:00"`, `"Tomorrow at 19:00"`, `"In 2 days (2026-12-10 · 19:00)"`); never print the title twice | Done (`13a83a8`) |
| 18 | **Chat flow controls** (#8) | `StudyChatPanel.tsx` | While `isTyping`: `Stop` button → `stopGenerating()`. Under the latest finished assistant reply: `Retry` → `retryLastReply()`, `Try Reasoning` → `retryLastReply('reasoning')` (show only if `/api/models` list from the existing model picker contains `reasoning`), `Make 3 Flashcards` → `sendMessage('Make 3 flashcards from your last answer.')`, `Feynman Check` → `startFeynmanCheck(<topic>)` (topic = active lesson/concept title, else course title) | Done (`1260c6c`) |
| 19 | **🔊 Listen (browser TTS)** (#9) | `FlashcardsPanel.tsx`, `StudyChatPanel.tsx` | `🔊` on flashcard front/back (optional on chat replies) using `window.speechSynthesis` (UI-only, 0 tokens, like the clipboard button): pick `vi-VN` if text has Vietnamese diacritics, `ja-JP` for kana/kanji, else `en-US`; second click stops; hide the button when `speechSynthesis` is unavailable | Done (`e8d7454`) |
| 20 | **Settings label** (#10) | `SettingsView.tsx` | Profile label `Your name` → `Display name` | Done (`a534b8b`) |
| 21 | **Numbered lists in student bubbles** (found in Claude Code check) | `ChatMessageContent.tsx` / CSS | `1.` `2.` markers readable (white/high contrast) inside the blue student bubble | Done (`0e37e6d`) |
| 22 | **Today checklist empty-state copy** (found in Claude Code check) | `TodayView.tsx` | With `0 of 0` items the hero must not say "You finished every checklist item for today!"; use a neutral line (e.g. "Nothing planned yet — pick a notebook or plan your week") | Done (`8df8246`) |
| 23 | **PDF OCR button styling** (backend dev's optional OCR) | `ReadingDrawer.tsx` | Restyle the plain `Read this page with AI (scanned pages)` button and its result box to match the PDF toolbar. Keep `onClick={readPageWithOcr}`, `ocrBusy`, `ocr` usage exactly | Done (`0a4971b`) |

**Round 3 (final).** Problem statements, repro steps and screenshots: [agent_test_master/REPORT.md](agent_test_master/REPORT.md) (`#N` = its issue number) and the agent reports it links. The logic side of these issues is **already fixed by Claude Code** (see "Already fixed" below); every row here is look-and-feel work plus wiring the new hooks in §8. Take the first `Open` row.

| # | Item | Files | What done looks like | Status |
|---|---|---|---|---|
| 24 | **Small-screen notebook layout** (#3, #14, #15: A-12, C-12, B-09, A-06, A-14, A-13) | `shells/AeroShell.tsx`, notebook tool bar, `StudyChatPanel.tsx`, `GuestChatView.tsx`, CSS | At 375×812 and at 640×400 (200% zoom) the header + notebook tool bar take ≤ 72px together (or the tool bar stops being sticky below 768px wide / 500px tall); the chat input is always visible; no content shows in gaps between sticky bars; the conversation uses the page scroll on < 768px (no nested `max-h` scroll box); the tool bar shows an overflow cue (edge fade + chevron) or a "More" menu so Graph and Bookmarks are discoverable; the course title is not half-hidden under the sticky nav | Done (`581619f`) |
| 25 | **Bookmarks note cards** (#4, #9: C-17, B-04, D-11, C-04, D-12, B-06) | `NotesPanel.tsx`, `StudyChatPanel.tsx` (save-note title only) | Note bodies render Markdown + KaTeX with the same renderer as chat (`ChatMessageContent` / `renderInlineMarkdown`; no literal `**`, `###`, triple backticks or `>`); long notes clamp to ~6 lines with "Show more"; each note card has a labelled **Delete** button → `deleteNote(note.id)` (its toast already offers Undo). Chat "Save note" with no concept titles the note with the answer's first ~50 chars, not "`<code>` Study Note". Chat history renders `>` blockquotes (C-04) | Done (`64901f9`) |
| 26 | **Focus & keyboard** (#5, #21: C-02, C-22, C-13, C-09, C-15, C-18) | Dialog/sheet views, `AeroShell.tsx`, `SettingsView.tsx`, `StudyGroupView.tsx`, `CompanionOverlay.tsx` | Closing any dialog/sheet (Escape, ×, Save) returns focus to the control that opened it; after a route change focus moves to the new page's `h1` (`tabIndex={-1}`); Escape closes the mobile nav menu; Settings radiogroups and Community/notebook tablists use roving tabindex with Arrow keys; the notebook tool bar's tablist contains only `tab` roles | Done (`58663ba`) |
| 27 | **Account menu & Sign out** (#13: D-09, C-19, D-01, A-19, C-06, D-10) | `AeroShell.tsx`, `CompanionOverlay.tsx`, `SettingsView.tsx` | The header avatar is a real button (accessible name "Account: <name>") opening a Radix popover with Settings and **Sign out** (`signOut()`); Sign out is removed from the Aqua Buddy help sheet; Settings gets a plain "Account → Sign out" row, separate from "Replay the walkthrough"; at 1024px the whole nav including the avatar fits (collapse labels to icons if needed) | Done (`78bc94b`) |
| 28 | **Tour & floating Aqua Buddy** (#6, #16: A-18, A-20, D-03, B-23, B-09) | `CompanionOverlay.tsx`, tour overlay, CSS | During a tour the Aqua Buddy button is not silently disabled: either stays usable or shows "Finish or leave the guide first" on hover/focus; tour cards never cover the open nav drawer or the button they point at; the floating pill never covers actionable content (page bottom padding ≥ pill height, or auto-tuck when it would overlap) and toasts don't stack on it | Done (`799051b`) |
| 29 | **Course name, not invented code** (#12: A-10, B-07, C-20, B-21) | `NotebookBoardPanel.tsx`, `ConceptMapPanel.tsx`, `WeeklyPlanView.tsx`, `TodayView.tsx`, `CoursesOverviewView.tsx` | Everywhere a course is named, `course.title` is primary (board header, Graph header "Knowledge Graph · <title>", Weekly Plan cards and filters: map `block.courseCode` to the title via `useStudy().courses`). The derived code is either gone or a small muted secondary label, never the only name | Done (`f4d7535`) |
| 30 | **Community** (#10, #26, #30: D-18, D-20, D-16, D-17, C-16, D-19) | `StudyGroupView.tsx` | Each group card has **Leave group** (confirm dialog) → `leaveStudyGroup(group.id, group.name)` (last member leaving deletes the group: say so in the confirm text); group-name input `maxLength={60}` with a `n/60` counter like the notebook dialog; deleting a shared note asks to confirm (or shows Undo) and the control is a labelled button ≥ 32px; the author's own share hides "Add to my Bookmarks"; long group names wrap to 2 lines on the leaderboard (full name in `title`) | Done (`9d8867e`) |
| 31 | **Contrast & language markup** (#22, #23: C-11, A-08, C-14, C-16, C-21) | `utils/themeTokens.ts`, `styles/aero.css`, icons, `AeroShell.tsx`, `ChatMessageContent.tsx` | White text on selected pills sits on a solid fill ≥ 4.5:1 (move the gloss band off the text); heading icons whose gradient fills don't render (`aero-plan-grad`, `aero-group-grad`) are visible; unselected nav-menu icons and disabled buttons reach ≥ 3:1; `<html lang>` follows `preferences.profile.language` (`'vi'` → `vi`, else `en`) and chat bubbles / note bodies containing Vietnamese diacritics get `lang="vi"` (same detection as item 19) | Done (`0bdea31`) |
| 32 | **First run & touch** (#24, #25, #33: A-01, A-02, A-03, A-07, A-15, A-22, A-23, A-24) | `components/views/*` sign-in/sign-up, `GuestChatView.tsx`, `TodayView.tsx`, `SettingsView.tsx`, `WeeklyPlanView.tsx` | Logged-out landing has one line saying what the app does; on 375×812 the sign-up submit is visible without scrolling past the guide cards (guide choice after the fields, or a sticky submit); email field shows an inline hint when the domain has no dot; tap targets ≥ 44px tall (min 24px) for "Back to Sign in", "View all", avatar colour dots, free-time toggles; "Drag & drop" copy reads "Tap to edit" on touch; Week/Day strip and wide KaTeX blocks show a scroll cue | Done (`ad5c861`) |
| 33 | **Weekly Plan, Board, Quiz polish** (#18, #20, #32, #33: B-25, B-23, B-08, B-28, B-19, B-20) | `WeeklyPlanView.tsx`, `NotebookBoardPanel.tsx`, `CoursesOverviewView.tsx`, `QuizPanel.tsx` | Day headers show dates ("Mon 14 Dec") with previous/next-week arrows (filter the already-loaded `planBlocks` by `block.date`; if a week needs data that isn't loaded, stub `TODO(logic)`); slot cells grow or scroll so no card is clipped; the roadmap card acknowledges uploaded files ("Build roadmap from <file>") instead of "Upload Class Slides/PDF" when the notebook has readings; "0% ready" uses a neutral badge; the stray teal rectangle over the quiz chips is gone; only one quiz mode looks selected | Done (`de787a9`) |
| 34 | **Copy & small states** (#27, #28, #29, #30: A-09, A-11, A-17, B-15, C-08, D-07, D-08, D-04, D-06, D-15) | `StudyChatPanel.tsx`, `TodayView.tsx`, `NotebookBoardPanel.tsx`, `SettingsView.tsx`, `NewNotebookModal.tsx`, `AeroShell.tsx` | No "SM-2", "0 tokens" or model ids (`default · gemini-…`) in student-facing copy (model id may live in a details tooltip); quota shows "Unlimited" when `token_limit ≥ 1_000_000_000`; the interrupted-reply placeholder ("No answer was saved yet… Retry") shows only Retry, not Make flashcards / Feynman / Listen / Save / Bookmark; chat composer shows a counter past 2,000 chars and long user bubbles collapse with "Show more"; the notebook dialog says when a pasted name was cut to 60; header "+ New" reads "New notebook"; the delete-notebook toast states where the files went in plain words | Done (`4343279`) |

**Already fixed by Claude Code (do not redo; verified in the browser and by tests):** quiz questions built from real lecture concepts with readable feedback and variety on regenerate (B-16, B-17); Knowledge Graph shows the lecture's concepts and names chat notes by their concept (B-21); "Source-verified" no longer turns into "Check sources" on a non-breaking hyphen (B-10); full answer saved by "Save note" (C-17 cut-off); notebook id in the URL `#/course/<tab>/<id>` so tabs/reloads/links keep their notebook (D-13); a stale tab can't save into a deleted notebook (D-14); `#/community` alias (D-17); a tour never auto-restarts on page load (A-18 cause); reload reopens the last chat (B-11) and keeps an unapproved plan draft (B-26); sessions sorted by time (B-24); "already in this group" message (D-19); invented course subtitle replaced by the student's goal (A-21).

## 8. Ready-made logic (use these, don't stub)

All from `useStudy()` unless noted. Rows up to `readPageWithOcr` were added for Round 2; the last two rows are new for Round 3. Claude Code tested them before handing over.

| Hook | What it does |
|---|---|
| `isTyping` | `true` while a reply is streaming |
| `stopGenerating()` | Aborts the streaming reply; shows a "Reply stopped" toast |
| `retryLastReply(model?)` | Removes the last reply and re-asks the latest student message; `model` = id from `/api/models` (`'reasoning'`, `'default'`, …) |
| `sendMessage(text, mode?, { model?, resend? })` | Existing send; new optional third arg |
| `rateConcept(term, 'helpful' \| 'not_a_concept')` | Calls `POST /api/concepts/feedback`; `not_a_concept` turns that term's chips into plain text everywhere and removes it from `concepts` |
| `startFeynmanCheck(topic)` | Switches to Quiz and opens Feynman Recall with `topic` pre-filled (QuizPanel already consumes it) |
| `addCustomNote(title, body, source?)` | Existing: saves a note/bookmark |
| `updatePreferences({ confidence })` | Existing: persists per-course confidence |
| `readPageWithOcr()` / `ocr` / `ocrBusy` | Local to `PdfPageViewer` in `ReadingDrawer.tsx` |
| `deleteNote(noteId)` | **Round 3.** Deletes a saved note of the active notebook (`activeCourse.notes[i].id`), reloads the notebook, toast with **Undo** |
| `leaveStudyGroup(groupId, name?)` | **Round 3.** Leaves a study group (`group.id` from `useStudy().groups`); the last member leaving deletes the group and its leaderboard row; returns `Promise<boolean>` |

If something is still missing, stub it with `// TODO(logic): …` and add a row here:

| # | View / file:line | What the UI needs | Placeholder used | Status |
|---|---|---|---|---|
| 1 | `StudyContext.tsx` (`deleteNote` Undo toast action) | Clicking `Undo` in the `deleteNote()` toast did not fire `POST /api/notes` / restore the deleted note during Item #25 browser check | UI calls `deleteNote(note.id)` directly as documented | Not a bug: Claude Code re-ran it in the browser, DELETE then Undo → POST restores the note (the check likely clicked before the toast appeared) |
| 2 | `WeeklyPlanView.tsx` (`toPlanBlocks` week range) | `StudyContext`/`adapters.ts` `toPlanBlocks()` currently filters calendar events to `today..today+6` study/activity items only, so navigating to past/later weeks via Previous/Next week arrows or viewing deadlines/tests on the grid has no loaded events beyond the 7-day window | UI filters loaded `planBlocks` by `block.date`, displays real dates + Prev/Next week controls, and shows an inline note when a non-current week has no synced sessions | Done (Claude Code): `toPlanBlocks` loads 5 weeks back to 8 weeks ahead, all event kinds incl. deadlines/tests |
| 3 | `CourseWorkspaceView.tsx:233` (`StudyContext.tsx:1404` delete-notebook toast) | `StudyContext.tsx:1404` toast copy says `(sources kept in General)` where no `"General"` shelf item exists; update toast text to plain words (e.g. `"files kept in Class Readings"`) | Delete confirmation dialog in `CourseWorkspaceView.tsx` explains in plain words that uploaded PDFs/files stay safely in your account and can be reassigned from Class Readings | Done (Claude Code): toast now says the files stay in Class Readings |
