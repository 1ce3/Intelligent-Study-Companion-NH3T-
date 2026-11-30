/**
 * Dry-run every migration in db/migrations/ inside ONE transaction that is always rolled back.
 * Each file runs twice to prove it is re-runnable. Prints only counts / object names – never row data.
 *
 * Run (in src/module):  node --env-file-if-exists=.env db/dry_run_migrations.js
 * Apply for real:       node --env-file-if-exists=.env db/apply_migrations.js
 */

import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';

const url = process.env.DATABASE_URL;
if (!url) { console.error('[dry-run] DATABASE_URL is not set'); process.exit(1); }
const { hostname, pathname } = new URL(url);
const local = url.includes('localhost') || url.includes('127.0.0.1');
const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });

const dir = new URL('./migrations/', import.meta.url);
const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
const count = async (sql) => Number((await client.query(sql)).rows[0].n);

console.log(`[dry-run] Database: ${hostname}/${pathname.slice(1)}`);
try {
  await client.connect();
  const before = {
    users: await count('SELECT count(*) n FROM users'),
    chat_sessions: await count('SELECT count(*) n FROM chat_sessions'),
    chat_messages: await count('SELECT count(*) n FROM chat_messages'),
  };
  await client.query('BEGIN');
  for (const f of files) {
    const sql = await readFile(new URL(f, dir), 'utf8');
    for (const pass of [1, 2]) {
      await client.query(`SAVEPOINT p`);
      try {
        await client.query(sql);
        console.log(`[dry-run] ${f} pass ${pass}: OK`);
      } catch (err) {
        console.log(`[dry-run] ${f} pass ${pass}: FAILED – ${err.message}`);
        throw err;
      }
    }
  }
  const tables = (await client.query(
    `SELECT c.relname, c.relrowsecurity rls FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
       AND c.relname IN ('user_preferences','courses','course_notes','bookmarks','roadmap_nodes','roadmap_edges','source_pages','app_settings')
     ORDER BY 1`
  )).rows;
  console.log(`[dry-run] New tables (RLS): ${tables.map((t) => `${t.relname}(${t.rls ? 'on' : 'OFF'})`).join(', ')}`);
  const cols = (await client.query(
    `SELECT table_name || '.' || column_name AS c FROM information_schema.columns
     WHERE table_schema='public' AND (table_name, column_name) IN
       (('users','is_admin'),('chat_messages','meta'),('sources','course_id'),('sources','file_bytes'),('sources','mime_type'),('sources','byte_size'))
     ORDER BY 1`
  )).rows.map((r) => r.c);
  console.log(`[dry-run] New columns: ${cols.join(', ')}`);
  // FKs without a covering index (first index column = FK column)
  const unindexed = (await client.query(
    `SELECT conrelid::regclass::text || '(' || a.attname || ')' AS fk
     FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
       AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])
     ORDER BY 1`
  )).rows.map((r) => r.fk);
  console.log(`[dry-run] Foreign keys without an index: ${unindexed.length ? unindexed.join(', ') : 'none'}`);
  console.log(`[dry-run] Backfill: user_preferences=${await count('SELECT count(*) n FROM user_preferences')}, `
    + `courses=${await count('SELECT count(*) n FROM courses')}, admins=${await count('SELECT count(*) n FROM users WHERE is_admin')}`);
  const after = {
    users: await count('SELECT count(*) n FROM users'),
    chat_sessions: await count('SELECT count(*) n FROM chat_sessions'),
    chat_messages: await count('SELECT count(*) n FROM chat_messages'),
  };
  const same = JSON.stringify(before) === JSON.stringify(after);
  console.log(`[dry-run] Existing rows before/after: ${JSON.stringify(before)} / ${JSON.stringify(after)} – ${same ? 'unchanged' : 'CHANGED'}`);
} catch (err) {
  process.exitCode = 1;
} finally {
  await client.query('ROLLBACK').catch(() => {});
  console.log('[dry-run] ROLLBACK – nothing was committed.');
  await client.end().catch(() => {});
}
