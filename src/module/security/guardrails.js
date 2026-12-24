/**
 * Backend Security & Guardrails (R7 + Module 3.2 Input Sanitizer + Module 3.3 Rate Limiter)
 * Path: src/module/security/guardrails.js
 *
 * Enforces:
 * - ASCII control-character stripping & prompt length bounds.
 * - Prompt-injection boundary defense (rejects spoofed `<untrusted_document_content>` tags).
 * - Per-user sliding/fixed-window rate limiting (Redis `cachePort` with in-memory fallback -> HTTP 429).
 * - Upload validation (size limit, extension allowlist, path-traversal filename sanitization).
 * - HMAC-signed OAuth CSRF `state` token creation & verification.
 * - HTTPS allowlist for external study resource recommendations.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_PROMPT_CHARS = 8000;
export const MAX_INSTRUCTIONS_CHARS = 2000;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const CONTROL_CHAR_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
// No `g` flag: with it, .test() remembers lastIndex between calls and lets every second attempt through.
const BOUNDARY_TAG_RE = /<\/?\s*untrusted_document_content\s*>/i;

const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  'pdf', 'txt', 'md', 'markdown', 'csv', 'json', 'tex',
  'js', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'go', 'rs', 'sql', 'html', 'css',
]);

const ALLOWED_RECOMMENDATION_DOMAINS = new Set([
  'en.wikipedia.org',
  'wikipedia.org',
  'developer.mozilla.org',
  'learnopengl.com',
  'khanacademy.org',
  'ocw.mit.edu',
  'arxiv.org',
  'docs.python.org',
  'cppreference.com',
  'en.cppreference.com',
  'youtube.com',
  'www.youtube.com',
]);

export class SecurityValidationError extends Error {
  constructor(errorCode, message, statusCode = 400) {
    super(message);
    this.name = 'SecurityValidationError';
    this.errorCode = errorCode;
    this.statusCode = statusCode;
  }
}

/**
 * Sanitizes chat prompts and blocks boundary-tag prompt injection (Module 3.2).
 */
export function sanitizeChatPrompt(rawPrompt, { maxLength = MAX_PROMPT_CHARS } = {}) {
  if (typeof rawPrompt !== 'string') {
    throw new SecurityValidationError('EMPTY_MESSAGE', 'Message is empty', 400);
  }
  const withoutControl = rawPrompt.replace(CONTROL_CHAR_RE, '');
  const trimmed = withoutControl.trim();

  if (!trimmed) {
    throw new SecurityValidationError('EMPTY_MESSAGE', 'Message is empty', 400);
  }
  if (trimmed.length > maxLength) {
    throw new SecurityValidationError(
      'MESSAGE_TOO_LONG',
      `Message is longer than ${maxLength} characters`,
      400
    );
  }
  if (BOUNDARY_TAG_RE.test(trimmed)) {
    throw new SecurityValidationError(
      'PROMPT_INJECTION_BLOCKED',
      'Prompt contains restricted system boundary tags (<untrusted_document_content>).',
      400
    );
  }
  return trimmed;
}

/**
 * Sanitizes general text fields (notes, goals, rules, titles) stripping control chars and enforcing length.
 */
export function sanitizePlainText(raw, { maxLength = 2000, allowEmpty = true } = {}) {
  const clean = String(raw ?? '').replace(CONTROL_CHAR_RE, '').trim();
  if (!allowEmpty && !clean) {
    throw new SecurityValidationError('INVALID_INPUT', 'Field cannot be empty', 400);
  }
  return clean.slice(0, maxLength);
}

/**
 * Validates uploaded files against size limits, extension allowlist, and path-traversal characters.
 */
export function validateUploadFile({ fileName = '', buffer, maxBytes = MAX_UPLOAD_BYTES } = {}) {
  const safeName = String(fileName || '')
    .replace(/^.*[/\\]/, '')
    .replace(CONTROL_CHAR_RE, '')
    .replace(/[^A-Za-z0-9._\-\s()]/g, '_')
    .trim()
    .slice(0, 120);

  if (!safeName) {
    throw new SecurityValidationError('INVALID_FILE_NAME', 'File name is invalid', 400);
  }
  const ext = (safeName.split('.').pop() || '').toLowerCase();
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    throw new SecurityValidationError(
      'UNSUPPORTED_FILE_TYPE',
      `File type ".${ext}" is not supported.`,
      400
    );
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new SecurityValidationError('EMPTY_FILE', 'Uploaded file is empty', 400);
  }
  if (buffer.length > maxBytes) {
    throw new SecurityValidationError(
      'FILE_TOO_LARGE',
      `File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
      413
    );
  }
  return { fileName: safeName, ext };
}

/**
 * Validates that an external link is HTTPS and belongs to the approved academic domain whitelist (R7).
 */
export function isAllowedExternalUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl));
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_RECOMMENDATION_DOMAINS.has(host) || host.endsWith('.edu') || host.endsWith('.edu.vn');
  } catch {
    return false;
  }
}

/**
 * Per-user fixed-window rate limiter (Module 3.3).
 * Uses `cachePort.incrementRateLimit` (Redis) when available, otherwise falls back to in-memory Map.
 */
export function createPerUserRateLimiter({
  cachePort = null,
  maxRequests = 30,
  windowSeconds = 60,
} = {}) {
  const localBuckets = new Map();

  return {
    async checkAndIncrement(key, nowMs = Date.now()) {
      const bucket = Math.floor(nowMs / (windowSeconds * 1000));
      const fullKey = `rl:${key}:${bucket}`;

      let count = 0;
      if (cachePort && typeof cachePort.incrementRateLimit === 'function') {
        try {
          count = await cachePort.incrementRateLimit(fullKey, windowSeconds);
        } catch {
          count = 0;
        }
      }

      if (!count) {
        // Prune stale buckets lazily if map grows
        if (localBuckets.size > 5000) localBuckets.clear();
        count = (localBuckets.get(fullKey) || 0) + 1;
        localBuckets.set(fullKey, count);
      }

      if (count > maxRequests) {
        throw new SecurityValidationError(
          'RATE_LIMIT_EXCEEDED',
          `Too many requests. Maximum allowed is ${maxRequests} requests per ${windowSeconds} seconds.`,
          429
        );
      }
      return { allowed: true, current: count, remaining: Math.max(0, maxRequests - count) };
    },
  };
}

/**
 * Signs and verifies an HMAC CSRF state token for Google Calendar OAuth callbacks.
 */
export function signOAuthState(userId, secret, nowMs = Date.now(), ttlMs = 15 * 60 * 1000) {
  const payload = `${userId}.${nowMs + ttlMs}`;
  const mac = createHmac('sha256', secret).update(`oauth:${payload}`).digest('base64url');
  return `${payload}.${mac}`;
}

export function verifyOAuthState(stateToken, secret, nowMs = Date.now()) {
  const parts = String(stateToken || '').split('.');
  if (parts.length !== 3) return null;
  const [userId, exp, mac] = parts;
  const expected = Buffer.from(
    createHmac('sha256', secret).update(`oauth:${userId}.${exp}`).digest('base64url')
  );
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!(Number(exp) > nowMs)) return null;
  return userId;
}
