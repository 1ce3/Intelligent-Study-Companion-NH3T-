# UX test report — Agent B (diligent university student, laptop 1440x900)

Progress: DONE = login, create notebook, upload PDF, reading drawer/PDF viewer, Study Chat (grounded + off-scope + reload), Notes/Bookmarks. TODO = Flashcards, Quiz, Concept map, Notebook board, Weekly Plan, Today checklist, Courses overview.

## 1. Persona and flows
Persona B: 20-year-old organised university student on a 1440x900 laptop, preparing for a midterm; uses every feature.
Account: aerostudy.uxagent.b. Notebook created: "Computational Thinking CSC10014", file: sample-lecture.pdf (3 pages).

Flows covered: (updated as I go — see Progress line)

Could NOT reach: (filled at end)

## 2. Findings

| ID | Severity | Type | Screen | What happened | Steps to reproduce | Expected | Evidence |
|---|---|---|---|---|---|---|---|
| B-01 | Major | Functional bug | Study Chat | After a full page reload, earlier AI answers lose their citation chip ("sample-lecture · p. 2"), grounding badge ("Partially grounded"), Key ideas chips, term highlights and model tag. The answer is shown as plain text with no source link. | Ask a question about the PDF in Study Chat; see citation chip; reload the page. | Citations and grounding status persist with the saved message (the core trust signal for exam prep). | shots-b/06b-chat-answer1.png vs shots-b/07a-chat-after-reload.png / 07b-citation-click.png (Playwright could not find the chip after reload: "waiting for getByText(/sample-lecture · p\. 2/)" timeout) |
| B-02 | Major | Confusing UX | Class Readings drawer (Manage files) | Clicking the file name "sample-lecture.pdf" (the natural way to open it) silently toggles the file from "Using" to "Paused", i.e. removes it from Study Chat grounding. No confirmation, no toast. | Board > Manage files > click on the file name. | Clicking the name opens the file; pausing a source is an explicit, labelled control. | shots-b/04a-manage-files.png (Using) -> shots-b/04b-reading-drawer.png (Paused) |
| B-03 | Minor | Functional bug (uncertain) | Class Readings drawer | The "Paused" state from B-02 was not there after reload (file showed "Using" again). Either the toggle is never saved or it is reverted; the user cannot trust what the badge says. | Pause a file as in B-02, reload, open Manage files. | Paused/Using state persists, or is clearly session-only. | b-05.mjs output: "status after reload: Using" |
| B-04 | Minor | Broken UI | Study Chat answer + Bookmarks note | Markdown is shown raw: "(*sample-lecture.pdf*, p. 2)" in chat; in the saved note "**abstraction**", "**subway map**" with literal asterisks. | Ask a grounded question; Save note; open Bookmarks. | Italic/bold rendered, or stripped. | shots-b/06b-chat-answer1.png, shots-b/09a-bookmarks.png |
| B-05 | Minor | Functional bug | Study Chat | A question sent while the previous answer was still "Checking your class notes…" ended up with no AI reply at all after leaving the page; the user message stays orphaned in history. | Ask a question, navigate/reload within ~10 s while it shows "Checking your class notes…". | Answer completes server-side, or the UI marks it as failed with a Retry. | shots-b/07c-chat-offscope.png, shots-b/08a-offscope-answer.png (two user bubbles in a row, no reply to the first) |
| B-06 | Minor | Confusing UX | Bookmarks | Saved note gets a generic title "CTC 101 Study Note" and the preview is cut mid-word ("leaves out exact dist") with no "show more" / open action. | Save note from chat; open Bookmarks. | Title from the question/key concept; full text visible or expandable. | shots-b/09a-bookmarks.png |
| B-07 | Minor | Confusing UX | Notebook board header | I never entered a course code, but the app invented "CTC 101" and uses it in the main prompt ("What do you want to work on in CTC 101?") and in "Files in CTC 101", while everything else uses the full name. | Create notebook with name only. | Use the name I typed, or ask for a code. | shots-b/02b-after-create.png, shots-b/04a-manage-files.png |
| B-08 | Minor | Confusing UX | Notebook board > Course Roadmap | After the PDF upload finished, the roadmap card still offers "Upload Class Slides/PDF" as if nothing was uploaded; no hint that "Build roadmap" will now use sample-lecture.pdf. | Upload a PDF on the board; look at Course Roadmap. | Card acknowledges 1 file and offers "Build roadmap from sample-lecture.pdf". | shots-b/03c-upload-done.png |
| B-09 | Polish | Broken UI | Notebook pages | Toasts appear bottom-right on top of the Aqua Buddy pill and the Notebook instructions textarea; on scroll the course title slides under the sticky top nav (half cut off). | Create notebook / upload a file; scroll chat. | Toasts don't collide with fixed elements; title not clipped. | shots-b/02b-after-create.png, shots-b/03c-upload-done.png, shots-b/06b-chat-answer1.png |
| B-10 | Polish | Confusing UX | Study Chat | Answer with exact page citation for everything it said is labelled "Partially grounded"; the file name "sample-lecture" is highlighted as a "Key idea" term. | Ask "what is abstraction" grounded question. | "Grounded" when fully cited; file names not treated as concepts. | shots-b/06b-chat-answer1.png |

## 3. What felt good
- Grounded answer was correct and quoted the exact definition and the subway-map example with page number (p. 2).
- Off-topic question was answered honestly: "recursion and Big-O notation are NOT covered in sample-lecture.pdf" (no hallucination).
- Upload was fast, with correct page count (3 pages); reading excerpts per page and an in-drawer PDF viewer with page nav/zoom.
- Notebook creation dialog is simple, with quick-pick sample courses and an optional goal that shows up on the board.
