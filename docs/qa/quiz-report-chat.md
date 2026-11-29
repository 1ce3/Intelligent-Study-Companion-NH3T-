# QA report: practice quizzes the tutor creates in chat (run B)

- Server: test server `127.0.0.1:8126` (in-memory storage, real LLM routes: `quiz` = groq `openai/gpt-oss-120b`, fallback `default` = groq `openai/gpt-oss-20b`)
- Material: DS-00-Syllabus.pdf, DS-01-Introduction.pdf, DS-02-Recursion.pdf, DS-02-Advanced Recursion.pdf, all uploaded to notebook "DSA"; the extracted text (`GET /api/sources/:id/content`) is used as ground truth
- Raw data (SSE streams, summaries, ground truth, scripts): `/tmp/claude-1000/-home-anoii-Documents-Socket-programming-Intelligent-Study-Companion-NH3T-/5f55d57a-cab3-4e36-a5d6-1f0c617de2bb/scratchpad/qa9/B/` (the run before the reboot was lost with the scratch dir; it is summarised from notes)

## 1. Summary

| | |
|---|---|
| Chat messages sent | 8 in total: 3 before the reboot and 5 after it. Every turn ended with `status: error` (HTTP 429). |
| Quizzes received | **2 out of 8 requests.** Quiz 1 ("Quiz me on recursion", answer mode) had 5 questions. Quiz 2 (backtracking, tutor mode) had 4. |
| Quiz requests not run | Time complexity of recursive functions, Advanced-Recursion-only (`source_ids`) and a successful Vietnamese quiz. The tool-permission layer blocked any more chat calls after the 5th message of the resumed run. The two Vietnamese attempts both died on 429 before any quiz was made. |
| Questions fact-checked | 9 |
| Wrong answer key (critical) | 0 |
| Multiple correct / no correct option | 0 |
| Ambiguous (minor) | 2 (Q1.1, Q2.3) |
| Topic not in the files (minor) | 1 (Q2.4: complexity of N-Queens is not in any file, though the stated answer is standard) |
| Wrong explanation | 0 |
| Vietnamese quiz content | Not testable: no Vietnamese quiz was produced |
| Hallucination checker (quiz layer) | 0 hits, 0 misses, 0 false alarms. But it labelled **all 9 questions `status: "verified"` with `subject_verified_count: 0`**, i.e. it checked nothing and still reported "verified" (see 4.3). |
| `done.verification` / `done.warning` | Missing in all 8 turns, because every turn ended in an error before the final text, so the reply verifier never ran |
| `hallucination_check` widget | Never emitted |
| Quick checks | None appeared in chat (see 3). I probed the grading endpoint directly and found 3 defects. |
| Slow responses (>30 s) | None. Turns took 4–13 s. All of them ended with an error. |
| Malformed widgets | None. Both `practice_quiz` widgets were well-formed (4 options each, `answer_index` in range). |

**Most important finding: in this setup quizzes are mostly unreachable, and the two that were made would be thrown away by the UI.** Every turn ended with `AI provider error 429: Rate limit reached ... tokens per minute (TPM): Limit 8000`. One tool-loop step costs about 5–7k prompt tokens. So the 120b route fails on its 2nd step, the router falls back once to 20b, and the 20b route fails one step later. A turn that searches twice and sets a checklist dies before it ever calls `generate_practice_quiz`. To get the two quizzes I had to tell the model "one search at most, no checklist". Even then, the turn died on the final text step, after the quiz widget had been streamed. The browser client throws when `error && !reply` (`Frontend/shared/api.js:177`), so a real user would see only the error and lose the quiz (see 4.1).

## 2. Every quiz question, fact-checked

Legend: `*` marks the app's `answer_index`. "OK" means the key, options and explanation are correct against the PDF and standard knowledge.

### Quiz 1: "Recursion Quiz" (answer mode, prompt `Quiz me on recursion ... at most one search, skip checklist`), retrieved DS-00 p3 and DS-02-Recursion p1, 4, 5, 6

