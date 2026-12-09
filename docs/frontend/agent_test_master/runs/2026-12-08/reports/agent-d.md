# Agent D — UX test report (chaotic, impatient power-clicker)

Progress: DONE = home empty state, header "+ New", create notebook (empty / triple-click / emoji+HTML+60-char name), courses shelf, reload on course URL, Back/Forward, nonsense URLs, chat empty send / double-send / HTML+script+LaTeX. TODO = 5,000-char msg, refresh mid-stream, notes HTML/LaTeX, delete + look for it, two tabs same notebook, logout + Back, Community/groups/leaderboard, other empty states (Plan, Flashcards, Quiz, Graph), 768x1024.

## 1. Persona and coverage
- Persona D: impatient power-clicker on 1024x768 (and 768x1024), does everything "wrong".
- Flows covered: see Progress line.
- Not reached: (filled at end)

## 2. Findings

| ID | Severity | Type | Screen | What happened | Steps to reproduce | Expected | Evidence |
|---|---|---|---|---|---|---|---|
| D-01 | Minor | Broken UI | Top nav (all pages) @1024px | Nav bar is wider than the viewport; the avatar/account button ("UA") is cut off at the right edge, only a green sliver visible. | Open any page at 1024x768. | All nav items fully visible (collapse labels or wrap). | shots-d/01-home-1024.png, shots-d/08-courses-list.png |
| D-02 | Minor | Functional bug | Study Chat, user bubble | LaTeX commands lose their backslash in the user's own message: `$\int_0^1 x^2 dx$` renders as italic letters "int" with sub/superscripts instead of an integral sign. (`$$E=mc^2$$` renders fine; the AI reply renders ∫ correctly.) | Chat -> send `$\int_0^1 x^2 dx$`. | Integral sign rendered, same as in AI reply. | shots-d/13-chat-fullpage.png (DOM text "𝑖𝑛𝑡 0 1 𝑥 2 𝑑𝑥") |
| D-03 | Minor | Broken UI | Today, Notebook board, Chat @1024x768 | The floating "Aqua Buddy" pill sits on top of content: covers the end of the first chat starter prompt and the Self-Study roadmap card button. | Open Today / a notebook / Chat at 1024x768. | Pill does not cover actionable content (or content has bottom padding). | shots-d/06-after-triple-create.png, shots-d/10-chat-empty.png |
| D-04 | Polish | Confusing UX | Create notebook dialog | Pasting a long name silently truncates it at 60 chars (mid-word / mid-tag). Counter says 60/60 but no message that text was cut. | + New -> paste an 80+ char name. | Warn that the name was shortened, or allow and ellipsize. | shots-d/05-long-name-filled.png, shots-d/06-after-triple-create.png |
| D-05 | Polish | Confusing UX | Unknown path | `/xyz` and `/?tab=bogus` silently show the Today page with the bogus URL kept in the address bar; only hash routes (`/#/bogus-route`) get the "Page not found" screen. | Visit http://localhost:8000/xyz | Same "Page not found" screen, or redirect to `/`. | console run d-04 output; shots-d/09-url_xyz.png |
| D-06 | Polish | Confusing UX | Header "+ New" | Header "+ New" opens the Create notebook dialog directly — there is no menu, so nothing else (note, quiz, plan item, group) can be created from it, despite the generic label. | Click "+ New" in header. | Either a menu of things to create, or label it "New notebook". | shots-d/02-new-menu.png |

## 3. What felt good
- Notebook names / chat text with `<b>`, `<script>`, `<img onerror>` render as plain text everywhere checked; nothing executed (window flags stayed undefined).
- Triple-clicking "Create notebook" made exactly one POST /api/courses — no duplicate notebook.
- Empty or whitespace-only chat message: Ask button is disabled; empty notebook name shows a clear inline error.
- Hash routes with nonsense (`/#/bogus-route`, `/#/course/999999/board`) show a friendly "Page not found" with a Back to Today button.
