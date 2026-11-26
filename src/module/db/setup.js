/**
 * Khởi tạo database: chạy schema.sql rồi kiểm tra kết quả.
 * An toàn khi chạy lại: schema.sql chỉ dùng CREATE ... IF NOT EXISTS (không xóa dữ liệu).
 *
 * Chạy (trong src/module):  npm run db:setup      (đọc DATABASE_URL từ .env)
 * Không bao giờ in mật khẩu: chỉ in host + tên database.
 */

import pg from 'pg';
import { readFile } from 'node:fs/promises';

const EXPECTED_TABLES = [
  'chat_messages', 'chat_sessions', 'document_chunks', 'documents', 'flashcards', 'focus_sessions',
  'graph_edges', 'graph_nodes', 'quizzes', 'sources', 'token_quotas', 'tool_executions', 'users',
];

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('[db:setup] DATABASE_URL chưa đặt trong src/module/.env');
  process.exit(1);
}
const { hostname, pathname } = new URL(url);
console.log(`[db:setup] Database: ${hostname}/${pathname.slice(1)}`);

// cùng quy tắc SSL với db/postgres_storage.js (Supabase/Railway/Render cần SSL)
const local = url.includes('localhost') || url.includes('127.0.0.1');
const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });

try {
  await client.connect();
  await client.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));

  const tables = (await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
  )).rows.map((r) => r.table_name);
  const missing = EXPECTED_TABLES.filter((t) => !tables.includes(t));
  const ext = (await client.query(
    `SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector', 'pgcrypto') ORDER BY 1`
  )).rows.map((r) => `${r.extname} ${r.extversion}`);
  const dim = (await client.query(
    `SELECT format_type(atttypid, atttypmod) AS t FROM pg_attribute
     WHERE attrelid = 'document_chunks'::regclass AND attname = 'embedding'`
  )).rows[0]?.t;

  const noRls = (await client.query(
    `SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity`
  )).rows.map((r) => r.relname).filter((t) => EXPECTED_TABLES.includes(t));
  if (noRls.length) missing.push(...noRls.map((t) => `${t} (RLS off)`));

  console.log(`[db:setup] Extensions: ${ext.join(', ') || '(none)'}`);
  console.log(`[db:setup] Row Level Security: ${noRls.length ? `OFF on ${noRls.join(', ')}` : 'on for all tables'}`);
  console.log(`[db:setup] Tables: ${EXPECTED_TABLES.length - missing.length}/${EXPECTED_TABLES.length}${missing.length ? ` – MISSING: ${missing.join(', ')}` : ''}`);
  console.log(`[db:setup] document_chunks.embedding: ${dim}`);
  const wantDim = Number(process.env.EMBEDDING_DIM || 1536);
  if (dim && !dim.includes(`(${wantDim})`)) {
    console.warn(`[db:setup] WARNING: EMBEDDING_DIM=${wantDim} does not match ${dim} – vector search will fail until they match.`);
  }
  if (missing.length) process.exitCode = 1;
  else console.log('[db:setup] OK');
} catch (err) {
  console.error(`[db:setup] FAILED: ${err.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
