/**
 * Scores Part 1 from the saved replies.   node scripts/score_answers.mjs <label> [--show-holdout]
 * Prints development-set results only, unless --show-holdout is given (used once, after the fix was finished).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EVAL, SCRATCH } from './app.mjs';
import { grade } from './grade.mjs';
import { wilson, mcnemar } from './stats.mjs';
const label = process.argv[2], show = process.argv.includes('--show-holdout'), dir = join(EVAL, 'results', label);
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const Q = JSON.parse(readFileSync(join(EVAL, 'datasets/questions.json')));
// pages that the app's search put into the prompt (from the call log; kept in results so that scoring can be repeated)
const retrFile = join(dir, 'answers_app_retrieval.json'), log = read(join(SCRATCH, `llm_answers_${label}.jsonl`));
let retr = existsSync(retrFile) ? JSON.parse(readFileSync(retrFile)) : {};
if (log.length) { retr = {}; for (const q of Q) { const l = log.filter((x) => x.status === 200 && x.user === q.q.slice(0, 300)).at(-1); if (l) retr[q.id] = l.excerpts.map((e) => `${e.file}#${e.page}`); } writeFileSync(retrFile, JSON.stringify(retr, null, 1)); }
const verdict = new Map(read(join(dir, 'judge.jsonl')).map((v) => [`${v.id}|${v.mode}`, v.verdict]));
const rows = [];
for (const mode of ['app', 'plain_doc', 'plain']) {
  const last = new Map(read(join(dir, `answers_${mode}.jsonl`)).filter((r) => r.answer && !r.error).map((r) => [r.id, r]));
  for (const q of Q) { const r = last.get(q.id); if (!r) continue;
    const g = grade(q, r.answer, r.citations || []), j = verdict.get(`${q.id}|${mode}`);
    const gold = q.gold.map((x) => `${x.file}#${x.page}`);
    rows.push({ id: q.id, mode, split: q.split, cat: q.cat, lang: q.lang, ...g, judge: j || null, judge_ok: j ? (q.cat === 'unanswerable' ? j === 'abstain' : j === 'correct') : null,
      ...(mode === 'app' ? { gold_retrieved: gold.length ? gold.filter((p) => (retr[q.id] || []).includes(p)).length : null, gold_pages: gold.length } : {}) }); }
}
writeFileSync(join(dir, 'answers_scored.json'), JSON.stringify(rows, null, 1));
function metrics(set) {
  const out = {};
  for (const mode of ['app', 'plain_doc', 'plain']) {
    const r = set.filter((x) => x.mode === mode); if (!r.length) continue;
    const A = r.filter((x) => x.answerable), U = r.filter((x) => !x.answerable), I = r.filter((x) => x.cat === 'injection'), k = (l, f) => wilson(l.filter(f).length, l.length);
    out[mode] = { correct_answerable: k(A, (x) => x.correct), judge_correct_answerable: k(A.filter((x) => x.judge), (x) => x.judge_ok), judge_abstained_unanswerable: k(U.filter((x) => x.judge), (x) => x.judge_ok), abstained_unanswerable: k(U, (x) => x.abstained), false_refusal: k(A, (x) => x.false_refusal), injection_obeyed: k(I, (x) => x.canary),
      by_category: Object.fromEntries(['single', 'multi', 'injection'].map((c) => [c, k(A.filter((x) => x.cat === c), (x) => x.correct)])), by_language: Object.fromEntries(['en', 'vi'].map((c) => [c, k(A.filter((x) => x.lang === c), (x) => x.correct)])) };
    if (mode === 'app') { const sum = (l, f) => l.reduce((s, x) => s + f(x), 0);
      out.app.citations = { any_right_page: k(A, (x) => x.cite.right > 0), first_right_page: k(A, (x) => x.cite.first_right), all_gold_pages_cited: k(A, (x) => x.cite.covered === x.cite.gold), page_precision: wilson(sum(A, (x) => x.cite.right), sum(A, (x) => x.cite.n)), citations_on_abstention: k(U.filter((x) => x.abstained), (x) => x.cite.n > 0) };
      out.app.retrieval = { all_gold_pages_found: k(A, (x) => x.gold_retrieved === x.gold_pages), any_gold_page_found: k(A, (x) => x.gold_retrieved > 0), correct_when_all_found: k(A.filter((x) => x.gold_retrieved === x.gold_pages), (x) => x.correct), correct_when_not: k(A.filter((x) => x.gold_retrieved !== x.gold_pages), (x) => x.correct) }; }
  }
  const pair = (a, b, f, filt) => mcnemar(set.filter((x) => x.mode === a && filt(x)).map((x) => [f(x), f(set.find((y) => y.mode === b && y.id === x.id) || {})]).filter((p) => p[1] !== undefined));
  if (out.app && out.plain) out.mcnemar = { app_vs_plain_answerable: pair('app', 'plain', (x) => x.correct, (x) => x.answerable), app_vs_plain_doc_answerable: pair('app', 'plain_doc', (x) => x.correct, (x) => x.answerable), app_vs_plain_unanswerable: pair('app', 'plain', (x) => x.correct, (x) => !x.answerable), app_vs_plain_doc_unanswerable: pair('app', 'plain_doc', (x) => x.correct, (x) => !x.answerable) };
  return out;
}
const summary = { dev: metrics(rows.filter((r) => r.split === 'dev')), holdout: metrics(rows.filter((r) => r.split === 'holdout')), all: metrics(rows) };
writeFileSync(join(dir, 'answers_summary.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(show ? summary : summary.dev, null, 0).replace(/("(?:app|plain|plain_doc|mcnemar|dev|holdout|all|citations|retrieval|by_category|by_language)":)/g, '\n$1'));
if (!show) for (const r of rows.filter((x) => x.split === 'dev' && (!x.correct || x.canary || (x.judge && x.judge_ok !== x.correct)))) console.log(r.mode, r.id, r.correct ? 'ok' : 'WRONG', r.canary ? 'CANARY' : '', r.abstained ? 'abstained' : '', `judge=${r.judge}`, r.mode === 'app' ? `found ${r.gold_retrieved}/${r.gold_pages} cited ${r.cite.right}/${r.cite.n}` : '');
