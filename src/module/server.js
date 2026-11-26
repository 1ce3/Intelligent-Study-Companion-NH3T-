/**
 * Thin HTTP adapter: exposes Module 4 (`runAgentChatTurn`) + Module 5 (`createToolRegistry`) to the frontend.
 * Node built-ins only. One route:
 *
 *   POST /api/v1/sessions/:id/chat   body { message: string, course_tag?: string|null }
 *     -> text/event-stream of `data: {"type":..., "data":{...}}\n\n` packets (see module_4 README §3.3)
 *     -> JSON { error, error_code, message } on validation / config errors (frontend reads `error`)
 *
 * Run:  npm start   (reads .env – see docs/INTEGRATION.md for LLM_* variables)
 *
 * shortcut: no auth – every request runs as DEV_USER_ID and the server binds to 127.0.0.1 only.
 *           Replace with JWT middleware (req.user.id) before deploying anywhere.
 */

import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { runAgentChatTurn } from './agent_orchestrator/agent_runner_loop.js';
import { QuotaExceededError } from './agent_orchestrator/context_hydrator.js';
import { formatSSEPacket } from './agent_orchestrator/sse_stream_emitter.js';
import { createToolRegistry } from './tool_registry/core_tool_handlers.js';
import { createMemoryStorage } from './dev_adapters/memory_storage.js';
import { createPostgresStorage, createRedisCache } from './db/index.js';
import { createOpenAICompatibleClient } from './dev_adapters/openai_compatible_client.js';

const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGE_CHARS = 8000;
const SESSION_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const CHAT_ROUTE_RE = /^\/api\/v1\/sessions\/([^/]+)\/chat$/;
// Frontend is served from a local static server (e.g. python -m http.server 8765).
const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function fail(res, status, errorCode, message) {
  sendJson(res, status, { error: message, error_code: errorCode, message });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(Object.assign(new Error('Body must be valid JSON'), { statusCode: 400 })); }
    });
    req.on('error', reject);
  });
}

/**
 * @param {Object} deps
 * @param {Object} deps.storage - Module 4/5 storage port (PostgreSQL)
 * @param {Object|null} deps.cache  - Module 4 cache port (Redis); null = disabled
 * @param {Object|null} deps.aiClient - ports.aiClient; null -> chat answers 503 LLM_NOT_CONFIGURED
 * @param {string} deps.userId - user every request runs as (dev only, see shortcut above)
 */
export function createAppServer({ storage, cache = null, aiClient, userId }) {
  const toolRegistry = createToolRegistry({ storagePort: storage });

  async function handleChat(req, res, sessionId) {
    if (!SESSION_ID_RE.test(sessionId)) return fail(res, 400, 'BAD_SESSION_ID', 'Invalid chat session id');
    let body;
    try { body = await readJsonBody(req); }
    catch (err) { return fail(res, err.statusCode || 400, 'BAD_REQUEST', err.message); }

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) return fail(res, 400, 'EMPTY_MESSAGE', 'Message is empty');
    if (message.length > MAX_MESSAGE_CHARS) return fail(res, 400, 'MESSAGE_TOO_LONG', `Message is longer than ${MAX_MESSAGE_CHARS} characters`);
    const courseTag = typeof body.course_tag === 'string' && body.course_tag.trim() ? body.course_tag.trim().slice(0, 100) : null;

    if (!aiClient) {
      return fail(res, 503, 'LLM_NOT_CONFIGURED', 'The AI model is not configured on the server (set LLM_API_KEY and LLM_MODEL).');
    }

    try {
      await runAgentChatTurn({
        sessionId,
        userId,
        userMessage: message,
        courseTag,
        ports: { storage, cache, aiClient },
        toolRegistry,
        httpResponse: res,
      });
    } catch (err) {
      console.error('[chat]', err);
      const quota = err instanceof QuotaExceededError;
      if (!res.headersSent) {
        return quota
          ? sendJson(res, 429, { error: 'You have used up your AI token quota.', error_code: err.errorCode, message: err.message, details: err.details })
          : fail(res, 500, 'INTERNAL_ERROR', err.message);
      }
      // createSSEWriter flushes SSE headers before the quota check, so errors must travel in-stream.
      if (!res.writableEnded) {
        res.write(formatSSEPacket('status', {
          state: 'error',
          message: quota ? 'You have used up your AI token quota.' : err.message || 'Unexpected server error',
        }));
        res.end();
      }
    }
  }

  return http.createServer((req, res) => {
    const origin = req.headers.origin;
    if (origin && LOCAL_ORIGIN_RE.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.writeHead(204);
      return res.end();
    }

    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/api/v1/health') {
      return sendJson(res, 200, { ok: true, llm_configured: Boolean(aiClient) });
    }
    const m = path.match(CHAT_ROUTE_RE);
    if (m && req.method === 'POST') {
      return handleChat(req, res, decodeURIComponent(m[1])).catch((err) => {
        console.error('[chat]', err);
        if (!res.headersSent) fail(res, 500, 'INTERNAL_ERROR', 'Unexpected server error');
        else res.end();
      });
    }
    return fail(res, 404, 'NOT_FOUND', `Unknown endpoint ${req.method} ${path}`);
  });
}

function aiClientFromEnv(env) {
  if (!env.LLM_API_KEY || !env.LLM_MODEL) {
    console.warn('[server] LLM_API_KEY / LLM_MODEL not set – chat will answer 503 until configured.');
    return null;
  }
  return createOpenAICompatibleClient({
    baseUrl: env.LLM_BASE_URL || 'https://api.openai.com/v1',
    apiKey: env.LLM_API_KEY,
    model: env.LLM_MODEL,
  });
}

// Start only when run directly (`node server.js`), not when imported by tests.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8000);

  // ── Storage: PostgreSQL khi có DATABASE_URL, ngược lại dùng memory (dev) ──
  let storage;
  if (process.env.DATABASE_URL) {
    console.log('[server] Using PostgreSQL storage (DATABASE_URL is set).');
    storage = createPostgresStorage();
    const ok = await storage.ping();
    if (!ok) {
      console.error('[server] Cannot connect to PostgreSQL – check DATABASE_URL. Falling back to memory storage.');
      storage = createMemoryStorage();
    }
  } else {
    console.warn('[server] DATABASE_URL not set – using in-memory storage (data lost on restart).');
    storage = createMemoryStorage();
  }

  // ── Cache: Upstash Redis khi có env, ngược lại null (Module 4 fallback tự động) ──
  const cache = createRedisCache();   // trả null nếu thiếu env

  const server = createAppServer({
    storage,
    cache,
    aiClient: aiClientFromEnv(process.env),
    userId: process.env.DEV_USER_ID || 'dev_user',
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`[server] Study assistant API on http://127.0.0.1:${port}`);
  });
}

