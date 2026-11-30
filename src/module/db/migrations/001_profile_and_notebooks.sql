-- =============================================================================
-- 001_profile_and_notebooks.sql — per-user personal data + notebooks
-- Additive only (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / ON CONFLICT DO NOTHING); safe to re-run.
-- Apply after schema.sql. Shapes follow the contract at the top of Frontend/shared/api.js.
-- Every user-owned table: user_id FK ON DELETE CASCADE, RLS enabled (no policies, as schema.sql §9),
-- an index covering every FK.
-- =============================================================================

-- ── Personal data: /api/me/preferences, /api/me/layout, /api/me/avatar ───────
-- One row per user, created at signup with profile.display_name filled in.
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id      UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  profile      JSONB NOT NULL DEFAULT '{}',   -- {display_name, program, year}
  study        JSONB NOT NULL DEFAULT '{}',   -- {availability[7][], max_minutes_per_day, session_minutes, horizon_days, reminder_days, spaced_review, default_mode}
  confidence   JSONB NOT NULL DEFAULT '{}',   -- {"<course name>": 1..5}
  instructions TEXT  NOT NULL DEFAULT '' CHECK (char_length(instructions) <= 2000),
  layout       JSONB,                         -- {main[], side[], hidden[]} | NULL = frontend default
  avatar       JSONB,                         -- avatar config | NULL
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Notebooks: /api/courses (each course = one notebook) ─────────────────────
-- "General" is virtual (frontend id "general"); it is NOT stored here.
-- name is also the course_tag used by sources / chat_sessions / document_chunks (no rename endpoint exists).
CREATE TABLE IF NOT EXISTS courses (
  course_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  name           TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  instructions   TEXT NOT NULL DEFAULT '' CHECK (char_length(instructions) <= 2000),  -- /api/courses/:id/instructions
  memory_enabled BOOLEAN NOT NULL DEFAULT true,                                       -- /api/courses/:id/notes {enabled}
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- 409 on duplicate name per user (case-insensitive); also covers the user_id FK
CREATE UNIQUE INDEX IF NOT EXISTS uq_courses_user_name ON courses(user_id, lower(name));

-- ── Notes (AI-written observations about the learner in one notebook) ────────
-- GET /api/courses/:id/notes, DELETE /api/notes/:id. Written only by the record_learning_note tool.
CREATE TABLE IF NOT EXISTS course_notes (
  note_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id  UUID NOT NULL REFERENCES courses(course_id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('concept','preference','milestone','learning_style')),
  text       TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_course_notes_course ON course_notes(course_id, created_at);
CREATE INDEX IF NOT EXISTS idx_course_notes_user   ON course_notes(user_id);

-- ── Bookmarks (user-saved items): /api/bookmarks ─────────────────────────────
-- course_id NULL = General notebook. snapshot = the item as it looked when saved.
CREATE TABLE IF NOT EXISTS bookmarks (
  bookmark_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  course_id   UUID REFERENCES courses(course_id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('quiz','answer','article','source','flashcard')),
  ref_id      TEXT CHECK (char_length(ref_id) <= 200),
  snapshot    JSONB NOT NULL DEFAULT '{}' CHECK (pg_column_size(snapshot) <= 65536),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bookmarks_user_course ON bookmarks(user_id, course_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookmarks_course      ON bookmarks(course_id);

-- ── Roadmap (accomplishments + prerequisites) per user + notebook ────────────
-- GET/PUT /api/courses/:id/roadmap, PATCH /api/roadmap/nodes/:id {status}.
-- Separate from graph_nodes/graph_edges: those are keyed by a free-text course_tag and TEXT ids and
-- hold the knowledge map; roadmap rows need a real course FK (cascade on notebook delete) and typed status.
CREATE TABLE IF NOT EXISTS roadmap_nodes (
  node_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  course_id   UUID NOT NULL REFERENCES courses(course_id) ON DELETE CASCADE,
  title       TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  status      TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','done')),
  done_at     TIMESTAMPTZ,
  x           INT NOT NULL DEFAULT 0,
  y           INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_roadmap_nodes_course ON roadmap_nodes(course_id);
CREATE INDEX IF NOT EXISTS idx_roadmap_nodes_user   ON roadmap_nodes(user_id);

-- from_node is a prerequisite of to_node
CREATE TABLE IF NOT EXISTS roadmap_edges (
  edge_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  course_id  UUID NOT NULL REFERENCES courses(course_id) ON DELETE CASCADE,
  from_node  UUID NOT NULL REFERENCES roadmap_nodes(node_id) ON DELETE CASCADE,
  to_node    UUID NOT NULL REFERENCES roadmap_nodes(node_id) ON DELETE CASCADE,
  CHECK (from_node <> to_node)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_roadmap_edges_pair ON roadmap_edges(from_node, to_node);  -- covers from_node FK
CREATE INDEX IF NOT EXISTS idx_roadmap_edges_to     ON roadmap_edges(to_node);
CREATE INDEX IF NOT EXISTS idx_roadmap_edges_course ON roadmap_edges(course_id);
CREATE INDEX IF NOT EXISTS idx_roadmap_edges_user   ON roadmap_edges(user_id);

-- ── Sources: stored content for preview (GET /api/sources/:id/content) ───────
-- course_id NULL = General (course_tag 'GENERAL'). Original file ≤ 10 MB.
ALTER TABLE sources ADD COLUMN IF NOT EXISTS course_id  UUID REFERENCES courses(course_id) ON DELETE SET NULL;
ALTER TABLE sources ADD COLUMN IF NOT EXISTS mime_type  TEXT;
ALTER TABLE sources ADD COLUMN IF NOT EXISTS byte_size  INT;
ALTER TABLE sources ADD COLUMN IF NOT EXISTS file_bytes BYTEA;
DO $$ BEGIN
  ALTER TABLE sources ADD CONSTRAINT sources_file_bytes_max_10mb CHECK (octet_length(file_bytes) <= 10485760);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_sources_course ON sources(course_id);

-- Extracted text, one row per page (txt/md = one page)
CREATE TABLE IF NOT EXISTS source_pages (
  source_id   UUID NOT NULL REFERENCES sources(source_id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  page_number INT  NOT NULL CHECK (page_number >= 1),
  text        TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (source_id, page_number)   -- covers the source_id FK
);
CREATE INDEX IF NOT EXISTS idx_source_pages_user ON source_pages(user_id);

-- ── Backfill: one preferences row for every existing user ────────────────────
INSERT INTO user_preferences (user_id, profile)
SELECT user_id, jsonb_build_object('display_name', display_name) FROM users
ON CONFLICT (user_id) DO NOTHING;

-- ── Backfill: existing chat / source course tags become notebooks ────────────
INSERT INTO courses (user_id, name)
SELECT DISTINCT ON (t.user_id, lower(t.name)) t.user_id, t.name
FROM (
  SELECT user_id, btrim(course_tag) AS name FROM chat_sessions WHERE course_tag IS NOT NULL
  UNION ALL
  SELECT user_id, btrim(course_tag) FROM sources
) t
WHERE char_length(t.name) BETWEEN 1 AND 60 AND upper(t.name) <> 'GENERAL'
ON CONFLICT (user_id, lower(name)) DO NOTHING;

UPDATE sources s SET course_id = c.course_id
FROM courses c
WHERE s.course_id IS NULL AND c.user_id = s.user_id AND lower(c.name) = lower(btrim(s.course_tag));

-- ── RLS: same model as schema.sql §9 (backend connects as owner; Data API blocked)
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses          ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_notes     ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookmarks        ENABLE ROW LEVEL SECURITY;
ALTER TABLE roadmap_nodes    ENABLE ROW LEVEL SECURITY;
ALTER TABLE roadmap_edges    ENABLE ROW LEVEL SECURITY;
ALTER TABLE source_pages     ENABLE ROW LEVEL SECURITY;
