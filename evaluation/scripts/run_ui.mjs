/**
 * Part 4, browser tests.   node scripts/run_ui.mjs <label> [runs=3]
 *  1. main journey in Chromium (real server and web page, local stand-in for the LLM, so it costs nothing and is repeatable)
 *  2. what the student sees when the LLM provider fails in four different ways
 *  3. axe (WCAG 2.x A/AA rules) on the main screens, desktop and phone width
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startApp, EVAL, SCRATCH } from './app.mjs';
import { sleep } from './gemini.mjs';
const require = createRequire(import.meta.url), { chromium } = require('playwright'), AXE = require.resolve('axe-core/axe.min.js');
const label = process.argv[2], RUNS = Number(process.argv[3] || 3), dir = join(EVAL, 'results', label); mkdirSync(dir, { recursive: true });
const out = { journey: [], failure_modes: [], axe: [] };
const fake = spawn(process.execPath, [join(EVAL, '../src/module/dev_adapters/fake_openai_server.js')], { env: { ...process.env, FAKE_LLM_PORT: '8011' }, stdio: 'ignore' });
const browser = await chromium.launch();
let n = 0;
const PDF = [join(EVAL, 'datasets/documents/os-lecture.pdf'), join(EVAL, 'datasets/documents/os-syllabus.pdf')];
async function signup(page, url) {
  n += 1; await page.setExtraHTTPHeaders({ 'X-Forwarded-For': `10.8.0.${n}` });
  await page.goto(url); await page.getByRole('tab', { name: 'New account' }).click();
  await page.fill('#signin-name', 'Eval Bot'); page.evalEmail = `ui-${Date.now()}-${n}@aura-eval.dev`; await page.fill('#signin-email', page.evalEmail); await page.fill('#signin-password', 'eval-only-password');
  await page.getByRole('button', { name: 'Create account without tour' }).click(); await page.waitForURL(/#\/today/);
}
async function notebook(page) {
  await page.locator('[data-tour="sidebar-new-notebook-btn"]').click();
  await page.getByPlaceholder('e.g. Cell Biology').fill('Operating Systems');
  await page.getByRole('button', { name: 'Create notebook' }).click(); await page.waitForURL(/#\/course\/board/);
}
const upload = async (page) => { await page.locator('input[type=file]').first().setInputFiles(PDF[0]); await page.getByText(/1 file\b/).first().waitFor(); };
const openChat = async (page) => { await page.getByRole('button', { name: /Study Chat/ }).first().click(); await page.getByPlaceholder(/Ask anything about/).waitFor(); };
const ask = async (page, q) => { await page.getByPlaceholder(/Ask anything about/).fill(q); await page.keyboard.press('Enter'); };

const STEPS = [
  ['sign up', async (p, u) => signup(p, u)],
  ['create notebook', notebook],
  ['upload a PDF', upload],
  ['ask in chat, reply shows', async (p) => { await openChat(p); await ask(p, 'Why does thrashing happen?'); await p.getByText(/Echo:/).first().waitFor(); }],
  ['ask for a quiz in chat, quiz card shows', async (p) => { await ask(p, 'Make a quiz about deadlock'); await p.getByRole('button', { name: 'Tightly coupled' }).first().waitFor(); }],
  ['flashcards from files', async (p) => { await p.getByRole('tab', { name: 'Flashcards' }).click(); await p.getByRole('button', { name: 'Generate from my files' }).click(); await p.getByRole('button', { name: /^Question:/ }).waitFor(); }],
  ['flip and rate a flashcard', async (p) => { await p.getByRole('button', { name: /^Question:/ }).click(); const r = p.waitForResponse((x) => /flashcard/.test(x.url()) && x.request().method() !== 'GET'); await p.getByRole('button', { name: 'Good', exact: true }).click(); if (!(await r).ok()) throw new Error('rating was refused'); }],
  ['quiz tab: build a set and answer', async (p) => { await p.getByRole('tab', { name: 'Quiz' }).click(); await p.getByRole('button', { name: 'Generate review set' }).first().click(); await p.getByRole('radiogroup', { name: /Question 1/ }).getByRole('radio').first().click(); }],
  ['weekly plan: draft and approve', async (p) => { await p.getByRole('button', { name: 'Weekly Plan' }).first().click(); await p.getByRole('button', { name: /Plan my week/ }).click(); await p.getByRole('button', { name: /Approve|Add .*(calendar|plan)|Save/i }).first().click(); }],
  ['reload keeps the notebook', async (p) => { await p.reload(); await p.getByRole('button', { name: 'Courses' }).first().click(); await p.getByText('Operating Systems').first().waitFor(); }],
  ['sign in again after the session is gone', async (p) => { await p.context().clearCookies(); await p.reload(); await p.getByRole('tab', { name: 'Sign in' }).click(); await p.fill('#signin-email', p.evalEmail); await p.fill('#signin-password', 'eval-only-password'); await p.getByRole('button', { name: 'Sign in to Today' }).click(); await p.getByRole('button', { name: 'Courses' }).first().click(); await p.getByText('Operating Systems').first().waitFor(); }],
];
const app = await startApp({ port: 8141, fake: true });
for (let run = 1; run <= RUNS; run += 1) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } }); page.setDefaultTimeout(12000);
  const pageErrors = []; page.on('pageerror', (e) => pageErrors.push(e.message));
  for (const [name, f] of STEPS) {
    const t0 = Date.now(); let error = null;
    try { await f(page, app.url); } catch (e) { error = e.message.split('\n')[0]; await page.screenshot({ path: join(SCRATCH, `e2e-${run}-${name.replace(/\W+/g, '_')}.png`) }); }
    out.journey.push({ run, step: name, pass: !error, ms: Date.now() - t0, ...(error ? { error } : {}) });
    if (error && /sign up|create notebook/.test(name)) break;
  }
  out.journey.push({ run, step: 'no uncaught page errors', pass: pageErrors.length === 0, ...(pageErrors.length ? { error: pageErrors.join(' | ').slice(0, 300) } : {}) });
  await page.close();
}

// axe
for (const [device, viewport] of [['desktop', { width: 1366, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport }); page.setDefaultTimeout(12000);
  const scan = async (screen) => { await sleep(1200); await page.addScriptTag({ path: AXE }).catch(async () => page.evaluate(require('node:fs').readFileSync(AXE, 'utf8')));
    const r = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
    out.axe.push({ device, screen, rules_passed: r.passes.length, violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, elements: v.nodes.length, example: v.nodes[0].html.slice(0, 160), detail: (v.nodes[0].failureSummary || '').replace(/\s+/g, ' ').slice(0, 220) })) }); };
  try {
    await page.goto(app.url); await page.getByRole('tab', { name: 'New account' }).waitFor(); await scan('sign in');
    await signup(page, app.url); await scan('today');
    if (device === 'phone') { await page.goto(`${app.url}/#/courses`); await sleep(500); }
    const opener = page.locator('[data-tour="sidebar-new-notebook-btn"]'); if (!(await opener.isVisible())) await page.locator('[data-tour="new-notebook-btn"], button:has-text("New notebook"), button:has-text("Create class notebook")').locator('visible=true').first().click(); else await opener.click();
    await page.getByPlaceholder('e.g. Cell Biology').fill('Operating Systems'); await page.getByRole('button', { name: 'Create notebook' }).click(); await page.waitForURL(/#\/course\/board/);
    await upload(page); await scan('notebook board');
    await openChat(page); await ask(page, 'Make a quiz about deadlock'); await page.getByRole('button', { name: 'Tightly coupled' }).first().waitFor(); await scan('chat');
    const base = page.url().replace('/chat/', '/TAB/');
    for (const [tab, s] of [['cards', 'flashcards'], ['quiz', 'quiz'], ['map', 'knowledge graph']]) { await page.goto(base.replace('TAB', tab)); await sleep(500); if (tab !== 'map') await page.getByRole('button', { name: tab === 'cards' ? 'Generate from my files' : 'Generate review set' }).first().click(); await scan(s); }
    await page.goto(`${app.url}/#/plan`); await scan('weekly plan');
  } catch (e) { out.axe.push({ device, screen: 'stopped', error: e.message.split('\n')[0] }); await page.screenshot({ path: join(SCRATCH, `axe-${device}.png`) }); }
  await page.close();
}
app.stop(); fake.kill();

// provider failures
const MODES = { 'provider down (connection refused)': null, 'HTTP 500': (q, r) => { r.writeHead(500); r.end('{"error":{"message":"internal"}}'); }, 'HTTP 429 rate limit': (q, r) => { r.writeHead(429); r.end('{"error":{"message":"quota"}}'); },
  'empty reply (stream ends without text)': (q, r) => { r.writeHead(200, { 'Content-Type': 'text/event-stream' }); r.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'); } };
let port = 8142;
for (const [mode, handler] of Object.entries(MODES)) {
  let stub = null, base = 'http://127.0.0.1:9/v1'; port += 1;
  if (handler) { stub = http.createServer((q, r) => { q.resume(); q.on('end', () => handler(q, r)); }).listen(8019); base = 'http://127.0.0.1:8019/v1'; }
  const a = await startApp({ port, llmBase: base }), page = await browser.newPage({ viewport: { width: 1366, height: 900 } }); page.setDefaultTimeout(12000);
  const row = { mode };
  try {
    await signup(page, a.url); await notebook(page); await upload(page); await openChat(page);
    await sleep(6000);                                  // earlier toasts are gone
    const t0 = Date.now(); await ask(page, 'Why does thrashing happen?');
    const note = page.locator('[data-sonner-toast], [role=alert], [role=status]').filter({ hasText: /busy|error|fail|unavailable|try again|wrong|problem|reach|unable|could ?n.t|empty/i });
    await note.first().waitFor({ timeout: 55000 }).catch(() => {});
    row.message_shown = (await note.count()) ? (await note.first().innerText()).replace(/\s+/g, ' ').slice(0, 200) : null; row.after_ms = Date.now() - t0;
    await sleep(500); row.chat_area = (await page.locator('[aria-label="Study conversation"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400);
    row.question_kept = row.chat_area.includes('Why does thrashing happen?') || (await page.getByPlaceholder(/Ask anything about/).inputValue()).includes('thrashing');
    await page.screenshot({ path: join(SCRATCH, `fail-${port}.png`) });
  } catch (e) { row.error = e.message.split('\n')[0]; }
  out.failure_modes.push(row); await page.close(); a.stop(); stub?.close();
}
await browser.close();
writeFileSync(join(dir, 'ui.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.journey.filter((j) => !j.pass || j.run === 1).map((j) => [j.run, j.step, j.pass, j.ms, j.error]), null, 0).replace(/\],/g, '],\n'));
console.log(JSON.stringify(out.failure_modes, null, 1)); console.log(out.axe.map((x) => `${x.device} ${x.screen}: ${x.error || x.violations.map((v) => `${v.id}(${v.impact},${v.elements})`).join(' ') || 'none'}`).join('\n'));
