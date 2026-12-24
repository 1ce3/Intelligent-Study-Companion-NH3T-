/**
 * Part 4: load on the API (autocannon) and Lighthouse on the sign-in page.   node scripts/run_load.mjs <label>
 * Local container, in-memory storage, no LLM calls (a stand-in answers), so this measures our own server only.
 */
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startApp, newUser, setupNotebook, api, EVAL, SCRATCH } from './app.mjs';
const autocannon = createRequire(import.meta.url)('autocannon'), label = process.argv[2], out = { machine: `${cpus().length} cores, Node ${process.version}, local container, in-memory storage`, load: [], lighthouse: [] };
const app = await startApp({ port: 8135, fake: true }), u = await newUser(app.url, 'load'); await setupNotebook(app.url, u, 'Operating Systems');
const headers = { Cookie: u.cookie, 'Content-Type': 'application/json' }, today = new Date().toISOString().slice(0, 10);
const targets = [['GET /api/v1/health', 'GET', '/api/v1/health'], ['GET /api/courses', 'GET', '/api/courses'], ['GET /api/sources', 'GET', '/api/sources'], ['GET / (web page)', 'GET', '/'], ['POST /api/review/generate (no LLM)', 'POST', '/api/review/generate', { course: 'Operating Systems', form: 'mcq', count: 8 }]];
for (const [name, method, path, body] of targets) for (const connections of [1, 10, 50]) {
  const probe = await api(app.url, u, method, path, body); if (probe.status >= 300) { out.load.push({ name, connections, error: `status ${probe.status}` }); continue; }
  const r = await autocannon({ url: app.url + path, method, headers, body: body && JSON.stringify(body), connections, duration: 8 });
  out.load.push({ name, connections, requests: r.requests.total, req_per_s: Math.round(r.requests.average), p50_ms: r.latency.p50, p97_5_ms: r.latency.p97_5, p99_ms: r.latency.p99, non_2xx: r.non2xx, errors: r.errors });
  console.log(out.load.at(-1));
}
app.stop();
const site = await startApp({ port: 8136, fake: true });
for (const preset of ['mobile', 'desktop']) for (let i = 1; i <= 3; i += 1) {
  const f = join(SCRATCH, `lh-${preset}-${i}.json`);
  try { execFileSync(join(EVAL, 'node_modules/.bin/lighthouse'), [site.url, '--quiet', '--output=json', `--output-path=${f}`, '--chrome-path=/opt/pw-browsers/chromium', '--chrome-flags=--headless --no-sandbox', ...(preset === 'desktop' ? ['--preset=desktop'] : [])], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
    const j = JSON.parse(readFileSync(f)); out.lighthouse.push({ preset, run: i, scores: Object.fromEntries(Object.entries(j.categories).map(([k, v]) => [k, Math.round(v.score * 100)])), fcp_ms: Math.round(j.audits['first-contentful-paint'].numericValue), lcp_ms: Math.round(j.audits['largest-contentful-paint'].numericValue), tbt_ms: Math.round(j.audits['total-blocking-time'].numericValue), cls: +j.audits['cumulative-layout-shift'].numericValue.toFixed(3), transfer_kb: Math.round(j.audits['total-byte-weight'].numericValue / 1024) });
  } catch (e) { out.lighthouse.push({ preset, run: i, error: String(e.stderr || e.message).slice(0, 300) }); }
  console.log(JSON.stringify(out.lighthouse.at(-1)));
}
site.stop(); writeFileSync(join(EVAL, 'results', label, 'load.json'), JSON.stringify(out, null, 1));
