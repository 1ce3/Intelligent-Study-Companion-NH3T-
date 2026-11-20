/**
 * db/index.js — Entry point cho tầng Database
 * ------------------------------------------------------------------
 * Import từ đây để dùng trong server.js:
 *
 *   import { createPostgresStorage } from './db/index.js';
 *   import { createRedisCache }      from './db/index.js';
 */

export { createPostgresStorage } from './postgres_storage.js';
export { createRedisCache }      from './redis_cache.js';
