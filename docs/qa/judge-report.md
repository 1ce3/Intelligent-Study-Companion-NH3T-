# Study Companion – UI/UX judge report (round 10)

- **Date:** 2026-11-29 · **Build:** branch `Frontend` @ 9e12954, judge server `127.0.0.1:8127` (real DB, real LLM)
- **Method:** headless Firefox (puppeteer-core), one fresh account used as a Vietnamese DSA student. 1440×900 for all features, key screens again at 400×860; light and dark; keyboard-only pass; `prefers-reduced-motion` pass; guest flow.
- **Screenshots:** `/tmp/claude-1000/-home-anoii-Documents-Socket-programming-Intelligent-Study-Companion-NH3T-/5f55d57a-cab3-4e36-a5d6-1f0c617de2bb/scratchpad/qa10/shots/` (written below as `shots/<file>`). The scratch dir does not survive a reboot.
- **LLM spend:** 11 chat sends (5 of them failed at the provider), 3 quiz attempts (2 chat quizzes failed, 1 Review practice quiz), 1 "Find new material" refresh. Roadmap: **3 build attempts, over the cap of 1** – #1 was cut off when my script closed the browser after 3 s (no roadmap saved; I don't know if it reached the LLM), #2 was refused in 2.6 s, #3 (pasted lesson list) built the roadmap in 6.1 s.
- Anything I did not see directly is marked **[uncertain]**.

---

## 1. Verdict per area

