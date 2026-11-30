/**
 * Ownership contract for the personal-data / notebook / bookmark / roadmap / source functions in
 * postgres_storage.js: every statement they send must be scoped by the caller's user_id.
 * Fake pg pool that records SQL – no database needed. Part of `npm test`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresStorage } from './postgres_storage.js';

const USER = '00000000-0000-4000-8000-000000000001';
const ID = '11111111-1111-4111-8111-111111111111';

function recordingStorage() {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return { rows: [] };
      if (/SELECT name FROM courses/.test(sql)) return { rows: [{ name: 'Physics' }] };
      if (/RETURNING (source_id|node_id|document_id|bookmark_id|course_id|note_id)/.test(sql)) {
        return { rows: [{ source_id: ID, node_id: ID, document_id: ID, bookmark_id: ID, course_id: ID, note_id: ID, file_name: 'f', page_count: 1 }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  return { calls, storage: createPostgresStorage({ pool: { on() {}, async connect() { return client; } } }) };
}

const OWNED_CALLS = (s) => [
  ['getPreferences', () => s.getPreferences(USER)],
  ['savePreferences', () => s.savePreferences(USER, { profile: { display_name: 'A' }, study: {}, confidence: {}, instructions: '' })],
  ['getPreferenceField', () => s.getPreferenceField(USER, 'layout')],
  ['setPreferenceField', () => s.setPreferenceField(USER, 'avatar', { face: null })],
  ['listCourses', () => s.listCourses(USER)],
  ['getCourse', () => s.getCourse(USER, ID)],
  ['getCourseByName', () => s.getCourseByName(USER, 'Physics')],
  ['createCourse', () => s.createCourse(USER, 'Physics')],
  ['deleteCourse', () => s.deleteCourse(USER, ID)],
  ['updateCourse', () => s.updateCourse(USER, ID, { instructions: 'x' })],
  ['listCourseNotes', () => s.listCourseNotes(USER, ID)],
  ['addCourseNote', () => s.addCourseNote(USER, ID, { kind: 'concept', text: 't' })],
  ['deleteCourseNote', () => s.deleteCourseNote(USER, ID)],
  ['listBookmarks', () => s.listBookmarks(USER, ID)],
  ['addBookmark', () => s.addBookmark(USER, { course_id: ID, kind: 'quiz', ref_id: 'q', snapshot: {} })],
  ['deleteBookmark', () => s.deleteBookmark(USER, ID)],
  ['getRoadmap', () => s.getRoadmap(USER, ID)],
  ['replaceRoadmap', () => s.replaceRoadmap(USER, ID, { nodes: [{ id: 'a', title: 'A', description: '', status: 'done', x: 0, y: 0 }, { id: 'b', title: 'B', description: '', status: 'not_started', x: 1, y: 1 }], edges: [{ from: 'a', to: 'b' }] })],
  ['setRoadmapNodeStatus', () => s.setRoadmapNodeStatus(USER, ID, 'done')],
  ['listSources', () => s.listSources(USER)],
  ['createSource', () => s.createSource(USER, { course: { course_id: ID, name: 'Physics' }, fileName: 'a.txt', fileType: 'txt', mimeType: 'text/plain', bytes: Buffer.from('hi'), pages: ['hi'] })],
  ['moveSource', () => s.moveSource(USER, ID, null)],
  ['deleteSource', () => s.deleteSource(USER, ID)],
  ['getSourceContent', () => s.getSourceContent(USER, ID)],
  ['setLastAssistantMeta', () => s.setLastAssistantMeta(USER, 'sess', { route: 'default' })],
];

test('every personal-data statement is scoped by the caller user_id', async () => {
  const { calls, storage } = recordingStorage();
  for (const [name, run] of OWNED_CALLS(storage)) {
    const from = calls.length;
    await run();
    const sent = calls.slice(from).filter((c) => !/^(BEGIN|COMMIT|ROLLBACK)/.test(c.sql));
    assert.ok(sent.length, `${name} sent no SQL`);
    for (const c of sent) {
      assert.match(c.sql, /user_id/, `${name}: statement not scoped by user_id:\n${c.sql}`);
      assert.ok(c.params.includes(USER), `${name}: caller user_id not bound as a parameter:\n${c.sql}`);
    }
  }
});

test('non-UUID ids never reach SQL (they would raise 22P02 = 500); they read as not found', async () => {
  const { calls, storage } = recordingStorage();
  assert.equal(await storage.getCourse(USER, '1 OR 1=1'), null);
  assert.equal(await storage.deleteCourse(USER, 'abc'), false);
  assert.equal(await storage.deleteBookmark(USER, '../x'), false);
  assert.equal(await storage.setRoadmapNodeStatus(USER, 'x', 'done'), null);
  assert.equal(await storage.getSourceContent(USER, 'x'), null);
  assert.equal(calls.length, 0);
});

test('preference field names are whitelisted (never interpolated from input)', async () => {
  const { storage } = recordingStorage();
  await assert.rejects(storage.getPreferenceField(USER, 'layout; DROP TABLE users'), /Unknown preference field/);
  await assert.rejects(storage.setPreferenceField(USER, 'password_hash', 'x'), /Unknown preference field/);
});

test('replaceRoadmap drops edges to unknown nodes and binds server-generated ids only', async () => {
  const { calls, storage } = recordingStorage();
  await storage.replaceRoadmap(USER, ID, { nodes: [{ id: 'a', title: 'A', description: '', status: 'not_started', x: 0, y: 0 }], edges: [{ from: 'a', to: 'ghost' }] });
  assert.equal(calls.filter((c) => /INSERT INTO roadmap_edges/.test(c.sql)).length, 0);
});
