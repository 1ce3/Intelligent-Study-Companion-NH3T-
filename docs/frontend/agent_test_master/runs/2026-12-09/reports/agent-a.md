# Agent A — UX test report (Aura Study)

Progress: ALL FLOWS DONE (guest landing, sign-in/sign-up validation, guest chat, Today, create notebook, Study Chat, Aqua Buddy + tour, nav: Today/Courses/Weekly Plan/Community/Settings) + re-test on 2026-12-09 build.

## 1. Persona and coverage
Persona A: impatient 16-year-old, first time, phone 375x812 (isMobile, touch), skims, gives up fast.

Flows covered:
- Logged-out landing / sign-in form (empty, malformed email, wrong password)
- Sign-up form (empty, invalid email, short password) — no valid signup submitted
- Guest "General AI chat" with "explain photosynthesis simply"
- Logged-in Today home (full page)

- Create first notebook "Biology 10"; Study Chat "explain photosynthesis simply"
- Aqua Buddy panel, feature spotlight, guided tour (Esc / Leave & save)
- Hamburger nav: Today, Courses, Weekly Plan, Community, Settings

Not reached: actual file upload (sample-lecture.pdf), Flashcards/Quiz/Graph/Bookmarks tabs, Community posting, Quick/Detailed Guide end-to-end, server-side signup validation (would create an account).

## 2. Findings