| # | Question | Key | Verdict | Evidence |
|---|---|---|---|---|
| 1.1 | Base case for the factorial recursive function? | *n == 0 (others: n == 1, n < 0, no base case) | OK, minor ambiguity | DS-02-Recursion p5: "0! = 1"; p7: `if ( n == 0 ) return 1;`. `n == 1` is also a common, valid factorial base case in textbooks (`if (n <= 1) return 1`), so a student who knows that version may see two answers. The question does not say "in the lecture". |
| 1.2 | Recursive definition of Fibonacci? | *F(n)=F(n-1)+F(n-2), F(0)=0, F(1)=1 | OK | p5: "f(0) = 0, f(1) = 1, f(n) = f(n – 1) + f(n – 2)". The quiz correctly did **not** copy the slide typo on p12 (`fibo(n – 1) + fibo(n – 1)`). |
| 1.3 | The recursive case is used to? | *Reduce the problem to a simpler sub-problem | OK | p5: "Recursive case: reduce problem to simpler cases." |
| 1.4 | Which illustrates indirect recursion? | *A calls B, B calls A | OK | p6: "// Indirect call. func1 … func2(); … func2 … func1();" |
| 1.5 | What must a recursive function include to guarantee termination? | *A base case that stops further recursive calls | OK (nuance) | p5/p23: base case + "reduce problem to simpler cases". Standard knowledge: a base case is necessary, not sufficient. The calls must also progress toward it. No distractor is correct, so the key stands. |

### Quiz 2: "Backtracking" (tutor mode, prompt `Teach me backtracking from my lecture and then give me a 4-question quiz ... one search at most, no checklist`), retrieved DS-02-Advanced Recursion p13 and p16 only

| # | Question | Key | Verdict | Evidence |
|---|---|---|---|---|
| 2.1 | Purpose of the "rollback" step? | *Undo the current choice before exploring other possibilities | OK | Advanced Recursion p13: "Roll back captures at the cell;". DS-02-Recursion p21: "Update S to next step; Try(S); Roll back S;" |
| 2.2 | Which problem is commonly solved with backtracking? | *Eight Queens (others: Dijkstra, QuickSort, merging lists) | OK | Advanced Recursion p11–13: "Eight Queens … Backtracking: TryQueen(...)" |
| 2.3 | In the Eight Queens pseudo-code, what condition triggers a backtrack? | *"When a queen placement leads to a captured cell" | OK key, minor ambiguity / wording | p13: `if ( cell (i, j) is captured ) return;`. The cell is *already* captured; placing a queen does not capture it, so the option's wording is loose. The distractor "when the for-loop reaches k = 7" is arguably also a backtrack: after the loop ends the function rolls back and returns. Note that the slide's own loop `for (k = 0; k < 7; k++)` is off by one (an 8×8 board needs `k < 8`). The quiz did not catch or explain this slide bug. |
| 2.4 | Typical time-complexity class of backtracking for N-Queens? | *O(N!) (others: O(N log N), O(N²), O(2^N)) | OK by standard knowledge, but not in the files (minor) | Standard knowledge: row-by-row placement with column pruning gives at most N·(N-1)·… = O(N!) placements, which is the commonly cited bound. No file states a complexity for backtracking or N-Queens. The prompt asked "from my lecture" and the quiz did not mark this question as outside the material. |

### Defective items (only minor ones were found)

| Quiz # | Question | What the app says | What is correct | Evidence | Severity |
|---|---|---|---|---|---|
| 1 | Q1.1 factorial base case | `n == 0` is the only right answer | `n == 0` per the lecture, but `n == 1` is also a valid base case for n ≥ 1, so the question needs "in the lecture's `factorial`" | DS-02-Recursion p7 `if ( n == 0 ) return 1;` + standard knowledge (`if (n<=1) return 1` is equally correct) | minor |
| 2 | Q2.3 Eight Queens backtrack trigger | "a queen placement leads to a captured cell" | "the cell (i, j) is already captured" (early `return`). Exhausting the loop also backtracks. | Advanced Recursion p13 pseudo-code | minor |
| 2 | Q2.4 N-Queens complexity | O(N!) | O(N!) is fine, but the topic is not in the files, and the student asked for "my lecture" | No complexity for backtracking anywhere in the 4 PDFs (searched the extracted text) | minor |

Checker behaviour on these: none of them is the kind of thing the quiz checker can see. It only checks numeric `expected_value` / `verification_expression`, and the model sent neither field in either quiz. So these do not count as checker misses, but nothing was checked at all (4.3).

## 3. Quick checks

- **No `in_lesson_quick_check` widget appeared.** The quick check is only built from the assistant's final text (`agent_runner_loop.js:372-397`: `analyzeReply` runs only if `assistantTextBuffer.trim()`), and only in tutor mode (`concept_highlighter.js:849`). Every turn died on 429 before any text arrived, so the gate could never fire.
- Instead I probed `POST /api/recall/quick-check` directly, with no LLM involved:

