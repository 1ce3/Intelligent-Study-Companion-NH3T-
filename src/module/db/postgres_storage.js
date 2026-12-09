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
import { chunkDocumentPages } from '../rag/text_compressor.js';
import { combinedStopWords, foldVietnamese } from '../i18n/index.js';
const { Pool } = pg;

// users.is_admin arrives with migration 002; to_jsonb keeps these queries valid before it is applied.
const IS_ADMIN_SQL = `COALESCE((to_jsonb(u)->>'is_admin')::boolean, false) AS is_admin`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COURSE_COLS = 'course_id, user_id, name, instructions, memory_enabled, goal, duration_weeks, created_at';

// Row -> api.js contract shapes
const bookmarkOut = (r) => ({ id: r.bookmark_id, kind: r.kind, ref_id: r.ref_id, snapshot: r.snapshot, course: r.course || '', created: r.created_at });
const roadmapNodeOut = (r) => ({ id: r.node_id, title: r.title, description: r.description, status: r.status, done_at: r.done_at, x: r.x, y: r.y });
const sourceOut = (r) => ({ id: r.source_id, name: r.file_name, type: r.file_type, pages: r.page_count, course: r.course || '' });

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
    // DB ở xa (mỗi lần mở kết nối TLS qua pooler ≈ 4 vòng mạng ≈ 0.8 s): giữ sẵn kết nối thay vì đóng sau 30 s rảnh
    min: 5,
    idleTimeoutMillis: 10 * 60_000,
    keepAlive: true,
    connectionTimeoutMillis: 15000,   // lúc nhiều request cùng mở kết nối mới qua pooler, 5 s là quá sát
  });

  pool.on('error', (err) => {
    console.error('[postgres_storage] pool error', err.message);
  });

  // ─────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────

  /* Một trang mở cùng lúc 4–6 request, mỗi cái kiểm tra quyền sở hữu notebook bằng cùng một câu SELECT.
     Giữ kết quả (cả lời hứa đang chờ) COURSE_TTL_MS; mọi lệnh ghi vào courses xóa sạch bộ nhớ này.
     shortcut: bộ nhớ trong 1 tiến trình – chạy nhiều server thì đổi sang xóa theo sự kiện (LISTEN/NOTIFY). */
  const COURSE_TTL_MS = 2000;
  const courseCache = new Map();
  function courseRead(key, run) {
    const hit = courseCache.get(key);
    if (hit && Date.now() - hit.at < COURSE_TTL_MS) return hit.p;
    const p = run().then((rows) => rows[0] || null);
    courseCache.set(key, { at: Date.now(), p });
    p.catch(() => courseCache.delete(key));
    return p;
  }
  const forgetCourses = () => courseCache.clear();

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

  // quota_defaults.token_limit from app_settings (config/runtime_config.js); applies to NEW quota rows only
  let defaultTokenLimit = null;

  // ─────────────────────────────────────────────────────────────────
  // IStoragePort implementation
  // ─────────────────────────────────────────────────────────────────

  return {
    setDefaultTokenLimit(limit) {
      defaultTokenLimit = Number.isInteger(limit) && limit > 0 ? limit : null;
    },

    // ── Health check ──────────────────────────────────────────────
    async ping() {
      try {
        // mở sẵn các kết nối tối thiểu cùng lúc -> request đầu tiên không phải chờ bắt tay TLS
        await Promise.all(Array.from({ length: pool.options?.min || 1 }, () => query('SELECT 1')));
        return true;
      } catch {
        return false;
      }
    },

    // ── Accounts (server.js /api/auth/*) ──────────────────────────

    /** createUser({ email, displayName, passwordHash }) → user row; code 'EMAIL_TAKEN' if the email exists. */
    async createUser({ email, displayName, passwordHash }) {
      try {
        return await withTransaction(async (client) => {
          // app_settings.admin_emails (JSON array of lowercase emails) pre-authorizes admins before they sign up.
          const { rows } = await client.query(
            `INSERT INTO users (email, display_name, password_hash, is_admin)
             VALUES (lower($1), $2, $3,
               COALESCE((SELECT value ? lower($1) FROM app_settings WHERE key = 'admin_emails'), false))
             RETURNING user_id, email, display_name, password_hash, is_admin`,
            [email, displayName, passwordHash]
          );
          // Default /api/me/preferences row (migration 001). SAVEPOINT: signup still works before 001 is applied.
          await client.query('SAVEPOINT prefs');
          try {
            await client.query(
              `INSERT INTO user_preferences (user_id, profile) VALUES ($1, jsonb_build_object('display_name', $2::text))
               ON CONFLICT (user_id) DO NOTHING`,
              [rows[0].user_id, displayName]
            );
          } catch (err) {
            if (err.code !== '42P01') throw err;           // undefined_table only
            await client.query('ROLLBACK TO SAVEPOINT prefs');
          }
          return rows[0];
        });
      } catch (err) {
        if (err.code === '23505') throw Object.assign(new Error('Email already registered'), { code: 'EMAIL_TAKEN' });
        throw err;
      }
    },

    async getUserByEmail(email) {
      const rows = await query(
        `SELECT user_id, email, display_name, password_hash, ${IS_ADMIN_SQL} FROM users u WHERE email = lower($1)`,
        [email]
      );
      return rows[0] || null;
    },

    async getUserById(userId) {
      const rows = await query(
        `SELECT user_id, email, display_name, password_hash, ${IS_ADMIN_SQL} FROM users u WHERE user_id = $1::uuid`,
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
        `INSERT INTO token_quotas (user_id, token_limit)
         VALUES ($1, COALESCE($2::int, 200000))
         ON CONFLICT (user_id) DO UPDATE SET updated_at = now()
         RETURNING user_id, token_limit, tokens_used`,
        [userId, defaultTokenLimit]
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
        `INSERT INTO token_quotas (user_id, tokens_used, token_limit)
         VALUES ($1, $2, COALESCE($3::int, 200000))
         ON CONFLICT (user_id) DO UPDATE
           SET tokens_used = token_quotas.tokens_used + $2,
               updated_at  = now()
         RETURNING user_id, token_limit, tokens_used`,
        [userId, delta, defaultTokenLimit]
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
    async getSessionOwner(sessionId) {
      const rows = await query(`SELECT user_id FROM chat_sessions WHERE session_id = $1`, [sessionId]);
      return rows[0]?.user_id || null;
    },

    async getSessionMessages(sessionId, userId, limit = 20) {
      const rows = await query(
        `SELECT m.message_id, m.session_id, m.role, m.content, m.tool_calls, m.tool_call_id, m.tokens_used, m.created_at, m.meta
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
    async searchDocumentChunks({ userId, courseTag, queryText, queryEmbedding, sourceIds = null, topK = 4 }) {
      // chỉ những tệp đang tick (source_ids); tên notebook so không phân biệt hoa/thường
      const ids = Array.isArray(sourceIds) && sourceIds.length ? sourceIds.filter((x) => UUID_RE.test(String(x))) : null;
      if (queryEmbedding && Array.isArray(queryEmbedding) && queryEmbedding.length > 0) {
        // Vector similarity search (cosine distance)
        const vectorLiteral = `[${queryEmbedding.join(',')}]`;
        const rows = await query(
          `SELECT dc.chunk_id, dc.document_id, d.source_id, dc.course_tag, dc.file_name, dc.page_number, dc.content_text,
                  1 - (dc.embedding <=> $3::vector) AS similarity_score
           FROM document_chunks dc JOIN documents d ON d.document_id = dc.document_id
           WHERE dc.user_id = $1 AND lower(dc.course_tag) = lower($2) AND dc.embedding IS NOT NULL
             AND ($5::uuid[] IS NULL OR d.source_id = ANY($5::uuid[]))
           ORDER BY dc.embedding <=> $3::vector
           LIMIT $4`,
          [userId, courseTag, vectorLiteral, topK, ids]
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

      // Chưa có embedding: tìm theo TỪ (Unicode NFC + tiếng Việt có/không dấu, bỏ từ nối EN+VI).
      // Xếp hạng = số từ khớp trong đoạn (đoạn ~650 ký tự đã chia nhỏ khi tải lên).
      const STOP = combinedStopWords();
      const rawWords = String(queryText || '')
        .normalize('NFC')
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => (w.length >= 3 || (/[^\x00-\x7f]/.test(w) && w.length >= 2)) && !STOP.has(w));
      const wordSet = new Set();
      for (const w of rawWords) {
        wordSet.add(w);
        const folded = foldVietnamese(w);
        if (folded && folded !== w && folded.length >= 3 && !STOP.has(folded)) wordSet.add(folded);
      }
      const words = [...wordSet].slice(0, 14).map((w) => w.replace(/[\\%_]/g, (ch) => `\\${ch}`));
      if (!words.length) return [];
      const rows = await query(
        `SELECT dc.chunk_id, dc.document_id, d.source_id, dc.course_tag, dc.file_name, dc.page_number, dc.content_text, s.score
         FROM document_chunks dc JOIN documents d ON d.document_id = dc.document_id
         CROSS JOIN LATERAL (SELECT count(*)::int AS score FROM unnest($3::text[]) w WHERE dc.content_text ILIKE '%' || w || '%') s
         WHERE dc.user_id = $1 AND lower(dc.course_tag) = lower($2) AND s.score > 0
           AND ($5::uuid[] IS NULL OR d.source_id = ANY($5::uuid[]))
         ORDER BY s.score DESC, dc.page_number
         LIMIT $4`,
        [userId, courseTag, words, topK, ids]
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
      // cả lô trong 1 câu mỗi bảng (trước: 1 câu mỗi dòng, mỗi câu 1 vòng mạng). Trùng id trong lô: giữ dòng cuối.
      const last = (list, key) => [...new Map(list.map((x) => [key(x), x])).values()];
      // mastery / nội dung ngắn / tags không có cột riêng -> lưu trong metadata (trước đây mất sau khi khởi động lại)
      const nodeRows = last(nodes, (n) => n.id).map((n) => ({
        node_id: n.id, course_tag: n.course_tag, node_type: n.node_type || 'topic', title: n.title,
        metadata: { ...(n.metadata || {}), ...(n.mastery_score != null ? { mastery_score: n.mastery_score } : {}),
          ...(n.content ? { content: String(n.content).slice(0, 600) } : {}), ...(n.tags?.length ? { tags: n.tags.slice(0, 20) } : {}) },
        x: n.x ?? 0, y: n.y ?? 0, width: n.width ?? 250, height: n.height ?? 120, color: n.color ?? null,
      }));
      const edgeRows = last(edges, (e) => e.id).map((e) => ({
        edge_id: e.id, from_node: e.fromNode, to_node: e.toNode, relation: e.relation || 'related_topic', label: e.label ?? null, weight: e.weight ?? 1.0,
      }));
      await withTransaction(async (client) => {
        if (nodeRows.length) await client.query(
          `INSERT INTO graph_nodes (node_id, user_id, course_tag, node_type, title, metadata, x, y, width, height, color)
           SELECT r.node_id, $1, r.course_tag, r.node_type, r.title, r.metadata, r.x, r.y, r.width, r.height, r.color
           FROM jsonb_to_recordset($2::jsonb) AS r(node_id text, course_tag text, node_type text, title text, metadata jsonb,
                                                   x int, y int, width int, height int, color text)
           ON CONFLICT (node_id, user_id) DO UPDATE SET
             title      = EXCLUDED.title,
             metadata   = graph_nodes.metadata || EXCLUDED.metadata,   -- gộp, không ghi đè (mastery + tóm tắt cùng sống)
             updated_at = now()`,
          [userId, JSON.stringify(nodeRows)]
        );
        if (edgeRows.length) await client.query(
          `INSERT INTO graph_edges (edge_id, user_id, from_node, to_node, relation, label, weight)
           SELECT r.edge_id, $1, r.from_node, r.to_node, r.relation, r.label, r.weight
           FROM jsonb_to_recordset($2::jsonb) AS r(edge_id text, from_node text, to_node text, relation text, label text, weight float8)
           ON CONFLICT (edge_id, user_id) DO UPDATE SET
             relation   = EXCLUDED.relation,
             label      = EXCLUDED.label,
             weight     = EXCLUDED.weight,
             updated_at = now()`,
          [userId, JSON.stringify(edgeRows)]
        );
      });
    },

    /**
     * getKnowledgeSubgraph(userId, courseTag) → { nodes, edges }
     * Trả về đúng dạng JSONCanvasExport mà Module 6 / frontend cần.
     */
    async getKnowledgeSubgraph(userId, courseTag) {
      const [rows, edges] = await Promise.all([query(
        `SELECT node_id AS id, node_type, title, course_tag, metadata, x, y, width, height, color, updated_at
         FROM graph_nodes WHERE user_id = $1 AND lower(course_tag) = lower($2)`,
        [userId, courseTag]
      ), query(
        `SELECT edge_id AS id, from_node AS "fromNode", to_node AS "toNode",
                relation, label, weight
         FROM graph_edges WHERE user_id = $1`,
        [userId]
      )]);
      const nodes = rows.map((r) => ({ ...r, mastery_score: r.metadata?.mastery_score ?? null, content: r.metadata?.content || '', tags: r.metadata?.tags || [] }));
      return { nodes, edges };
    },

    /** Single-query fetch of all graph nodes across all courses for a user (avoids N-course fan-out). */
    async getAllGraphNodes(userId) {
      const rows = await query(
        `SELECT node_id AS id, node_type, title, course_tag, metadata, x, y, width, height, color, updated_at
         FROM graph_nodes WHERE user_id = $1`,
        [userId]
      );
      return rows.map((r) => ({ ...r, mastery_score: r.metadata?.mastery_score ?? null, content: r.metadata?.content || '', tags: r.metadata?.tags || [] }));
    },

    // ── Personal data: /api/me/preferences · /layout · /avatar (migration 001) ──
    // Every function below takes the verified userId first and scopes every statement by it.

    async getPreferences(userId) {
      const rows = await query(
        `INSERT INTO user_preferences (user_id, profile)
         SELECT user_id, jsonb_build_object('display_name', display_name) FROM users WHERE user_id = $1
         ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
         RETURNING profile, study, confidence, instructions, layout, avatar`,
        [userId]
      );
      return rows[0] || null;
    },

    /** prefs = validated {profile, study, confidence, instructions} (server.js validates). */
    async savePreferences(userId, prefs) {
      await query(
        `INSERT INTO user_preferences (user_id, profile, study, confidence, instructions, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (user_id) DO UPDATE SET profile = $2, study = $3, confidence = $4, instructions = $5, updated_at = now()`,
        [userId, JSON.stringify(prefs.profile), JSON.stringify(prefs.study), JSON.stringify(prefs.confidence), prefs.instructions]
      );
      // display_name drives the Home greeting and /api/auth/me
      if (prefs.profile?.display_name) {
        await query(`UPDATE users SET display_name = $2 WHERE user_id = $1`, [userId, prefs.profile.display_name]);
      }
    },

    /** field = 'layout' | 'avatar' (whitelisted – never interpolate user input). */
    async getPreferenceField(userId, field) {
      if (field !== 'layout' && field !== 'avatar') throw new Error('Unknown preference field');
      const rows = await query(`SELECT ${field} AS v FROM user_preferences WHERE user_id = $1`, [userId]);
      return rows[0]?.v ?? null;
    },

    async setPreferenceField(userId, field, value) {
      if (field !== 'layout' && field !== 'avatar') throw new Error('Unknown preference field');
      await query(
        `INSERT INTO user_preferences (user_id, ${field}, updated_at) VALUES ($1, $2, now())
         ON CONFLICT (user_id) DO UPDATE SET ${field} = $2, updated_at = now()`,
        [userId, value === null ? null : JSON.stringify(value)]
      );
    },

    // ── Notebooks: /api/courses ───────────────────────────────────

    /** → [{id, name, source_count, updated}]  updated = latest change to the notebook, its sources or chats. */
    async listCourses(userId) {
      const rows = await query(
        `SELECT c.course_id, c.name, c.memory_enabled, c.goal, c.duration_weeks, c.instructions, c.created_at,
                (SELECT count(*)::int FROM sources s WHERE s.user_id = c.user_id AND s.course_id = c.course_id) AS source_count,
                GREATEST(c.updated_at,
                         (SELECT max(s.created_at) FROM sources s WHERE s.user_id = c.user_id AND s.course_id = c.course_id),
                         (SELECT max(cs.updated_at) FROM chat_sessions cs WHERE cs.user_id = c.user_id AND lower(cs.course_tag) = lower(c.name))
                ) AS updated
         FROM courses c WHERE c.user_id = $1 ORDER BY updated DESC`,
        [userId]
      );
      return rows.map((r) => ({
        id: r.course_id, name: r.name, source_count: r.source_count, updated: r.updated,
        goal: r.goal, duration_weeks: r.duration_weeks, instructions: r.instructions, created_at: r.created_at,
      }));
    },

    /** → course row | null. null also when the course belongs to someone else (callers answer 404). */
    async getCourse(userId, courseId) {
      if (!UUID_RE.test(String(courseId))) return null;
      const row = await courseRead(`id:${userId}:${courseId}`, () => query(
        `SELECT ${COURSE_COLS} FROM courses WHERE user_id = $1 AND course_id = $2`, [userId, courseId]));
      // tra theo id rồi thì lần tra theo tên ngay sau đó (vd. hồ sơ học thích ứng) không cần thêm vòng mạng
      if (row) courseCache.set(`name:${userId}:${row.name.toLowerCase()}`, { at: Date.now(), p: Promise.resolve(row) });
      return row;
    },

    async getCourseByName(userId, name) {
      return courseRead(`name:${userId}:${String(name).toLowerCase()}`, () => query(
        `SELECT ${COURSE_COLS} FROM courses WHERE user_id = $1 AND lower(name) = lower($2)`, [userId, name]));
    },

    /** → {id, name, source_count, updated}; code 'COURSE_EXISTS' on a duplicate name. */
    async createCourse(userId, name, { goal = '', duration_weeks = 4, instructions = '' } = {}) {
      try {
        const rows = await query(
          `INSERT INTO courses (user_id, name, goal, duration_weeks, instructions) VALUES ($1, $2, $3, $4, $5)
           RETURNING course_id, name, updated_at`,
          [userId, name, goal, duration_weeks, instructions]
        );
        forgetCourses();
        return { id: rows[0].course_id, name: rows[0].name, source_count: 0, updated: rows[0].updated_at };
      } catch (err) {
        if (err.code === '23505') throw Object.assign(new Error('A notebook with this name already exists'), { code: 'COURSE_EXISTS' });
        throw err;
      }
    },

    /**
     * Deletes the notebook. Its notes, bookmarks and roadmap cascade; its sources (and their RAG chunks)
     * and chats move to General so no uploaded file is lost silently. → true | false (not found / not owner)
     */
    async deleteCourse(userId, courseId) {
      if (!UUID_RE.test(String(courseId))) return false;
      return withTransaction(async (client) => {
        const { rows } = await client.query(
          `SELECT name FROM courses WHERE user_id = $1 AND course_id = $2 FOR UPDATE`, [userId, courseId]
        );
        if (!rows[0]) return false;
        const name = rows[0].name;
        await client.query(
          `UPDATE sources SET course_id = NULL, course_tag = 'GENERAL' WHERE user_id = $1 AND course_id = $2`, [userId, courseId]
        );
        await client.query(
          `UPDATE documents SET course_tag = 'GENERAL' WHERE user_id = $1 AND lower(course_tag) = lower($2)`, [userId, name]
        );
        await client.query(
          `UPDATE document_chunks SET course_tag = 'GENERAL' WHERE user_id = $1 AND lower(course_tag) = lower($2)`, [userId, name]
        );
        await client.query(
          `UPDATE chat_sessions SET course_tag = NULL WHERE user_id = $1 AND lower(course_tag) = lower($2)`, [userId, name]
        );
        await client.query(`DELETE FROM courses WHERE user_id = $1 AND course_id = $2`, [userId, courseId]);
        forgetCourses();
        return true;
      });
    },

    /** patch = {name?, instructions?, memory_enabled?, goal?, duration_weeks?} → true | false
     *  When `name` changes, cascades course_tag across sources, documents, document_chunks, chat_sessions, flashcards, graph_nodes inside one transaction. */
    async updateCourse(userId, courseId, patch) {
      if (!UUID_RE.test(String(courseId))) return false;
      const newName = patch.name !== undefined ? String(patch.name || '').trim() : null;
      if (newName !== null && newName.toLowerCase() === 'general') {
        throw Object.assign(new Error('"General" is reserved'), { code: 'COURSE_EXISTS' });
      }
      if (!newName) {
        const rows = await query(
          `UPDATE courses SET instructions = COALESCE($3, instructions),
                              memory_enabled = COALESCE($4, memory_enabled),
                              goal = COALESCE($5, goal),
                              duration_weeks = COALESCE($6, duration_weeks),
                              updated_at = now()
           WHERE user_id = $1 AND course_id = $2 RETURNING course_id`,
          [userId, courseId, patch.instructions ?? null, patch.memory_enabled ?? null, patch.goal ?? null, patch.duration_weeks ?? null]
        );
        forgetCourses();
        return rows.length > 0;
      }
      try {
        const updated = await withTransaction(async (client) => {
          const { rows } = await client.query(
            `SELECT name FROM courses WHERE user_id = $1 AND course_id = $2 FOR UPDATE`,
            [userId, courseId]
          );
          if (!rows[0]) return false;
          const oldName = rows[0].name;
          await client.query(
            `UPDATE courses SET name = $3,
                                instructions = COALESCE($4, instructions),
                                memory_enabled = COALESCE($5, memory_enabled),
                                goal = COALESCE($6, goal),
                                duration_weeks = COALESCE($7, duration_weeks),
                                updated_at = now()
             WHERE user_id = $1 AND course_id = $2`,
            [userId, courseId, newName, patch.instructions ?? null, patch.memory_enabled ?? null, patch.goal ?? null, patch.duration_weeks ?? null]
          );
          if (oldName !== newName) {
            await client.query(
              `UPDATE sources SET course_tag = $3 WHERE user_id = $1 AND (course_id = $2 OR lower(course_tag) = lower($4))`,
              [userId, courseId, newName, oldName]
            );
            await client.query(
              `UPDATE documents SET course_tag = $3 WHERE user_id = $1 AND lower(course_tag) = lower($2)`,
              [userId, oldName, newName]
            );
            await client.query(
              `UPDATE document_chunks SET course_tag = $3 WHERE user_id = $1 AND lower(course_tag) = lower($2)`,
              [userId, oldName, newName]
            );
            await client.query(
              `UPDATE chat_sessions SET course_tag = $3 WHERE user_id = $1 AND lower(course_tag) = lower($2)`,
              [userId, oldName, newName]
            );
            await client.query(
              `UPDATE flashcards SET course_tag = $3 WHERE user_id = $1 AND lower(course_tag) = lower($2)`,
              [userId, oldName, newName]
            );
            await client.query(
              `UPDATE graph_nodes SET course_tag = $3 WHERE user_id = $1 AND lower(course_tag) = lower($2)`,
              [userId, oldName, newName]
            );
          }
          return true;
        });
        forgetCourses();
        return updated;
      } catch (err) {
        if (err.code === '23505') {
          throw Object.assign(new Error('A notebook with this name already exists'), { code: 'COURSE_EXISTS' });
        }
        throw err;
      }
    },

    // ── Notes (course_notes): AI observations about the learner ───

    async listCourseNotes(userId, courseId, limit = 200) {
      if (!UUID_RE.test(String(courseId))) return [];
      const rows = await query(
        `SELECT note_id, kind, text, created_at FROM course_notes
         WHERE user_id = $1 AND course_id = $2 ORDER BY created_at DESC LIMIT $3`,
        [userId, courseId, limit]
      );
      return rows.map((r) => ({ id: r.note_id, kind: r.kind, text: r.text, created: r.created_at }));
    },

    /** Inserts only when the course is the user's AND memory is enabled. → note | null */
    async addCourseNote(userId, courseId, { kind, text }) {
      if (!UUID_RE.test(String(courseId))) return null;
      const rows = await query(
        `INSERT INTO course_notes (course_id, user_id, kind, text)
         SELECT course_id, user_id, $3, $4 FROM courses WHERE user_id = $1 AND course_id = $2 AND memory_enabled
         RETURNING note_id, kind, text, created_at`,
        [userId, courseId, kind, text]
      );
      const r = rows[0];
      return r ? { id: r.note_id, kind: r.kind, text: r.text, created: r.created_at } : null;
    },

    async deleteCourseNote(userId, noteId) {
      if (!UUID_RE.test(String(noteId))) return false;
      const rows = await query(`DELETE FROM course_notes WHERE user_id = $1 AND note_id = $2 RETURNING note_id`, [userId, noteId]);
      return rows.length > 0;
    },

    // ── Bookmarks ─────────────────────────────────────────────────

    /** courseId: UUID = that notebook, null = General only, undefined = all. */
    async listBookmarks(userId, courseId) {
      const rows = await query(
        `SELECT b.bookmark_id, b.kind, b.ref_id, b.snapshot, b.created_at, c.name AS course
         FROM bookmarks b LEFT JOIN courses c ON c.course_id = b.course_id
         WHERE b.user_id = $1
           AND ($2::boolean OR b.course_id IS NOT DISTINCT FROM $3::uuid)
         ORDER BY b.created_at DESC LIMIT 500`,
        [userId, courseId === undefined, courseId ?? null]
      );
      return rows.map(bookmarkOut);
    },

    /** b = {course_id|null, kind, ref_id|null, snapshot} (validated by server.js) → bookmark */
    async addBookmark(userId, b) {
      const rows = await query(
        `INSERT INTO bookmarks (user_id, course_id, kind, ref_id, snapshot)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING bookmark_id, kind, ref_id, snapshot, created_at,
                   (SELECT name FROM courses WHERE course_id = $2) AS course`,
        [userId, b.course_id ?? null, b.kind, b.ref_id ?? null, JSON.stringify(b.snapshot ?? {})]
      );
      return bookmarkOut(rows[0]);
    },

    async deleteBookmark(userId, bookmarkId) {
      if (!UUID_RE.test(String(bookmarkId))) return false;
      const rows = await query(`DELETE FROM bookmarks WHERE user_id = $1 AND bookmark_id = $2 RETURNING bookmark_id`, [userId, bookmarkId]);
      return rows.length > 0;
    },

    // ── Roadmap ───────────────────────────────────────────────────

    /** → {nodes:[{id, title, description, status, done_at, x, y}], edges:[{id, from, to}]} (course ownership checked by caller) */
    async getRoadmap(userId, courseId) {
      const [nodes, edges] = await Promise.all([
        query(`SELECT node_id, title, description, status, done_at, x, y FROM roadmap_nodes
               WHERE user_id = $1 AND course_id = $2 ORDER BY created_at, node_id`, [userId, courseId]),
        query(`SELECT edge_id, from_node, to_node FROM roadmap_edges WHERE user_id = $1 AND course_id = $2`, [userId, courseId]),
      ]);
      return {
        nodes: nodes.map(roadmapNodeOut),
        edges: edges.map((e) => ({ id: e.edge_id, from: e.from_node, to: e.to_node })),
      };
    },

    /**
     * Replaces the whole roadmap. nodes[i].id / edges[j].from|to are client refs (any string); the server
     * assigns fresh UUIDs so a client can never collide with another user's rows. → saved roadmap
     */
    async replaceRoadmap(userId, courseId, { nodes, edges }) {
      await withTransaction(async (client) => {
        await client.query(`DELETE FROM roadmap_nodes WHERE user_id = $1 AND course_id = $2`, [userId, courseId]);
        const idOf = new Map();
        for (const n of nodes) {
          const { rows } = await client.query(
            `INSERT INTO roadmap_nodes (user_id, course_id, title, description, status, done_at, x, y)
             VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = 'done' THEN COALESCE($6::timestamptz, now()) END, $7, $8)
             RETURNING node_id`,
            [userId, courseId, n.title, n.description, n.status, n.done_at ?? null, n.x, n.y]
          );
          idOf.set(n.id, rows[0].node_id);
        }
        for (const e of edges) {
          const from = idOf.get(e.from), to = idOf.get(e.to);
          if (!from || !to || from === to) continue;
          await client.query(
            `INSERT INTO roadmap_edges (user_id, course_id, from_node, to_node) VALUES ($1, $2, $3, $4)
             ON CONFLICT (from_node, to_node) DO NOTHING`,
            [userId, courseId, from, to]
          );
        }
      });
      return this.getRoadmap(userId, courseId);
    },

    /** → node | null (not found / not owner) */
    async setRoadmapNodeStatus(userId, nodeId, status) {
      if (!UUID_RE.test(String(nodeId))) return null;
      const rows = await query(
        `UPDATE roadmap_nodes SET status = $3, done_at = CASE WHEN $3 = 'done' THEN now() END, updated_at = now()
         WHERE user_id = $1 AND node_id = $2
         RETURNING node_id, title, description, status, done_at, x, y`,
        [userId, nodeId, status]
      );
      return rows[0] ? roadmapNodeOut(rows[0]) : null;
    },

    // ── Sources (+ stored content for preview) ────────────────────

    /** → [{id, name, type, pages, course}]  course = notebook name, "" = General */
    async listSources(userId) {
      const rows = await query(
        `SELECT s.source_id, s.file_name, s.file_type, s.page_count, c.name AS course
         FROM sources s LEFT JOIN courses c ON c.course_id = s.course_id
         WHERE s.user_id = $1 ORDER BY s.created_at DESC`,
        [userId]
      );
      return rows.map(sourceOut);
    },

    /**
     * src = {course: course row | null, fileName, fileType, mimeType, bytes: Buffer, pages: string[]}
     * Stores the file + per-page text, and indexes the pages as RAG chunks (keyword search until embeddings exist).
     */
    async createSource(userId, src) {
      return withTransaction(async (client) => {
        const tag = src.course ? src.course.name : 'GENERAL';
        const { rows } = await client.query(
          `INSERT INTO sources (user_id, course_tag, course_id, file_name, file_type, mime_type, byte_size, file_bytes, page_count)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING source_id, file_name, file_type, page_count`,
          [userId, tag, src.course?.course_id ?? null, src.fileName, src.fileType, src.mimeType,
           src.bytes.length, src.bytes, src.pages.length]
        );
        const sourceId = rows[0].source_id;
        const doc = await client.query(
          `INSERT INTO documents (source_id, user_id, course_tag, file_name) VALUES ($1, $2, $3, $4) RETURNING document_id`,
          [sourceId, userId, tag, src.fileName]
        );
        if (src.pages.length > 0) {
          const pageNums = src.pages.map((_, i) => i + 1);
          await client.query(
            `INSERT INTO source_pages (source_id, user_id, page_number, text)
             SELECT $1, $2, p, t
             FROM unnest($3::int[], $4::text[]) AS u(p, t)`,
            [sourceId, userId, pageNums, src.pages]
          );
        }
        // Paragraph-aware ~650-char overlapping chunks so .txt/.md/.docx and dense PDF pages are fully searchable
        const chunks = chunkDocumentPages(src.pages, { maxChunkChars: 650, overlapChars: 100 });
        if (chunks.length > 0) {
          await client.query(
            `INSERT INTO document_chunks (document_id, user_id, course_tag, file_name, page_number, content_text)
             SELECT $1, $2, $3, $4, p, t
             FROM unnest($5::int[], $6::text[]) AS u(p, t)`,
            [
              doc.rows[0].document_id,
              userId,
              tag,
              src.fileName,
              chunks.map((c) => c.page_number),
              chunks.map((c) => c.content_text),
            ]
          );
        }
        return sourceOut({ ...rows[0], course: src.course?.name ?? null });
      });
    },

    /** Moves a source (and its RAG chunks) to another notebook; course = row | null (General). → true | false */
    async moveSource(userId, sourceId, course) {
      if (!UUID_RE.test(String(sourceId))) return false;
      const tag = course ? course.name : 'GENERAL';
      return withTransaction(async (client) => {
        const { rows } = await client.query(
          `UPDATE sources SET course_id = $3, course_tag = $4 WHERE user_id = $1 AND source_id = $2 RETURNING source_id`,
          [userId, sourceId, course?.course_id ?? null, tag]
        );
        if (!rows[0]) return false;
        await client.query(
          `UPDATE documents SET course_tag = $3 WHERE user_id = $1 AND source_id = $2`, [userId, sourceId, tag]
        );
        await client.query(
          `UPDATE document_chunks SET course_tag = $3
           WHERE user_id = $1 AND document_id IN (SELECT document_id FROM documents WHERE user_id = $1 AND source_id = $2)`,
          [userId, sourceId, tag]
        );
        return true;
      });
    },

    /** Deletes the source; documents, chunks and pages cascade. → true | false */
    async deleteSource(userId, sourceId) {
      if (!UUID_RE.test(String(sourceId))) return false;
      const rows = await query(`DELETE FROM sources WHERE user_id = $1 AND source_id = $2 RETURNING source_id`, [userId, sourceId]);
      return rows.length > 0;
    },

    /** Replaces one source page's extracted text (e.g. cached Vision OCR) and refreshes its RAG chunks atomically. */
    async updateSourcePageText(userId, sourceId, pageNumber, text) {
      if (!UUID_RE.test(String(sourceId))) return false;
      const pNum = Math.floor(Number(pageNumber));
      if (!Number.isFinite(pNum) || pNum < 1) return false;
      const cleanText = String(text || '').trim();
      return withTransaction(async (client) => {
        const srcRows = await client.query(
          `SELECT source_id, course_tag, file_name FROM sources WHERE user_id = $1 AND source_id = $2`,
          [userId, sourceId]
        );
        if (!srcRows.rows[0]) return false;
        const src = srcRows.rows[0];
        await client.query(
          `INSERT INTO source_pages (source_id, user_id, page_number, text)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (source_id, page_number) DO UPDATE SET text = EXCLUDED.text`,
          [sourceId, userId, pNum, cleanText]
        );
        const docRows = await client.query(
          `SELECT document_id FROM documents WHERE user_id = $1 AND source_id = $2 LIMIT 1`,
          [userId, sourceId]
        );
        if (docRows.rows[0]) {
          const docId = docRows.rows[0].document_id;
          await client.query(
            `DELETE FROM document_chunks WHERE user_id = $1 AND document_id = $2 AND page_number = $3`,
            [userId, docId, pNum]
          );
          if (cleanText) {
            const pageChunks = chunkDocumentPages([cleanText], { maxChunkChars: 650, overlapChars: 100 });
            if (pageChunks.length > 0) {
              await client.query(
                `INSERT INTO document_chunks (document_id, user_id, course_tag, file_name, page_number, content_text)
                 SELECT $1, $2, $3, $4, $5, t
                 FROM unnest($6::text[]) AS u(t)`,
                [docId, userId, src.course_tag || 'GENERAL', src.file_name, pNum, pageChunks.map((c) => c.content_text)]
              );
            }
          }
        }
        return true;
      });
    },

    /** → {id, name, type, mime_type, byte_size, pages:[{page, text}]} | null.  withFile adds `file` (Buffer). */
    async getSourceContent(userId, sourceId, { withFile = false } = {}) {
      if (!UUID_RE.test(String(sourceId))) return null;
      const rows = await query(
        `SELECT source_id, file_name, file_type, mime_type, byte_size${withFile ? ', file_bytes' : ''}
         FROM sources WHERE user_id = $1 AND source_id = $2`,
        [userId, sourceId]
      );
      if (!rows[0]) return null;
      const pages = withFile ? [] : await query(
        `SELECT page_number, text FROM source_pages WHERE user_id = $1 AND source_id = $2 ORDER BY page_number`,
        [userId, sourceId]
      );
      const r = rows[0];
      return {
        id: r.source_id, name: r.file_name, type: r.file_type, mime_type: r.mime_type, byte_size: r.byte_size,
        pages: pages.map((p) => ({ page: p.page_number, text: p.text })),
        ...(withFile ? { file: r.file_bytes } : {}),
      };
    },

    // ── Runtime config (app_settings, migration 002) + Supabase Vault ─────
    // Vault values are read server-side only and are never returned by any HTTP route.

    // ── storage/feature_store.js write-through (feature_state, migration 003) ──

    async loadFeatureRows() {
      return query(`SELECT bucket, owner_key, data FROM feature_state`);
    },

    /** rows = [{bucket, key, userId, json}] upserts, or [{bucket, key, json: null}] deletes; one transaction. */
    async saveFeatureRows(rows) {
      if (!rows.length) return;
      const run = rows.length === 1 ? (fn) => fn({ query }) : withTransaction;   // 1 câu đã tự là nguyên tử
      await run(async (client) => {
        for (const r of rows) {
          if (r.json === null) {
            await client.query(`DELETE FROM feature_state WHERE bucket = $1 AND owner_key = $2`, [r.bucket, r.key]);
            continue;
          }
          // user_id stays NULL when the owner is not a stored user (e.g. a study group), so the FK never fails
          await client.query(
            `INSERT INTO feature_state (bucket, owner_key, user_id, data, updated_at)
             VALUES ($1, $2, (SELECT user_id FROM users WHERE user_id = $3::uuid), $4, now())
             ON CONFLICT (bucket, owner_key) DO UPDATE SET user_id = EXCLUDED.user_id, data = EXCLUDED.data, updated_at = now()`,
            [r.bucket, r.key, UUID_RE.test(String(r.userId || '')) ? r.userId : null, r.json]
          );
        }
      });
    },

    async getAppSettings() {
      const rows = await query(`SELECT key, value, updated_at FROM app_settings`);
      return Object.fromEntries(rows.map((r) => [r.key, r.value]));
    },

    async setAppSetting(key, value, updatedBy = null) {
      await query(
        `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (key) DO UPDATE SET value = $2, updated_by = $3, updated_at = now()`,
        [key, JSON.stringify(value), updatedBy]
      );
    },

    /** → {name: decryptedValue} for the given names (missing names are absent). */
    async getSecrets(names) {
      if (!names.length) return {};
      const rows = await query(
        `SELECT name, decrypted_secret FROM vault.decrypted_secrets WHERE name = ANY($1::text[])`, [names]
      );
      return Object.fromEntries(rows.map((r) => [r.name, r.decrypted_secret]));
    },

    /**
     * Creates or replaces a Vault secret by name. Never logs the value.
     * The backend role may call vault.create_secret / update_secret and read vault.decrypted_secrets,
     * but has no row-lock privilege on vault.secrets – so look up by the view and retry once if a
     * concurrent create wins the unique name.
     */
    async setSecret(name, value) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const rows = await query(`SELECT id FROM vault.decrypted_secrets WHERE name = $1`, [name]);
        try {
          if (rows[0]) await query(`SELECT vault.update_secret($1, $2)`, [rows[0].id, value]);
          else await query(`SELECT vault.create_secret($1, $2, $3)`, [value, name, 'study-companion provider key']);
          return;
        } catch (err) {
          if (err.code !== '23505' || attempt) throw new Error(`Vault write failed (${err.code || 'error'})`);
        }
      }
    },

    /** → [{name, updated_at, last4}] – last4 is the only part of a value that ever leaves this function. */
    async listSecretsMasked() {
      const rows = await query(
        `SELECT name, updated_at, right(decrypted_secret, 4) AS last4 FROM vault.decrypted_secrets
         WHERE name LIKE 'provider:%' OR name LIKE 'service:%' ORDER BY name`
      );
      return rows.map((r) => ({ name: r.name, updated_at: r.updated_at, last4: r.last4 }));
    },

    /** Stores {route, model, provider, fallback_used, latency_ms, tokens} on the session's last assistant message. */
    async setLastAssistantMeta(userId, sessionId, meta) {
      await query(
        `UPDATE chat_messages SET meta = $3
         WHERE message_id = (
           SELECT m.message_id FROM chat_messages m JOIN chat_sessions s ON s.session_id = m.session_id
           WHERE m.session_id = $2 AND s.user_id = $1 AND m.role = 'assistant'
           ORDER BY m.created_at DESC LIMIT 1)`,
        [userId, sessionId, JSON.stringify(meta)]
      );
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