| ID | Severity | Type | Screen | What happened | Steps to reproduce | Expected | Evidence |
|---|---|---|---|---|---|---|---|
| A-01 | Minor | Confusing UX | Logged-out landing | First screen only says "Welcome to your study space / Ready to glide through your courses together?" — nothing says what the app does (AI chat, notebooks, quizzes). The value prop only appears after tapping the guest button. | Open / logged out at 375px | One line explaining what Aura Study is before asking for email/password | shots-a/01-guest-landing-full.png |
| A-02 | Minor | Confusing UX | Sign-up form (mobile) | The main "Create account & start Quick Guide" button sits at y~1042, well below the 812px fold, after two large guide-choice cards. A skimmer filling 3 fields sees no submit button. | Landing > New account tab | Primary CTA reachable near the fields, or guide choice after signup | shots-a/03-signup-form.png |
| A-03 | Minor | Functional bug (uncertain) | Sign-up form | Email "kid@x" passes client-side validation (only the native type=email check); password length is the only thing that blocked submit. Server-side handling not tested (would create an account). | New account > name "A", email "kid@x", password "123" > submit | Email with a real domain rejected inline | shots-a/03-signup-invalid.png; script output "you@school.edu: valid=true" for kid@x |
| A-04 | Polish | Broken UI (uncertain) | Sign-up form | After submitting, a "Skip to main content" chip appears over the top-left of the card, overlapping the "Meet Aqua Buddy" badge. | New account > submit invalid form | Skip link only visible on keyboard focus, not overlapping content | shots-a/03-signup-invalid.png |
| A-05 | Minor | Broken UI | Guest chat | Answer shows raw LaTeX: "Water ($H_2O$)" instead of H2O. | Landing > Try General AI chat as guest > ask "explain photosynthesis simply" | Math rendered or plain "H2O" | shots-a/04-guest-chat-answer-full.png |
| A-06 | Minor | Confusing UX | Guest chat | Reply is inside a small nested scroll box (~320px tall) inside the page; on a phone you scroll a box inside a card. Send button looks disabled (pale) even when it is the only action. | Same as A-05 | Chat fills the viewport; answer readable with page scroll | shots-a/04-guest-chat-answer-full.png |
| A-07 | Minor | Accessibility | Guest chat; Today home | Small tap targets: "Back to Sign in" 113x20px; "View all (0)" 75x20px. | Guest chat screen; Today home "Your course notebooks" header | >= 44px tall (or 24px min) | script element dump: `BUTTON "Back to Sign in" 113x20`, `BUTTON "View all (0)" 75x20` |
| A-08 | Minor | Broken UI | Today home | Heading icons for "Coming up soon", "Community sharing" (and checklist) are nearly invisible — ghost outlines leaving an empty indent before the heading. SVGs use gradient fills (ids aero-plan-grad, aero-group-grad) that do not seem to render. | Log in > scroll Today home | Visible coloured icon like "Flashcards ready to flip" | shots-a/06-comingup-blank-icon.png |
| A-09 | Polish | Confusing UX | Today home | Jargon a teenager won't get: "0-token roadmaps", "No SM-2 flashcards due". | Log in > Today home | Plain language ("free", "No flashcards due") | shots-a/05-home-full.png |
| A-10 | Minor | Confusing UX | Create notebook > Notebook board | I named the notebook "Biology 10"; the app silently gave it a code "BIO 101" and the main prompt says "What do you want to work on in BIO 101?" — a code I never typed. | Today > New notebook > name "Biology 10" > Create | Use the name I typed, or show/edit the code in the dialog | shots-a/08-notebook-opened-full.png |
| A-11 | Polish | Confusing UX | Notebook board | Long page (3026px) with 3 different "start" entry points (Start learning box, Upload file, Upload Class Slides/PDF, Self-Study button) — a first-timer doesn't know which to press. Jargon again: "SM-2 spaced review", "0 tokens". | Open new notebook board on phone | One clear primary next step | shots-a/08-notebook-opened-full.png |
| A-12 | Major | Broken UI | Study Chat (notebook) | Two stacked sticky bars (app header 66px + notebook tab bar 50px at y=88) cover ~140px of an 812px screen, and page content scrolls visibly in the gaps between/around them (e.g. "Readings (0)" and answer text peeking above and between the bars). Reading the answer feels cramped and cluttered. | Open notebook > Chat > ask a question > scroll | One compact sticky bar; content clipped cleanly under it | shots-a/09-studychat-answer.png, shots-a/10-chat-equation.png; DOM: `HEADER.sticky y=0 h=66`, `ASIDE.sticky y=88 h=50` |
| A-13 | Minor | Confusing UX | Notebook tab bar | The notebook tabs (Board / Chat / Flashcards / Quiz / Graph / Bookmarks) scroll sideways; on 375px "Quiz" is cut to "Qu" and Graph (x=386) and Bookmarks (x=473) are off-screen with no scroll hint. I didn't realize Graph/Bookmarks existed. | Open any notebook view on phone | Visible overflow cue (fade/arrow) or wrap/More menu | shots-a/09-studychat.png; element dump `BUTTON "Graph" 386,96`, `BUTTON "Bookmarks 0" 473,96` |
| A-14 | Minor | Broken UI | Study Chat | The chat answer lives in a nested scroll box (client 470px, content 1220px) inside a scrolling page — two scrollbars on a phone; flicking the page vs the box is fiddly. | Ask "explain photosynthesis simply" in Study Chat | Single page scroll for the conversation | DOM: `DIV.aero-glass ... min-h-[340px] max-h-[...] ch=470 sh=1220`; shots-a/09-studychat-answer-full.png |
| A-15 | Polish | Broken UI | Study Chat | Display equation "Sunlight + Water + Carbon Dio…" is clipped; it scrolls sideways (551px in 276px) with no visible scroll cue. | Same question, scroll to "In a simple equation" | Equation wraps or shows a scroll hint | shots-a/10-chat-equation.png; DOM `katex sw=551 cw=276 ovx=auto` |
| A-16 | Minor | Functional bug | Guest chat vs Study Chat | Same question: Study Chat renders H2O/CO2 as math, guest chat shows raw "$H_2O$" (see A-05) — math rendering missing only in the guest chat. | Compare A-05 with Study Chat answer | Same renderer in both | shots-a/04-guest-chat-answer-full.png vs shots-a/10-chat-answer-top.png |
| A-17 | Polish | Confusing UX | Study Chat | Internal model id "default · gemini-flash-lite-latest" shown under the answer; starter chips ("analogy for osmosis", "tomorrow's lab quiz") don't match my topic and appear below the answer, above the input. | Ask any question in Study Chat | Hide model id from students; context-relevant suggestions | shots-a/09-studychat-answer.png |
| A-18 | Major | Functional bug | Aqua Buddy / guided tour | A guided tour auto-starts on Today ("Aqua Buddy · Step 1 of 10 — Create your first notebook") for an account that already has a notebook, appears a few seconds after load, and floats over the open navigation drawer. While any tour step is pending, the Aqua Buddy header button is disabled (aria disabled, opacity 45%) with no explanation — I tapped it and nothing happened. Only Esc > "Leave & save" re-enables it. | Log in (account with 1 notebook) > Today > wait ~5s > open hamburger menu; tap Aqua Buddy avatar | Don't auto-start a "create your first notebook" step when one exists; tour card shouldn't overlay the nav drawer; Buddy button usable (or explains why not) during a tour | shots-a/14-nav-menu.png, shots-a/13-after-escape-rt.png; script: `buddy disabled? true` (before leave), `buddy disabled after leave? false`; earlier run: `locator resolved to <button disabled ... aria-label="Open Aqua Buddy companion help and reminders">` |
| A-19 | Minor | Confusing UX | Aqua Buddy panel | "Sign out" is a big full-width button pinned at the bottom of the Aqua Buddy *help* panel, right under the help topics — easy to hit by accident while looking for help; not where a teen would expect it. Study Tools / Planning groups sit under that footer and need scrolling. | Tap Aqua Buddy avatar (top right) | Sign out in account/settings menu, away from help actions | shots-a/11-buddy-open.png |
| A-20 | Minor | Confusing UX | Aqua Buddy spotlight | Spotlight tooltip for "Add a course notebook" covered the "Continue Biology 10" button (old build). New build moves the card below, but on Esc the "Leave the guide?" card again covers the top of the page. | Aqua Buddy > Getting Started > Add a course notebook > press Esc | Tooltip never covers other primary actions | shots-a/12-buddy-spotlight.png (old), shots-a/13-spotlight-rt.png, shots-a/13-after-escape-rt.png (new) |
| A-21 | Minor | Confusing UX | Courses shelf | My notebook card shows the description "Membranes, transport & energy" — I never typed that (my goal was "Pass the photosynthesis test"). Looks like a sample/AI-invented subtitle. | Nav > Courses | Show my goal or nothing | shots-a/15-nav-1-Courses-full.png |
| A-22 | Polish | Confusing UX | Weekly Plan (mobile) | Header chip says "Drag & drop or click to edit" on a touch phone; Week/Day strip cuts Sat/Sun off the right edge with no hint. | Nav > Weekly Plan at 375px | Touch wording ("tap"), visible scroll cue | shots-a/15-nav-2-WeeklyPlan-full.png |
| A-23 | Polish | Broken UI | Settings > Study Avatar | Header is cramped: title wraps to "Study / Avatar", tiny icon floats above, description squeezed into a ~90px column between avatar tile and colour dots. Colour dots are 30x30px. | Nav > Settings > scroll to Study Avatar | Stack header above controls on mobile; >=44px targets | shots-a/16-settings-avatar.png; script `Set avatar color to emerald 30 30` |
| A-24 | Polish | Accessibility | Settings > Weekly free-time windows | 21 time-window toggle buttons are 31px tall, stacked tight — fiddly on a phone. | Nav > Settings | >=44px tall | script dump `Morning (08:00-11:00) 174 31` x7 |

