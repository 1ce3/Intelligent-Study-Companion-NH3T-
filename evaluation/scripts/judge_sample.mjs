/** Draws 10 development-set replies per system (seeded) for the manual check of the judge, without showing the judge's verdict.   node scripts/judge_sample.mjs baseline */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EVAL } from './app.mjs';
import { rng } from './build_datasets.mjs';
const dir = join(EVAL, 'results', process.argv[2]), Q = JSON.parse(readFileSync(join(EVAL, 'datasets/questions.json'))).filter((q) => q.split === 'dev'), r = rng(909), out = [];
for (const mode of ['app', 'plain_doc', 'plain']) {
  const last = new Map(readFileSync(join(dir, `answers_${mode}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.answer && !x.error).map((x) => [x.id, x]));
  Q.map((q) => [r(), q]).sort((a, b) => a[0] - b[0]).slice(0, 10).forEach(([, q]) => out.push({ n: out.length + 1, id: q.id, mode, q: q.q, expected: q.expected, answer: last.get(q.id).answer }));
}
out.forEach((o) => console.log(`\n#${o.n} ${o.id}\nQ: ${o.q}\nREF: ${o.expected}\nA: ${o.answer.replace(/\s+/g, ' ').slice(0, 900)}`));
// Verdicts given by an AI agent (not a person) from the text above, written down before the judge's verdicts were opened.
const REVIEW = 'correct correct partial correct partial correct correct partial correct abstain correct correct correct correct correct abstain correct abstain abstain abstain correct correct abstain abstain abstain partial abstain incorrect partial incorrect'.split(' ');
if (process.argv[3] === 'compare') {
  const { kappa } = await import('./stats.mjs'), judge = new Map(readFileSync(join(dir, 'judge.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((v) => [`${v.id}|${v.mode}`, v]));
  const rows = out.map((o, i) => ({ id: o.id, mode: o.mode, reviewer: REVIEW[i], judge: judge.get(`${o.id}|${o.mode}`).verdict, judge_reason: judge.get(`${o.id}|${o.mode}`).reason }));
  const res = { reviewer: 'AI agent, blind to the judge verdicts; not a human review', four_way: kappa(rows.map((r) => [r.reviewer, r.judge])), correct_or_not: kappa(rows.map((r) => [r.reviewer === 'correct', r.judge === 'correct'])), rows };
  writeFileSync(join(dir, 'judge_review.json'), JSON.stringify(res, null, 1)); console.log(`\n=====\n`, res.four_way, res.correct_or_not, rows.filter((r) => r.reviewer !== r.judge));
}
