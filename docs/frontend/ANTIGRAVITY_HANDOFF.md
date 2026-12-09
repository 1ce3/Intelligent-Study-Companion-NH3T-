# AeroStudy UI/UX Handoff — Antigravity

> **Reader:** Antigravity, acting as the dedicated UI/UX designer for AeroStudy (`Frontend/aerostudy/`).
> **Logic owner:** Claude Code. Every data, state, API, or backend change goes through Claude Code, never through you.
> **Background:** [../ui_overhaul_handoff.md](../ui_overhaul_handoff.md) §3 (file map) and §5 (contracts); [UI_UX_ISSUES_HANDOFF.md](UI_UX_ISSUES_HANDOFF.md) (backend dev's Round 2 issue list, full detail per issue). This file overrides both where they differ.
> **Current round:** Round 2 (§7 items 11–22). Round 1 (items 1–10) is done and merged.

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

## 8. Ready-made logic (use these, don't stub)

All from `useStudy()` unless noted. Added by Claude Code for Round 2; tested by Claude Code at merge time.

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

If something is still missing, stub it with `// TODO(logic): …` and add a row here:

| # | View / file:line | What the UI needs | Placeholder used | Status |
|---|---|---|---|---|