| Request | Verdict | Expected | Result |
|---|---|---|---|
| `selected_index 2, answer_index 2` | correct | correct | OK |
| `selected_index 1, answer_index 2` | wrong | wrong | OK |
| student "gọi lại chính nó với trường hợp nhỏ hơn" vs expected "hàm gọi lại chính nó với trường hợp nhỏ hơn" (near-verbatim, correct) | **wrong** (`mismatch`) | correct | **Defect, major**: Vietnamese answers can never be graded correct by token overlap |
| student "recursion never stops" vs expected "A base case stops the recursion" (wrong) | **correct** (`note_concept_recall`, "captured key ideas (stops, recursion)") | wrong | **Defect, major**: bag-of-words grading ignores negation and meaning |
| student "base case stops recursion" vs same expected | correct | correct | OK |

- **Defect, major (security/integrity):** the grader trusts `answer_index` and `expected_answer` from the request body (`routes/api_routes.js:917-921`). A client can send any key it likes and mark itself correct, and that updates node mastery (`:924`) and the adaptive profile.

## 4. Root-cause hypotheses (code pointers; no code was changed)

1. **The UI loses a quiz that was generated and saved.** `Frontend/shared/api.js:177` does `if (error && !reply) throw new Error(error);`. Widgets collected before the error are thrown away. Both successful quizzes hit exactly this case: a `practice_quiz` widget, then `status:error`, then no text. **Severity: critical for the user.** The quiz is saved server-side, but the user never sees it.
2. **No resilience to provider rate limits.** `config/llm_router.js:139`: `if (produced || fallbackUsed) throw err;`. The router falls back only once per turn, has no backoff or retry and ignores `Retry-After`. `dev_adapters/openai_compatible_client.js:127` turns a 429 into a plain error, and `agent_runner_loop.js:548` ends the turn. With an 8k-TPM Groq tier and ~5–7k tokens per step, any turn with more than about 2 steps fails every time. The raw provider message, including the Groq organisation id, is streamed to the student (`server.js:442`; it reached the client in `status.message`).
3. **The quiz checker reports "verified" when it verified nothing.** `security/hallucination_checker.js:142`: `status: warningCount > 0 ? 'warning' : 'verified'`, even when `subject_verified_count === 0`. `verifyQuizQuestionsWithSubjectChecker` (`study_and_gamification/quiz_and_diagnostic.js:237`) only acts on numeric `expected_value` / `verification_expression`. The tool schema (`tool_registry/schema_catalog.js` ~159-166) makes both optional, and the model never sends them. Conceptual DSA questions are never checked against the retrieved chunks or the question's own options. Nothing catches a wrong conceptual key, multiple correct options, or off-file topics. A status such as `unchecked` would be honest.
4. **The reply-level verifier never sees quiz content.** `verifyAssistantReply` (`hallucination_checker.js:377`) checks only the assistant's prose. Quiz questions live in tool arguments, and when the turn errors, `done.verification` is null.
5. **Retrieval quality in this harness drives extra steps (memory adapter only).** The test server's feature store holds no chunks, so search falls through to `dev_adapters/memory_storage.js:88`. That function needs the *whole query string* as a substring of a page, and it **ignores `sourceIds`**. In the logs, multi-word queries ("recursion fundamentals introduction", "recursion backtracking", "đệ quy") returned 0 chunks every time. The model then re-searched, which burned steps and TPM. "backtracking" never matched DS-02-Recursion p21–22, because the extraction reads "Back Back- -tracking". The Postgres adapter already searches by words and filters `source_ids` (`db/postgres_storage.js:316-352`), so production may behave better. **[uncertain: not tested against Postgres]**
6. **Quick-check grader.** `knowledge_graph/concept_highlighter.js:608` `.replace(/[^a-z0-9\s]/g, ' ')` strips every Vietnamese letter with a diacritic, leaving no tokens of 4+ characters, so the answer is always a "mismatch". `:617` passes any answer that shares ≥40 % of key tokens, with no negation handling. `routes/api_routes.js:917-921` takes the answer key from the client.
7. **Tool-loop overhead.** The system prompt pushes `set_session_checklist` and search steps on every turn (`agent_orchestrator/context_hydrator.js:159`). Each step re-sends the full ~5k-token prompt. This makes item 2 hit sooner.

## 5. Not verified

- Time-complexity quiz, Advanced-Recursion-only quiz (`source_ids` scoping) and a Vietnamese quiz: never produced (429s, then chat calls were blocked).
- The two quizzes were fact-checked only against the pages retrieved and the full extracted text. No PDF page images were checked.
- Behaviour on the Postgres storage adapter and with a higher-TPM provider.
