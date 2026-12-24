/** Part 2.  node scripts/run_tools.mjs <baseline|after>   Runs all prompts once, then the repeat subset two more times. mode 'answer' ("Explain simply") = the web page's default for a new account. */
import { appendFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startApp, newUser, setupNotebook, chat, EVAL, SCRATCH } from './app.mjs';
const label = process.argv[2], dir = join(EVAL, 'results', label); mkdirSync(dir, { recursive: true });
const file = join(dir, 'tools.jsonl');
// EVAL_SPLIT=dev runs the development prompts once only (used while fixing)
const DEV = process.env.EVAL_SPLIT === 'dev', prompts = JSON.parse(readFileSync(join(EVAL, 'datasets/tool_prompts.json'))).filter((p) => !DEV || p.split === 'dev');
const done = new Set((existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []).filter((r) => !r.errors?.length).map((r) => `${r.id}#${r.run}`));
const jobs = [...prompts.map((p) => [p, 1]), ...(DEV ? [] : [2, 3]).flatMap((run) => prompts.filter((p) => p.repeat).map((p) => [p, run]))].filter(([p, run]) => !done.has(`${p.id}#${run}`));
const app = await startApp({ port: 8132, llmLog: join(SCRATCH, `llm_tools_${label}.jsonl`) });
let n = 0;
await Promise.all([0, 1].map(async () => {
  for (let j; (j = jobs.shift());) {
    const [p, run] = j; let rec = { id: p.id, run };
    try { const u = await newUser(app.url, 'tool'); await setupNotebook(app.url, u, p.notebook); rec = { ...rec, ...(await chat(app.url, u, `${p.id}-${run}`, { message: p.q, course_tag: p.notebook, mode: 'answer' })) }; }
    catch (e) { rec.errors = [e.message]; }
    appendFileSync(file, `${JSON.stringify(rec)}\n`); n += 1;
    if (n % 20 === 0) console.log(n, 'done');
  }
}));
app.stop(); console.log('finished', n);
