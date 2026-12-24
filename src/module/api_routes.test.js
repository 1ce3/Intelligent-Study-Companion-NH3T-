/**
 * REST routes (api_routes.js) on memory storage: auth gates, ownership, admin, bookmarks, roadmap,
 * sources (+ content), notes, preferences. Run: node --test api_routes.test.js  (part of `npm test`)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, call, signUp } from './test_helpers.js';

const SECRET = 'sk-test-THIS-MUST-NEVER-LEAK-9f3a';

async function withApp(fn, opts) {
  const app = await bootApp(opts);
  try { await fn(app); } finally { app.close(); }
}

/** multipart body for POST /api/sources */
function multipart(fields, file) {
  const b = '----scTestBoundary';
  const parts = Object.entries(fields).map(([k, v]) => `--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
  const head = `--${b}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`;
  return {
    raw: Buffer.concat([Buffer.from(parts.join('') + head), Buffer.from(file.data), Buffer.from(`\r\n--${b}--\r\n`)]),
    headers: { 'Content-Type': `multipart/form-data; boundary=${b}` },
  };
}

/** Smallest valid one-page PDF with a text layer ("Hello PDF page one"). */
function tinyPdf(textLine = 'Hello PDF page one') {
  const stream = `BT /F1 18 Tf 72 720 Td (${textLine}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test('Guests get 401 on every personal route; unknown paths 404; wrong method 405', async () => {
  await withApp(async ({ appUrl }) => {
    for (const [m, p] of [['GET', '/api/me/preferences'], ['GET', '/api/courses'], ['GET', '/api/bookmarks'], ['GET', '/api/sources'],
      ['GET', '/api/me/layout'], ['GET', '/api/me/avatar'], ['DELETE', '/api/courses/x/notes/y'], ['PATCH', '/api/roadmap/nodes/x'],
      ['GET', '/api/admin/settings'], ['PUT', '/api/admin/settings'], ['PUT', '/api/admin/secrets/provider:groq:api_key']]) {
      assert.equal((await call(appUrl, m, p)).status, 401, `${m} ${p}`);
    }
    assert.equal((await call(appUrl, 'GET', '/api/nope')).status, 404);
    const { cookie } = await signUp(appUrl, 'a@example.test');
    assert.equal((await call(appUrl, 'POST', '/api/me/preferences', { cookie, body: {} })).status, 405);
  });
});

test('Signup creates the default preferences row; PUT validates; display_name feeds /me', async () => {
  await withApp(async ({ appUrl }) => {
    const { cookie } = await signUp(appUrl, 'p@example.test', 'Lan');
    const g = await call(appUrl, 'GET', '/api/me/preferences', { cookie });
    assert.equal(g.status, 200);
    assert.equal(g.json.profile.display_name, 'Lan');
    assert.equal(g.json.study.session_minutes, 45);
    assert.equal(g.json.instructions, '');

    const prefs = { ...g.json, profile: { ...g.json.profile, display_name: 'Lan N.' }, instructions: 'Answer in Vietnamese.' };
    assert.equal((await call(appUrl, 'PUT', '/api/me/preferences', { cookie, body: prefs })).status, 200);
    assert.equal((await call(appUrl, 'GET', '/api/me/preferences', { cookie })).json.instructions, 'Answer in Vietnamese.');
    assert.equal((await call(appUrl, 'GET', '/api/auth/me', { cookie })).json.user.display_name, 'Lan N.');

    for (const broken of [
      { ...prefs, study: { ...prefs.study, session_minutes: 50 } },
      { ...prefs, study: { ...prefs.study, availability: [['night']] } },
      { ...prefs, confidence: { Physics: 9 } },
      { ...prefs, instructions: 'x'.repeat(2001) },
      { ...prefs, profile: { display_name: '' } },
    ]) {
      const r = await call(appUrl, 'PUT', '/api/me/preferences', { cookie, body: broken });
      assert.equal(r.status, 400, JSON.stringify(r.json));
      assert.ok(r.json.error);
    }
  });
});

test('Layout and avatar round-trip with validation', async () => {
  await withApp(async ({ appUrl }) => {
    const { cookie } = await signUp(appUrl, 'l@example.test');
    assert.equal((await call(appUrl, 'GET', '/api/me/layout', { cookie })).json, null);
    const layout = { main: ['upnext', 'today'], side: ['notebooks'], hidden: ['stats'] };
    assert.equal((await call(appUrl, 'PUT', '/api/me/layout', { cookie, body: layout })).status, 200);
    assert.deepEqual((await call(appUrl, 'GET', '/api/me/layout', { cookie })).json, layout);
    assert.equal((await call(appUrl, 'PUT', '/api/me/layout', { cookie, body: { main: ['<script>'] } })).status, 400);

    assert.deepEqual((await call(appUrl, 'GET', '/api/me/avatar', { cookie })).json, { face: null, head: null, top: null });
    const a = await call(appUrl, 'PUT', '/api/me/avatar', { cookie, body: { face: 'smile', head: null, top: 'scarf_red' } });
    assert.deepEqual(a.json, { face: 'smile', head: null, top: 'scarf_red' });
    assert.equal((await call(appUrl, 'PUT', '/api/me/avatar', { cookie, body: { face: 'Bad Value!' } })).status, 400);
  });
});

test('Notebooks: create / 409 duplicate / list with source_count / instructions / ownership 404', async () => {
  await withApp(async ({ appUrl }) => {
    const alice = await signUp(appUrl, 'alice@example.test');
    const bob = await signUp(appUrl, 'bob@example.test');
    const c = await call(appUrl, 'POST', '/api/courses', { cookie: alice.cookie, body: { name: 'Physics' } });
    assert.equal(c.status, 201);
    assert.equal(c.json.name, 'Physics');
    assert.equal((await call(appUrl, 'POST', '/api/courses', { cookie: alice.cookie, body: { name: 'physics' } })).status, 409);
    assert.equal((await call(appUrl, 'POST', '/api/courses', { cookie: alice.cookie, body: { name: 'General' } })).status, 409);
    assert.equal((await call(appUrl, 'POST', '/api/courses', { cookie: alice.cookie, body: { name: 'x'.repeat(61) } })).status, 400);
    // Bob may use the same name: names are unique per user
    assert.equal((await call(appUrl, 'POST', '/api/courses', { cookie: bob.cookie, body: { name: 'Physics' } })).status, 201);

    const list = await call(appUrl, 'GET', '/api/courses', { cookie: alice.cookie });
    // frontend contract fields (the feature-store router adds goal, rules, roadmap_progress, …)
    for (const k of ['id', 'name', 'source_count', 'updated']) assert.ok(k in list.json[0], k);
    assert.ok(!('user_id' in list.json[0]), 'no internal ids leak');

    const id = c.json.id;
    assert.equal((await call(appUrl, 'PUT', `/api/courses/${id}/instructions`, { cookie: alice.cookie, body: { text: 'Use SI units.' } })).status, 200);
    assert.equal((await call(appUrl, 'GET', `/api/courses/${id}/instructions`, { cookie: alice.cookie })).json.text, 'Use SI units.');
    // Bob cannot read, write or delete Alice's notebook
    assert.equal((await call(appUrl, 'GET', `/api/courses/${id}/instructions`, { cookie: bob.cookie })).status, 404);
    assert.equal((await call(appUrl, 'PUT', `/api/courses/${id}/instructions`, { cookie: bob.cookie, body: { text: 'hacked' } })).status, 404);
    assert.equal((await call(appUrl, 'DELETE', `/api/courses/${id}`, { cookie: bob.cookie })).status, 404);
    assert.equal((await call(appUrl, 'GET', `/api/courses/${id}/instructions`, { cookie: alice.cookie })).json.text, 'Use SI units.');
  });
});

test('Bookmarks: kinds, course filter, General, size cap, ownership', async () => {
  await withApp(async ({ appUrl }) => {
    const alice = await signUp(appUrl, 'ab@example.test');
    const bob = await signUp(appUrl, 'bb@example.test');
    await call(appUrl, 'POST', '/api/courses', { cookie: alice.cookie, body: { name: 'Math' } });
    const add = (body, who = alice) => call(appUrl, 'POST', '/api/bookmarks', { cookie: who.cookie, body });
    const quiz = await add({ kind: 'quiz', ref_id: 'q1', snapshot: { topic: 'Limits', score: 4 }, course: 'Math' });
    assert.equal(quiz.status, 201);
    assert.deepEqual(Object.keys(quiz.json).sort(), ['course', 'created', 'id', 'kind', 'ref_id', 'snapshot']);
    assert.equal(quiz.json.course, 'Math');
    assert.equal((await add({ kind: 'answer', snapshot: { text: 'A general answer' }, course: '' })).json.course, '');
    assert.equal((await add({ kind: 'note', snapshot: {} })).status, 400);
    assert.equal((await add({ kind: 'answer', snapshot: 'text' })).status, 400);
    assert.equal((await add({ kind: 'answer', snapshot: {}, course: 'Nope' })).status, 404);
    assert.equal((await add({ kind: 'answer', snapshot: { big: 'x'.repeat(61 * 1024) } })).status, 413);

    assert.equal((await call(appUrl, 'GET', '/api/bookmarks?course=Math', { cookie: alice.cookie })).json.length, 1);
    assert.equal((await call(appUrl, 'GET', '/api/bookmarks?course=', { cookie: alice.cookie })).json.length, 1);   // General only
    assert.equal((await call(appUrl, 'GET', '/api/bookmarks', { cookie: alice.cookie })).json.length, 2);
    assert.equal((await call(appUrl, 'GET', '/api/bookmarks', { cookie: bob.cookie })).json.length, 0);
    assert.equal((await call(appUrl, 'DELETE', `/api/bookmarks/${quiz.json.id}`, { cookie: bob.cookie })).status, 404);
    assert.equal((await call(appUrl, 'DELETE', `/api/bookmarks/${quiz.json.id}`, { cookie: alice.cookie })).status, 200);
    assert.equal((await call(appUrl, 'GET', '/api/bookmarks?course=Math', { cookie: alice.cookie })).json.length, 0);
  });
});

test('Roadmap: PUT replaces, ids are server-assigned, PATCH status sets done_at, ownership, validation', async () => {
  await withApp(async ({ appUrl }) => {
    const alice = await signUp(appUrl, 'ar@example.test');
    const bob = await signUp(appUrl, 'br@example.test');
    const course = (await call(appUrl, 'POST', '/api/courses', { cookie: alice.cookie, body: { name: 'CS' } })).json;
    const url = `/api/courses/${course.id}/roadmap`;
    assert.deepEqual((await call(appUrl, 'GET', url, { cookie: alice.cookie })).json, { nodes: [], edges: [] });

    const body = {
      nodes: [{ id: 'a', title: 'Variables', x: 10, y: 20 }, { id: 'b', title: 'Loops', status: 'in_progress', x: 200, y: 20 }],
      edges: [{ from: 'a', to: 'b' }],
    };
    const saved = (await call(appUrl, 'PUT', url, { cookie: alice.cookie, body })).json;
    assert.equal(saved.nodes.length, 2);
    assert.ok(saved.nodes.every((n) => /^[0-9a-f-]{36}$/.test(n.id)), 'server assigns UUIDs');
    const [vars, loops] = [saved.nodes.find((n) => n.title === 'Variables'), saved.nodes.find((n) => n.title === 'Loops')];
    assert.deepEqual(saved.edges.map((e) => [e.from, e.to]), [[vars.id, loops.id]]);
    assert.equal(loops.status, 'in_progress');

    const done = await call(appUrl, 'PATCH', `/api/roadmap/nodes/${vars.id}`, { cookie: alice.cookie, body: { status: 'done' } });
    assert.equal(done.json.status, 'done');
    assert.ok(done.json.done_at);
    const again = (await call(appUrl, 'GET', url, { cookie: alice.cookie })).json;   // persisted ("after reload")
    assert.equal(again.nodes.find((n) => n.id === vars.id).status, 'done');
    assert.equal((await call(appUrl, 'PATCH', `/api/roadmap/nodes/${vars.id}`, { cookie: alice.cookie, body: { status: 'not_started' } })).json.done_at, null);

    assert.equal((await call(appUrl, 'PATCH', `/api/roadmap/nodes/${vars.id}`, { cookie: bob.cookie, body: { status: 'done' } })).status, 404);
    assert.equal((await call(appUrl, 'GET', url, { cookie: bob.cookie })).status, 404);
    assert.equal((await call(appUrl, 'PUT', url, { cookie: bob.cookie, body })).status, 404);
    assert.equal((await call(appUrl, 'PATCH', `/api/roadmap/nodes/${vars.id}`, { cookie: alice.cookie, body: { status: 'finished' } })).status, 400);
    for (const broken of [
      { nodes: [{ id: 'a', title: '' }] },
      { nodes: [{ id: 'a', title: 'A' }, { id: 'a', title: 'B' }] },
      { nodes: [{ id: 'a', title: 'A' }], edges: [{ from: 'a', to: 'a' }] },
      { nodes: [{ id: 'a', title: 'A' }], edges: [{ from: 'a', to: 'zzz' }] },
      { nodes: Array.from({ length: 101 }, (_, i) => ({ id: `n${i}`, title: 'T' })) },
    ]) assert.equal((await call(appUrl, 'PUT', url, { cookie: alice.cookie, body: broken })).status, 400);
  });
});

test('Sources: upload txt + pdf, list, content (pages + original file), move, 415/413, ownership, delete', async () => {
  await withApp(async ({ appUrl }) => {
    const alice = await signUp(appUrl, 'as@example.test');
    const bob = await signUp(appUrl, 'bs@example.test');
    await call(appUrl, 'POST', '/api/courses', { cookie: alice.cookie, body: { name: 'Bio' } });
    const upload = (fields, file, who = alice) => { const m = multipart(fields, file); return call(appUrl, 'POST', '/api/sources', { cookie: who.cookie, ...m }); };

    const txt = await upload({ course: 'Bio' }, { name: 'cells.txt', type: 'text/plain', data: 'Mitochondria make ATP.' });
    assert.equal(txt.status, 201, txt.text);
    assert.deepEqual(txt.json, { id: txt.json.id, name: 'cells.txt', type: 'txt', pages: 1, course: 'Bio' });

    const pdf = await upload({ course: '' }, { name: 'intro.pdf', type: 'application/pdf', data: tinyPdf() });
    assert.equal(pdf.status, 201, pdf.text);
    assert.equal(pdf.json.pages, 1);
    const content = await call(appUrl, 'GET', `/api/sources/${pdf.json.id}/content`, { cookie: alice.cookie });
    assert.equal(content.json.pages[0].page, 1);
    assert.match(content.json.pages[0].text, /Hello PDF page one/);
    const file = await call(appUrl, 'GET', `/api/sources/${pdf.json.id}/content?format=file`, { cookie: alice.cookie });
    assert.equal(file.headers.get('content-type'), 'application/pdf');
    // PDFs must not be sandboxed (Chromium's viewer refuses to run) but may only be framed by our own page
    assert.equal(file.headers.get('content-security-policy'), "frame-ancestors 'self'");
    assert.ok(file.text.startsWith('%PDF-'));
    const txtFile = await call(appUrl, 'GET', `/api/sources/${txt.json.id}/content?format=file`, { cookie: alice.cookie });
    assert.match(txtFile.headers.get('content-security-policy'), /sandbox/);

    assert.equal((await upload({}, { name: 'virus.exe', type: 'application/octet-stream', data: 'MZ\x00\x01' })).status, 415);
    assert.equal((await upload({}, { name: 'fake.pdf', type: 'application/pdf', data: 'not a pdf' })).status, 415);
    assert.equal((await upload({}, { name: 'big.txt', type: 'text/plain', data: Buffer.alloc(10 * 1024 * 1024 + 70 * 1024, 97) })).status, 413);

    const list = (await call(appUrl, 'GET', '/api/sources', { cookie: alice.cookie })).json;
    assert.equal(list.length, 2);
    assert.equal((await call(appUrl, 'GET', '/api/courses', { cookie: alice.cookie })).json[0].source_count, 1);

    // ownership
    assert.equal((await call(appUrl, 'GET', '/api/sources', { cookie: bob.cookie })).json.length, 0);
    assert.equal((await call(appUrl, 'GET', `/api/sources/${txt.json.id}/content`, { cookie: bob.cookie })).status, 404);
    assert.equal((await call(appUrl, 'GET', `/api/sources/${txt.json.id}/content?format=file`, { cookie: bob.cookie })).status, 404);
    assert.equal((await call(appUrl, 'PATCH', `/api/sources/${txt.json.id}`, { cookie: bob.cookie, body: { course: '' } })).status, 404);
    assert.equal((await call(appUrl, 'DELETE', `/api/sources/${txt.json.id}`, { cookie: bob.cookie })).status, 404);

    assert.equal((await call(appUrl, 'PATCH', `/api/sources/${txt.json.id}`, { cookie: alice.cookie, body: { course: '' } })).status, 200);
    assert.equal((await call(appUrl, 'GET', '/api/sources', { cookie: alice.cookie })).json.find((s) => s.id === txt.json.id).course, '');
    assert.equal((await call(appUrl, 'DELETE', `/api/sources/${txt.json.id}`, { cookie: alice.cookie })).status, 200);
    assert.equal((await call(appUrl, 'GET', '/api/sources', { cookie: alice.cookie })).json.length, 1);
  });
});

test('Deleting a notebook moves its sources to General and removes its notes, bookmarks and roadmap', async () => {
  await withApp(async ({ appUrl, storage }) => {
    const u = await signUp(appUrl, 'del@example.test');
    const c = (await call(appUrl, 'POST', '/api/courses', { cookie: u.cookie, body: { name: 'Chem' } })).json;
    const m = multipart({ course: 'Chem' }, { name: 'a.md', type: 'text/markdown', data: '# Atoms' });
    const src = (await call(appUrl, 'POST', '/api/sources', { cookie: u.cookie, ...m })).json;
    await call(appUrl, 'POST', '/api/bookmarks', { cookie: u.cookie, body: { kind: 'source', ref_id: src.id, snapshot: { name: 'a.md' }, course: 'Chem' } });
    await call(appUrl, 'PUT', `/api/courses/${c.id}/roadmap`, { cookie: u.cookie, body: { nodes: [{ id: 'x', title: 'Atoms' }] } });
    await storage.addCourseNote(u.user.id, c.id, { kind: 'concept', text: 'Knows atoms' });

    assert.equal((await call(appUrl, 'DELETE', `/api/courses/${c.id}`, { cookie: u.cookie })).status, 200);
    assert.equal((await call(appUrl, 'GET', '/api/sources', { cookie: u.cookie })).json[0].course, '');
    assert.equal((await call(appUrl, 'GET', '/api/bookmarks', { cookie: u.cookie })).json.length, 0);
    assert.deepEqual(await storage.getRoadmap(u.user.id, c.id), { nodes: [], edges: [] });
    assert.equal((await storage.listCourseNotes(u.user.id, c.id)).length, 0);
  });
});

test('Notes (course_notes): list with enabled flag, toggle memory, delete own only, no edit route', async () => {
  await withApp(async ({ appUrl, storage }) => {
    const alice = await signUp(appUrl, 'an@example.test');
    const bob = await signUp(appUrl, 'bn@example.test');
    const c = (await call(appUrl, 'POST', '/api/courses', { cookie: alice.cookie, body: { name: 'History' } })).json;
    const note = await storage.addCourseNote(alice.user.id, c.id, { kind: 'learning_style', text: 'Prefers timelines' });
    const g = await call(appUrl, 'GET', `/api/courses/${c.id}/notes`, { cookie: alice.cookie });
    assert.equal(g.json.enabled, true);
    assert.deepEqual(g.json.items.map((n) => [n.kind, n.text]), [['learning_style', 'Prefers timelines']]);
    assert.equal((await call(appUrl, 'PATCH', `/api/courses/${c.id}/notes/${note.id}`, { cookie: alice.cookie, body: { text: 'edited' } })).status, 405);
    assert.equal((await call(appUrl, 'DELETE', `/api/courses/${c.id}/notes/${note.id}`, { cookie: bob.cookie })).status, 404);
    assert.equal((await call(appUrl, 'GET', `/api/courses/${c.id}/notes`, { cookie: bob.cookie })).status, 404);
    assert.equal((await call(appUrl, 'DELETE', `/api/courses/${c.id}/notes/${note.id}`, { cookie: alice.cookie })).status, 200);

    assert.equal((await call(appUrl, 'PUT', `/api/courses/${c.id}/notes`, { cookie: alice.cookie, body: { enabled: false } })).status, 200);
    assert.equal((await call(appUrl, 'GET', `/api/courses/${c.id}/notes`, { cookie: alice.cookie })).json.enabled, false);
    assert.equal(await storage.addCourseNote(alice.user.id, c.id, { kind: 'concept', text: 'x' }), null, 'memory off blocks new notes');
  });
});

test('Admin: 401 guest, 403 non-admin; settings masked; secrets write-only and never echoed', async () => {
  await withApp(async ({ appUrl, storage }) => {
    const user = await signUp(appUrl, 'user@example.test');
    const admin = await signUp(appUrl, 'admin@example.test');
    storage.setAdmin(admin.user.id);
    assert.equal((await call(appUrl, 'GET', '/api/auth/me', { cookie: user.cookie })).json.user.is_admin, false);
    assert.equal((await call(appUrl, 'GET', '/api/auth/me', { cookie: admin.cookie })).json.user.is_admin, true);

    for (const [m, p, body] of [['GET', '/api/admin/settings'], ['PUT', '/api/admin/settings', { quota_defaults: { token_limit: 5000 } }],
      ['PUT', '/api/admin/secrets/provider:groq:api_key', { value: 'abc' }]]) {
      assert.equal((await call(appUrl, m, p, { body })).status, 401, `${m} ${p} guest`);
      assert.equal((await call(appUrl, m, p, { cookie: user.cookie, body })).status, 403, `${m} ${p} user`);
    }

    const put = await call(appUrl, 'PUT', '/api/admin/secrets/provider:groq:api_key', { cookie: admin.cookie, body: { value: SECRET } });
    assert.equal(put.status, 200);
    assert.ok(!put.text.includes(SECRET));
    assert.equal((await call(appUrl, 'PUT', '/api/admin/secrets/not-a-valid-name', { cookie: admin.cookie, body: { value: 'x' } })).status, 400);
    assert.equal((await call(appUrl, 'PUT', '/api/admin/secrets/provider:groq:api_key', { cookie: admin.cookie, body: { value: 'x'.repeat(501) } })).status, 400);
    assert.equal((await call(appUrl, 'PUT', '/api/admin/secrets/provider:groq:api_key', { cookie: admin.cookie, body: { value: 'has space' } })).status, 400);

    const settings = {
      llm_providers: { groq: { kind: 'openai_compatible', base_url: 'https://api.groq.com/openai/v1', secret_name: 'provider:groq:api_key' } },
      llm_routes: { default: { provider: 'groq', model: 'openai/gpt-oss-20b' } },
      quota_defaults: { token_limit: 300000 },
    };
    assert.equal((await call(appUrl, 'PUT', '/api/admin/settings', { cookie: admin.cookie, body: settings })).status, 200);
    const g = await call(appUrl, 'GET', '/api/admin/settings', { cookie: admin.cookie });
    assert.equal(g.status, 200);
    assert.ok(!g.text.includes(SECRET), 'secret value never in the response');
    assert.deepEqual(g.json.secrets.map((s) => [s.name, s.masked]), [['provider:groq:api_key', `••••${SECRET.slice(-4)}`]]);
    assert.equal(g.json.settings.llm_routes.default.model, 'openai/gpt-oss-20b');
    assert.equal(g.json.source, 'db');

    for (const broken of [
      { unknown_key: 1 },
      { llm_providers: { groq: { base_url: 'http://evil.example.com', secret_name: 'provider:groq:api_key' } } },
      { llm_providers: { 'Bad Name': { base_url: 'https://x.dev', secret_name: 'provider:x:api_key' } } },
      { llm_routes: { default: { provider: 'missing', model: 'm' } } },
      { llm_routes: { default: { provider: 'groq', model: 'bad model id with spaces' } } },
      { llm_routes: { wizard: { provider: 'groq', model: 'm' }, default: { provider: 'groq', model: 'm' } } },
      { llm_routes: { quiz: { provider: 'groq', model: 'm' } } },   // no default
      { quota_defaults: { token_limit: 5 } },
    ]) {
      const r = await call(appUrl, 'PUT', '/api/admin/settings', { cookie: admin.cookie, body: broken });
      assert.equal(r.status, 400, JSON.stringify(broken));
    }
    // Nobody but admin sees it, and no public route leaks the key
    for (const p of ['/api/models', '/api/v1/health']) assert.ok(!(await call(appUrl, 'GET', p)).text.includes(SECRET), p);
  });
});

test('app_settings.admin_emails makes a listed email admin at signup; others are not', async () => {
  const { appUrl, close } = await bootApp({ settings: { admin_emails: ['boss@example.com'] } });
  try {
    const boss = await signUp(appUrl, 'Boss@Example.com');
    const pleb = await signUp(appUrl, 'pleb@example.com');
    assert.equal((await call(appUrl, 'GET', '/api/auth/me', { cookie: boss.cookie })).json.user.is_admin, true);
    assert.equal((await call(appUrl, 'GET', '/api/auth/me', { cookie: pleb.cookie })).json.user.is_admin, false);
    // Login itself reports is_admin, so the admin panel shows without a page reload
    const login = (email) => call(appUrl, 'POST', '/api/auth/login', { body: { email, password: 'correct horse battery' } });
    assert.equal((await login('boss@example.com')).json.user.is_admin, true);
    assert.equal((await login('pleb@example.com')).json.user.is_admin, false);
    assert.equal((await call(appUrl, 'GET', '/api/admin/settings', { cookie: boss.cookie })).status, 200);
    assert.equal((await call(appUrl, 'GET', '/api/admin/settings', { cookie: pleb.cookie })).status, 403);
  } finally { close(); }
});

test('server serves Frontend/ on the same origin; no path traversal outside it; /api stays JSON', async () => {
  const { createAppServer } = await import('./server.js');
  const { createMemoryStorage } = await import('./dev_adapters/memory_storage.js');
  const { listen } = await import('./test_helpers.js');
  const http = await import('node:http');
  const { fileURLToPath } = await import('node:url');
  const app = createAppServer({
    storage: createMemoryStorage(), userId: '00000000-0000-4000-8000-000000000001',
    staticDir: fileURLToPath(new URL('../../Frontend', import.meta.url)),
  });
  const appUrl = await listen(app);
  // raw request so the path is sent exactly as written (fetch would normalise "..")
  const raw = (p) => new Promise((ok, no) => {
    http.get(appUrl + '/', { path: p }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => ok({ status: r.statusCode, type: r.headers['content-type'], body: b })); }).on('error', no);
  });
  try {
    const page = await raw('/AI_study_assistant/');
    assert.equal(page.status, 200);
    assert.match(page.type, /text\/html/);
    const rootRes = await raw('/');
    assert.ok(rootRes.status === 200 || rootRes.status === 302);
    if (rootRes.status === 200) assert.match(rootRes.type, /text\/html/);
    assert.match((await raw('/shared/api.js')).type, /javascript/);
    for (const p of ['/../src/module/.env', '/%2e%2e/src/module/.env', '/..%2fsrc%2fmodule%2f.env', '/shared/..%2f..%2fsrc/module/server.js']) {
      const r = await raw(p);
      assert.equal(r.status, 404, p);
      assert.ok(!r.body.includes('DATABASE_URL') && !r.body.includes('createAppServer'), p);
    }
    const api = await raw('/api/nope');
    assert.equal(api.status, 404);
    assert.match(api.type, /application\/json/);
  } finally { app.close(); }
});
