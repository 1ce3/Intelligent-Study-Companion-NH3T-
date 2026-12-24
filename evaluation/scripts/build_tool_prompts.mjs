/**
 * Step 2 of the Part 2 test set: raw phrasings -> labelled, sampled, split prompts (datasets/tool_prompts.json).
 * `drop` lists phrasings removed by hand because a reasonable assistant could answer them in plain text or with another tool.
 * This was decided from the wording alone, before running the app. The rest is sampled with a fixed seed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { rng, stratifiedSplit } from './build_datasets.mjs';
const raw = JSON.parse(readFileSync(new URL('../datasets/tool_phrasings_raw.json', import.meta.url)));
const drop = {
  'en|quiz': [9], 'en|flashcards': [15], 'en|roadmap': [1, 3, 4, 5, 6, 7, 10, 11, 13, 14, 15], 'en|map': [2, 5, 9, 12],
  'vi|flashcards': [7], 'vi|roadmap': [2, 3, 7, 12, 13, 14, 15], 'vi|map': [8, 11, 14],
};
const take = { quiz: 8, flashcards: 8, roadmap: 5, visual: 6, map: 5, none: 12 };
const TOOL = { quiz: 'generate_practice_quiz', flashcards: 'create_flashcards', roadmap: 'generate_study_roadmap', visual: 'create_visual', map: 'export_dot_map', none: null };
const rand = rng(77), out = [];
for (const g of raw) {
  const pool = g.messages.map((text, i) => ({ text, i })).filter((m) => !(drop[`${g.lang}|${g.need}`] || []).includes(m.i));
  for (let i = pool.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  pool.slice(0, take[g.need]).sort((a, b) => a.i - b.i).forEach((m) => out.push({ id: `T-${g.lang}-${g.need}-${String(m.i).padStart(2, '0')}`, lang: g.lang, need: g.need, expected_tool: TOOL[g.need], notebook: g.lang === 'en' ? 'Operating Systems' : 'Cơ sở dữ liệu', q: m.text }));
}
stratifiedSplit(out, (x) => `${x.need}|${x.lang}`, 4242);
// repeat subset: 2 prompts per need and language, chosen by the same generator
for (const lang of ['en', 'vi']) for (const need of Object.keys(take)) out.filter((x) => x.lang === lang && x.need === need).map((x) => [rand(), x]).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, x]) => { x.repeat = true; });
writeFileSync(new URL('../datasets/tool_prompts.json', import.meta.url), JSON.stringify(out, null, 1));
const c = {}; for (const x of out) c[`${x.need}/${x.split}`] = (c[`${x.need}/${x.split}`] || 0) + 1; console.log(out.length, c, 'repeat', out.filter((x) => x.repeat).length);
