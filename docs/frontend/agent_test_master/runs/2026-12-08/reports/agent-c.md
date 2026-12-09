# Agent C – UX test report (Aura Study)

Progress: DONE = home keyboard pass, skip link, New-notebook dialog (keyboard + Escape), Vietnamese notebook creation, Vietnamese Study Chat, Aqua Buddy sheet (open/Tab/Escape/tuck), Settings tree. TODO = settings persistence + switch states, themes/contrast, password form, zoom 200%, Community/study groups, notes with Vietnamese, focus after route changes.

## 1. Persona and coverage
Persona C: 19-year-old Vietnamese-speaking student, low vision, keyboard-only (Tab / Shift+Tab / Enter / Escape), 1280x800 and 200% zoom.

Flows covered:
- Home (Today) full Tab pass, skip link, nav aria-current
- Create notebook "Giải tích 1 – Đạo hàm" with Vietnamese goal, keyboard only
- Study Chat: "Giải thích định lý Pythagore bằng tiếng Việt" (AI answered in Vietnamese)
- Aqua Buddy companion: open, Tab order, Escape, tuck
- Settings: accessibility tree of every control

Could NOT reach: (filled at end)

## 2. Findings

| ID | Severity | Type | Screen | What happened | Steps to reproduce | Expected | Evidence |
|---|---|---|---|---|---|---|---|
| C-01 | Major | Accessibility | Every page (skip link) | Activating "Skip to main content" navigates to `/#main-content`, which the hash router treats as a route and shows "Page not found". The keyboard user's first action leaves the app. | Load `/`, press Tab once, press Enter | Focus moves to `<main>` on the same page | shots-c/03-skip-link-focused.png, shots-c/03-skip-link-404.png (URL after Enter: `http://localhost:8000/#main-content`) |
| C-02 | Major | Accessibility | New notebook dialog, Aqua Buddy sheet | Escape closes the dialog/sheet, but focus falls to `<body>` instead of going back to the button that opened it. The keyboard user must Tab from the top of the page again. Same after creating a notebook (focus on body on the new board) and after "Tuck" in Aqua Buddy. | Focus "New notebook" > Enter > Escape; or focus "Aqua Buddy" > Enter > Escape | Focus returns to the trigger button | c-03/c-07 logs: `after Esc ... focus: body`; shots-c/03-after-esc.png, shots-c/07-buddy-after-esc.png |
| C-03 | Minor | Functional bug | Notebook board header | Notebook "Giải tích 1 – Đạo hàm" gets the course code "GTOH 101". The "Đ" of "Đạo" is dropped and the code no longer matches the name's initials (expected "GTĐH" or "GTDH"). | Create a notebook named "Giải tích 1 – Đạo hàm" | Diacritic-aware initials (Đ to D) | shots-c/04-after-create.png |
| C-04 | Minor | Broken UI | Study Chat (history after reload) | A saved AI answer shows a literal "> " before "💡 Lưu ý: ..." (Markdown blockquote not rendered) once the chat is reloaded from history. | Ask a question, reload `/#/course/chat` | Blockquote rendered as a quote, no literal ">" | shots-c/06-chat-reload.png |
| C-05 | Minor | Confusing UX | Today (home) | The greeting says "You finished every checklist item for today! Take a breather" while the checklist reads "0 of 0 done / Nothing scheduled for today yet". | Create a first notebook with nothing scheduled, open Today | Neutral copy when there are 0 items | shots-c/07-buddy-tucked.png |
| C-06 | Minor | Confusing UX | Aqua Buddy sheet | A full-width "Sign out" button is the last item in the help/companion sheet. A keyboard user tabbing through help topics lands on Sign out, and Enter logs them out. Sign out does not belong in a help panel. | Open Aqua Buddy, Tab to the end | Sign out only in account/settings | shots-c/07-buddy-tabbed.png |
| C-07 | Minor | Confusing UX | Chat, Today, all UI | For a Vietnamese user the interface stays in English even with "Study language" set, and the suggested prompts mix languages ("Give me a friendly beginner overview of Giải tích 1 – Đạo hàm"). | Open Chat in a Vietnamese-named notebook | Suggestion chips in the study language | shots-c/06-chat-answer-full.png |
| C-08 | Polish | Confusing UX | Settings > AI Token Quota | The quota shows raw integer max "2,147,480,829 remaining / Used 2,818 of 2,147,483,647 tokens". | Open Settings | "Unlimited" label | shots-c/08-settings-full.png |
| C-09 | Minor | Accessibility | Settings > Comfort & accessibility | The "Reduced motion", "Larger text (+15%)" and "Sound chimes" switches expose their state only in the name ("Reduced motion OFF"). The aria snapshot shows no checked state, unlike "Automatic spaced review blocks", which reports [checked]. (uncertain, verifying) | Inspect via ariaSnapshot | `aria-checked` on role=switch | c-08 aria output: `switch "Reduced motion OFF"` with no [checked] |
| C-10 | Minor | Confusing UX | Settings | The task asked for every theme and a password-change form, but Settings has no theme picker and no password section. A user cannot find either. | Open Settings and scroll | Theme and password controls, or a link to them | shots-c/08-settings-full.png |
