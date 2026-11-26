/**
 * Contract test: REAL Module 4/5 code -> REAL postgres_storage.js -> fake pg pool that records SQL.
 * Catches the bugs test_postgres_storage.js could not (it tests a hand-written mock):
 *   - Module 5 calling storage with the wrong argument shape (quiz crashed, flashcards silently not saved)
 *   - values that violate schema.sql (non-UUID ids, NULL primary keys, status outside the CHECK list)
 *   - chat sessions not scoped to their owner
 * No database needed. Run: node --test db/test_storage_contract.js  (also part of `npm test`)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresStorage } from './postgres_storage.js';
import { createToolRegistry } from '../tool_registry/core_tool_handlers.js';
import { runAgentChatTurn } from '../agent_orchestrator/agent_runner_loop.js';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-0000000000ff';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUDIT_STATUSES = ['success', 'error', 'timeout']; // tool_executions.status CHECK in schema.sql

/** Fake pg Pool: records every query and returns plausible RETURNING rows. */
function createRecordingPool({ sessionOwner = null } = {}) {
  const calls = [];
  const rowsFor = (sql, p) => {
    if (/INSERT INTO chat_sessions/.test(sql)) return [{ user_id: (sessionOwner || p[1]).toLowerCase() }];
    if (/INSERT INTO token_quotas/.test(sql)) return [{ user_id: p[0], token_limit: 200000, tokens_used: Number(p[1] || 0) }];
    if (/INSERT INTO flashcards/.test(sql)) return [{ card_id: crypto.randomUUID(), front_text: p[3], back_text: p[4], difficulty: p[5] }];
    if (/INSERT INTO quizzes/.test(sql)) return [{ quiz_id: crypto.randomUUID(), topic: p[1], questions: JSON.parse(p[2]) }];
    if (/INSERT INTO focus_sessions/.test(sql)) return [{ timer_id: p[0], user_id: p[1] }];
    if (/INSERT INTO chat_messages/.test(sql)) return [{ session_id: p[0], role: p[1], content: p[2] }];
    return [];
  };
  const client = {
    async query(sql, params = []) { calls.push({ sql, params }); return { rows: rowsFor(sql, params) }; },
    release() {},
  };
  return { calls, pool: { on() {}, async connect() { return client; }, async end() {} } };
}

const paramsOf = (calls, table) => calls.filter((c) => new RegExp(`INSERT INTO ${table}\\b`).test(c.sql)).map((c) => c.params);
const ctx = { userId: USER, sessionId: 'sess_1', courseTag: 'CSC10014', toolCallId: 't1' };

test('Module 5 tools persist through real Postgres storage with schema-valid values', async () => {
  const { calls, pool } = createRecordingPool();
  const registry = createToolRegistry({ storagePort: createPostgresStorage({ pool }) });

  const fc = await registry.executeToolSafely('create_flashcards',
    { course_tag: 'CSC10014', topic: 'Sets', cards: [{ front: 'A ∪ B?', back: 'Union' }] }, ctx);
  assert.equal(fc.status, 'success');
  const [fcRow] = paramsOf(calls, 'flashcards');
  assert.ok(fcRow, 'flashcards must be INSERTed (was silently skipped)');
  assert.match(fcRow[0], UUID_RE);
  assert.deepEqual(fcRow.slice(1, 5), ['CSC10014', 'Sets', 'A ∪ B?', 'Union']); // front_text/back_text NOT NULL

  const quiz = await registry.executeToolSafely('generate_practice_quiz',
    { topic: 'Sets', questions: [{ question: 'A ∪ B?', options: ['x', 'y'], answer_index: 0, explanation: 'e' }] }, ctx);
  assert.equal(quiz.status, 'success', JSON.stringify(quiz.result)); // used to fail: "reading 'topic'"
  const [qRow] = paramsOf(calls, 'quizzes');
  assert.match(qRow[0], UUID_RE);
  assert.equal(qRow[1], 'Sets');

  const focus = await registry.executeToolSafely('manage_focus_session', { action: 'start', task_label: 'Read ch.2' }, ctx);
  assert.equal(focus.status, 'success');
  const [fRow] = paramsOf(calls, 'focus_sessions');
  assert.match(fRow[0], UUID_RE, 'timer_id is a UUID primary key');
  assert.match(fRow[1], UUID_RE);
  assert.equal(focus.result.client_command.session_timer_id, fRow[0]);

  await registry.executeToolSafely('no_such_tool', {}, ctx); // failure path must also be loggable

  const audits = paramsOf(calls, 'tool_executions');
  assert.equal(audits.length, 4);
  for (const [logId, userId, , , , , status] of audits) {
    assert.match(logId, UUID_RE, 'log_id must not be NULL');
    assert.equal(userId, USER);
    assert.ok(AUDIT_STATUSES.includes(status), `status "${status}" violates the CHECK constraint`);
  }
});

test('chat turn stores messages under the verified user and reads only that user\'s session', async () => {
  const { calls, pool } = createRecordingPool();
  const aiClient = { async *streamChatStep() { yield { type: 'text_delta', delta: 'hi' }; yield { type: 'usage', usage: { total_tokens: 10 } }; } };
  const outcome = await runAgentChatTurn({
    sessionId: 'sess_1', userId: USER, userMessage: 'hello',
    ports: { storage: createPostgresStorage({ pool }), cache: null, aiClient }, toolRegistry: null,
  });
  assert.equal(outcome.finishReason, 'stop');

  const sessionUpserts = paramsOf(calls, 'chat_sessions');
  assert.equal(sessionUpserts.length, 2); // user message + assistant answer
  for (const p of sessionUpserts) assert.equal(p[1], USER); // was the all-zero placeholder user

  const read = calls.find((c) => /FROM chat_messages/.test(c.sql));
  assert.match(read.sql, /s\.user_id = \$3/);
  assert.equal(read.params[2], USER);
});

test('appending to another user\'s session is refused', async () => {
  const { pool } = createRecordingPool({ sessionOwner: OTHER_USER });
  const storage = createPostgresStorage({ pool });
  await assert.rejects(
    storage.appendMessage({ session_id: 'sess_x', user_id: USER, role: 'user', content: 'hi' }),
    /another user/
  );
});
