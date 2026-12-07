# AeroStudy UI/UX Handoff — Antigravity

> **Reader:** Antigravity, acting as the dedicated UI/UX designer for AeroStudy (`Frontend/aerostudy/`).
> **Logic owner:** Claude Code. Every data, state, API, or backend change goes through Claude Code, never through you.
> **Background:** read [../ui_overhaul_handoff.md](../ui_overhaul_handoff.md) §3 (file map), §4 (backlog), §5 (contracts). This file overrides it where they differ.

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
2. Browser agent check of each changed view at **375px, 768px, 1440px**.
3. Re-check with **Reduced motion** and **Large text** toggled on (Settings → Comfort & Accessibility).
4. **0 console errors** on the changed views.
5. Report: files changed, screenshots at the 3 widths, any new `TODO(logic)` rows added.

The full end-to-end flows (upload, chat, Feynman, etc.) need the live backend and are verified by Claude Code, not you. For UI-only checks, `npm run dev` is enough; views that need backend data may show empty states.

## 7. Backlog (work in this order)

From [../ui_overhaul_handoff.md](../ui_overhaul_handoff.md) §4. When you finish an item, set its **Status** to `Done (<commit sha>)` in the same commit. Take the first `Open` row.

| # | Item | Files | Spec | Status |
|---|---|---|---|---|
| 1 | **Aqua Buddy overlap** | `CompanionOverlay.tsx` | bottom-right button covers controls on small viewports/modals. Dock on mobile, collapsible, or more safe-area spacing. | Done (`fdf2608`) |
| 2 | **Course sub-tab bar** | `CourseWorkspaceView.tsx` | wraps to 2 rows at 768–1024px and crowds the sticky nav. Compact sticky icon+label bar. | Done (`4635654`) |
| 3 | **Weekly plan desktop grid** | `WeeklyPlanView.tsx` | use a 7-column calendar grid at ≥1280px instead of stacked daily tabs. | Done (`d558b01`) |
| 4 | **Chat rhythm & KaTeX** | `StudyChatPanel.tsx` + CSS | style lists and fenced code blocks (monospace card + copy button); clean spacing and horizontal scroll for display math on narrow screens. Copy-button click logic is UI-only and allowed (`navigator.clipboard`). | Done (`a29558f`) |
| 5 | **Sign-up copy** | `SignInView.tsx` | `Your name` → `Display name`; inline password hint text. Strength scoring that needs new rules = `TODO(logic)`. | Done (`3ec2673`) |
| 6 | **Roadmap cards** | `NotebookBoardPanel.tsx` | make the quality card (`Score 100/100 (Grade A)`) and `Document-Grounded` vs `Self-Study Plan` pill visually distinct. Drag-and-drop reorder = `TODO(logic)`; keep the working ↑/↓ buttons. | Done (`9390807`) |
| 7 | **Feynman recall** | `QuizPanel.tsx` | distraction-free "blank sheet" look, word-count indicator, clear split between `Remembered Well` and `Gaps to Review`. "Retry after peeking" button = `TODO(logic)`. | Done (`030ad18`) |
| 8 | **Empty states & onboarding** | `TodayView.tsx`, `NotebookBoardPanel.tsx` | show the two paths clearly: "Upload Class Slides/PDF" or "Self-Study Any Skill (No Files Needed)". Wire buttons only to handlers that already exist. | Done (`99a0f23`) |
| 9 | **PDF viewer controls** | `ReadingDrawer.tsx` | zoom `- / 100% / +` and `Go to page [__]` UI. Keep the `<canvas>` ref and pdfjs worker setup untouched; render/scale wiring = `TODO(logic)`. | Done (`2ecb362`) |
| 10 | **Theme polish** | `aero.css`, `themeTokens.ts` | consolidate tokens; remove remaining `webcore` branches. | Done (`af41cce`) |

## 8. Logic requests

Antigravity appends here; Claude Code marks each row done.

| # | View / file:line | What the UI needs | Placeholder used | Status |
|---|---|---|---|---|
| 1 | `components/mascot/CompanionOverlay.tsx:359` | Persisted `companionTucked` boolean + `setCompanionTucked` from `useStudy()` (stored in `study_companion_ui_v3`) so desktop tucked state survives page reload | Local `useState(false)` (session-only) | Done (Claude Code): `companionTucked` / `setCompanionTucked` in `StudyContext`, persisted in `study_companion_ui_v3`; TODO stub removed |
| 2 | `components/views/SignInView.tsx:25` | Password strength evaluator returning `{ score: 0 \| 1 \| 2 \| 3, label: string } \| null` based on backend/shared password rules | `null` placeholder (3-segment neutral bar hidden/muted until wired) | Done (Claude Code): `scorePassword()` in `SignInView.tsx`; only rule enforced server-side is ≥ 8 chars, the 0–3 score is guidance |
| 3 | `components/views/NotebookBoardPanel.tsx:1383` | Drag-and-drop reorder handler for `draftLessons` in Roadmap Builder preview (pointer/HTML5 DnD + accessible keyboard announcement) | Visual grip icon (`cursor-not-allowed`) + working `↑` / `↓` buttons | Done (Claude Code): HTML5 drag on the grip reorders `draftLessons`; keyboard users keep ↑/↓ |
| 4 | `components/views/QuizPanel.tsx:659` | "Retry after peeking" handler in Feynman Recall results (open ReadingDrawer for topic/gaps, clear `feynmanDraft` + `feynmanResult`, track retry) | Disabled secondary button (`cursor-not-allowed`) | Done (Claude Code): clears draft + result (keeps topic) and opens the Readings drawer |
| 5 | `components/views/ReadingDrawer.tsx:36` | `pdfZoom` state + zoom `-`/`+` handlers wired into `PdfPageViewer` pdfjs viewport scale render effect, plus validated `Go to page` submit handler | Placeholder `pdfZoom = 100`, local `pageJumpDraft`, disabled zoom & Go buttons | Done (Claude Code): zoom 50–200% in 25% steps (click % to reset), `Go to page` validated 1..numPages; zoomed canvas scrolls horizontally |
