# Evaluation pack

Start with [REPORT.md](REPORT.md). This file says what was run, how to run it again, and where each number comes from.

| Folder | App version | State |
|---|---|---|
| `results/baseline` | `0fb070f`, unchanged | complete |
| `results/after_first_try` | `a34c2af`, first version of the fix | replaced by the final version; kept because it shows a side effect (`ABOUT.txt`) |
| `results/after` | `0128756`, final fix | **incomplete**, see below |

## Not measured after the fix

The free key allows 500 requests per day for `gemini-flash-lite-latest`. It ran out on 24 December 2026.

| Missing | How to complete it |
|---|---|
| 2 of 60 answers (S16, M07) | `node scripts/run_answers.mjs after app-only`, then `node scripts/judge.mjs after app` |
| 36 of 88 chat requests (mostly Vietnamese) and all 48 repeat runs | `node scripts/run_tools.mjs after` |
| Chat speed | `node scripts/run_latency.mjs after 36`, with nothing else running |

The first two commands only run what is missing or failed. Then run the scoring commands below.
Server load and AI-made quiz sets were also measured only before the fix.

## Run it again

Needs Node 22, Python 3 with matplotlib and reportlab, Chromium with Playwright, and a Gemini key in `GEMINI_API_KEY`. No key is stored here.

```bash
(cd src/module && npm ci) && (cd Frontend/aerostudy && npm ci && npm run build)
cd evaluation && npm install
export EVAL_SCRATCH=$PWD/.scratch
export EVAL_MIN_GAP_MS=4300      # free key: 15 requests a minute. Unset it for run_latency
L=after                          # name of the results folder

# Part 1: answers (promptfoo)
node scripts/run_answers.mjs $L              # add app-only to skip the two comparisons
node scripts/judge.mjs $L
node scripts/score_answers.mjs $L --show-holdout

# Part 2: chat to tool
node scripts/run_tools.mjs $L
node scripts/score_tools.mjs $L --show-holdout

# Part 3: algorithms, no key needed
node scripts/algorithms.mjs $L 500

# Part 4: speed and web page (run alone)
node scripts/run_latency.mjs $L 36
node scripts/run_load.mjs $L
node scripts/run_ui.mjs $L 3                 # no key needed, uses a fake AI

# Extra checks
node scripts/guardrail_repro.mjs             # no key needed
node scripts/run_injection_repeats.mjs
node scripts/run_quiz_tab.mjs $L real
node scripts/run_quiz_tab.mjs $L fallback    # no key needed

# Before/after comparison and charts
node scripts/score_tokens.mjs $L
node scripts/compare.mjs after
python scripts/charts.py

# Regression tests
(cd ../src/module && npm test)
```

To repeat the "before" run, check out `src/` and `Frontend/` from `0fb070f`.
The datasets are fixed files. `scripts/build_datasets.mjs` and `scripts/build_tool_prompts.mjs` show how they were made.

## Where each number comes from

| Number in the report | File in `results/` |
|---|---|
| Before/after table, p values, chat results on the same 52 messages | `compare_after.json` |
| First version of the fix | `compare_after_first_try.json` |
| Answers, citations, judge | `baseline/answers_summary.json`, `after/answers_summary.json` |
| Each reply, unedited | `*/answers_*.jsonl` |
| Judge verdicts and their review | `*/judge.jsonl`, `baseline/judge_review.json` |
| Chat to tool, all 88 messages, repeats | `baseline/tools_summary.json`; each reply in `*/tools.jsonl` |
| Hidden instructions: reached and obeyed | `injection_exposure.json`; repeats in `after_first_try/injection_repeats.json` |
| Tokens | `*/tokens.json` |
| Cut-off replies | `cut_off_streams.json` |
| Planner, roadmap, flashcards, run time | `*/algorithms_summary.json`, `*/algorithms_cases.json` |
| Chat speed | `baseline/latency.json` |
| Server load, Lighthouse | `baseline/load.json` |
| Browser journey, AI failures, axe | `*/ui.json` |
| Quiz tab | `baseline/quiz_tab_*.jsonl`, `after/quiz_tab_fallback.jsonl` |
| Forbidden tags | `*/guardrail_repro.json` |
| Regression tests | `*/test_suite.txt` |

## Good to know

- **Sign-up in the tests:** the app checks by DNS that an email domain can receive mail. The container has no such DNS, so `scripts/preload.mjs` answers for the invented domain `aura-eval.dev` only. The app's own check is not changed. All accounts are fake.
- `scripts/preload.mjs` also logs calls to the model (into `EVAL_SCRATCH`, not committed) and keeps the request rate low. The app code is not changed for this.
- **Held-out items:** without `--show-holdout` the scoring scripts do not print them. Do not look at them while fixing.
- Without the logs in `EVAL_SCRATCH`, the scoring scripts use the saved `*_retrieval.json` and `tools_model_calls.json`. `injection_exposure.json` and `cut_off_streams.json` were made from the logs by one-off commands and cannot be rebuilt from the saved results.
- The model name `latest` can point to a newer model later, so new runs may differ. On the test day it was `gemini-3.5-flash-lite`.
