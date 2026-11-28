/**
 * Shared helpers for the node:test suites (api_routes.test.js, llm_routing.test.js). Test-only.
 */

import http from 'node:http';
import { once } from 'node:events';
import { createAppServer } from './server.js';
import { createMemoryStorage } from './dev_adapters/memory_storage.js';
import { createRuntimeConfig } from './config/runtime_config.js';

export async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

/** Scripted OpenAI-compatible LLM: handler({model, messages, tools, headers}) -> {status?, error?, chunks?} */
export function createScriptedLLM(handler) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      requests.push({ headers: req.headers, body });
      const out = handler({ ...body, headers: req.headers }) || {};
      if (out.status && out.status !== 200) {
        res.writeHead(out.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: out.error || 'scripted failure' } }));
        return;
      }
      const chunks = out.chunks || [{ choices: [{ index: 0, delta: { content: `Echo from ${body.model}` } }] }];
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end([...chunks, { model: body.model, choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }]
        .map((c) => `data: ${JSON.stringify({ model: body.model, ...c })}\n\n`).join('') + 'data: [DONE]\n\n');
    });
  });
  return { server, requests };
}

export const text = (t) => ({ choices: [{ index: 0, delta: { content: t } }] });
export const toolCall = (id, name, args) => ({
  choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }],
});

/**
 * Boots server.js on memory storage. `settings` (app_settings) + `secrets` (Vault) are pre-seeded.
 * Returns {appUrl, storage, config, close}.
 */
export async function bootApp({ settings = {}, secrets = {}, configOpts = {}, aiClient = null } = {}) {
  const storage = createMemoryStorage();
  for (const [k, v] of Object.entries(settings)) await storage.setAppSetting(k, v);
  for (const [k, v] of Object.entries(secrets)) await storage.setSecret(k, v);
  const config = createRuntimeConfig({ storage, env: {}, warn: () => {}, ...configOpts });
  const app = createAppServer({
    storage, config, aiClient, userId: '00000000-0000-4000-8000-000000000001',
    signupEmailCheck: async (e) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? null : 'Enter a valid email'),
  });
  const appUrl = await listen(app);
  return { appUrl, storage, config, close: () => app.close() };
}

/** fetch wrapper: JSON body in/out, cookie header. → {status, json, text, headers} */
export async function call(appUrl, method, path, { body, cookie, headers = {}, raw } = {}) {
  const res = await fetch(appUrl + path, {
    method,
    headers: { ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const t = await res.text();
  let json = null;
  try { json = JSON.parse(t); } catch {}
  return { status: res.status, json, text: t, headers: res.headers, res };
}

export async function signUp(appUrl, email, name = 'Tester') {
  const r = await call(appUrl, 'POST', '/api/auth/signup', { body: { display_name: name, email, password: 'correct horse battery' } });
  if (r.status !== 201) throw new Error(`signup failed ${r.status} ${r.text}`);
  return { cookie: (r.headers.get('set-cookie') || '').split(';')[0], user: r.json.user };
}

/** POST a chat turn and parse the SSE packets. */
export async function chat(appUrl, sessionId, body, cookie) {
  const r = await call(appUrl, 'POST', `/api/v1/sessions/${sessionId}/chat`, { body, cookie });
  const packets = r.headers.get('content-type')?.startsWith('text/event-stream')
    ? r.text.split('\n\n').filter((b) => b.startsWith('data:')).map((b) => JSON.parse(b.slice(5)))
    : null;
  return { ...r, packets };
}
