/**
 * Real-PostgreSQL test of the bookmark / roadmap / notebook / source / settings / Vault storage functions.
 * Everything runs inside ONE transaction that is ALWAYS rolled back, and the migrations are applied inside it
 * first – so it works before or after they are applied and never leaves rows, secrets or schema changes behind.
 * BEGIN/COMMIT inside storage become SAVEPOINTs so nothing can commit.
 *
 * Skipped without DATABASE_URL. Run: npm run test:db
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { createPostgresStorage } from './postgres_storage.js';

const url = process.env.DATABASE_URL;

test('postgres app storage (inside a rolled-back transaction)', { skip: !url && 'DATABASE_URL not set' }, async () => {
  const local = url.includes('localhost') || url.includes('127.0.0.1');
  const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
  await client.connect();
  let depth = 0;
  const tx = {
    async query(sql, params) {
      if (sql === 'BEGIN') { depth += 1; return client.query(`SAVEPOINT s${depth}`); }
      if (sql === 'COMMIT') { const r = await client.query(`RELEASE SAVEPOINT s${depth}`); depth -= 1; return r; }
      if (sql === 'ROLLBACK') { const r = await client.query(`ROLLBACK TO SAVEPOINT s${depth}`); depth -= 1; return r; }
      if (depth > 0) return client.query(sql, params);
      // stand-alone statement: own savepoint, so an expected failure (e.g. duplicate name) does not abort the test transaction
      await client.query('SAVEPOINT q');
      try { const r = await client.query(sql, params); await client.query('RELEASE SAVEPOINT q'); return r; }
      catch (err) { await client.query('ROLLBACK TO SAVEPOINT q'); throw err; }
    },
    release() {},
  };
  const storage = createPostgresStorage({ pool: { on() {}, async connect() { return tx; } } });
  const SECRET = `test-secret-${Date.now()}-wxyz`;

  try {
    await client.query('BEGIN');
    const dir = new URL('./migrations/', import.meta.url);
    for (const f of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) await client.query(await readFile(new URL(f, dir), 'utf8'));

    const a = await storage.createUser({ email: `rollback-a-${Date.now()}@uni.dev`, displayName: 'A', passwordHash: 'x' });
    const b = await storage.createUser({ email: `rollback-b-${Date.now()}@uni.dev`, displayName: 'B', passwordHash: 'x' });
    assert.equal((await storage.getPreferences(a.user_id)).profile.display_name, 'A', 'signup created preferences');
    assert.equal((await storage.getUserById(a.user_id)).is_admin, false);

    const course = await storage.createCourse(a.user_id, 'Rollback Physics');
    await assert.rejects(storage.createCourse(a.user_id, 'rollback physics'), (e) => e.code === 'COURSE_EXISTS');
    assert.equal(await storage.getCourse(b.user_id, course.id), null, 'other user cannot see the course');

    // bookmarks
    const bm = await storage.addBookmark(a.user_id, { course_id: course.id, kind: 'quiz', ref_id: 'q1', snapshot: { score: 3 } });
    await storage.addBookmark(a.user_id, { course_id: null, kind: 'answer', ref_id: null, snapshot: { text: 'hi' } });
    assert.equal((await storage.listBookmarks(a.user_id, course.id)).length, 1);
    assert.equal((await storage.listBookmarks(a.user_id, null)).length, 1);
    assert.equal((await storage.listBookmarks(a.user_id, undefined)).length, 2);
    assert.equal(bm.course, 'Rollback Physics');
    assert.equal(await storage.deleteBookmark(b.user_id, bm.id), false);
    assert.equal(await storage.deleteBookmark(a.user_id, bm.id), true);

    // roadmap
    const rm = await storage.replaceRoadmap(a.user_id, course.course_id ?? course.id, {
      nodes: [{ id: 'x', title: 'Kinematics', description: '', status: 'done', x: 1, y: 2 }, { id: 'y', title: 'Dynamics', description: '', status: 'not_started', x: 3, y: 4 }],
      edges: [{ from: 'x', to: 'y' }],
    });
    assert.equal(rm.nodes.length, 2);
    assert.equal(rm.edges.length, 1);
    assert.ok(rm.nodes.find((n) => n.title === 'Kinematics').done_at);
    const dyn = rm.nodes.find((n) => n.title === 'Dynamics');
    assert.equal(await storage.setRoadmapNodeStatus(b.user_id, dyn.id, 'done'), null);
    assert.equal((await storage.setRoadmapNodeStatus(a.user_id, dyn.id, 'in_progress')).status, 'in_progress');

    // notes + sources + cascade on notebook delete
    assert.ok(await storage.addCourseNote(a.user_id, course.id, { kind: 'learning_style', text: 'Visual' }));
    const src = await storage.createSource(a.user_id, { course: { course_id: course.id, name: 'Rollback Physics' }, fileName: 'n.txt', fileType: 'txt',
      mimeType: 'text/plain', bytes: Buffer.from('Newton'), pages: ['Newton'] });
    assert.equal((await storage.getSourceContent(a.user_id, src.id)).pages[0].text, 'Newton');
    assert.equal(await storage.getSourceContent(b.user_id, src.id), null);
    assert.equal((await storage.getSourceContent(a.user_id, src.id, { withFile: true })).file.toString(), 'Newton');
    assert.equal((await storage.searchDocumentChunks({ userId: a.user_id, courseTag: 'Rollback Physics', queryText: 'Newton' })).length, 1);
    assert.equal(await storage.deleteCourse(a.user_id, course.id), true);
    assert.equal((await storage.listSources(a.user_id))[0].course, '', 'source moved to General');
    assert.equal((await storage.listCourseNotes(a.user_id, course.id)).length, 0);
    assert.equal((await storage.getRoadmap(a.user_id, course.id)).nodes.length, 0);

    // settings + Vault (rolled back with everything else)
    await storage.setAppSetting('quota_defaults', { token_limit: 123456 }, a.user_id);
    assert.equal((await storage.getAppSettings()).quota_defaults.token_limit, 123456);
    await storage.setSecret('provider:rollbacktest:api_key', SECRET);
    await storage.setSecret('provider:rollbacktest:api_key', `${SECRET}2`);
    assert.equal((await storage.getSecrets(['provider:rollbacktest:api_key']))['provider:rollbacktest:api_key'], `${SECRET}2`);
    const masked = (await storage.listSecretsMasked()).find((s) => s.name === 'provider:rollbacktest:api_key');
    assert.equal(masked.last4, 'xyz2');
    assert.ok(!JSON.stringify(masked).includes(SECRET));
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.end();
  }
});