| Area | Score | One line |
|---|---|---|
| Welcome / sign-up | 4/5 | Clean, inline validation, fast sign-up (1.4 s). Doesn't explain the product, and there's no logo. |
| Home | 3/5 | Widgets work, keyboard reorder works, layout persists. Cards are a fixed ~300 px tall with one line of content, there are holes in the grid, and "Due reviews" is broken (see #5). |
| Notebooks grid | 3/5 | Fast and clear. The create tile has no labels and gives no feedback when empty; search needs the diacritics. |
| Notebook Overview | 3/5 | Good Claude-Project layout. Roadmap from the syllabus is refused, weak-topic chips are garbage after a quiz, and on mobile the title wraps one word per line. |
| Sources / upload | 2/5 | Single file, 3–20 s with only a toast, the wrong-notebook check never fired, and you can't move a file afterwards. |
| Roadmap | 3/5 | Ticking, the progress bar, evidence links and "start lesson" all work well once a roadmap exists. Building one from a real syllabus fails. |
| Chat | 2/5 | When it works it's rich (checklist, concept chips, charts, KaTeX). But 5 of 11 sends failed with raw provider errors that expose the org ID. |
| Citations / PDF viewer | 2/5 | The viewer is solid and opens the right page. No exact-match yellow highlight showed up anywhere in this session. |
| Notes | 3/5 | Save to notes and save-selection work. Titles are cut mid-word, and you can't edit, search or jump back to the chat. |
| Map | 3/5 | Pan, zoom, drag, search, detail card, All notebooks and the list fallback all work. Mastery colours are wrong, and notes plus junk become knowledge nodes. |
| Review | 1/5 | The practice quiz is nonsense (made from note titles, the assistant's refusal text and raw `**`). Chat flashcards never reach the notebook's Review tab. |
| Recommended material | 1/5 | Returned nothing for DSA on load or after refresh. |
| Plan | 3/5 | The draft → review → approve flow is good and every item has a "Why". On a Sunday the draft lands in next week's grid and disappears after reload. Google Sync shows a developer error. |
| Community | 4/5 | Sharing, groups, invite codes, layout confirmation and Use all work. Small copy and feedback gaps. |
| Settings | 4/5 | Clear "Planner →" explanations, autosave stamp, good free-time editor. Times are 12 h here but 24 h elsewhere. |
| Dark mode | 4/5 | Consistent; no contrast failures in my sample on the dark Community page. Charts and PDFs read fine. |
| Mobile (400 px) | 2/5 | No horizontal overflow, but the notebook header breaks, pages open scrolled down, and the plan grid is too narrow. |
| Accessibility / keyboard | 3/5 | Labels and aria are mostly good, Esc closes menus, reduced motion is respected. No skip link, the selection toolbar is mouse-only, and Esc doesn't close the PDF viewer. |
| Motion | 4/5 | Pleasant and short. Confetti on every roadmap tick is a bit much; correctly turned off under reduced motion. |
| Perceived performance | 2/5 | Navigation is under 1 s. Chat takes 11–23 s to the first token, uploads 3–20 s, opening a 3-page PDF from evidence takes 4.3 s. |

---

## 2. Ranked tweak list (most impactful first)

| # | Sev | Screen | Issue (observed) | Suggested fix | Screenshot |
|---|---|---|---|---|---|
| 1 | blocker | Chat | The raw provider error is shown to the student, cut off mid-word: `AI provider error 429: Rate limit reached for model openai/gpt-oss-20b in organization org_01m6k1… (TPM): Limit 8000 … Please tr`. Also `413 Request too large` and `400 Function call is missing a thought_signature…`. This leaks the org ID and model names. | Map provider errors to 2–3 friendly messages ("The assistant is busy – trying again…", "That question was too long for this model"). Log the details server-side only. | shots/1440-43-chat-hanoi.png, shots/1440-24-chat-tutor-lesson.png |
| 2 | blocker | Chat / model picker | 5 of 11 sends failed. (a) Gemini path (Auto, "Fast answers"): 2× `thought_signature` 400 after 22–32 s. (b) "Quizzes & flashcards", "Math & deep reasoning" and some Auto turns all route to `openai/gpt-oss-20b`, whose 8 000 TPM limit is smaller than one request (3.6–9.5 k tokens): 1× 413 and 3× 429. Picking a model in the UI doesn't help. | Backend: pass the thought signature back on tool calls; on 413/429 fall back to the role's fallback model automatically; trim context below the limit. UI: one silent auto-retry with the fallback, then a friendly error. | shots/1440-41-chat-after-retry.png, shots/1440-101-chat-reasoning-cites.png |
| 3 | blocker | Review › Practice quiz (+ Overview, Map) | The quiz is built in 0.8 s from note titles: "Which statement best describes "Chính xác hoàn toàn! Bạn đã nắm"?". The options are other notes, the assistant's own refusal ("Tôi không thể tìm thấy…") and raw `**bold**`. English template on Vietnamese text. The 1/6 score then drives "Going step by step" plus "Needs practice" chips that are note titles, and adds 3 junk knowledge nodes to the Map. | Only generate questions from real concepts and lessons (LLM or roadmap evidence). Never use notes whose text is an assistant reply. Strip markdown. Don't update mastery or weak topics from template quizzes. | shots/1440-54-quiz.png, shots/1440-58-material-after.png (Overview chips behind the sheet), shots/1440-87-map-dark.png |
| 4 | blocker | Overview › Roadmap | "Build roadmap" with the real `DS-00-Syllabus.pdf` (page 3 has an 11-week "Course Plan" table) is refused in 2.6 s with a long, self-contradictory message: "…contain a syllabus outline (Course Plan)… Upload a syllabus, table of contents or lesson list". It only worked after I pasted the weeks by hand. | Accept a syllabus table as a lesson list. When refusing, show one short sentence and pre-fill the Lesson list textarea with the weeks the server found so the student only has to press Build. | shots/1440-18-roadmap-built.png, shots/1440-18b-roadmap-built.png |
| 5 | major | Home › Due reviews / Review tab | The 5 flashcards made in chat were stored under course **"judge"** (the bracket part of "[judge] Cấu trúc…"). Home shows "judge · 5 cards due"; its **Review** button does nothing (stays on `#/home`); the notebook's Review tab says "Nothing due". Students often name notebooks "[CS201] …", so this will happen to real users. | Store cards under the notebook ID or the exact name; make the Home Review button navigate to `#/nb/<id>/review`. | shots/1440-109-home-due-widget.png, shots/1440-110-due-click-result.png, shots/1440-51-review-home.png |
| 6 | major | Chat history | A failed send still creates a titled chat with no answer (3 dead chats in the list). On reopen, the failed questions show as orphan user bubbles with no answer and no Try again. When the first lesson message fails, `chat_id` stays null, so the next message starts a different chat and the lesson context is split. | Don't persist a chat or turn until the reply succeeds, or mark it "Not answered – Try again" when reopened. Keep the lesson ID through a retry. | shots/1440-85-chat-dark.png, shots/1440-36-past-chats-menu.png |
| 7 | major | Chat reopen | In a fresh browser, reopening a chat loses citations, widgets, concept chips and the "Saved" state (only localStorage keeps them). A reopened Tutor chat also comes back in Answer mode. | Persist widgets, citations and mode with the message server-side. | shots/1440-37-reopened-chat.png, shots/1440-108-reopened-chat-2.png |
| 8 | major | Citations / viewer | No answer produced an exact-match (yellow ✓) chip this session. The tutor answer had 4 page-only chips. An answer-mode reply showed a "Cited "Recursion.pdf", which does not match…" warning but no chip at all. The roadmap evidence link opens p.3 but highlights nothing (quote "1. Introduction and Review" spans table cells). | Fuzzy-match quotes across line and cell breaks. When a citation can't be checked, still show the page chip rather than only a warning. [uncertain] whether highlighting works on other files – I couldn't get a successful cited answer after #2. | shots/1440-27-chat-answer-citations.png, shots/1440-104-viewer-evidence.png |
| 9 | major | Plan (Sunday) | Today is Sunday 29 Nov. "Plan my week" drafts 29 Nov–5 Dec, but the grid is Mon–Sun, so the view jumps to next week and the day panel says "Monday, November 30". After approving and reloading, the calendar shows the current (empty) week; the 12 new sessions are invisible until you press ›. | Use a rolling 7-day view starting today, or open the week that contains the draft or approved sessions and say "12 sessions added – see next week". | shots/1440-64-plan-draft.png, shots/1440-89-plan-dark.png |
| 10 | major | Overview (mobile) | The notebook title wraps one word per line because "Edit goal" and "Delete notebook" sit beside it at 400 px. | Under ~600 px, put the actions on their own row or in a ⋯ menu. | shots/400-m-light-overview.png |
| 11 | major | Sources | A DSA lecture uploaded into "[judge] Xác suất thống kê" was accepted silently (no "Is this the right notebook?" dialog). There's no way to move a file to another notebook afterwards, so the planner then schedules "Study DS-01-Introduction" under Probability. | Re-check the suggested-course logic; add a "Move to…" action on each source row. | shots/1440-14-src-no-dialog.png, shots/1440-64-plan-draft.png |
| 12 | major | Sources upload | One file at a time; 3.3 s / 11.4 s / 17.7 s / 20.1 s per PDF with only an "Uploading…" toast; no drag-and-drop. | `multiple` on the input, a progress row per file in Sources (spinner, then pages), and drag-and-drop onto the Sources card. | shots/1440-15-overview-with-sources.png |
| 13 | major | Recommended material | Opening the sheet and "Find new material" (16 s) both ended with "Nothing passed the checks yet" for a DSA course with a syllabus and recursion slides. The copy promises "about a minute". | Relax the checks or fall back to well-known sources; show why nothing passed; make the time estimate match. | shots/1440-56-material.png, shots/1440-58-material-after.png |
| 14 | major | Map | Every roadmap node is yellow "Needs practice" although nothing was quizzed (the legend says grey = not checked), including Week 1, which was ticked done. After the quiz, note titles became knowledge nodes, plus a duplicate isolated "Week 1" node. | No mastery → grey; done lessons shouldn't be "Needs practice"; never turn notes into concept nodes; de-duplicate by lesson ID. | shots/1440-47-map-node-detail.png, shots/1440-87-map-dark.png |
| 15 | major | Chat answer quality | A flashcard reply printed internal "Session Checklist … step_1…step_4" tables and "Ghi chú học tập: Phần mềm ghi nhớ…" memory-tool talk. Concept chips were "checklist", "flashcards", "widget", "FC1". Code inside a table shows literal `\n`. | Filter tool and system vocabulary out of replies and concept lists; render code blocks in tables, or forbid tables for code. | shots/1440-30-flashcards-sheet.png |
| 16 | major | Chat perceived speed | 11–23 s to the first token with only "Thinking…" and a tool status. While streaming, `renderMessages` re-renders the whole list and forces scroll to the bottom every frame, so you can't read earlier messages during a reply (seen in code, `js/notebook.js` renderMessages). | Stream into the last bubble only; auto-scroll only if the user is already at the bottom; show a "Searching your files (3 found)…" style progress. | shots/1440-25-chat-tutor-reply.png |
| 17 | major | Quota | The AI usage line went 200 000 → 177 192 after one answer, and down to 136 606 after a few more – roughly 6–23 k tokens per answer, so about 16 answers for the whole allowance. It only appears after the first message and never says when it resets. [uncertain] whether it resets daily. | Say what the limit is per (day / account), warn at 25 %, and reduce per-turn context. | shots/1440-25-chat-tutor-reply.png, shots/1440-30-flashcards-sheet.png |
| 18 | major | Plan › Sync | "Sync to Google Calendar" shows `Error: Google Calendar OAuth is not configured (set GOOGLE_CLIENT_ID).` | Hide or disable the button with "Google sync isn't set up on this server" when unconfigured. | shots/1440-67-google-sync.png |
| 19 | major | Mobile navigation | Plan and Map open already scrolled past their headers; the notebook chat opens scrolled so the empty-state title is cut off. On mobile, "Plan my week" sits below the whole calendar and the day card. | Scroll to top on route change (or focus the page h1); on mobile put the Plan my week card above the calendar. | shots/400-m-light-plan.png, shots/400-m-dark-map.png, shots/400-m-light-chat.png |
| 20 | major | Plan approve | [uncertain] Approve with one item unticked and one title edited didn't finish within 60 s (no toast; one console error). A clean approve took 4.0 s ("Calendar updated: 12 sessions"). | Re-test the partial-selection approve path; show an inline error if it fails. | shots/1440-65-plan-approved.png, shots/1440-65b-plan-after-approve.png |
| 21 | minor | Home | Widgets are a fixed ~300 px tall with one line of content (Today, Deadlines, Due). The default 3 widgets leave the third column empty beside "Continue". On mobile, every widget is a tall mostly-empty card. | Auto-height cards (grid `align-items:start` or masonry); let Continue span the full row by default. | shots/1440-12-home-all-widgets.png, shots/1440-11-home-addwidget-menu.png, shots/400-m-light-home.png |
| 22 | minor | Memory | After 6 successful tutor/answer turns, Memory is still empty in both notebooks, so the feature looks dead. On a brand-new notebook the switch is drawn "off" until data loads; when off, the card says both "Memory is off" and "Nothing yet. As you study, the assistant notes…". | Make sure `record_learning_note` fires; give the switch a loading state; hide the "Nothing yet" line when off. | shots/1440-07-notebook-overview-new.png, shots/1440-112-memory-switch-B.png |
| 23 | minor | PDF viewer | Esc doesn't close the viewer (desktop or the mobile overlay). Opening the 3-page syllabus at p.3 from evidence took 4.3 s. | Esc / back closes the preview; render the target page first. | shots/400-104-viewer-evidence.png |
| 24 | minor | Chat › selection toolbar | Only appears on `mouseup`; keyboard selection never shows Save to note / Explain more. [uncertain] for touch. | Also listen to `selectionchange` (debounced) and `keyup`. | shots/1440-39-selection-toolbar.png |
| 25 | minor | Chat list / titles | Titles are the first ~60 characters cut mid-word ("…với đệ quy thườn", "…backt"). The Past chats menu has no dates, rename or delete. | Cut at a word boundary or let the LLM title the chat; add dates and a ⋯ menu. | shots/1440-36-past-chats-menu.png |
| 26 | minor | Notes | The title is the first 60 characters cut mid-word; for a selection the title just repeats the body. No edit, search, or link back to the source chat. Long notes are not collapsible. | Title = first sentence; collapse after ~6 lines; "Open chat" link; inline edit. | shots/1440-45-notes.png |
| 27 | minor | Notebooks › New | The inline tile form uses placeholder-only fields (no visible label). Pressing Create with an empty name does nothing – no message. | Visible labels and an inline "Give the notebook a name" error. | shots/1440-06-new-notebook-form.png |
| 28 | minor | Notebooks search | "xac suat" finds nothing; only "xác suất" works. | Normalise with NFD and strip diacritics (Vietnamese users type without accents). Same for the Map search. | shots/1440-09-notebooks-search-nodiacritics.png |
| 29 | minor | Roadmap copy | Every lesson reads "Week N · Day 1". The toast says "11 lessons from your files" although 10 came from my pasted list. The Recursion lesson isn't linked to DS-02-Recursion.pdf. | Drop "Day 1" when each week has one lesson; "11 lessons (1 from your files, 10 from your list)"; match lessons to uploaded lecture files. | shots/1440-19-roadmap-ticked.png |
| 30 | minor | Community › Share rules | The Share button is enabled when there are no global instructions; it fails after submit ("Write some instructions first"). The notebook's own instructions aren't offered. | Disable Share with an inline hint, or offer the notebook's instructions. | shots/1440-71-share-agent_rules.png |
| 31 | minor | Community › Use notes | "3 notes will be copied" → Copy notes; no toast appeared within 2.5 s, although all 3 were copied (verified via API). | Close the sheet with a toast and an "Open notebook" link. | shots/1440-99-use-notes-sheet.png |
| 32 | minor | Plan grid | Draft and event labels are clipped to 2 unreadable lines at 1440 and would be worse on mobile (7 columns of ~40 px). | Show the time and a short title in a tooltip or popover; on mobile use a day list instead of 7 columns. | shots/1440-64-plan-draft.png, shots/400-m-light-plan.png |
| 33 | minor | Planner logic | The test is at 07:30 on 5 Dec, but the draft also puts "Week 3", "Weekly review quiz" and "Week 4" on the exam day, after the exam. | Block new lessons on test day; put the weekly review before the test. | shots/1440-64-plan-draft.png |
| 34 | minor | Settings › Study | Time inputs show 12 h AM/PM while the calendar and planner use 24 h. "Add time" defaults to 22:00–23:45. | Use 24 h everywhere ([uncertain] whether browser locale controls this); default new ranges to a sensible daytime slot. | shots/1440-79-settings-study-dark.png |
| 35 | minor | Map | Labels of nodes that aren't selected are faded to very low contrast in light theme; labels are cut at about 25 characters. | Keep at least 4.5:1 for labels, fade only the dots, and show the full title on hover or focus. | shots/1440-47-map-node-detail.png |
| 36 | minor | Keyboard | No "Skip to content" link; ~30 Tab stops on Overview before reaching Sources. Chat composer textarea has no own focus ring (it relies on the container border [uncertain]). | Add a skip link; make Studio and Chats one roving-tabindex group. | shots/1440-93-kbd-overview.png |
| 37 | polish | Charts | Y-axis mixes "18.8k" and "6250"; tiny bars (n=5, 10) are invisible and have no value labels; the text says "Biểu đồ trên" (chart above) but the chart is below. | Consistent compact format, value labels on hover or top, optional log scale. | shots/1440-29-chat-visual.png |
| 38 | polish | Sidebar / avatar | Brand reads "Study Compa…" at 1440 px. The avatar initial is "[" for names starting with a bracket. Due-reviews tag shows "judge". | Shorter brand or a smaller font; use the first letter or digit for the initial. | shots/1440-04-home-empty.png |
| 39 | polish | Motion | Confetti burst across the page on every roadmap tick. Delightful once, noisy when catching up 5 lessons. Off under reduced motion (good). | Confetti only for the last lesson of a week or the first tick of a day; a small check animation otherwise. | shots/1440-19-roadmap-ticked.png |

---

## 3. Things that work well (keep)

- **Reduced motion is honoured**: animations drop to 0.01 ms and there's no confetti. **Guest mode** works: guests land in General chat and see a clear lock dialog ("Create a free account to use Plan") for everything else.
- **Home widgets**: every widget can be added and removed (with toast), reordered with the keyboard (focus stays on the moved grip, labels like "Move Today (arrow keys)"), and the layout persists across reloads. "Reset to default" is in the menu.
- **Roadmap interactions**: tick → toast "Nice – … done", progress bar and count update instantly; clicking a lesson opens a new Tutor chat with "Let's start the lesson: …" pre-filled; evidence links open the PDF at the right page.
- **Tutor answer** (when it works): Vietnamese explanation, session checklist widget, concept chips with a popover, KaTeX math, "Checked against your files" trust label, and the bar chart rendered in app colours.
- **Plan**: past-date guard ("That date has passed – Add anyway?"), Deadlines list with "in 3d", a "Why:" on every draft item, editable draft rows, approval in 4 s, and free-time shading on the calendar.
- **Settings**: "Planner → …" lines explain what each preference changes; autosave stamp; invalid range rejected with "The end time must be after the start time"; "Copy to Tue–Fri" works; data export works.
- **Community**: private group with copyable invite code, a friendly bad-code error ("Study group not found"), shares listed on the group card, and "Use layout" confirms first, listing the widgets it will add.
- **Dark mode** is complete and consistent; I checked one page programmatically (dark Community) and found no contrast failures. PDF pages and charts stay readable.
- **Map**: pan, wheel zoom, node drag, "Fit", search highlight, detail card with "Quiz me on this", "All notebooks", and an "All nodes as a list" alternative.
- **Copy** is mostly friendly and short ("Nothing due. Cards come back here when it's time…", "Your calendar, plans and chats are never shared.").
- **Safety dialogs** use the in-app confirm (delete source, remove share, use layout); no native `confirm()` was seen.

---

## 4. Records created in the real database (for cleanup – nothing was deleted)

**Earlier run (before the reboot):** as far as I know, none. In my own context that run only listed files and checked the server; no account or data was created. If the owner sees other "[judge]" rows from 2026-11-28, they are not ones I can account for.

**This run** – account `[judge] tester`, email `judge.1795921508511@outlook.com`, user id `412a9423-2dde-4322-98ec-1dfa91e1ec28`. Deleting this user should cascade to most rows below; listed individually in case it doesn't.

| Type | Title | ID |
|---|---|---|
| user account | [judge] tester | `412a9423-2dde-4322-98ec-1dfa91e1ec28` |
| notebook (course) | [judge] Cấu trúc dữ liệu & Giải thuật | `8c208f8a-00f7-4b64-97a6-d574b0651142` |
| notebook (course) | [judge] Xác suất thống kê | `807fd1f5-53a0-4e0c-9861-d493821bdc06` |
| source file | DS-00-Syllabus.pdf (DSA notebook) | `f54eba5b-a671-42df-8b38-6ab59c17bd8c` |
| source file | DS-02-Recursion.pdf (DSA notebook) | `d4438967-6303-46c5-b86e-2d6a156948b1` |
| source file | DS-02-Advanced Recursion.pdf (DSA notebook) | `a0d9ca55-fcf2-4003-8b8b-445bd63d68c0` |
| source file | DS-01-Introduction.pdf (in Xác suất thống kê) | `632d26ee-d73c-441e-b71b-636ccf6639c3` |
| roadmap (11 lessons, plus its knowledge-graph nodes) | DSA notebook roadmap | `1bfba6af-74b6-492e-9eed-19d1f1ba20a8` |
| chat | Let's start the lesson: Recursion (divide and conquer, backt… (first turn failed) | `c0256530-56f2-48aa-8b2c-59eb2289c124` |
| chat | Mình nghĩ đệ quy là hàm tự gọi lại chính nó… | `50bad26c-7267-420b-b40c-35e8c732238c` |
| chat | Đệ quy đuôi (tail recursion) là gì? … | `3b1ae3b7-1dbd-49c7-a29a-e7b303563996` |
| chat | Theo slide, bài toán Tháp Hà Nội… (failed, no answer) | `efd323f9-5fd3-4578-89d5-96d8823df0c9` |
| chat | Theo slide DS-02-Recursion, đệ quy gồm những thành phần nào? (failed) | `daa0ffc4-5e8a-4c65-b2cb-cc8737d54481` |
| chat | Trong slide DS-02-Recursion, định nghĩa đệ quy là gì? (failed) | `ae575f97-b384-4165-9b5e-ff0d340aaffc` |
| note (DSA) | Chính xác hoàn toàn! Bạn đã nắm | `3e8b9817-2142-4773-9fe3-9b4831149945` |
| note (DSA) | Mình nghĩ đệ quy là hàm tự gọi lại chính nó… | `e015f18a-5578-4251-a045-c37ef042b3ae` |
| note (DSA) | Đệ quy đuôi (tail recursion) là gì? … | `0269bb0b-fbf2-419f-ac9b-019c603d2aea` |
| note (Xác suất, copied via Community › Use) | Đệ quy đuôi (tail recursion) là gì? … | `887ac299-d3b9-435c-9657-bf026ba9134f` |
| note (Xác suất, copied via Use) | Mình nghĩ đệ quy là hàm tự gọi lại chính nó… | `8f44510d-3c8c-4f1b-8aac-ec00fdedd15c` |
| note (Xác suất, copied via Use) | Chính xác hoàn toàn! Bạn đã nắm | `291c8e5d-093a-4e0d-b95b-5d1c5954c374` |
| flashcard (course "judge") | Viết hàm C++ đệ quy đuôi tính tổng… | `b17461c8-6a4f-4ab4-bbe2-e43a8403ba0a` |
| flashcard (course "judge") | So sánh đệ quy thông thường và đệ quy đuôi… | `da755de9-48d2-469b-9f48-a41c605092ee` |
| flashcard (course "judge") | Quay lui (backtracking) là gì… | `93a59ed0-fc1f-4188-a72d-198eb701f45d` |
| flashcard (course "judge") | Đệ quy là gì? Định nghĩa ngắn gọn. | `2211dfd3-9a7a-44cb-86b8-fe5ff6244431` |
| flashcard (course "judge") | Điều kiện dừng (base case)… | `155c5c5d-7add-4e4e-962f-9fcb1c6618af` |
| calendar event (deadline) | [judge] Nộp bài tập đệ quy (2 Dec 23:00) | `5fd0ac09-19a6-435f-ab96-0f1ee5c350a0` |
| calendar event (test) | [judge] Kiểm tra giữa kỳ DSA (5 Dec 07:30) | `87ed584e-fdbf-4768-8b16-1c8eaed111da` |
| calendar event (study, plan) | Prep: [judge] Nộp bài tập đệ quy (1 of 2) | `106c7d8c-3a85-4cba-b9f8-9681056cc893` |
| calendar event (study, plan) | Study DS-01-Introduction | `79e8a069-f507-4177-a7ac-e6dddaeda5ba` |
| calendar event (study, plan) | Prep: [judge] Nộp bài tập đệ quy (2 of 2) | `f361ade0-c306-48b2-b5fe-4d77c0484836` |
| calendar event (study, plan) | Review: Study DS-01-Introduction (1 Dec) | `5c488c30-7abf-4455-ab97-264d0d274325` |
| calendar event (study, plan) | Prep: [judge] Kiểm tra giữa kỳ DSA (1 of 2) | `6539ccd9-7f39-4f5c-9c30-d2aaf137c982` |
| calendar event (study, plan) | Week 2: Recursion (divide and conquer, backtracking) | `b3463358-e593-48a2-8315-d01d932ab9ec` |
| calendar event (study, plan) | Review: Study DS-01-Introduction (3 Dec) | `764dba83-e264-4afd-b934-89092149735e` |
| calendar event (study, plan) | Prep: [judge] Kiểm tra giữa kỳ DSA (2 of 2) | `74a711bb-8adc-4be0-9f9b-c388d70fde90` |
| calendar event (study, plan) | Review: Week 2: Recursion … | `3b9442dc-b544-4f9c-b813-3e4f1f1e1117` |
| calendar event (study, plan) | Week 3: Linked List, Stack, Queue | `30e2c58c-b42a-4efa-905b-ad7786ee4e10` |
| calendar event (study, plan) | Weekly review quiz | `a46ed567-8fd5-47d7-b6b3-7f467148d863` |
| calendar event (study, plan) | Week 4: Sorting (…) | `66db5363-f75d-4bb4-8d47-a3fbc47852fc` |
| study group (private, invite 556EA347) | [judge] Nhóm ôn DSA | `556ea347-42fe-44c9-9859-0fcdb4f8cb49` |
| community share (notes, group only) | [judge] Ghi chú đệ quy | `1f4d0d39-58de-432a-908f-a5b78bfa6b2e` |
| community share (agent_rules, group only) | [judge] Luật trợ lý tiếng Việt | `bc23a49c-6b62-4e7c-8718-e74900027388` |
| community share (dashboard_layouts, group only) | [judge] Bố cục Home | `983f7570-5ff9-4f19-ba97-e9458436f165` |

Also tied to this account, without separate IDs captured:
- preferences: program, year, avatar colour, dark theme, global instructions, free-time ranges, DSA confidence = 2
- the Home layout
- the DSA notebook's goal and instructions
- 1 feedback (👍) row
- 1 quiz-grade result and the mastery / weak-topic data it produced
- recommendation cache rows for the DSA notebook
- token-quota usage

Nothing was shared to "Everyone".

---

## 5. Not tested, and why

- **Admin tab**: `~/.config/study-judge.env` does not exist, so it was skipped as instructed.
- **Mouse drag-reorder on Home**: Firefox doesn't fire native HTML5 drag-and-drop from puppeteer mouse events; only the keyboard reorder (↑/↓) was verified.
- **Exact-match yellow highlight in the PDF viewer**: no chat answer in this session returned an exact citation, and the evidence-link quote didn't match (#8). The viewer itself, page jump and the mobile overlay were tested.
- **"Yes, mark done" goal bar and Quick check widget**: the session checklist never reached 4/4 and no Quick check was emitted within the chat budget.
- **Concept "Save" and "Learn more"**: the popover opened; I didn't press Save or Learn more, to stay within the LLM budget.
- **Unsorted files / "Add here"**: this needs a deleted notebook, and I was not allowed to delete anything.
- **Notebook delete, note delete, source delete, share removal, Log out, Clear device**: only the confirm dialogs were opened (and cancelled) where reachable; the delete actions were deliberately not run.
- **Google Calendar OAuth**: not configured on this server (#18).
- **Plan "Discard" / "Regenerate" and Included-notebooks hiding**: buttons are present, but I didn't verify their effect (my bar selector didn't match).
- **Touch interactions, a real screen reader, and Chrome/Safari rendering**: not available in headless Firefox.
- **Answer quality beyond what I saw**: only 6 successful answers, so the model-quality notes (#15) are a small sample.
