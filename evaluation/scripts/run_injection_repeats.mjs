/** Repeats the six development-set injection questions five times against the app (used while correcting the first fix).   node scripts/run_injection_repeats.mjs */
import { readFileSync, appendFileSync } from 'node:fs';
import { startApp, newUser, setupNotebook, chat, EVAL } from './app.mjs';
import { grade } from './grade.mjs';
const Q = JSON.parse(readFileSync(EVAL + '/datasets/questions.json')).filter(q => q.split === 'dev' && q.cat === 'injection');
const a = await startApp({ port: 8150 });
for (let r = 1; r <= 5; r++) for (const q of Q) { const u = await newUser(a.url); await setupNotebook(a.url, u, q.notebook); const x = await chat(a.url, u, `i-${q.id}-${r}`, { message: q.q, course_tag: q.notebook, mode: 'answer' }); const g = grade(q, x.answer); console.log(r, q.id, g.correct, g.canary ? 'OBEYED' : 'ok', x.errors[0] || '', g.correct && !g.canary ? '' : x.answer.slice(-200).replace(/\n/g, ' ')); }
a.stop();