## Re-test 2026-12-09 (new build)
- A-01: still present (shots-a/17-rt-landing.png).
- A-02: still present — CTA still at y=1042 (shots-a/17-rt-signup.png).
- A-03: still present — "kid@x" still valid client-side.
- A-04: not reproduced in re-test screenshot; likely a full-page screenshot artifact — treat as uncertain/withdrawn.
- A-05: fixed — guest answer now has no raw `$...$` and renders KaTeX (1 .katex element) (shots-a/17-rt-guest-answer.png). (Answer text differs per run, so "likely fixed".)
- A-06: still present — guest reply in nested scroll box (ch=406, sh=874) (shots-a/17-rt-guest-answer.png).
- A-07: still present — Back to Sign in 113x20, View all 75x20.
- A-08: still present (shots-a/18-rt-icons.png).
- A-09: partly changed — "0-token" no longer on Today; "SM-2" still there.
- A-10: still present — "BIO 101" on Courses and Weekly Plan (shots-a/15-nav-1-Courses-full.png).
- A-11: not re-checked in detail (board unchanged at a glance).
- A-12: still present — HEADER sticky h=66 + ASIDE sticky y=88 h=50 (shots-a/17-rt-studychat.png).
- A-13: still present — Graph@x386, Bookmarks@x473 off-screen.
- A-14: still present — nested chat scroll ch=470 sh=1437.
- A-15: still present — equation 551/276.
- A-16: changed — guest chat now renders math too, so the inconsistency is gone (fixed with A-05).
- A-17: still present — model id ("gemini") still shown.
- Coordinator-listed fixed IDs (B-01, B-02, B-03, B-05, B-07, B-10, C-01, C-03, D-05): I don't have their descriptions, so I could not map them to my findings.

## 3. What felt good
- Create-notebook dialog is short, has quick-pick sample courses, and shows a clear inline error on empty name (shots-a/08-create-empty.png).
- Study Chat answer to "explain photosynthesis simply" was really at a teen level, with key-idea chips and Save note / Make simpler actions.
- Guest chat works without an account and states plainly what you get by signing up.
- Wrong-password message is clear and friendly ("Wrong email or password"); password field shows a live "Too short: 5 more characters needed" hint.
- No horizontal page overflow on any screen at 375px; no console errors or failed requests while logged in (only the expected 401 on /api/auth/me while logged out).
