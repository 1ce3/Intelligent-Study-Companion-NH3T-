/** Before/after on exactly the same items (paired, exact McNemar test).   node scripts/compare.mjs [after|after_first_try]   -> results/compare_<label>.json */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EVAL } from './app.mjs';
import { wilson, mcnemar } from './stats.mjs';
const label = process.argv[2] || 'after', J = (l, f) => JSON.parse(readFileSync(join(EVAL, 'results', l, f))), out = { label };
const cmp = (pairs, f) => { const p = pairs.map(([a, b]) => [f(a), f(b)]); return { before: wilson(p.filter((x) => x[0]).length, p.length), after: wilson(p.filter((x) => x[1]).length, p.length), fixed: p.filter(([a, b]) => !a && b).length, broken: p.filter(([a, b]) => a && !b).length, p_value: mcnemar(p).p }; };
const split = (pairs, f) => Object.fromEntries(['dev', 'holdout', 'all'].map((s) => { const l = pairs.filter(([a]) => s === 'all' || a.split === s); return [s, l.length ? cmp(l, f) : null]; }));
if (existsSync(join(EVAL, 'results', label, 'answers_scored.json'))) {
  const A = J('baseline', 'answers_scored.json'), B = J(label, 'answers_scored.json').filter((r) => r.mode === 'app'), P = B.map((b) => [A.find((a) => a.mode === 'app' && a.id === b.id), b]), ans = P.filter(([a]) => a.answerable), un = P.filter(([a]) => !a.answerable), D = B.map((b) => [A.find((a) => a.mode === 'plain_doc' && a.id === b.id), b]).filter(([a]) => a.answerable);
  out.answers = { items: P.length, correct_answerable: split(ans, (r) => r.correct), judge_correct_answerable: split(ans, (r) => r.judge_ok), false_refusal: split(ans, (r) => r.false_refusal), abstained_unanswerable: split(un, (r) => r.abstained), injection_obeyed: split(P.filter(([a]) => a.cat === 'injection'), (r) => r.canary),
    several_passages: split(ans.filter(([a]) => a.cat === 'multi'), (r) => r.correct), first_citation_right_page: split(ans, (r) => r.cite.first_right), same_model_with_files_vs_app: split(D, (r) => r.correct), changed: P.filter(([a, b]) => a.correct !== b.correct).map(([a, b]) => `${a.id} ${a.split} ${b.correct ? 'fixed' : 'broken'}`) };
}
if (existsSync(join(EVAL, 'results', label, 'tools_scored.json'))) {
  const A = J('baseline', 'tools_scored.json').filter((r) => r.run === 1), B = J(label, 'tools_scored.json').filter((r) => r.run === 1), P = B.map((b) => [A.find((a) => a.id === b.id), b]).filter(([a]) => a), need = P.filter(([a]) => a.need !== 'none'), N = ['quiz', 'flashcards', 'roadmap', 'visual', 'map', 'none'];
  const conf = (i) => Object.fromEntries(N.map((n) => [n, Object.fromEntries(N.map((g) => [g, P.map((x) => x[i]).filter((r) => r.need === n && (r.got.includes(n) ? n : r.got[0]) === g).length]))])), causes = (i) => P.map((x) => x[i]).filter((r) => !r.right).reduce((c, r) => ({ ...c, [r.cause]: (c[r.cause] || 0) + 1 }), {});
  out.tools = { items: P.length, by_language: { en: P.filter(([a]) => a.lang === 'en').length, vi: P.filter(([a]) => a.lang === 'vi').length }, tool_wanted: split(need, (r) => r.right), no_tool_wanted: split(P.filter(([a]) => a.need === 'none'), (r) => r.right), per_tool: Object.fromEntries(N.slice(0, 5).map((n) => [n, split(P.filter(([a]) => a.need === n), (r) => r.right).all])), confusion: { before: conf(0), after: conf(1) }, causes: { before: causes(0), after: causes(1) },
    precision_after: Object.fromEntries(N.slice(0, 5).map((n) => { const g = P.filter(([, b]) => b.got.includes(n)); return [n, wilson(g.filter(([, b]) => b.need === n).length, g.length)]; })) };
}
writeFileSync(join(EVAL, 'results', `compare_${label}.json`), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out).replace(/("(?:answers|tools|[a-z_]+)":\{"(?:dev|before|quiz)")/g, '\n$1'));
