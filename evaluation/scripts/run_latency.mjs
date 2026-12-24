/** Part 4: chat speed with the real model, one request at a time, nothing else running.   node scripts/run_latency.mjs <label> [n=36] */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startApp, newUser, setupNotebook, chat, EVAL } from './app.mjs';
import { sleep } from './gemini.mjs';
import { quantile } from './stats.mjs';
const label = process.argv[2], N = Number(process.argv[3] || 36), Q = JSON.parse(readFileSync(join(EVAL, 'datasets/questions.json'))).filter((q) => q.split === 'dev').slice(0, N);
const app = await startApp({ port: 8134 }), rows = [];
for (const q of Q) { const u = await newUser(app.url, 'lat'); await setupNotebook(app.url, u, q.notebook); const r = await chat(app.url, u, `lat-${q.id}`, { message: q.q, course_tag: q.notebook, mode: 'answer' }); rows.push({ id: q.id, ttft_ms: r.ttft_ms, total_ms: r.total_ms, chars: r.answer.length, error: r.errors[0] || null }); await sleep(5000); }
app.stop();
const ok = rows.filter((r) => !r.error && r.ttft_ms), s = { n: ok.length, failed: rows.length - ok.length, when_utc: new Date().toISOString(), ttft_ms: { p50: quantile(ok.map((r) => r.ttft_ms), 0.5), p95: quantile(ok.map((r) => r.ttft_ms), 0.95), max: Math.max(...ok.map((r) => r.ttft_ms)) }, total_ms: { p50: quantile(ok.map((r) => r.total_ms), 0.5), p95: quantile(ok.map((r) => r.total_ms), 0.95), max: Math.max(...ok.map((r) => r.total_ms)) } };
writeFileSync(join(EVAL, 'results', label, 'latency.json'), JSON.stringify({ summary: s, rows }, null, 1)); console.log(s);
