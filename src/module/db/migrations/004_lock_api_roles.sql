-- =============================================================================
-- 004_lock_api_roles.sql — backend-only database: Supabase Data API roles get no table access.
-- Safe to re-run. Apply after 003.
--
-- The server connects to Postgres directly (DATABASE_URL) and the browser only talks to the server,
-- so the public `anon` / `authenticated` API roles never need these tables. RLS (no policies) already
-- blocks every row; revoking the grants too means a table stays private even if RLS is ever turned off.
-- =============================================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
-- Tables created later by this role (the migration runner) start without API access too.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
