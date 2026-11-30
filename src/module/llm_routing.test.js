/**
 * Runtime config (app_settings + Vault, 60 s TTL, .env fallback), per-turn routing, fallback retry,
 * system-prompt context and the record_learning_note tool – end to end through server.js against a
 * scripted OpenAI-compatible fake. Run: node --test llm_routing.test.js  (part of `npm test`)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStorage } from './dev_adapters/memory_storage.js';
import { createRuntimeConfig } from './config/runtime_config.js';
import { ruleRole } from './config/llm_router.js';
import { bootApp, call, chat, signUp, listen, createScriptedLLM, text, toolCall } from './test_helpers.js';

const KEY_A = 'gsk_test_key_AAAA_never_leak_1111';
const KEY_B = 'sk-or-test_key_BBBB_never_leak_2222';

function settingsFor(llmUrl, routes) {
  return {
    llm_providers: {
      fast: { kind: 'openai_compatible', base_url: `${llmUrl}/v1`, secret_name: 'provider:fast:api_key' },
      deep: { kind: 'openai_compatible', base_url: `${llmUrl}/v1`, secret_name: 'provider:deep:api_key' },
      dead: { kind: 'openai_compatible', base_url: 'http://127.0.0.1:9/v1', secret_name: 'provider:fast:api_key' },
    },
    llm_routes: routes,
  };
}
const SECRETS = { 'provider:fast:api_key': KEY_A, 'provider:deep:api_key': KEY_B };

async function withLLM(handler, fn) {
  const llm = createScriptedLLM(handler);
  const llmUrl = await listen(llm.server);
  try { await fn({ llm, llmUrl }); } finally { llm.server.close(); }
}

test('runtime config: DB first, cached for the TTL, reload after it; missing DB config falls back to .env with a warning naming the key only', async () => {
  const storage = createMemoryStorage();
  let t = 0;
  const warnings = [];
  const env = { LLM_BASE_URL: 'https://env.example/v1', LLM_API_KEY: 'env-key-SECRET-zzzz', LLM_MODEL: 'env-model' };
  const cfg = createRuntimeConfig({ storage, env, ttlMs: 60_000, now: () => t, warn: (m) => warnings.push(m) });

  const first = await cfg.get();
  assert.equal(first.source, 'env');
  assert.equal(first.routes.default.model, 'env-model');
  assert.ok(warnings.some((w) => w.includes('llm_providers')));
  assert.ok(warnings.every((w) => !w.includes('env-key-SECRET')), 'warning never contains a value');

  await storage.setSecret('provider:fast:api_key', KEY_A);
  await storage.setAppSetting('llm_providers', { fast: { kind: 'openai_compatible', base_url: 'https://a.dev/v1', secret_name: 'provider:fast:api_key' } });
  await storage.setAppSetting('llm_routes', { default: { provider: 'fast', model: 'model-1' } });
  t = 59_000;
  assert.equal((await cfg.get()).source, 'env', 'still cached inside the TTL');
  t = 61_000;
  const fresh = await cfg.get();
  assert.equal(fresh.source, 'db');
  assert.equal(fresh.routes.default.model, 'model-1');

  // provider whose Vault secret is missing is dropped, and the warning names the secret, not a value
  await storage.setAppSetting('llm_routes', { default: { provider: 'fast', model: 'model-1' }, quiz: { provider: 'ghost', model: 'm' } });
  await storage.setAppSetting('llm_providers', {
    fast: { kind: 'openai_compatible', base_url: 'https://a.dev/v1', secret_name: 'provider:fast:api_key' },
    ghost: { kind: 'openai_compatible', base_url: 'https://g.dev/v1', secret_name: 'provider:ghost:api_key' },
  });
  cfg.invalidate();
  const c = await cfg.get();
  assert.ok(!c.routes.quiz);
  assert.ok(warnings.some((w) => w.includes('provider:ghost:api_key')));
});

test('router rules map common study requests to roles', () => {
  assert.equal(ruleRole('Make me 10 flashcards on cells'), 'quiz');
  assert.equal(ruleRole('Quiz me on chapter 3'), 'quiz');
  assert.equal(ruleRole('Build a study plan for my finals'), 'planning');
  assert.equal(ruleRole('Why does this python function crash?'), 'code');
  assert.equal(ruleRole('Find the derivative of x^2 sin x'), 'reasoning');
  assert.equal(ruleRole('hello!'), null);
});

test('chat uses the routed model; an admin model change applies on the next chat without restart; route packet + meta stored; keys only in the Authorization header', async () => {
  await withLLM(() => ({}), async ({ llm, llmUrl }) => {
    const app = await bootApp({
      settings: settingsFor(llmUrl, { default: { provider: 'fast', model: 'fast-v1' }, quiz: { provider: 'deep', model: 'quiz-v1' } }),
      secrets: SECRETS,
    });
    try {
      const u = await signUp(app.appUrl, 'r@example.test');
      app.storage.setAdmin(u.user.id);

      const a = await chat(app.appUrl, 's1', { message: 'hello there' }, u.cookie);
      assert.equal(llm.requests.at(-1).body.model, 'fast-v1');
      assert.equal(llm.requests.at(-1).headers.authorization, `Bearer ${KEY_A}`);
      const route = a.packets.find((p) => p.type === 'route');
      assert.deepEqual(route.data, { route: 'default', model: 'fast-v1', provider: 'fast', fallback_used: false });
      assert.equal(a.packets.at(-1).type, 'done');
      assert.ok(!a.text.includes(KEY_A) && !a.text.includes(KEY_B), 'no key in the SSE stream');
      const meta = app.storage.getTurnMeta('s1');
      assert.equal(meta.model, 'fast-v1');
      assert.equal(meta.tokens.total, 15);

      await chat(app.appUrl, 's1', { message: 'quiz me on cells' }, u.cookie);
      assert.equal(llm.requests.at(-1).body.model, 'quiz-v1');
      assert.equal(llm.requests.at(-1).headers.authorization, `Bearer ${KEY_B}`);

      // admin switches the default model -> next chat uses it (cache invalidated on write; TTL bounds it anyway)
      const put = await call(app.appUrl, 'PUT', '/api/admin/settings', { cookie: u.cookie,
        body: { llm_routes: { default: { provider: 'fast', model: 'fast-v2' }, quiz: { provider: 'deep', model: 'quiz-v1' } } } });
      assert.equal(put.status, 200);
      await chat(app.appUrl, 's1', { message: 'hello again' }, u.cookie);
      assert.equal(llm.requests.at(-1).body.model, 'fast-v2');

      // explicit pick from the chat model menu wins over rules
      await chat(app.appUrl, 's2', { message: 'quiz me', model: 'default' }, u.cookie);
      assert.equal(llm.requests.at(-1).body.model, 'fast-v2');

      const models = await call(app.appUrl, 'GET', '/api/models');
      assert.deepEqual(models.json.map((m) => m.id), ['auto', 'default', 'quiz']);
      assert.ok(!models.text.includes(llmUrl), 'no provider URL in /api/models');
    } finally { app.close(); }
  });
});

test('provider error before any output -> one retry on the fallback route; meta says fallback_used', async () => {
  await withLLM(({ model }) => (model === 'flaky' ? { status: 503, error: 'overloaded' } : {}), async ({ llm, llmUrl }) => {
    const app = await bootApp({
      settings: settingsFor(llmUrl, {
        default: { provider: 'fast', model: 'steady' },
        reasoning: { provider: 'deep', model: 'flaky', fallback: 'default' },
        code: { provider: 'dead', model: 'unreachable' },           // connection refused -> default
      }),
      secrets: SECRETS,
    });
    try {
      const u = await signUp(app.appUrl, 'f@example.test');
      const r = await chat(app.appUrl, 's3', { message: 'prove the theorem' }, u.cookie);
      assert.deepEqual(llm.requests.slice(-2).map((q) => q.body.model), ['flaky', 'steady']);
      assert.match(r.packets.filter((p) => p.type === 'text_delta').map((p) => p.data.delta).join(''), /Echo from steady/);
      assert.equal(r.packets.find((p) => p.type === 'route').data.fallback_used, true);
      assert.equal(app.storage.getTurnMeta('s3').route, 'default');

      const c = await chat(app.appUrl, 's4', { message: 'debug my python code' }, u.cookie);
      assert.match(c.packets.filter((p) => p.type === 'text_delta').map((p) => p.data.delta).join(''), /Echo from steady/);
    } finally { app.close(); }
  });
});

test('rate limit (429) -> waits the time the provider asks for and retries the same route once; no raw provider text for the student', async () => {
  let calls = 0;
  await withLLM(() => (++calls === 1 ? { status: 429, error: 'Rate limit reached for model on tokens per minute (TPM): Limit 8000. Please try again in 0.1s. org_secret123' } : {}), async ({ llm, llmUrl }) => {
    const app = await bootApp({ settings: settingsFor(llmUrl, { default: { provider: 'fast', model: 'steady' } }), secrets: SECRETS });
    try {
      const u = await signUp(app.appUrl, 'rl@example.test');
      const r = await chat(app.appUrl, 's_rl', { message: 'hello there' }, u.cookie);
      assert.deepEqual(llm.requests.map((q) => q.body.model), ['steady', 'steady']);
      assert.match(r.packets.filter((p) => p.type === 'text_delta').map((p) => p.data.delta).join(''), /Echo from steady/);
      assert.equal(r.packets.find((p) => p.type === 'route').data.fallback_used, false);
    } finally { app.close(); }
  });
  // still limited after the retry -> a plain message, never the provider's org / plan details
  await withLLM(() => ({ status: 429, error: 'Rate limit reached. Please try again in 0.1s. org_secret123' }), async ({ llmUrl }) => {
    const app = await bootApp({ settings: settingsFor(llmUrl, { default: { provider: 'fast', model: 'steady' } }), secrets: SECRETS });
    try {
      const u = await signUp(app.appUrl, 'rl2@example.test');
      const r = await chat(app.appUrl, 's_rl2', { message: 'hello there' }, u.cookie);
      const all = JSON.stringify(r.packets) + (r.text || '');
      assert.ok(!all.includes('org_secret123'), 'provider details leaked');
      assert.match(all, /busy right now/);
    } finally { app.close(); }
  });
});

test('system prompt carries global + notebook instructions and course notes; record_learning_note writes notes only when memory is on', async () => {
  let script = () => ({});
  await withLLM((req) => script(req), async ({ llm, llmUrl }) => {
    const app = await bootApp({ settings: settingsFor(llmUrl, { default: { provider: 'fast', model: 'm' } }), secrets: SECRETS });
    try {
      const u = await signUp(app.appUrl, 'n@example.test');
      const prefs = (await call(app.appUrl, 'GET', '/api/me/preferences', { cookie: u.cookie })).json;
      await call(app.appUrl, 'PUT', '/api/me/preferences', { cookie: u.cookie, body: { ...prefs, instructions: 'Always answer briefly.' } });
      const c = (await call(app.appUrl, 'POST', '/api/courses', { cookie: u.cookie, body: { name: 'Calculus' } })).json;
      await call(app.appUrl, 'PUT', `/api/courses/${c.id}/instructions`, { cookie: u.cookie, body: { text: 'Show every step.' } });
      await app.storage.addCourseNote(u.user.id, c.id, { kind: 'concept', text: 'Struggles with the chain rule' });

      // the model records a note when asked to
      script = ({ messages }) => (messages.at(-1).role === 'tool'
        ? { chunks: [text('Noted!')] }
        : { chunks: [toolCall('call_note_1', 'record_learning_note', { kind: 'preference', text: 'Likes worked examples' })] });
      const r = await chat(app.appUrl, 's5', { message: 'I learn best from worked examples', course_tag: 'Calculus' }, u.cookie);
      const system = llm.requests.at(-2).body.messages[0].content;
      assert.match(system, /Always answer briefly\./);
      assert.match(system, /Show every step\./);
      assert.match(system, /\[concept\] Struggles with the chain rule/);
      assert.match(system, /call record_learning_note/);
      assert.ok(llm.requests.at(-2).body.tools.some((t) => t.function.name === 'record_learning_note'));
      assert.equal(r.packets.find((p) => p.type === 'tool_end').data.result.status, 'recorded');
      const notes = (await call(app.appUrl, 'GET', `/api/courses/${c.id}/notes`, { cookie: u.cookie })).json.items;
      assert.deepEqual(notes.map((n) => n.text).sort(), ['Likes worked examples', 'Struggles with the chain rule']);

      // memory off: prompt says so and the tool refuses
      await call(app.appUrl, 'PUT', `/api/courses/${c.id}/notes`, { cookie: u.cookie, body: { enabled: false } });
      const off = await chat(app.appUrl, 's6', { message: 'remember that I like graphs', course_tag: 'Calculus' }, u.cookie);
      assert.match(llm.requests.at(-2).body.messages[0].content, /Memory is OFF/);
      assert.equal(off.packets.find((p) => p.type === 'tool_end').data.result.status, 'skipped');
      assert.equal((await call(app.appUrl, 'GET', `/api/courses/${c.id}/notes`, { cookie: u.cookie })).json.items.length, 2);

      // General chat: tool cannot write anywhere
      const gen = await chat(app.appUrl, 's7', { message: 'note this' }, u.cookie);
      assert.equal(gen.packets.find((p) => p.type === 'tool_end').data.result.status, 'skipped');
      assert.doesNotMatch(llm.requests.at(-2).body.messages[0].content, /Show every step/);
    } finally { app.close(); }
  });
});

test('no LLM configured anywhere -> chat answers 503, health says not configured', async () => {
  const app = await bootApp();
  try {
    const r = await chat(app.appUrl, 's8', { message: 'hi' });
    assert.equal(r.status, 503);
    const h = await call(app.appUrl, 'GET', '/api/v1/health');
    assert.deepEqual(h.json, { ok: true, llm_configured: false, config_source: 'none' });
  } finally { app.close(); }
});
