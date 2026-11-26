/**
 * db/postgres_storage.js — PostgreSQL adapter (IStoragePort)
 * ------------------------------------------------------------------
 * Thay thế dev_adapters/memory_storage.js khi deploy thật.
 * Implement đúng interface mà Module 4 & Module 5 yêu cầu:
 *   getUserQuota · incrementUserTokens · getSessionMessages · appendMessage
 *   searchDocumentChunks · insertDocumentWithChunks
 *   saveFlashcards · listFlashcards · saveQuiz · upsertFocusSession
 *   upsertGraphNodesAndEdges · getKnowledgeSubgraph · logToolExecution · ping
 *
 * Cấu hình qua biến môi trường (xem .env.example):
 *   DATABASE_URL=postgresql://user:pass@host:5432/dbname
 *   EMBEDDING_DIM=1536   (phải khớp với model embedding bạn dùng)
 *
 * Chạy src/module/db/schema.sql trước khi khởi động server.
 */

import pg from 'pg';
const { Pool } = pg;

/** Tạo connection pool từ DATABASE_URL. Gọi 1 lần khi khởi động server. */
export function createPostgresStorage({ connectionString, embeddingDim = 1536, pool: injectedPool = null } = {}) {
  const url = connectionString || process.env.DATABASE_URL;
  if (!url && !injectedPool) throw new Error('[postgres_storage] DATABASE_URL is not set');

  // injectedPool: chỉ dùng trong test (pool giả ghi lại SQL), để test chạy code thật mà không cần DB
  const pool = injectedPool || new Pool({
    connectionString: url,
    ssl: url.includes('localhost') || url.includes('127.0.0.1')
      ? false
      : { rejectUnauthorized: false },   // Supabase / Railway / Render dùng SSL
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

  pool.on('error', (err) => {
    console.error('[postgres_storage] pool error', err.message);
  });

  // ─────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────

  /** Chạy một query. Trả về rows. */
  async function query(sql, params = []) {
    const client = await pool.connect();
    try {
      const result = await client.query(sql, params);
      return result.rows;
    } finally {
      client.release();
    }
  }

  /** Chạy nhiều query trong cùng 1 transaction. */
  async function withTransaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // ─────────────────────────────────────────────────────────────────
  // IStoragePort implementation
  // ─────────────────────────────────────────────────────────────────

  return {
    // ── Health check ──────────────────────────────────────────────
    async ping() {
      try {
        await query('SELECT 1');
        return true;
      } catch {
        return false;
      }
    },

    // ── Accounts (server.js /api/auth/*) ──────────────────────────

    /** createUser({ email, displayName, passwordHash }) → user row; code 'EMAIL_TAKEN' if the email exists. */
    async createUser({ email, displayName, passwordHash }) {
      try {
        const rows = await query(
          `INSERT INTO users (email, display_name, password_hash)
           VALUES (lower($1), $2, $3)
           RETURNING user_id, email, display_name, password_hash`,
          [email, displayName, passwordHash]
        );
        return rows[0];
      } catch (err) {
        if (err.code === '23505') throw Object.assign(new Error('Email already registered'), { code: 'EMAIL_TAKEN' });
        throw err;
      }
    },

    async getUserByEmail(email) {
      const rows = await query(
        `SELECT user_id, email, display_name, password_hash FROM users WHERE email = lower($1)`,
        [email]
      );
      return rows[0] || null;
    },

    async getUserById(userId) {
      const rows = await query(
        `SELECT user_id, email, display_name, password_hash FROM users WHERE user_id = $1::uuid`,
        [userId]
      );
      return rows[0] || null;
    },

    // ── User Quota & Token Accounting (Module 4) ──────────────────

    /**
     * getUserQuota(userId) → { user_id, token_limit, tokens_used, ... }
     * Nếu chưa có hàng thì auto-tạo với giá trị mặc định.
     */
    async getUserQuota(userId) {
      // Upsert user ảo/thật trước để tránh lỗi FK constraint nếu chưa chạy auth
      await query(
        `INSERT INTO users (user_id, email, display_name, password_hash)
         VALUES ($1::uuid, $2, $3, 'dev_hash')
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, `${userId}@study.local`, userId]
      ).catch(() => {});

      // Upsert nếu chưa có (người dùng mới chưa có hàng quota)
      const rows = await query(
        `INSERT INTO token_quotas (user_id)
         VALUES ($1)
         ON CONFLICT (user_id) DO UPDATE SET updated_at = now()
         RETURNING user_id, token_limit, tokens_used`,
        [userId]
      );
      const q = rows[0];
      return {
        user_id: q.user_id,
        token_limit: q.token_limit,
        tokens_used: q.tokens_used,
        // Module 4 context_hydrator.js đọc token_limit và tokens_used
        email: '',           // không dùng trong context_hydrator
        created_at: new Date().toISOString(),
      };
    },

    /**
     * incrementUserTokens(userId, deltaTokens) → { token_limit, tokens_used }
     * ATOMIC: dùng SQL UPDATE để không bị race condition.
     */
    async incrementUserTokens(userId, deltaTokens) {
      const delta = Math.max(0, Number(deltaTokens) || 0);
      const rows = await query(
        `INSERT INTO token_quotas (user_id, tokens_used)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE
           SET tokens_used = token_quotas.tokens_used + $2,
               updated_at  = now()
         RETURNING user_id, token_limit, tokens_used`,
        [userId, delta]
      );
      return rows[0];
    },

    // ── Chat Sessions & Messages (Module 4) ───────────────────────

    async listSessions(userId) {
      return query(
        `SELECT session_id, user_id, title, course_tag, created_at, updated_at
         FROM chat_sessions WHERE user_id = $1 ORDER BY updated_at DESC`,
        [userId]
      );
    },

    async createSession(userId, title) {
      const rows = await query(
        `INSERT INTO chat_sessions (session_id, user_id, title)
         VALUES (gen_random_uuid()::text, $1, $2)
         RETURNING *`,
        [userId, title || 'New chat']
      );
      return rows[0];
    },

    /**
     * getSessionMessages(sessionId, userId, limit) → MessageRecord[]
     * Trả về `limit` tin nhắn gần nhất, đã sắp xếp cũ → mới.
     */
    async getSessionMessages(sessionId, userId, limit = 20) {
      const rows = await query(
        `SELECT m.message_id, m.session_id, m.role, m.content, m.tool_calls, m.tool_call_id, m.tokens_used, m.created_at
         FROM chat_messages m
         JOIN chat_sessions s ON s.session_id = m.session_id
         WHERE m.session_id = $1 AND s.user_id = $3::uuid   -- only the owner may read a session
         ORDER BY m.created_at DESC
         LIMIT $2`,
        [sessionId, limit, userId]
      );
      return rows.reverse(); // cũ → mới
    },

    /**
     * appendMessage(messageRecord) → MessageRecord
     * Lưu tin nhắn và cập nhật updated_at của session.
     */
    async appendMessage(record) {
      return withTransaction(async (client) => {
        const uid = record.user_id || '00000000-0000-0000-0000-000000000000';
        await client.query(
          `INSERT INTO users (user_id, email, display_name, password_hash)
           VALUES ($1::uuid, $2, $3, 'dev_hash')
           ON CONFLICT (user_id) DO NOTHING`,
          [uid, `${uid}@study.local`, 'Dev User']
        ).catch(() => {});

        // Đảm bảo session tồn tại (upsert nhẹ); session của người khác thì không được ghi vào
        const owner = await client.query(
          `INSERT INTO chat_sessions (session_id, user_id, course_tag)
           VALUES ($1, $2::uuid, $3)
           ON CONFLICT (session_id) DO UPDATE SET updated_at = now()
           RETURNING user_id`,
          [record.session_id, uid, record.course_tag || null]
        );
        if (owner.rows[0]?.user_id !== String(uid).toLowerCase()) {
          throw new Error('Chat session belongs to another user');
        }
        const result = await client.query(
          `INSERT INTO chat_messages
             (session_id, role, content, tool_calls, tool_call_id, tokens_used)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [
            record.session_id,
            record.role,
            record.content ?? null,
            record.tool_calls ? JSON.stringify(record.tool_calls) : null,
            record.tool_call_id ?? null,
            record.tokens_used ?? 0,
          ]
        );
        return result.rows[0];
      });
    },

    // ── RAG: Document Chunks & Vector Search (Module 5) ───────────

    /**
     * searchDocumentChunks({ userId, courseTag, queryText, queryEmbedding, topK })
     * → DocumentChunkRecord[]
     *
     * Nếu có queryEmbedding → dùng vector similarity (<=>).
     * Nếu không → fallback về full-text LIKE search.
     */
    async searchDocumentChunks({ userId, courseTag, queryText, queryEmbedding, topK = 4 }) {
      if (queryEmbedding && Array.isArray(queryEmbedding) && queryEmbedding.length > 0) {
        // Vector similarity search (cosine distance)
        const vectorLiteral = `[${queryEmbedding.join(',')}]`;
        const rows = await query(
          `SELECT chunk_id, document_id, course_tag, file_name, page_number, content_text,
                  1 - (embedding <=> $3::vector) AS similarity_score
           FROM document_chunks
           WHERE user_id = $1 AND course_tag = $2 AND embedding IS NOT NULL
           ORDER BY embedding <=> $3::vector
           LIMIT $4`,
          [userId, courseTag, vectorLiteral, topK]
        );
        return rows.map(r => ({
          chunk_id:         r.chunk_id,
          document_id:      r.document_id,
          course_tag:       r.course_tag,
          file_name:        r.file_name,
          page_number:      r.page_number,
          content_text:     r.content_text,
          similarity_score: parseFloat(r.similarity_score) || null,
          // Module 5 rag_delimiter_guard expects: file, page, excerpt
          file:    r.file_name,
          page:    r.page_number,
          excerpt: r.content_text,
        }));
      }

      // Fallback: keyword search khi chưa có embedding
      const rows = await query(
        `SELECT chunk_id, document_id, course_tag, file_name, page_number, content_text
         FROM document_chunks
         WHERE user_id = $1 AND course_tag = $2
           AND content_text ILIKE $3
         LIMIT $4`,
        [userId, courseTag, `%${queryText || ''}%`, topK]
      );
      return rows.map(r => ({
        ...r,
        similarity_score: null,
        file:    r.file_name,
        page:    r.page_number,
        excerpt: r.content_text,
      }));
    },

    /**
     * insertDocumentWithChunks(userId, courseTag, fileName, chunks) → document_id
     * chunks: DocumentChunkRecord[] (mỗi chunk có content_text và tùy chọn embedding [])
     */
    async insertDocumentWithChunks(userId, courseTag, fileName, chunks) {
      return withTransaction(async (client) => {
        // Tạo document
        const docResult = await client.query(
          `INSERT INTO documents (user_id, course_tag, file_name)
           VALUES ($1, $2, $3) RETURNING document_id`,
          [userId, courseTag, fileName]
        );
        const documentId = docResult.rows[0].document_id;

        // Batch insert chunks
        for (const chunk of chunks) {
          const embeddingVal = chunk.embedding && chunk.embedding.length > 0
            ? `[${chunk.embedding.join(',')}]`
            : null;
          await client.query(
            `INSERT INTO document_chunks
               (document_id, user_id, course_tag, file_name, page_number, content_text, embedding)
             VALUES ($1, $2, $3, $4, $5, $6, $7::vector)`,
            [
              documentId, userId, courseTag, fileName,
              chunk.page_number ?? 1,
              chunk.content_text,
              embeddingVal,
            ]
          );
        }
        return documentId;
      });
    },

    // ── Study Tools: Flashcards (Module 7) ───────────────────────

    /**
     * saveFlashcards(userId, courseTag, topic, cards) → FlashcardRecord[]
     * cards: FlashcardInputDTO[] { front_text, back_text, difficulty }
     */
    async saveFlashcards(userId, courseTag, topic, cards) {
      if (!Array.isArray(cards) || cards.length === 0) return [];
      return withTransaction(async (client) => {
        const saved = [];
        for (const card of cards) {
          const result = await client.query(
            `INSERT INTO flashcards (user_id, course_tag, topic, front_text, back_text, difficulty)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [userId, courseTag, topic, card.front_text, card.back_text, card.difficulty || 'medium']
          );
          saved.push(result.rows[0]);
        }
        return saved;
      });
    },

    async listFlashcards(userId, courseTag) {
      return query(
        `SELECT * FROM flashcards WHERE user_id = $1 AND course_tag = $2 ORDER BY created_at DESC`,
        [userId, courseTag]
      );
    },

    // ── Study Tools: Quiz (Module 7) ─────────────────────────────

    /** saveQuiz(userId, quiz) → QuizPayload */
    async saveQuiz(userId, quiz) {
      const rows = await query(
        `INSERT INTO quizzes (user_id, topic, questions)
         VALUES ($1, $2, $3)
         RETURNING quiz_id, topic, questions`,
        [userId, quiz.topic, JSON.stringify(quiz.questions)]
      );
      const r = rows[0];
      return { quiz_id: r.quiz_id, topic: r.topic, questions: r.questions };
    },

    // ── Study Tools: Focus Session / Pomodoro (Module 7) ─────────

    /**
     * upsertFocusSession(session) → FocusSessionRecord
     * Nếu timer_id đã tồn tại thì update; nếu chưa thì insert.
     */
    async upsertFocusSession(session) {
      const rows = await query(
        `INSERT INTO focus_sessions
           (timer_id, user_id, task_label, planned_minutes, completed_minutes, status, started_at, ended_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (timer_id) DO UPDATE SET
           completed_minutes = EXCLUDED.completed_minutes,
           status            = EXCLUDED.status,
           ended_at          = EXCLUDED.ended_at
         RETURNING *`,
        [
          session.timer_id,
          session.user_id,
          session.task_label,
          session.planned_minutes ?? 25,
          session.completed_minutes ?? 0,
          session.status ?? 'active',
          session.started_at ?? new Date().toISOString(),
          session.ended_at ?? null,
        ]
      );
      return rows[0];
    },

    // ── Knowledge Graph: Nodes & Edges (Module 6) ─────────────────

    /**
     * upsertGraphNodesAndEdges(userId, nodes, edges) → void
     * nodes: GraphNode[], edges: GraphEdge[]
     */
    async upsertGraphNodesAndEdges(userId, nodes, edges) {
      await withTransaction(async (client) => {
        for (const node of nodes) {
          await client.query(
            `INSERT INTO graph_nodes
               (node_id, user_id, course_tag, node_type, title, metadata, x, y, width, height, color)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT (node_id, user_id) DO UPDATE SET
               title      = EXCLUDED.title,
               metadata   = EXCLUDED.metadata,
               updated_at = now()`,
            [
              node.id, userId, node.course_tag, node.node_type || 'topic',
              node.title, JSON.stringify(node.metadata || {}),
              node.x ?? 0, node.y ?? 0, node.width ?? 250, node.height ?? 120,
              node.color ?? null,
            ]
          );
        }
        for (const edge of edges) {
          await client.query(
            `INSERT INTO graph_edges
               (edge_id, user_id, from_node, to_node, relation, label, weight)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (edge_id, user_id) DO UPDATE SET
               relation   = EXCLUDED.relation,
               label      = EXCLUDED.label,
               weight     = EXCLUDED.weight,
               updated_at = now()`,
            [
              edge.id, userId, edge.fromNode, edge.toNode,
              edge.relation || 'related_topic', edge.label ?? null, edge.weight ?? 1.0,
            ]
          );
        }
      });
    },

    /**
     * getKnowledgeSubgraph(userId, courseTag) → { nodes, edges }
     * Trả về đúng dạng JSONCanvasExport mà Module 6 / frontend cần.
     */
    async getKnowledgeSubgraph(userId, courseTag) {
      const nodes = await query(
        `SELECT node_id AS id, node_type, title, course_tag, metadata, x, y, width, height, color
         FROM graph_nodes WHERE user_id = $1 AND course_tag = $2`,
        [userId, courseTag]
      );
      const edges = await query(
        `SELECT edge_id AS id, from_node AS "fromNode", to_node AS "toNode",
                relation, label, weight
         FROM graph_edges WHERE user_id = $1`,
        [userId]
      );
      return { nodes, edges };
    },

    // ── Tool Audit Log (Module 5.3) ───────────────────────────────

    async logToolExecution(logEntry) {
      try {
        await query(
          `INSERT INTO tool_executions
             (log_id, user_id, session_id, tool_name, input_params, output_payload, status, latency_ms)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT DO NOTHING`,
          [
            logEntry.log_id,
            logEntry.user_id,
            logEntry.session_id,
            logEntry.tool_name,
            JSON.stringify(logEntry.input_params || {}),
            JSON.stringify(logEntry.output_payload || {}),
            logEntry.status,
            logEntry.latency_ms ?? 0,
          ]
        );
      } catch (err) {
        // Audit log không được làm crash server
        console.error('[postgres_storage] logToolExecution error:', err.message);
      }
    },

    // ── Graceful shutdown ─────────────────────────────────────────

    /** Gọi khi server tắt để đóng connection pool. */
    async close() {
      await pool.end();
    },
  };
}
