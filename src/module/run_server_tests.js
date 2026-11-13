/**
 * End-to-end tests for the HTTP adapter (server.js) + dev adapters, using the scripted fake LLM.
 * Run: node --test run_server_tests.js   (or `npm test`)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createAppServer } from './server.js';
import { createMemoryStorage } from './dev_adapters/memory_storage.js';
import { createOpenAICompatibleClient, toWireMessages } from './dev_adapters/openai_compatible_client.js';
import { createFakeOpenAIServer } from './dev_adapters/fake_openai_server.js';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

async function withStack(fn, { storage = createMemoryStorage(), withLLM = true } = {}) {
  const fake = createFakeOpenAIServer();
  const llmUrl = await listen(fake.server);
  const app = createAppServer({
    storage,
    aiClient: withLLM ? createOpenAICompatibleClient({ baseUrl: `${llmUrl}/v1`, apiKey: 'test-key', model: 'fake' }) : null,
    userId: 'u_test',
  });
  const appUrl = await listen(app);
  try { await fn({ appUrl, fake }); }
  finally { app.close(); fake.server.close(); }
}

async function chat(appUrl, sessionId, body, headers = {}) {
  const res = await fetch(`${appUrl}/api/v1/sessions/${sessionId}/chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const text = await res.text();
  const packets = res.headers.get('content-type')?.startsWith('text/event-stream')
    ? text.split('\n\n').filter((b) => b.startsWith('data:')).map((b) => JSON.parse(b.slice(5)))
    : null;
  return { res, text, packets };
}

test('Server: plain text turn streams text_delta then done, and history is kept per session', async () => {
  await withStack(async ({ appUrl, fake }) => {
    const { res, packets } = await chat(appUrl, 'sess_a', { message: 'hello there' });
    assert.equal(res.status, 200);
    const text = packets.filter((p) => p.type === 'text_delta').map((p) => p.data.delta).join('');
    assert.equal(text, 'Echo: hello there');
    assert.equal(packets.at(-1).type, 'done');
    assert.equal(packets.at(-1).data.finish_reason, 'stop');
    assert.equal(fake.requests[0].headers.authorization, 'Bearer test-key');

    await chat(appUrl, 'sess_a', { message: 'second' });
    const roles = fake.requests[1].body.messages.map((m) => m.role);
    assert.deepEqual(roles, ['system', 'user', 'assistant', 'user']);
  });
});

test('Server: tool turn (flashcards, args streamed in pieces) emits tool_start/tool_end/ui_widget', async () => {
  await withStack(async ({ appUrl, fake }) => {
    const { packets } = await chat(appUrl, 'sess_b', { message: 'make flashcards', course_tag: 'CSC10014' });
    const types = packets.map((p) => p.type);
    assert.ok(types.includes('tool_start') && types.includes('tool_end'), types.join(','));
    const widget = packets.find((p) => p.type === 'ui_widget');
    assert.equal(widget.data.widget_type, 'flashcard_deck');
    assert.equal(widget.data.cards.length, 2);
    // second LLM step must carry assistant tool_calls + matching tool result in OpenAI wire format
    const msgs = fake.requests[1].body.messages;
    const asst = msgs.find((m) => m.role === 'assistant');
    const tool = msgs.find((m) => m.role === 'tool');
    assert.equal(asst.tool_calls[0].function.name, 'create_flashcards');
    assert.equal(tool.tool_call_id, asst.tool_calls[0].id);
    // Gemini rejects the step with HTTP 400 if thought_signature is dropped
    assert.deepEqual(asst.tool_calls[0].extra_content, { google: { thought_signature: 'sig_call_fc_1' } });
    assert.equal(packets.at(-1).type, 'done');
  });
});

test('Server: roadmap / dot-map / minigame widgets and the Pomodoro client_command reach the stream', async () => {
  await withStack(async ({ appUrl }) => {
    const pick = async (msg, type) => (await chat(appUrl, `s_${type}_${msg.split(' ')[1]}`, { message: msg })).packets.filter((p) => p.type === type);

    const [roadmap] = await pick('make roadmap', 'ui_widget');
    assert.equal(roadmap.data.widget_type, 'study_roadmap');
    assert.deepEqual(roadmap.data.nodes.map((n) => n.id), ['vars', 'loops', 'funcs']); // sorted by priority_rank

    const [map] = await pick('show map', 'ui_widget');
    assert.equal(map.data.widget_type, 'dot_map_canvas');
    assert.deepEqual(map.data.nodes, []); // memory storage has no knowledge graph yet

    const [game] = await pick('play game', 'ui_widget');
    assert.equal(game.data.widget_type, 'minigame_card');
    assert.equal(game.data.game_type, 'boss_quiz');

    const [cmd] = await pick('start focus', 'client_command');
    assert.equal(cmd.data.command, 'start_pomodoro');
    assert.equal(cmd.data.duration_minutes, 1);
    assert.equal(cmd.data.task_label, 'Read chapter 2');
  });
});

test('Server: validation, missing LLM config, CORS and 404', async () => {
  await withStack(async ({ appUrl }) => {
    const empty = await chat(appUrl, 'sess_c', { message: '   ' });
    assert.equal(empty.res.status, 400);
    assert.equal(JSON.parse(empty.text).error, 'Message is empty');

    const badId = await chat(appUrl, 'bad%20id', { message: 'hi' });
    assert.equal(badId.res.status, 400);

    const pre = await fetch(`${appUrl}/api/v1/sessions/x/chat`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:8765' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), 'http://localhost:8765');
    const evil = await fetch(`${appUrl}/api/v1/sessions/x/chat`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    assert.equal(evil.headers.get('access-control-allow-origin'), null);

    assert.equal((await fetch(`${appUrl}/nope`)).status, 404);
  });

  await withStack(async ({ appUrl }) => {
    const r = await chat(appUrl, 'sess_d', { message: 'hi' });
    assert.equal(r.res.status, 503);
    assert.equal(JSON.parse(r.text).error_code, 'LLM_NOT_CONFIGURED');
  }, { withLLM: false });
});

test('Server: exhausted quota ends the stream with a status:error packet (not a hung stream)', async () => {
  const storage = createMemoryStorage({ tokenLimit: 100 }); // below the 250-token pre-flight buffer
  await withStack(async ({ appUrl }) => {
    const { packets } = await chat(appUrl, 'sess_e', { message: 'hi' });
    assert.equal(packets.at(-1).type, 'status');
    assert.equal(packets.at(-1).data.state, 'error');
    assert.match(packets.at(-1).data.message, /quota/i);
  }, { storage });
});

test('Client adapter: drops tool messages whose assistant tool_call fell out of the window', () => {
  const wire = toWireMessages([
    { role: 'system', content: 's' },
    { role: 'tool', tool_call_id: 'gone', content: '{}' },
    { role: 'user', content: 'hi', session_id: 'x', tokens_used: 0 },
  ]);
  assert.deepEqual(wire, [{ role: 'system', content: 's' }, { role: 'user', content: 'hi' }]);
});
