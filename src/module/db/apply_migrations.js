/**
 * Applies every db/migrations/*.sql in order, each in its own transaction (COMMIT on success,
 * ROLLBACK + stop on the first error). Statements are additive and re-runnable.
 * Run the dry-run first:  npm run db:dry-run
 * Apply:                  npm run db:migrate
 * Prints only file names and OK/FAILED – never row data or connection secrets.
 */

import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';

const url = process.env.DATABASE_URL;
if (!url) { console.error('[migrate] DATABASE_URL is not set'); process.exit(1); }
const { hostname, pathname } = new URL(url);
const local = url.includes('localhost') || url.includes('127.0.0.1');
const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
const dir = new URL('./migrations/', import.meta.url);

console.log(`[migrate] Database: ${hostname}/${pathname.slice(1)}`);
try {
  await client.connect();
  for (const f of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) {
    await client.query('BEGIN');
    try {
      await client.query(await readFile(new URL(f, dir), 'utf8'));
      await client.query('COMMIT');
      console.log(`[migrate] ${f}: OK`);
    } catch (err) {
      await client.query('ROLLBACK');
      console.error(`[migrate] ${f}: FAILED – ${err.message} (rolled back; later files not run)`);
      process.exitCode = 1;
      break;
    }
  }
} catch (err) {
  console.error(`[migrate] ${err.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
