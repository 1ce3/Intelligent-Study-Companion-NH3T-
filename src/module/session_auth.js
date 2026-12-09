/**
 * Accounts & sessions for server.js (`/api/auth/*`). Node built-ins only (node:crypto).
 *
 * - Passwords: scrypt with a per-user random salt, stored as `scrypt$<salt hex>$<hash hex>`;
 *   compared with timingSafeEqual. The plain password is never stored or logged.
 * - Session: cookie `sc_session` = `<userId>.<expiresAtMs>.<HMAC-SHA256 base64url>` signed with SESSION_SECRET.
 *   HttpOnly + Secure + SameSite=Lax (frontend contract in Frontend/shared/api.js). Browsers accept Secure
 *   cookies on http://localhost.
 * shortcut: stateless tokens – logout clears the cookie but a copied token stays valid until it expires (7 days);
 *           add a sessions table (revocation list) if that matters.
 */

import { scrypt, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEY_LEN = 64;
export const SESSION_COOKIE = 'sc_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(String(password), salt, KEY_LEN);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/** false for wrong passwords and for non-scrypt hashes (e.g. the 'dev_hash' placeholder of auto-created users). */
export async function verifyPassword(password, stored) {
  const [algo, saltHex, hashHex] = String(stored || '').split('$');
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scryptAsync(String(password), Buffer.from(saltHex, 'hex'), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Used when the email is unknown so a failed login costs the same time either way (no account enumeration).
const DUMMY_HASH = `scrypt$${'00'.repeat(16)}$${'00'.repeat(KEY_LEN)}`;
export const burnPasswordCheck = (password) => verifyPassword(password, DUMMY_HASH);

const sign = (payload, secret) => createHmac('sha256', secret).update(payload).digest('base64url');

export function createSessionToken(userId, secret, now = Date.now()) {
  const payload = `${userId}.${now + SESSION_TTL_MS}`;
  return `${payload}.${sign(payload, secret)}`;
}

/** @returns {string|null} userId when the token is authentic and not expired */
export function verifySessionToken(token, secret, now = Date.now()) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [userId, exp, mac] = parts;
  const expected = Buffer.from(sign(`${userId}.${exp}`, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!UUID_RE.test(userId) || !(Number(exp) > now)) return null;
  return userId;
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      const k = part.slice(0, i).trim();
      const rawV = part.slice(i + 1).trim();
      try { out[k] = decodeURIComponent(rawV); } catch { out[k] = rawV; }
    }
  }
  return out;
}

export const sessionCookie = (token) =>
  `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`;
export const clearSessionCookie = () =>
  `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;

/**
 * Fixed-window limiter for login/signup attempts (per IP + email), in memory with bounded eviction.
 * shortcut: per-process memory – resets on restart and is not shared across instances; move to Redis
 *           (redis_cache.incrementRateLimit) before running more than one server.
 */
export function createLoginLimiter({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const hits = new Map();
  return {
    tooMany(key, now = Date.now()) {
      if (hits.size > 5000) {
        for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
        if (hits.size > 5000) hits.clear();
      }
      const h = hits.get(key);
      if (!h || now - h.start > windowMs) { hits.set(key, { start: now, n: 1 }); return false; }
      h.n += 1;
      return h.n > max;
    },
    reset(key) { hits.delete(key); },
  };
}
