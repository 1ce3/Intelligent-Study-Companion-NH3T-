# Agent Test Master — handoff for the next session

End-of-project UX test: 4 Claude subagents act as different kinds of user, drive the app with Playwright, each writes a report, then the main session merges them into one ranked report.
Started 2026-12-08 on branch `ui/antigravity`. **Read this first when resuming.**

## Status (update this block every session)
- Run 1 (2026-12-08): 4 agents launched in parallel. User expects them to run out of tokens before finishing.
  At launch they wrote reports only at the end; they were then messaged to write `reports/agent-x.md` **after each finding**, so partial reports should exist.
- Compiled report: NOT written yet → target `docs/frontend/agent_test_master/REPORT.md`.

- 2026-12-09: all 4 agents hit the 5-hour usage limit mid-run. Partial reports synced to `runs/2026-12-08/` (A 17, B 10, C 19, D 10 finding rows).
  TODO per Progress lines: A = Aqua Buddy, top-level nav · B = Flashcards, Quiz, Concept map, Board, Weekly Plan, Today checklist, Courses overview · C = themes/contrast, password form, Vietnamese notes, focus after route change · D = notes HTML/LaTeX, delete+find, two tabs, Community/groups/leaderboard, empty states, 768x1024.
  Fix commit `633ba9b` (B-01 B-02 B-03 B-05 B-07 B-10 C-01 C-03 D-05) landed on branch `Frontend`; resumed agents must RE-VERIFY those IDs.
  This folder was committed only on `ui/antigravity` (d57ea9e); it was restored into the working tree on `Frontend`, uncommitted.
  2026-12-09: the user approved a restart; :8000 restarted on branch `Frontend` code. All 4 agents were resumed (SendMessage, same transcripts) to re-test the fixed IDs and then finish their TODO flows (budget ~40–50 more tool calls each).

- 2026-12-09 (later): logic fixes done by Claude Code, and UI handed to Antigravity Round 3 (final). See the status block at the top of `REPORT.md`. Re-test = rerun personas B and D against REPORT.md once Antigravity's items 24–34 are merged.
- 2026-12-09: **RUN COMPLETE.** All 4 agents finished; final reports and screenshots are in `runs/2026-12-09/`, compiled into `REPORT.md` (33 distinct issues: 1 Blocker, 10 Major). A future run is a re-test of REPORT.md items after fixes.

## Resume checklist
1. Run `bash docs/frontend/agent_test_master/sync.sh "<old workdir>"` to save whatever run 1 left (old workdir below). It may already be gone after a reboot.
2. Read each `runs/<date>/reports/agent-*.md` `Progress:` line → relaunch only the unfinished agents with their prompt from `PROMPTS.md`, plus:
   "Continue from reports/agent-x.md; skip flows already listed as done; append to the same file."
3. Do the setup below again if the scratch workdir is gone. The accounts already exist; do NOT sign them up again.
4. When all 4 are done: sync, then write `REPORT.md`: de-duplicate across agents, rank Blocker → Major → Minor → Polish, one row per issue with the source IDs (A-03, D-07…), a screen, repro steps and a screenshot link. Summarize it to the user in chat.

## Decisions already made by the user (do not ask again)
- Accounts: **unlimited tokens, NOT admin** (admin would expose live production config at /api/admin/*).
- After testing: **keep** the accounts and their data.
- Target: **local build against the LIVE Supabase DB** (not the Render deploy).
- Report back in English; never touch `docs/report-package/` (Antigravity/report territory).

## Test accounts (live Supabase DB, created via POST /api/auth/signup)
| Agent | Email | Password |
|---|---|---|
| A | aerostudy.uxagent.a@gmail.com | UxAgent!Test2026 |
| B | aerostudy.uxagent.b@gmail.com | UxAgent!Test2026 |
| C | aerostudy.uxagent.c@gmail.com | UxAgent!Test2026 |
| D | aerostudy.uxagent.d@gmail.com | UxAgent!Test2026 |

`token_quotas.token_limit = 2147483647` (the column's max value) and `is_admin = false` for all 4. If the quota is ever reset, re-apply it from `src/module`:
```
node --env-file=.env -e "const {Client}=require('pg');const c=new Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});(async()=>{await c.connect();console.log((await c.query(\"insert into token_quotas(user_id,token_limit) select user_id,2147483647 from users where email like 'aerostudy.uxagent.%@gmail.com' on conflict(user_id) do update set token_limit=2147483647,tokens_used=0\")).rowCount);await c.end()})()"
```
The app sends no email, so these gmail addresses never receive anything.

## Environment gotchas (learned the hard way)
- **DB access**: `src/module/.env` `DATABASE_URL` connects as `postgres` (owner). The Supabase MCP connector is NOT authorized in Claude Code; use `pg` from `src/module/node_modules` as shown above.
- **Run ONE server only.** The Supabase session pooler allows 15 clients and each server's pg pool is `max: 10` (`db/postgres_storage.js`). Two servers → `EMAXCONNSESSION`, which would show up as fake bugs in the reports.
- The user usually already has a server on **:8000** (`npm start` in `src/module`). Check with `netstat -ano | grep ":8000 .*LISTEN"` before starting one. It serves `Frontend/aerostudy/dist` from disk, so `npm run build` in `Frontend/aerostudy` updates the UI without a restart. Restart only if `src/module/*.js` changed since the server started.
- Signup rejects domains without MX records and disposable domains (`email_policy.js`); rate limits: 20 signups / 15 min / IP, login limiter, Vision OCR 15 scans / 10 min / user.
- Every AI chat is a real call on the user's LLM key (Gemini Flash Lite).

## Harness setup (scratch workdir)
Run 1 workdir: `C:/Users/Admin/AppData/Local/Temp/claude/s/324590867101/scratchpad/ux` (volatile; `sync.sh` copies it into `runs/`).
To rebuild in a new scratch dir `<W>`:
```
mkdir -p <W>/reports <W>/shots-{a,b,c,d}
cd <W> && npm init -y && npm i playwright && npx playwright install chromium
cp docs/frontend/agent_test_master/login.mjs <W>/
cp docs/report-package/02-source-repo-demo/playwright/fixtures/files/sample-lecture.pdf <W>/
cd <W> && node login.mjs a 1440 900   # smoke test: prints "login 200", writes state-a.json + login-a.png
```
Agents drive the browser with one-shot Playwright scripts that load/save `state-x.json` (persistent login) and look at screenshots with the Read tool. One browser context per agent keeps them from colliding. Don't use the chrome MCP tools for this: those share a single browser between agents.

## Files here
- `README.md`: this handoff
- `PROMPTS.md`: the exact persona prompts (relaunch with `Agent`, `subagent_type: general-purpose`, `run_in_background: true`)
- `login.mjs`: login + storage-state helper (`node login.mjs <a|b|c|d> <w> <h>`)
- `sync.sh`: copy reports and screenshots from the workdir into `runs/<date>/`
- `runs/`: saved agent outputs; `REPORT.md`: the final compiled report (to be written)
