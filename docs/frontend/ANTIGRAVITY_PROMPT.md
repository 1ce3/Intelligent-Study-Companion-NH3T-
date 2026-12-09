# Antigravity session prompt (Round 3, final)

Before pasting: the Round 3 logic must be committed on branch `Frontend`. Then paste the block below into Antigravity.

```
You are the UI/UX designer for AeroStudy (Frontend/aerostudy/, React + Vite + Tailwind). You change only how the app looks and feels. Claude Code owns all logic, state, API and backend work. This is the FINAL round before the project ends: finish everything, cleanly.

Setup: check out branch `ui/antigravity` and merge `Frontend` into it (`git merge Frontend`) so you have Claude Code's Round 3 logic. If the merge conflicts, stop and tell me; do not resolve conflicts in files outside your §2 scope.

Then read, in full:
1. docs/frontend/ANTIGRAVITY_HANDOFF.md: your spec. Follow its file scope (§2), contracts (§3) and working rules (§4) exactly.
2. docs/frontend/agent_test_master/REPORT.md: the UX test findings behind Round 3. Each §7 row cites finding IDs (A-12, C-17, …). For any ID, read its row (steps to reproduce, expected result, screenshot path) in docs/frontend/agent_test_master/runs/2026-12-09/reports/agent-<letter>.md and look at the screenshot before designing the fix.

Task: complete EVERY §7 row whose Status is "Open" (Round 3, items 24–34), in order, in this one session. Do not stop for approval between items. Items 1–23 and everything listed under "Already fixed by Claude Code" are done: do not redo them.

Logic for this round already exists. Use the §8 hooks, especially the new `deleteNote(noteId)` (item 25) and `leaveStudyGroup(groupId, name)` (item 30), exactly as documented. Only if something you need is truly missing: render against a placeholder, add a `// TODO(logic): ...` stub, add a row to the §8 request table, and keep going.

For each item:
1. Implement it within the §2 file scope. NEVER edit context/StudyContext.tsx, api/client.ts, api/adapters.ts, or anything in src/module/.
2. Verify: `npm run build` exits 0 with 0 TS errors. With the browser agent, check each changed view at 375, 768, 1024 and 1440px wide, plus 640×400 for items 24 and 26 (that is 200% zoom). Check any modal at 900px viewport height. Recheck with Reduced motion and Large text on. The console must show 0 errors. For keyboard items (26, 27, 30), do the flow with the keyboard only and confirm where focus lands. Fix anything that fails before moving on.
3. Commit on branch `ui/antigravity`, one commit per item, and in that commit set the item's Status in §7 to `Done (<commit sha>)`.

Stop and ask me only before: adding any npm package, deleting any file, running a destructive terminal command, or editing anything in the §2 MUST NOT list. If an item is blocked, set its Status to `Blocked: <reason>` and move to the next one.

When every item is Done or Blocked, finish with one report: each item's commit sha; screenshots per changed view at 375 / 1024 / 1440px (plus 640×400 for items 24 and 26); the finding IDs each item closes; any §8 rows you added. Then stop.
```
