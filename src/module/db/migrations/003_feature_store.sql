-- =============================================================================
-- 003_feature_store.sql — notebook goal/duration + durable storage for storage/feature_store.js
-- Additive only; safe to re-run. Apply after 002.
--
-- Notebooks stay in `courses` (one table for both routers). Everything else the feature store keeps
-- (roadmap lessons, notes, events, plan drafts, streaks, study groups, shares, knowledge graph,
-- review history) is written through to `feature_state`, one JSON document per (bucket, owner).
-- Google Calendar OAuth tokens are NOT stored here (they stay in memory; see feature_store.js).
-- =============================================================================

ALTER TABLE courses ADD COLUMN IF NOT EXISTS goal TEXT NOT NULL DEFAULT '' CHECK (char_length(goal) <= 500);
ALTER TABLE courses ADD COLUMN IF NOT EXISTS duration_weeks INT NOT NULL DEFAULT 4 CHECK (duration_weeks BETWEEN 1 AND 52);

CREATE TABLE IF NOT EXISTS feature_state (
  bucket     TEXT NOT NULL CHECK (bucket ~ '^[A-Za-z]{1,40}$'),
  owner_key  TEXT NOT NULL CHECK (char_length(owner_key) BETWEEN 1 AND 100),  -- user_id, group_id or draft_id
  user_id    UUID REFERENCES users(user_id) ON DELETE CASCADE,                -- owner; deleting a user deletes their data
  data       JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket, owner_key)
);
CREATE INDEX IF NOT EXISTS idx_feature_state_user ON feature_state(user_id);
-- RLS on, no policies: only the backend (table owner) reads or writes it, never the public API.
ALTER TABLE feature_state ENABLE ROW LEVEL SECURITY;
