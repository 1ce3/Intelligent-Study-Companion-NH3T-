/**
 * db/redis_cache.js — Upstash Redis adapter (ICachePort)
 * ------------------------------------------------------------------
 * Implement interface ICachePort mà Module 4 cần cho ports.cache:
 *   ping · getRecentMessages · setRecentMessages · incrementRateLimit
 *
 * Dùng @upstash/redis (HTTP-based, hoạt động trên mọi môi trường kể cả Edge).
 * Có thể dùng ioredis thay thế nếu bạn có Redis tự host.
 *
 * Cấu hình (xem .env.example):
 *   UPSTASH_REDIS_REST_URL=https://...upstash.io
 *   UPSTASH_REDIS_REST_TOKEN=...
 *
 * Nếu chưa có Redis: truyền null vào createAppServer({ cache: null })
 * — Module 4 đã xử lý fallback, app vẫn chạy bình thường.
 */

import { Redis } from '@upstash/redis';

const KEY_PREFIX = 'sc:';           // study-companion
const DEFAULT_TTL = 3600;           // 1 giờ (giây)

/** Tạo Redis cache adapter. Trả về null nếu thiếu env. */
export function createRedisCache({ url, token } = {}) {
  const restUrl   = url   || process.env.UPSTASH_REDIS_REST_URL;
  const restToken = token || process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!restUrl || !restToken) {
    console.warn('[redis_cache] UPSTASH_REDIS_REST_URL / TOKEN not set – cache disabled (Module 4 fallback to DB).');
    return null;
  }

  const redis = new Redis({ url: restUrl, token: restToken });

  return {
    // ── Health check ──────────────────────────────────────────────
    async ping() {
      try {
        await redis.ping();
        return true;
      } catch {
        return false;
      }
    },

    // ── Sliding-window chat history (Module 4) ────────────────────

    /**
     * getRecentMessages(sessionId) → MessageRecord[] | null
     * null = cache miss → Module 4 fallback về PostgreSQL.
     */
    async getRecentMessages(sessionId) {
      try {
        const data = await redis.get(`${KEY_PREFIX}session:${sessionId}`);
        if (!data) return null;
        return typeof data === 'string' ? JSON.parse(data) : data;
      } catch (err) {
        console.warn('[redis_cache] getRecentMessages error:', err.message);
        return null;   // graceful degradation
      }
    },

    /**
     * setRecentMessages(sessionId, messages, ttlSeconds) → void
     */
    async setRecentMessages(sessionId, messages, ttlSeconds = DEFAULT_TTL) {
      try {
        await redis.set(
          `${KEY_PREFIX}session:${sessionId}`,
          JSON.stringify(messages),
          { ex: ttlSeconds }
        );
      } catch (err) {
        console.warn('[redis_cache] setRecentMessages error:', err.message);
      }
    },

    // ── Rate limiter counter (Module 3 / auth_and_guardrails) ─────

    /**
     * incrementRateLimit(key, windowSeconds) → current count
     * Dùng Redis INCR + EXPIRE để đếm requests trong cửa sổ thời gian.
     */
    async incrementRateLimit(key, windowSeconds = 60) {
      try {
        const redisKey = `${KEY_PREFIX}rl:${key}`;
        const count = await redis.incr(redisKey);
        if (count === 1) {
          // Chỉ set TTL lần đầu để tránh reset cửa sổ
          await redis.expire(redisKey, windowSeconds);
        }
        return count;
      } catch (err) {
        console.warn('[redis_cache] incrementRateLimit error:', err.message);
        return 0;   // lỗi cache → không chặn request
      }
    },
  };
}
