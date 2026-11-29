# Quiz QA – Review tab (`POST /api/review/generate` + `/api/review/grade`)

Run: 2026-11-28, isolated server (memory storage, real LLM config), 4 DSA lecture PDFs, 10 notes copied faithfully from the PDFs.
5 quizzes generated (mix without notes, mix/8, mcq/6, truefalse/6, short/5), 31 questions checked.
(Raw data was in the session scratchpad and was lost in a reboot; findings below are from the agent's final report.)

## Summary
- **No LLM involved.** `/api/review/generate` fills fixed English templates in `src/module/review/review_generator.js` from saved notes and finished roadmap lessons. It never reads the uploaded PDFs. Generation took 0.5–1.6 ms. The UI still says "Writing your questions…".
- No wrong answer keys and no false DSA facts: questions reuse the notes word for word.
- MCQ / true-false / connect grading with normal answers: 100% correct (34 right, 34 wrong answers). Wrong short answers always rejected (12/12).

## Defects
| # | Severity | Issue | Where |
|---|---|---|---|
| 1 | critical | Short-answer grading needs a near-verbatim copy: the key is the whole note (citation included) compared case-insensitively. 1 of 9 correct-meaning answers accepted; `n! = n*(n-1)!` vs key `n! = n * (n - 1)!` marked wrong. | `review_generator.js` (short grading) |
| 2 | critical | Server trusts the client: generate returns answer keys to the browser; grade scores whatever items + keys the client sends (a fabricated item scored 100% and updated review stats / mastery). | `routes/api_routes.js:869` |
| 3 | major | With no notes the generator returns a placeholder "Core Concept" quiz (options like "Unrelated concept definition #1") instead of an empty set, so the UI's "Not enough to quiz you on yet" never appears and the fake score is recorded. | `review_generator.js:49-51`, `notebook.js:657` |
| 4 | major | Type coercion: `null` / `""` count as option 0 (MCQ, connect) or `false` (true/false); the string `"false"` grades as true (API only – the UI blocks empty answers). | `review_generator.js:267, 270, 275` |
| 5 | major | True/false answers always alternate T, F, T, F; every false statement reuses the first note's text. | `review_generator.js` |
| 6 | minor | Every MCQ's distractors come from the same first 3 notes; options are cut mid-word at 100/120/140 chars; the correct option starts with the concept name (gives it away). | `review_generator.js` |
| 7 | minor | The mix quiz contains the same matching question twice; connect items have no explanation; the 4 oldest notes were never used. | `review_generator.js` |

## Source material errors (would be copied by any generator)
Recursion PDF p12 `fibo(n-1)+fibo(n-1)`; p24 "Binary recursion: 1 recursive call"; p14 non-linear recursion given as O(n!) (it is O(2^n)).

## Not tested
Vietnamese-language notes, `form: connect` / `form: flashcards` alone, the browser UI of the Review tab.
