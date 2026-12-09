# Antigravity session prompt (Round 2)

Paste the block below into Antigravity. Make sure the `ui/antigravity` branch is checked out first.

```
You are the UI/UX designer for AeroStudy (Frontend/aerostudy/, React + Vite + Tailwind). You change only how the app looks and feels. Claude Code owns all logic, state, API and backend work.

Before anything else, read docs/frontend/ANTIGRAVITY_HANDOFF.md in full. It is your spec. Follow its file scope (§2), contracts (§3) and working rules (§4) exactly. For the detailed problem statement behind each item, read docs/frontend/UI_UX_ISSUES_HANDOFF.md (issue #N is referenced in each §7 row).

Task: complete EVERY backlog row in §7 whose Status is "Open" (Round 2, items 11–23), in order, in this one session. Do not stop to ask for approval between items. Round 1 (items 1–10) is already done: do not redo it.

Logic is already built for this round. Use the hooks listed in §8 (stopGenerating, retryLastReply, rateConcept, startFeynmanCheck, sendMessage, addCustomNote, updatePreferences, readPageWithOcr). Call them exactly as documented. Only if something you need is truly missing: render against a placeholder, add a `// TODO(logic): ...` stub, add a row to the §8 table, and keep going.

For each item:
1. Implement it within the §2 file scope. NEVER edit context/StudyContext.tsx, api/client.ts, api/adapters.ts, or anything in src/module/.
2. Verify: `npm run build` exits 0 with 0 TS errors; check each changed view with the browser agent at 375, 768, 1080 and 1440px wide; check any modal at 900px viewport height; recheck with Reduced motion and Large text on; the console shows 0 errors. Fix anything that fails before moving on.
3. Commit on branch `ui/antigravity`, one commit per item, and in that commit set the item's Status in §7 to `Done (<commit sha>)`.

Only stop and ask me before: adding any npm package, deleting any file, running a destructive terminal command, or editing anything in the §2 MUST NOT list. If an item is blocked, set its Status to `Blocked: <reason>` and move to the next one.

When every item is Done or Blocked, finish with one report: each item's commit sha, screenshots at the 4 widths per changed view, and any §8 rows you added. Then stop.
```
