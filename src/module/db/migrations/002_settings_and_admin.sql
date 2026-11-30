-- =============================================================================
-- 002_settings_and_admin.sql — runtime config, admin flag, per-turn model metadata
-- Additive only; safe to re-run. Apply after 001.
--
-- Secrets (provider API keys, future UPSTASH_REDIS_REST_TOKEN) do NOT live in this file or in
-- app_settings: they go into Supabase Vault (vault.create_secret / vault.update_secret) and are read
-- server-side only via vault.decrypted_secrets. Seed with db/migrate_env_to_vault.js.
-- =============================================================================

-- Non-secret config, key -> JSON value. Known keys (validated in config/runtime_config.js):
--   llm_providers   {"<name>": {kind:"openai_compatible", base_url, secret_name}}
--   llm_routes      {"<role>": {provider, model, fallback?}}   roles: default reasoning code vision planning quiz research router
--   quota_defaults  {token_limit}                              applies to quota rows created from now on
--   redis           {rest_url, secret_name}
CREATE TABLE IF NOT EXISTS app_settings (
  key        TEXT PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{0,63}$'),
  value      JSONB NOT NULL CHECK (pg_column_size(value) <= 32768),
  updated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_app_settings_updated_by ON app_settings(updated_by);
-- RLS on, no policies (schema.sql §9): only the backend (table owner) can read it.
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

-- Admins see /api/admin/*. Nobody is admin by default; set the first one by hand after applying.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;

-- Which route / model / provider answered an assistant turn (+ fallback_used, latency_ms, tokens).
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS meta JSONB;
