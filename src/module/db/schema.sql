-- =============================================================================
-- schema.sql — Intelligent Study Companion (PostgreSQL + pgvector)
-- Chạy file này 1 lần để tạo toàn bộ bảng.
-- Yêu cầu: PostgreSQL >= 15, extension pgvector đã cài.
--   Supabase: extension tự động bật; chạy qua SQL Editor.
--   Local:    CREATE EXTENSION IF NOT EXISTS vector;  (cần cài pgvector trước)
-- =============================================================================

-- ── Extension ────────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- gen_random_uuid()
-- vector type, <=> operator. Supabase keeps extensions in the `extensions` schema (Security Advisor
-- "Extension in Public"); its default search_path includes `extensions`, so `vector` / `<=>` still resolve.
-- Plain Postgres without that schema: install into the default schema as before.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
    CREATE EXTENSION IF NOT EXISTS "vector" WITH SCHEMA extensions;
    IF EXISTS (SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
               WHERE e.extname = 'vector' AND n.nspname = 'public') THEN
      ALTER EXTENSION "vector" SET SCHEMA extensions;
    END IF;
  ELSE
    CREATE EXTENSION IF NOT EXISTS "vector";
  END IF;
END $$;
-- This script must resolve `vector` wherever it lives (session-local; a missing schema is ignored).
SET search_path TO "$user", public, extensions;

