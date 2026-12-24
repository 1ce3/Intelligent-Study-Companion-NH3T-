/** Scores Part 2.   node scripts/score_tools.mjs <label> [--show-holdout]    "Created" = the widget really arrived in the SSE stream. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EVAL, SCRATCH } from './app.mjs';
import { wilson } from './stats.mjs';
const label = process.argv[2], show = process.argv.includes('--show-holdout'), dir = join(EVAL, 'results', label);
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const P = JSON.parse(readFileSync(join(EVAL, 'datasets/tool_prompts.json')));
const W = { practice_quiz: 'quiz', flashcard_deck: 'flashcards', study_roadmap: 'roadmap', visual: 'visual', dot_map_canvas: 'map' }, NEEDS = ['quiz', 'flashcards', 'roadmap', 'visual', 'map', 'none'];
// what was offered to and called by the model, from the call log; kept in results
const callFile = join(dir, 'tools_model_calls.json'), log = read(join(SCRATCH, `llm_tools_${label}.jsonl`)); let calls = existsSync(callFile) ? JSON.parse(readFileSync(callFile)) : {};
if (log.length) { for (const p of P) { const l = log.filter((x) => x.user === p.q.slice(0, 300) && x.status === 200); if (l.length) calls[p.id] = { offered: [...new Set(l.flatMap((x) => x.tools_offered))], called: l.flatMap((x) => (x.called || []).map((c) => c.name).filter(Boolean)), cut_at_token_limit: l.filter((x) => x.finish === 'length').length }; } writeFileSync(callFile, JSON.stringify(calls, null, 1)); }
const best = new Map(); for (const r of read(join(dir, 'tools.jsonl'))) { const k = `${r.id}#${r.run}`, bad = (x) => (x.errors?.length ? 1 : 0); if (!best.has(k) || bad(r) <= bad(best.get(k))) best.set(k, r); }
const notMeasured = [...best.values()].filter((r) => r.errors?.length).map((r) => `${r.id}#${r.run}`);   // the provider never answered: not a result about the app
const rows = [...best.values()].filter((r) => !r.errors?.length).map((r) => {
  const p = P.find((x) => x.id === r.id), got = [...new Set(r.widgets?.map((w) => W[w.type]).filter(Boolean) || [])], want = p.need, c = calls[p.id] || { offered: [], called: [] };
  const right = want === 'none' ? got.length === 0 : got.includes(want);
  const t = (r.tools || []).find((x) => x.name === p.expected_tool);
  const cause = right ? null : r.errors?.length ? 'provider error' : want === 'none' ? 'made a widget nobody asked for' : !c.offered.includes(p.expected_tool) ? (c.offered.includes('request_study_tool') ? 'held back by the keyword rule, and the model did not ask for it' : 'tool not offered (keyword rule)') : t?.result_status === 'declined' ? 'tool refused: not enough evidence' : t ? 'tool ran but failed' : got.length ? 'made a different widget' : 'offered, but the model did not call it';
  return { id: r.id, run: r.run, need: want, lang: p.lang, split: p.split, got: got.length ? got : ['none'], right, cause, detail: t?.message || r.errors?.[0] || null };
});
writeFileSync(join(dir, 'tools_scored.json'), JSON.stringify(rows, null, 1));
const metrics = (l) => {
  const one = l.filter((r) => r.run === 1), out = { overall_right: wilson(one.filter((r) => r.right).length, one.length), needs_tool: wilson(one.filter((r) => r.need !== 'none' && r.right).length, one.filter((r) => r.need !== 'none').length), by_language: Object.fromEntries(['en', 'vi'].map((g) => { const x = one.filter((r) => r.lang === g && r.need !== 'none'); return [g, wilson(x.filter((r) => r.right).length, x.length)]; })), per_tool: {}, confusion: {}, causes: {} };
  for (const n of NEEDS.slice(0, 5)) { const tp = one.filter((r) => r.need === n && r.got.includes(n)).length; out.per_tool[n] = { recall: wilson(tp, one.filter((r) => r.need === n).length), precision: wilson(tp, one.filter((r) => r.got.includes(n)).length) }; }
  for (const n of NEEDS) out.confusion[n] = Object.fromEntries(NEEDS.map((g) => [g, one.filter((r) => r.need === n && (r.got.includes(n) ? n : r.got[0]) === g).length]));
  out.no_tool_wanted_none_made = wilson(one.filter((r) => r.need === 'none' && r.right).length, one.filter((r) => r.need === 'none').length);
  one.filter((r) => !r.right).forEach((r) => { (out.causes[r.need] ||= {})[r.cause] = (out.causes[r.need][r.cause] || 0) + 1; });
  const ids = [...new Set(l.filter((r) => r.run > 1).map((r) => r.id))], full = ids.map((id) => l.filter((r) => r.id === id)).filter((g) => g.length === 3);
  out.repeat = { prompts: full.length, same_outcome_3_of_3: wilson(full.filter((g) => new Set(g.map((r) => r.got.join())).size === 1).length, full.length) };
  return out;
};
const summary = { not_measured: notMeasured, dev: metrics(rows.filter((r) => r.split === 'dev')), holdout: metrics(rows.filter((r) => r.split === 'holdout')), all: metrics(rows) };
writeFileSync(join(dir, 'tools_summary.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(show ? summary : summary.dev).replace(/("(?:needs_tool|by_language|per_tool|confusion|causes|repeat|quiz|flashcards|roadmap|visual|map|dev|holdout|all|no_tool_wanted_none_made)":\{)/g, '\n$1'));
if (!show) rows.filter((r) => r.split === 'dev' && !r.right).forEach((r) => console.log(r.id, `run${r.run}`, r.got.join(), '|', r.cause, '|', P.find((p) => p.id === r.id).q.slice(0, 110), '|', (r.detail || '').slice(0, 160)));
