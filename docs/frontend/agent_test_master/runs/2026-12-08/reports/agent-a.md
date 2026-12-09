# Agent A — UX test report (Aura Study)

Progress: DONE = guest landing, sign-in validation, sign-up validation, guest chat, logged-in Today home. TODO = create first notebook, Study Chat question, Aqua Buddy helper, top-level nav items.

## 1. Persona and coverage
Persona A: impatient 16-year-old, first time, phone 375x812 (isMobile, touch), skims, gives up fast.

Flows covered:
- Logged-out landing / sign-in form (empty, malformed email, wrong password)
- Sign-up form (empty, invalid email, short password) — no valid signup submitted
- Guest "General AI chat" with "explain photosynthesis simply"
- Logged-in Today home (full page)

Not reached: (filled in at end)

## 2. Findings

| ID | Severity | Type | Screen | What happened | Steps to reproduce | Expected | Evidence |
|---|---|---|---|---|---|---|---|
| A-01 | Minor | Confusing UX | Logged-out landing | First screen only says "Welcome to your study space / Ready to glide through your courses together?" — nothing says what the app does (AI chat, notebooks, quizzes). The value prop only appears after tapping the guest button. | Open / logged out at 375px | One line explaining what Aura Study is before asking for email/password | shots-a/01-guest-landing-full.png |
| A-02 | Minor | Confusing UX | Sign-up form (mobile) | The main "Create account & start Quick Guide" button sits at y~1042, well below the 812px fold, after two large guide-choice cards. A skimmer filling 3 fields sees no submit button. | Landing > New account tab | Primary CTA reachable near the fields, or guide choice after signup | shots-a/03-signup-form.png |
| A-03 | Minor | Functional bug (uncertain) | Sign-up form | Email "kid@x" passes client-side validation (only the native type=email check); password length is the only thing that blocked submit. Server-side handling not tested (would create an account). | New account > name "A", email "kid@x", password "123" > submit | Email with a real domain rejected inline | shots-a/03-signup-invalid.png; script output "you@school.edu: valid=true" for kid@x |
| A-04 | Polish | Broken UI | Sign-up form | After submitting, a "Skip to main content" chip appears over the top-left of the card, overlapping the "Meet Aqua Buddy" badge. | New account > submit invalid form | Skip link only visible on keyboard focus, not overlapping content | shots-a/03-signup-invalid.png |
| A-05 | Minor | Broken UI | Guest chat | Answer shows raw LaTeX: "Water ($H_2O$)" instead of H2O. | Landing > Try General AI chat as guest > ask "explain photosynthesis simply" | Math rendered or plain "H2O" | shots-a/04-guest-chat-answer-full.png |
| A-06 | Minor | Confusing UX | Guest chat | Reply is inside a small nested scroll box (~320px tall) inside the page; on a phone you scroll a box inside a card. Send button looks disabled (pale) even when it is the only action. | Same as A-05 | Chat fills the viewport; answer readable with page scroll | shots-a/04-guest-chat-answer-full.png |
| A-07 | Minor | Accessibility | Guest chat; Today home | Small tap targets: "Back to Sign in" 113x20px; "View all (0)" 75x20px. | Guest chat screen; Today home "Your course notebooks" header | >= 44px tall (or 24px min) | script element dump: `BUTTON "Back to Sign in" 113x20`, `BUTTON "View all (0)" 75x20` |
| A-08 | Minor | Broken UI | Today home | Heading icons for "Coming up soon", "Community sharing" (and checklist) are nearly invisible — ghost outlines leaving an empty indent before the heading. SVGs use gradient fills (ids aero-plan-grad, aero-group-grad) that do not seem to render. | Log in > scroll Today home | Visible coloured icon like "Flashcards ready to flip" | shots-a/06-comingup-blank-icon.png |
| A-09 | Polish | Confusing UX | Today home | Jargon a teenager won't get: "0-token roadmaps", "No SM-2 flashcards due". | Log in > Today home | Plain language ("free", "No flashcards due") | shots-a/05-home-full.png |
