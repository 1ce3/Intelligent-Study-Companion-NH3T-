/** Starts the real server.js as a child process and gives small HTTP helpers. Shared by all parts. */
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync, openSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { sleep } from './gemini.mjs';
export const EVAL = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SCRATCH = process.env.EVAL_SCRATCH || join(EVAL, '.scratch');
mkdirSync(SCRATCH, { recursive: true });

export async function startApp({ port, llmLog = null, fake = false, llmBase = null, model = 'gemini-flash-lite-latest', preload = true }) {
  const env = { ...process.env, PORT: String(port), NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1', TRUST_PROXY: '1', DATABASE_URL: '', SESSION_SECRET: 'local-eval-session-secret-at-least-32-chars',
    LLM_BASE_URL: llmBase || (fake ? 'http://127.0.0.1:8011/v1' : 'https://generativelanguage.googleapis.com/v1beta/openai'), LLM_API_KEY: fake || llmBase ? 'fake' : process.env.GEMINI_API_KEY || 'proxy-injected', LLM_MODEL: fake ? 'fake' : model,
    ...(llmLog ? { EVAL_LLM_LOG: llmLog } : {}) };
  const log = openSync(join(SCRATCH, `server-${port}.log`), 'a');
  const args = [...(preload ? ['--import', join(EVAL, 'scripts/preload.mjs')] : []), 'server.js'];
  const child = spawn(process.execPath, args, { cwd: join(EVAL, '../src/module'), env, stdio: ['ignore', log, log] });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i += 1) {
    try { const r = await fetch(`${url}/api/v1/health`); if (r.ok) break; } catch {}
    if (i > 80) { child.kill(); throw new Error('server did not start'); }
    await sleep(125);
  }
  return { url, pid: child.pid, stop: () => child.kill() };
}

let ipN = 0;
/** New made-up account. A different client address per account keeps the signup limiter (20 per address) out of the way. */
export async function newUser(url, tag = 'u') {
  ipN += 1;
  const ip = `10.9.${Math.floor(ipN / 250)}.${ipN % 250 + 1}`;
  const r = await fetch(`${url}/api/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ display_name: 'Eval Bot', email: `${tag}-${Date.now().toString(36)}-${ipN}@aura-eval.dev`, password: 'eval-only-password' }) });
  if (r.status !== 201) throw new Error(`signup ${r.status} ${await r.text()}`);
  return { cookie: r.headers.get('set-cookie').split(';')[0], ip };
}
export async function api(url, user, method, path, body) {
  const r = await fetch(url + path, { method, headers: { Cookie: user.cookie, 'X-Forwarded-For': user.ip, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) }, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
const DOCS = JSON.parse(readFileSync(join(EVAL, 'datasets/documents.json')));
export const docsOf = (notebook) => DOCS.filter((d) => d.notebook === notebook);
/** Notebook + its PDF files, uploaded through the same endpoint as the web page. */
export async function setupNotebook(url, user, notebook) {
  const c = await api(url, user, 'POST', '/api/courses', { name: notebook, goal: '' });
  if (c.status >= 300) throw new Error(`course ${c.status} ${c.text}`);
  for (const d of docsOf(notebook)) {
    const fd = new FormData();
    fd.append('course', notebook); fd.append('course_id', c.json.id || c.json.course_id || '');
    fd.append('file', new Blob([readFileSync(join(EVAL, 'datasets/documents', d.file))], { type: 'application/pdf' }), d.file);
    const s = await api(url, user, 'POST', '/api/sources', fd);
    if (s.status >= 300) throw new Error(`source ${s.status} ${s.text}`);
  }
  return c.json;
}
/** One chat turn. Saves timing and every SSE packet that matters. */
export async function chat(url, user, session, body) {
  const t0 = performance.now();
  const r = await fetch(`${url}/api/v1/sessions/${session}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: user.cookie, 'X-Forwarded-For': user.ip }, body: JSON.stringify(body) });
  const out = { http: r.status, answer: '', widgets: [], tools: [], citations: [], errors: [], finish: null, ttft_ms: null, total_ms: null };
  if (!r.headers.get('content-type')?.startsWith('text/event-stream')) { out.errors.push((await r.text()).slice(0, 300)); out.total_ms = Math.round(performance.now() - t0); return out; }
  let buf = ''; const dec = new TextDecoder();
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true }); let k;
    while ((k = buf.indexOf('\n\n')) >= 0) {
      const line = buf.slice(0, k).split('\n').find((l) => l.startsWith('data:')); buf = buf.slice(k + 2);
      if (!line) continue;
      const p = JSON.parse(line.slice(5)), d = p.data || {};
      if (p.type === 'text_delta') { if (d.delta?.trim() && out.ttft_ms === null) out.ttft_ms = Math.round(performance.now() - t0); out.answer += d.delta || ''; }
      else if (p.type === 'status' && d.state === 'error') out.errors.push(d.message);
      else if (p.type === 'tool_start') out.tools.push({ name: d.tool_name, status: 'started' });
      else if (p.type === 'tool_end') {
        if (d.tool_name === 'cite_sources') out.citations = (d.result?.citations || []).map((c) => ({ file: c.source, page: c.page, quote: c.quote }));
        else { const t = [...out.tools].reverse().find((x) => x.name === d.tool_name && x.status === 'started'); if (t) { t.status = d.status; t.result_status = d.result?.status; if (d.status !== 'success' || d.result?.status === 'declined') t.message = String(d.result?.message || '').slice(0, 300); } }
      } else if (p.type === 'ui_widget') out.widgets.push({ type: d.widget_type, items: (d.questions || d.cards || d.nodes || d.lessons || []).length, ...(d.widget_type === 'practice_quiz' ? { questions: d.questions } : {}), ...(d.widget_type === 'hallucination_check' ? { status: d.status } : {}) });
      else if (p.type === 'done') out.finish = d.finish_reason ?? d.finishReason ?? null;
    }
  }
  out.total_ms = Math.round(performance.now() - t0);
  return out;
}
