/**
 * Quiz tab ("Generate review set", POST /api/review/generate).   node scripts/run_quiz_tab.mjs <label> <real|fallback>
 *   real     : with Gemini. Which path made the set (generated_by), and is it usable?
 *   fallback : the model is unreachable, so the built-in 0-token generator answers. 5 sets per notebook and form.
 * Checks are deterministic: fixed template stem, option cut off in the middle of a source sentence, fewer than 4 options.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startApp, newUser, setupNotebook, api, docsOf, EVAL, SCRATCH } from './app.mjs';
const [label, mode] = process.argv.slice(2), dir = join(EVAL, 'results', label); mkdirSync(dir, { recursive: true });
const file = join(dir, `quiz_tab_${mode}.jsonl`), NB = ['Operating Systems', 'Cơ sở dữ liệu', 'Cell Biology', 'Kinh tế vi mô'];
const flat = (s) => String(s).normalize('NFC').replace(/\s+/g, ' ').toLowerCase();
const sources = Object.fromEntries(NB.map((nb) => [nb, flat(docsOf(nb).map((d) => readFileSync(join(EVAL, 'datasets/documents', d.file.replace('.pdf', '.txt')), 'utf8')).join('\n'))]));
export function cutOff(option, nb) {          // the option is a copy of a source sentence that stops before the sentence does
  const o = flat(option).replace(/[.…\s]+$/, ''), at = sources[nb].indexOf(o);
  return o.length > 15 && at >= 0 && /^[\s,]*[\p{L}\p{N}(]/u.test(sources[nb].slice(at + o.length));
}
const TEMPLATE = /^(which statement best describes|phát biểu nào|đâu là mô tả đúng|mô tả nào|khẳng định nào)/i;
if (existsSync(file)) writeFileSync(file, '');
const app = await startApp({ port: 8133, llmLog: join(SCRATCH, `llm_quiz_${label}_${mode}.jsonl`), ...(mode === 'fallback' ? { llmBase: 'http://127.0.0.1:9/v1' } : {}) });
for (const nb of NB) for (const form of ['mcq', 'mix']) for (let rep = 1; rep <= (mode === 'real' ? 2 : 5); rep += 1) {
  const u = await newUser(app.url, 'quiz'); await setupNotebook(app.url, u, nb);
  const t0 = Date.now(), r = await api(app.url, u, 'POST', '/api/review/generate', { course: nb, form, count: 8 });
  const items = r.json?.items || [], mcq = items.filter((i) => i.type === 'mcq');
  const row = { notebook: nb, form, rep, http: r.status, ms: Date.now() - t0, generated_by: r.json?.generated_by || 'none', n_items: items.length, n_mcq: mcq.length,
    template_stems: mcq.filter((q) => TEMPLATE.test(q.question)).length, options: mcq.reduce((s, q) => s + q.options.length, 0), options_cut: mcq.reduce((s, q) => s + q.options.filter((o) => cutOff(o, nb)).length, 0),
    mcq_with_cut_option: mcq.filter((q) => q.options.some((o) => cutOff(o, nb))).length, mcq_under_4_options: mcq.filter((q) => q.options.length < 4).length, items: items.map(({ type, question, options, answer_index, answer, expected_answer, explanation }) => ({ type, question, options, answer_index, answer, expected_answer, explanation })) };
  appendFileSync(file, `${JSON.stringify(row)}\n`); console.log(nb, form, rep, row.generated_by, row.n_items, 'cut', row.options_cut, '/', row.options, 'template', row.template_stems, '/', row.n_mcq, row.ms);
}
app.stop();