-- =============================================================================
-- 1. USERS & TOKEN QUOTA
-- =============================================================================
CREATE TABLE IF NOT EXISTS users (
  user_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email        TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,            -- bcrypt/argon2, NEVER plain-text
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per user; upserted when user signs up.
CREATE TABLE IF NOT EXISTS token_quotas (
  user_id      UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  token_limit  INT NOT NULL DEFAULT 200000,
  tokens_used  INT NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =============================================================================
-- 2. CHAT SESSIONS & MESSAGES
-- =============================================================================
CREATE TABLE IF NOT EXISTS chat_sessions (
  session_id  TEXT PRIMARY KEY,            -- UUID string sent by the client
  user_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  title       TEXT NOT NULL DEFAULT 'New chat',
  course_tag  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_user ON chat_sessions(user_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  message_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   TEXT NOT NULL REFERENCES chat_sessions(session_id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('system','user','assistant','tool')),
  content      TEXT,
  tool_calls   JSONB,                      -- array of ToolCallRequest when role='assistant'
  tool_call_id TEXT,                       -- links tool result back to tool call
  tokens_used  INT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, created_at);

-- =============================================================================
-- 3. SOURCES (uploaded files) & DOCUMENT CHUNKS (RAG)
-- =============================================================================
CREATE TABLE IF NOT EXISTS sources (
  source_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  course_tag  TEXT NOT NULL,
  file_name   TEXT NOT NULL,
  file_type   TEXT,                        -- 'pdf' | 'docx' | 'txt' | ...
  page_count  INT,
  storage_path TEXT,                       -- path/URL in object storage (Supabase Storage)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sources_user_course ON sources(user_id, course_tag);

-- document_id groups all chunks from one upload
CREATE TABLE IF NOT EXISTS documents (
  document_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id    UUID NOT NULL REFERENCES sources(source_id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  course_tag   TEXT NOT NULL,
  file_name    TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- covering indexes for foreign keys (Performance Advisor "Unindexed foreign keys"): ON DELETE CASCADE scans
CREATE INDEX IF NOT EXISTS idx_documents_source ON documents(source_id);
CREATE INDEX IF NOT EXISTS idx_documents_user   ON documents(user_id);

CREATE TABLE IF NOT EXISTS document_chunks (
  chunk_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id   UUID NOT NULL REFERENCES documents(document_id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  course_tag    TEXT NOT NULL,
  file_name     TEXT NOT NULL,
  page_number   INT NOT NULL DEFAULT 1,
  content_text  TEXT NOT NULL,
  -- Embedding vector (1536 dims for text-embedding-3-small; 768 for other models)
  -- Adjust dimension to match the model you use in .env (EMBEDDING_DIM)
  embedding     VECTOR(1536),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- IVFFlat index for approximate nearest-neighbor vector search.
-- Tune lists= based on row count: sqrt(total_rows) is a good starting point.
CREATE INDEX IF NOT EXISTS idx_chunks_embedding
  ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX IF NOT EXISTS idx_chunks_user_course ON document_chunks(user_id, course_tag);
CREATE INDEX IF NOT EXISTS idx_chunks_document ON document_chunks(document_id);

-- =============================================================================
-- 4. FLASHCARDS
-- =============================================================================
CREATE TABLE IF NOT EXISTS flashcards (
  card_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  course_tag     TEXT NOT NULL,
  topic          TEXT NOT NULL,
  front_text     TEXT NOT NULL,
  back_text      TEXT NOT NULL,
  difficulty     TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  next_review_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_flashcards_user_course ON flashcards(user_id, course_tag);

-- =============================================================================
-- 5. QUIZZES
-- =============================================================================
CREATE TABLE IF NOT EXISTS quizzes (
  quiz_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  session_id TEXT,
  topic      TEXT NOT NULL,
  questions  JSONB NOT NULL,              -- array of QuizQuestion
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_quizzes_user ON quizzes(user_id);

-- =============================================================================
-- 6. FOCUS SESSIONS (Pomodoro)
-- =============================================================================
CREATE TABLE IF NOT EXISTS focus_sessions (
  timer_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  task_label        TEXT NOT NULL,
  planned_minutes   INT NOT NULL DEFAULT 25,
  completed_minutes INT NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','abandoned')),
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at          TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_focus_user ON focus_sessions(user_id, started_at DESC);

-- =============================================================================
-- 7. KNOWLEDGE GRAPH (Nodes & Edges for dot-map / Module 6)
-- =============================================================================
CREATE TABLE IF NOT EXISTS graph_nodes (
  node_id    TEXT NOT NULL,               -- application-generated stable ID
  user_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  course_tag TEXT NOT NULL,
  node_type  TEXT NOT NULL DEFAULT 'topic',
  title      TEXT NOT NULL,
  metadata   JSONB NOT NULL DEFAULT '{}',
  x INT NOT NULL DEFAULT 0,
  y INT NOT NULL DEFAULT 0,
  width  INT NOT NULL DEFAULT 250,
  height INT NOT NULL DEFAULT 120,
  color  TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (node_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_user_course ON graph_nodes(user_id, course_tag);

CREATE TABLE IF NOT EXISTS graph_edges (
  edge_id    TEXT NOT NULL,
  user_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  from_node  TEXT NOT NULL,
  to_node    TEXT NOT NULL,
  relation   TEXT NOT NULL DEFAULT 'related_topic',
  label      TEXT,
  weight     FLOAT NOT NULL DEFAULT 1.0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (edge_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_graph_edges_user ON graph_edges(user_id);

-- =============================================================================
-- 8. TOOL EXECUTION AUDIT LOG (Module 5.3)
-- =============================================================================
CREATE TABLE IF NOT EXISTS tool_executions (
  log_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID REFERENCES users(user_id) ON DELETE SET NULL,
  session_id     TEXT,
  tool_name      TEXT NOT NULL,
  input_params   JSONB NOT NULL DEFAULT '{}',
  output_payload JSONB NOT NULL DEFAULT '{}',
  status         TEXT NOT NULL CHECK (status IN ('success','error','timeout')),
  latency_ms     INT NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tool_exec_user ON tool_executions(user_id, created_at DESC);

-- =============================================================================
-- 9. ROW LEVEL SECURITY
-- Supabase exposes the `public` schema through its Data API (REST/GraphQL) to the
-- `anon` / `authenticated` roles. RLS with NO policy = those roles get no rows.
-- The backend connects as the table owner (`postgres`), which is not subject to RLS
-- (no FORCE), so server.js keeps full access.
-- shortcut: no per-user policies yet; add `TO authenticated USING ((select auth.uid()) = user_id)`
--           policies when real auth (B2 in docs/INTEGRATION.md) lands.
-- =============================================================================
ALTER TABLE users            ENABLE ROW LEVEL SECURITY;
ALTER TABLE token_quotas     ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages    ENABLE ROW LEVEL SECURITY;
ALTER TABLE sources          ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents        ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_chunks  ENABLE ROW LEVEL SECURITY;
ALTER TABLE flashcards       ENABLE ROW LEVEL SECURITY;
ALTER TABLE quizzes          ENABLE ROW LEVEL SECURITY;
ALTER TABLE focus_sessions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE graph_nodes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE graph_edges      ENABLE ROW LEVEL SECURITY;
ALTER TABLE tool_executions  ENABLE ROW LEVEL SECURITY;

-- Supabase creates public.rls_auto_enable() (SECURITY DEFINER, fired by the `ensure_rls` event
-- trigger) callable by anon/authenticated (Security Advisor warning). Event triggers do not need
-- EXECUTE, so revoking it keeps auto-RLS working while closing the public entry point.
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon, authenticated;
    END IF;
  END IF;
END $$;
