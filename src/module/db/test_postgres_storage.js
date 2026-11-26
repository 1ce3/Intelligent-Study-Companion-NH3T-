/**
 * db/test_postgres_storage.js — Integration test cho PostgreSQL adapter
 * ------------------------------------------------------------------
 * Chạy với database thật:
 *   DATABASE_URL=postgresql://... node --test src/module/db/test_postgres_storage.js
 *
 * Hoặc dùng mock test để kiểm tra contract (không cần DB thật):
 *   node --test src/module/db/test_postgres_storage.js
 *
 * Test này không tự dọn data — dùng DB test riêng hoặc dùng transaction rollback.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresStorage } from './postgres_storage.js';

// ─────────────────────────────────────────────────────────────────────────────
// Mock test (không cần DB) — kiểm tra interface contract
// ─────────────────────────────────────────────────────────────────────────────

describe('postgres_storage contract (mock — no real DB needed)', () => {
  /**
   * Tạo một mock storage với cùng interface để test logic cấp cao.
   * Khi có DB thật, bỏ block này và chạy integration test bên dưới.
   */
  function createMockStorage() {
    const quotas = new Map();
    const sessions = new Map();
    const messages = new Map();
    const flashcards = [];
    const quizzes = [];
    const focusSessions = new Map();
    const graphNodes = new Map();
    const graphEdges = new Map();
    const auditLogs = [];

    return {
      async ping() { return true; },

      async getUserQuota(userId) {
        if (!quotas.has(userId)) quotas.set(userId, { user_id: userId, token_limit: 200000, tokens_used: 0, email: '', created_at: new Date().toISOString() });
        return { ...quotas.get(userId) };
      },
      async incrementUserTokens(userId, delta) {
        const q = await this.getUserQuota(userId);
        q.tokens_used += Math.max(0, delta);
        quotas.set(userId, q);
        return { token_limit: q.token_limit, tokens_used: q.tokens_used };
      },

      async listSessions(userId) {
        return [...sessions.values()].filter(s => s.user_id === userId);
      },
      async createSession(userId, title) {
        const s = { session_id: `sess_${Date.now()}`, user_id: userId, title, created_at: new Date().toISOString() };
        sessions.set(s.session_id, s);
        return s;
      },
      async getSessionMessages(sessionId, _userId, limit = 20) {
        return (messages.get(sessionId) || []).slice(-limit);
      },
      async appendMessage(record) {
        const list = messages.get(record.session_id) || [];
        list.push({ ...record, message_id: `msg_${Date.now()}` });
        messages.set(record.session_id, list);
        return record;
      },

      async searchDocumentChunks({ userId, courseTag, queryText, queryEmbedding, topK = 4 }) {
        return [];   // mock: no chunks
      },
      async insertDocumentWithChunks(userId, courseTag, fileName, chunks) {
        return `doc_${Date.now()}`;
      },

      async saveFlashcards(userId, courseTag, topic, cards) {
        const saved = cards.map(c => ({ card_id: `card_${Date.now()}`, user_id: userId, course_tag: courseTag, topic, ...c }));
        flashcards.push(...saved);
        return saved;
      },
      async listFlashcards(userId, courseTag) {
        return flashcards.filter(c => c.user_id === userId && c.course_tag === courseTag);
      },

      async saveQuiz(userId, quiz) {
        const saved = { ...quiz, quiz_id: quiz.quiz_id || `quiz_${Date.now()}` };
        quizzes.push(saved);
        return saved;
      },

      async upsertFocusSession(session) {
        focusSessions.set(session.timer_id, session);
        return session;
      },

      async upsertGraphNodesAndEdges(userId, nodes, edges) {
        nodes.forEach(n => graphNodes.set(n.id, n));
        edges.forEach(e => graphEdges.set(e.id, e));
      },
      async getKnowledgeSubgraph(userId, courseTag) {
        return {
          nodes: [...graphNodes.values()].filter(n => n.course_tag === courseTag),
          edges: [...graphEdges.values()],
        };
      },

      async logToolExecution(log) { auditLogs.push(log); },
    };
  }

  test('ping returns true', async () => {
    const storage = createMockStorage();
    assert.equal(await storage.ping(), true);
  });

  test('getUserQuota auto-creates quota for new user', async () => {
    const storage = createMockStorage();
    const quota = await storage.getUserQuota('user-abc');
    assert.equal(quota.tokens_used, 0);
    assert.equal(quota.token_limit, 200000);
  });

  test('incrementUserTokens is atomic and correct', async () => {
    const storage = createMockStorage();
    await storage.getUserQuota('user-1');
    const r1 = await storage.incrementUserTokens('user-1', 500);
    const r2 = await storage.incrementUserTokens('user-1', 300);
    assert.equal(r1.tokens_used, 500);
    assert.equal(r2.tokens_used, 800);
  });

  test('incrementUserTokens ignores negative delta', async () => {
    const storage = createMockStorage();
    await storage.getUserQuota('user-neg');
    const r = await storage.incrementUserTokens('user-neg', -100);
    assert.equal(r.tokens_used, 0);
  });

  test('appendMessage and getSessionMessages round-trip', async () => {
    const storage = createMockStorage();
    const sessionId = 'sess-test-1';
    await storage.appendMessage({ session_id: sessionId, role: 'user', content: 'Hello', tokens_used: 10 });
    await storage.appendMessage({ session_id: sessionId, role: 'assistant', content: 'Hi!', tokens_used: 15 });
    const msgs = await storage.getSessionMessages(sessionId, 'any-user', 20);
    assert.equal(msgs.length, 2);
    assert.equal(msgs[0].role, 'user');
    assert.equal(msgs[1].role, 'assistant');
  });

  test('getSessionMessages respects limit', async () => {
    const storage = createMockStorage();
    const sid = 'sess-limit';
    for (let i = 0; i < 10; i++) {
      await storage.appendMessage({ session_id: sid, role: 'user', content: `msg ${i}`, tokens_used: 5 });
    }
    const msgs = await storage.getSessionMessages(sid, 'u', 3);
    assert.equal(msgs.length, 3);
  });

  test('saveFlashcards and listFlashcards round-trip', async () => {
    const storage = createMockStorage();
    const cards = [
      { front_text: 'Q1', back_text: 'A1', difficulty: 'easy' },
      { front_text: 'Q2', back_text: 'A2', difficulty: 'hard' },
    ];
    const saved = await storage.saveFlashcards('u1', 'CS101', 'OOP', cards);
    assert.equal(saved.length, 2);
    const listed = await storage.listFlashcards('u1', 'CS101');
    assert.equal(listed.length, 2);
  });

  test('saveQuiz preserves questions', async () => {
    const storage = createMockStorage();
    const quiz = {
      quiz_id: 'q1',
      topic: 'Algorithms',
      questions: [{ question: 'What is O(n)?', options: ['A', 'B'], answer_index: 0, explanation: 'Linear' }],
    };
    const saved = await storage.saveQuiz('u1', quiz);
    assert.equal(saved.topic, 'Algorithms');
    assert.equal(saved.questions.length, 1);
  });

  test('upsertFocusSession stores and returns session', async () => {
    const storage = createMockStorage();
    const session = {
      timer_id: 'timer-1',
      user_id: 'u1',
      task_label: 'Study JS',
      planned_minutes: 25,
      completed_minutes: 0,
      status: 'active',
      started_at: new Date().toISOString(),
      ended_at: null,
    };
    const result = await storage.upsertFocusSession(session);
    assert.equal(result.timer_id, 'timer-1');
    assert.equal(result.status, 'active');
  });

  test('upsertGraphNodesAndEdges and getKnowledgeSubgraph round-trip', async () => {
    const storage = createMockStorage();
    const nodes = [
      { id: 'n1', title: 'Variables', course_tag: 'CS101', node_type: 'topic' },
      { id: 'n2', title: 'Functions', course_tag: 'CS101', node_type: 'topic' },
    ];
    const edges = [{ id: 'e1', fromNode: 'n1', toNode: 'n2', relation: 'prerequisite' }];
    await storage.upsertGraphNodesAndEdges('u1', nodes, edges);
    const graph = await storage.getKnowledgeSubgraph('u1', 'CS101');
    assert.equal(graph.nodes.length, 2);
    assert.equal(graph.edges.length, 1);
  });

  test('logToolExecution does not throw', async () => {
    const storage = createMockStorage();
    await assert.doesNotReject(() =>
      storage.logToolExecution({
        log_id: 'log-1',
        user_id: 'u1',
        session_id: 'sess-1',
        tool_name: 'create_flashcards',
        input_params: {},
        output_payload: {},
        status: 'success',
        latency_ms: 123,
      })
    );
  });

  test('searchDocumentChunks returns array (empty for mock)', async () => {
    const storage = createMockStorage();
    const results = await storage.searchDocumentChunks({
      userId: 'u1', courseTag: 'CS101', queryText: 'sorting', topK: 4
    });
    assert.ok(Array.isArray(results));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Integration test (chỉ chạy khi có DATABASE_URL)
// ─────────────────────────────────────────────────────────────────────────────

if (process.env.DATABASE_URL) {
  describe('postgres_storage integration (requires DATABASE_URL)', () => {
    const TEST_USER_ID = crypto.randomUUID(); // users.user_id là UUID; getUserQuota tự tạo user nếu chưa có

    test('ping connects to PostgreSQL', async () => {
      const storage = createPostgresStorage();
      const ok = await storage.ping();
      assert.equal(ok, true);
      await storage.close();
    });

    test('getUserQuota auto-creates row for new user', async () => {
      const storage = createPostgresStorage();
      try {
        const quota = await storage.getUserQuota(TEST_USER_ID);
        assert.ok(quota.token_limit > 0);
      } finally {
        await storage.close();
      }
    });

    test('createUser / getUserByEmail / getUserById round-trip; duplicate email is EMAIL_TAKEN', async () => {
      const storage = createPostgresStorage();
      const email = `Auth-${crypto.randomUUID()}@Example.test`;
      try {
        const u = await storage.createUser({ email, displayName: 'Test', passwordHash: 'scrypt$00$00' });
        assert.equal(u.email, email.toLowerCase());
        assert.equal((await storage.getUserByEmail(email.toUpperCase())).user_id, u.user_id);
        assert.equal((await storage.getUserById(u.user_id)).email, u.email);
        await assert.rejects(
          storage.createUser({ email: email.toLowerCase(), displayName: 'Dup', passwordHash: 'x' }),
          (err) => err.code === 'EMAIL_TAKEN'
        );
      } finally {
        await storage.close();
      }
    });
  });
}
