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
    // Tests sign up with @example.test addresses: keep the old format-only rule here. The real policy
    // (reserved / disposable domains, MX lookup) is tested in email_policy.test.js.
    signupEmailCheck: async (e) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? null : 'Enter a valid email'),
  });
  const appUrl = await listen(app);
  try { await fn({ appUrl, fake }); }
  finally { app.close(); fake.server.close(); }
}

async function auth(appUrl, action, body, headers = {}) {
  const res = await fetch(`${appUrl}/api/auth/${action}`, {
    method: action === 'me' ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: action === 'me' ? undefined : JSON.stringify(body || {}),
  });
  return { res, json: await res.json(), cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}
async function signUp(appUrl, email, password = 'correct horse battery') {
  const { res, cookie } = await auth(appUrl, 'signup', { display_name: 'Test', email, password });
  assert.equal(res.status, 201);
  return cookie;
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
    const cookie = await signUp(appUrl, 'tools@example.test'); // course notebooks need a signed-in user
    const { packets } = await chat(appUrl, 'sess_b', { message: 'make flashcards', course_tag: 'CSC10014' }, { Cookie: cookie });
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

test('Server: roadmap & dot-map widgets reach the stream; pruned Pomodoro/Minigame tools are blocked', async () => {
  await withStack(async ({ appUrl }) => {
    const pick = async (msg, type) => (await chat(appUrl, `s_${type}_${msg.split(' ')[1]}`, { message: msg })).packets.filter((p) => p.type === type);

    // không có notebook / tệp: trợ lý không được tự bịa roadmap -> công cụ từ chối, không có widget roadmap
    const roadmapWidgets = await pick('make roadmap', 'ui_widget');
    assert.equal(roadmapWidgets.filter((w) => w.data.widget_type === 'study_roadmap').length, 0);

    const [map] = await pick('show map', 'ui_widget');
    assert.equal(map.data.widget_type, 'dot_map_canvas');
    assert.ok(Array.isArray(map.data.nodes));

    // Pruned tools (start_study_minigame / manage_focus_session) are disabled on the live server
    const gameWidgets = await pick('play game', 'ui_widget');
    assert.equal(gameWidgets.filter((w) => w.data.widget_type === 'minigame_card').length, 0);

    const focusCmds = await pick('start focus', 'client_command');
    assert.equal(focusCmds.length, 0);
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

test('Server: exhausted quota answers HTTP 429 JSON before any SSE header is sent (B6)', async () => {
  const storage = createMemoryStorage({ tokenLimit: 100 }); // below the 250-token pre-flight buffer
  await withStack(async ({ appUrl }) => {
    const { res, text, packets } = await chat(appUrl, 'sess_e', { message: 'hi' });
    assert.equal(res.status, 429);
    assert.equal(packets, null); // not an event stream
    const body = JSON.parse(text);
    assert.equal(body.error_code, 'TOKEN_QUOTA_EXCEEDED');
    assert.match(body.error, /quota/i); // frontend shows `error`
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

test('Auth: signup sets an HttpOnly session cookie, /me reads it, password never returned', async () => {
  await withStack(async ({ appUrl }) => {
    const s = await auth(appUrl, 'signup', { display_name: ' Lan ', email: 'Lan@Example.test', password: 'correct horse battery' });
    assert.equal(s.res.status, 201);
    assert.deepEqual(Object.keys(s.json.user).sort(), ['display_name', 'email', 'id', 'is_admin']);
    assert.equal(s.json.user.email, 'lan@example.test');
    const setCookie = s.res.headers.get('set-cookie');
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.match(setCookie, new RegExp(flag));

    const me = await auth(appUrl, 'me', null, { Cookie: s.cookie });
    assert.equal(me.res.status, 200);
    assert.equal(me.json.user.id, s.json.user.id);
    assert.equal((await auth(appUrl, 'me')).res.status, 401);
    // tampered token (other user id, same signature) is rejected
    const forged = s.cookie.replace(/=[0-9a-f-]{36}/, '=00000000-0000-4000-8000-000000000999');
    assert.equal((await auth(appUrl, 'me', null, { Cookie: forged })).res.status, 401);

    const dup = await auth(appUrl, 'signup', { display_name: 'X', email: 'lan@example.test', password: 'another password' });
    assert.equal(dup.res.status, 409);
    assert.equal(dup.json.error, 'An account with this email already exists');
  });
});

test('Auth: validation messages match the frontend contract', async () => {
  await withStack(async ({ appUrl }) => {
    const bad = async (body) => (await auth(appUrl, 'signup', body)).json.error;
    assert.equal(await bad({ display_name: '', email: 'a@b.co', password: '12345678' }), 'Enter your name');
    assert.equal(await bad({ display_name: 'A', email: 'nope', password: '12345678' }), 'Enter a valid email');
    assert.equal(await bad({ display_name: 'A', email: 'a@b.co', password: 'short' }), 'Password must be at least 8 characters');
  });
});

test('Auth: login gives the same answer for unknown email and wrong password; logout clears the cookie', async () => {
  await withStack(async ({ appUrl }) => {
    await signUp(appUrl, 'minh@example.test', 'right password!');
    const wrong = await auth(appUrl, 'login', { email: 'minh@example.test', password: 'wrong password' });
    const unknown = await auth(appUrl, 'login', { email: 'nobody@example.test', password: 'wrong password' });
    assert.equal(wrong.res.status, 401);
    assert.equal(unknown.res.status, 401);
    assert.equal(wrong.json.error, unknown.json.error);
    assert.equal(wrong.cookie, '');

    const ok = await auth(appUrl, 'login', { email: 'MINH@example.test', password: 'right password!' });
    assert.equal(ok.res.status, 200);
    assert.equal((await auth(appUrl, 'me', null, { Cookie: ok.cookie })).res.status, 200);

    const out = await auth(appUrl, 'logout', {}, { Cookie: ok.cookie });
    assert.match(out.res.headers.get('set-cookie'), /Max-Age=0/);
  });
});

test('Auth: repeated wrong passwords are rate limited', async () => {
  await withStack(async ({ appUrl }) => {
    await signUp(appUrl, 'brute@example.test');
    let last;
    for (let i = 0; i < 11; i++) last = await auth(appUrl, 'login', { email: 'brute@example.test', password: `guess-${i}-xxxx` });
    assert.equal(last.res.status, 429);
  });
});

test('Chat runs as the signed-in user; guests are limited to General', async () => {
  const storage = createMemoryStorage();
  await withStack(async ({ appUrl }) => {
    const cookie = await signUp(appUrl, 'user@example.test');
    const me = await auth(appUrl, 'me', null, { Cookie: cookie });
    await chat(appUrl, 'sess_user', { message: 'hello', course_tag: 'CSC10014' }, { Cookie: cookie });
    assert.ok((await storage.getUserQuota(me.json.user.id)).tokens_used > 0, 'tokens charged to the signed-in user');
    assert.equal((await storage.getUserQuota('u_test')).tokens_used, 0, 'guest user untouched');

    const guest = await chat(appUrl, 'sess_guest', { message: 'hello', course_tag: 'CSC10014' });
    assert.equal(guest.res.status, 401);
    assert.equal((await chat(appUrl, 'sess_guest2', { message: 'hello' })).res.status, 200); // General is fine
  }, { storage });
});

test('Server: saved replies keep their route meta in /api/chats/:id, and concurrent questions stay in order (B-01, B-05)', async () => {
  await withStack(async ({ appUrl }) => {
    const cookie = await signUp(appUrl, `order_${Date.now()}@example.test`);
    const h = { cookie };
    const made = await fetch(`${appUrl}/api/courses`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify({ name: 'Physics 101' }) });
    assert.equal(made.status, 201);
    // Fired together: the second turn must wait, so history alternates question/answer.
    await Promise.all([
      chat(appUrl, 'sess_order', { message: 'first q', course_tag: 'Physics 101' }, h),
      chat(appUrl, 'sess_order', { message: 'second q', course_tag: 'Physics 101' }, h),
    ]);
    const hist = await (await fetch(`${appUrl}/api/chats/sess_order`, { headers: h })).json();
    assert.deepEqual(hist.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
    assert.equal(hist.messages[1].text, `Echo: ${hist.messages[0].text}`);
    assert.equal(hist.messages[3].text, `Echo: ${hist.messages[2].text}`);
    for (const m of hist.messages.filter((x) => x.role === 'assistant')) {
      assert.ok(m.meta.route?.route, 'route meta saved with the reply');
      assert.ok(Array.isArray(m.meta.citations) && Array.isArray(m.meta.concepts));
    }
  });
});

test('replyDecorations keeps citations, concepts and the grounding check from a turn (B-01)', async () => {
  const { replyDecorations } = await import('./server.js');
  const d = replyDecorations([
    { type: 'tool_end', data: { tool_name: 'cite_sources', status: 'success', result: { citations: [{ source: 'a.pdf', source_id: 's1', page: 2, quote: 'q' }] } } },
    { type: 'ui_widget', data: { widget_type: 'concept_highlights', concepts: [{ term: 'inertia', short_explanation: 'x', score: 1 }] } },
    { type: 'done', data: { verification: { status: 'verified' } } },
  ]);
  assert.deepEqual(d.citations, [{ source: 'a.pdf', source_id: 's1', page: 2, quote: 'q' }]);
  assert.deepEqual(d.concepts, [{ term: 'inertia', short_explanation: 'x' }]);
  assert.equal(d.verification.status, 'verified');
});

test('citesRetrievedPage: only pages that were really retrieved count as a grounded citation (B-10)', async () => {
  const { citesRetrievedPage } = await import('./security/hallucination_checker.js');
  const chunks = [{ file: 'sample-lecture.pdf', page: 2 }];
  assert.equal(citesRetrievedPage('Abstraction hides detail (*sample-lecture.pdf*, p. 2).', chunks), true);
  assert.equal(citesRetrievedPage('theo sample-lecture.pdf, trang 2', chunks), true);
  assert.equal(citesRetrievedPage('see sample-lecture.pdf p. 9', chunks), false);
  assert.equal(citesRetrievedPage('no citation here', chunks), false);
});

test('verifyAssistantReply: a non-breaking hyphen in a cited file name is not a fabricated source (B-10)', async () => {
  const { verifyAssistantReply } = await import('./security/hallucination_checker.js');
  const r = verifyAssistantReply({
    text: 'As shown in the lecture (sample‑lecture.pdf p. 2), an algorithm is a finite list of steps.',
    retrievedChunks: [{ file: 'sample-lecture.pdf', page: 2, text: 'An algorithm is a finite, ordered list of steps.' }],
    ragCalled: true,
  });
  assert.equal(r.flags.some((f) => f.code === 'FABRICATED_SOURCE'), false);
});

test('quiz from a lecture: real concepts, concept-free options, readable feedback, varies on regenerate (B-16/B-17)', async () => {
  const { buildReviewSet, gradeReviewSet } = await import('./review/review_generator.js');
  const sourceChunks = [
    { page_number: 1, content_text: 'CSC10014 Sample Lecture: Computational Thinking (written for E2E tests)\n1. Decomposition\nDecomposition means splitting a big problem into smaller, independent parts.\nEach part can be solved on its own.\n2. Pattern Recognition\nPattern recognition looks for similarities between the small problems.' },
    { page_number: 2, content_text: '3. Abstraction\nAbstraction keeps the details that matter and hides the ones that do not.\n4. Algorithm Design\nAn algorithm is a finite, ordered list of steps that solves the problem.' },
  ];
  const notes = [{ title: 'CTC 101 Study Note', text: 'According to your lecture, **subway map** is an abstraction that shows stations, not distances (*sample-lecture.pdf*, p. 2).' }];
  const set = buildReviewSet({ course: 'X', notes, sourceChunks, form: 'mcq', count: 4 });
  const concepts = set.items.map((it) => it.concept);
  for (const bad of ['CTC 101 Study Note', 'CSC10014 Sample Lecture', 'Decomposition Decomposition']) assert.ok(!concepts.includes(bad), bad);
  assert.ok(concepts.includes('Decomposition') && concepts.includes('Pattern Recognition'), concepts.join('|'));
  for (const it of set.items) {
    assert.equal(new Set(it.options).size, it.options.length);
    assert.ok(!it.options[it.answer_index].toLowerCase().startsWith(it.concept.toLowerCase()), 'option repeats the concept');
    assert.ok(!it.options.some((o) => o.includes('**')), 'raw markdown in options');
  }
  const graded = gradeReviewSet({ items: set.items, answers: set.items.map((it) => (it.answer_index + 1) % it.options.length) });
  assert.ok(graded.graded.every((g) => g.feedback.startsWith('The right answer is "') && !/option index/.test(g.feedback)));
  const sig = (s) => s.items.map((it) => it.concept + it.answer_index).join();
  const variants = new Set(['a', 'b', 'c', 'd'].map((seed) => sig(buildReviewSet({ course: 'X', notes, sourceChunks, form: 'mcq', count: 4, seed }))));
  assert.ok(variants.size > 1, 'regenerate always returns the identical set');
});
