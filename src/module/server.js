/**
 * Thin HTTP adapter: exposes Module 4 (`runAgentChatTurn`) + Module 5 (`createToolRegistry`)
 * + Adaptive Learning + Knowledge Graph + Modular REST API routes to the frontend.
 * Node built-ins only.
 *
 * Run:  npm start   (reads .env – see docs/INTEGRATION.md for LLM_* / DATABASE_URL / SESSION_SECRET)
 * The server binds to 127.0.0.1 only (local development).
 */

import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { runAgentChatTurn } from './agent_orchestrator/agent_runner_loop.js';
import { QuotaExceededError } from './agent_orchestrator/context_hydrator.js';
import { formatSSEPacket } from './agent_orchestrator/sse_stream_emitter.js';
import { createToolRegistry } from './tool_registry/core_tool_handlers.js';
import { createKnowledgeGraphEngine } from './knowledge_graph/auto_linker.js';
import { createConceptHighlighter } from './knowledge_graph/concept_highlighter.js';
import { formatRoadmapForSystemPrompt } from './roadmap/roadmap_generator.js';
import {
  buildAdaptiveLearnerProfile,
  formatAdaptivePromptBlock,
} from './adaptive/learner_profile.js';
import { createFeatureStore } from './storage/feature_store.js';
import { createApiRouter } from './routes/api_routes.js';
import {
  sanitizeChatPrompt,
  createPerUserRateLimiter,
  SecurityValidationError,
} from './security/guardrails.js';
import { createMemoryStorage } from './dev_adapters/memory_storage.js';
import { createOpenAICompatibleClient } from './dev_adapters/openai_compatible_client.js';
import {
  SESSION_COOKIE,
  hashPassword,
  verifyPassword,
  burnPasswordCheck,
  createSessionToken,
  verifySessionToken,
  parseCookies,
  sessionCookie,
  clearSessionCookie,
  createLoginLimiter,
} from './session_auth.js';

const MAX_BODY_BYTES = 64 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;   // same rule as the frontend (auth.js / api.js mock)
const MAX_PASSWORD_CHARS = 200;                  // bounds scrypt work per request
const AUTH_ROUTE_RE = /^\/api\/auth\/(signup|login|logout|me)$/;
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
 * @param {Object} deps.storage - Module 4/5 storage port (PostgreSQL or Memory)
 * @param {Object} [deps.featureStore] - Pluggable feature store
 * @param {Object|null} deps.cache  - Module 4 cache port (Redis); null = disabled
 * @param {Object|null} deps.aiClient - ports.aiClient; null -> chat answers 503 LLM_NOT_CONFIGURED
 * @param {string} deps.userId - guest user id (requests without a session cookie run as this user)
 * @param {string} [deps.sessionSecret] - HMAC key for session cookies; random per process if omitted
 */
export function createAppServer({
  storage,
  featureStore = createFeatureStore(),
  cache = null,
  aiClient,
  userId,
  sessionSecret,
  chatRateLimitMax = 30,
}) {
  // Use storagePort for Knowledge Graph if it implements upsertGraphNodesAndEdges, else featureStore
  const graphPort = storage && typeof storage.upsertGraphNodesAndEdges === 'function' ? storage : featureStore;
  const knowledgeGraphEngine = createKnowledgeGraphEngine({ storagePort: graphPort });
  const conceptHighlighter = createConceptHighlighter({ featureStore, storagePort: graphPort });
  const toolRegistry = createToolRegistry({
    storagePort: storage,
    featureStore,
    aiClientPort: aiClient,
    knowledgeGraphEngine,
    allowArchivedExecution: false,
  });
  const secret = sessionSecret || randomBytes(32).toString('hex');
  const loginLimiter = createLoginLimiter();
  const chatRateLimiter = createPerUserRateLimiter({ cachePort: cache, maxRequests: chatRateLimitMax, windowSeconds: 60 });
  const sessionUserId = (req) => verifySessionToken(parseCookies(req.headers.cookie)[SESSION_COOKIE], secret);
  const publicUser = (u) => ({ id: u.user_id, display_name: u.display_name, email: u.email });
  const handleApiRoute = createApiRouter({
    storage,
    featureStore,
    aiClient,
    knowledgeGraphEngine,
    sessionSecret: secret,
    readJsonBody,
    sendJson,
    fail,
    sessionUserId,
  });

  async function handleAuth(req, res, action) {
    if (action === 'me') {
      const id = sessionUserId(req);
      const user = id ? await storage.getUserById(id) : null;
      return user ? sendJson(res, 200, { user: publicUser(user) }) : fail(res, 401, 'NOT_SIGNED_IN', 'Not signed in');
    }
    if (action === 'logout') {
      res.setHeader('Set-Cookie', clearSessionCookie());
      return sendJson(res, 200, { ok: true });
    }

    let body;
    try { body = await readJsonBody(req); }
    catch (err) { return fail(res, err.statusCode || 400, 'BAD_REQUEST', err.message); }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const signIn = (user, status = 200) => {
      res.setHeader('Set-Cookie', sessionCookie(createSessionToken(user.user_id, secret)));
      return sendJson(res, status, { user: publicUser(user) });
    };

    if (action === 'signup') {
      const name = typeof body.display_name === 'string' ? body.display_name.trim() : '';
      if (!name || name.length > 40) return fail(res, 400, 'BAD_NAME', 'Enter your name');
      if (!EMAIL_RE.test(email) || email.length > 254) return fail(res, 400, 'BAD_EMAIL', 'Enter a valid email');
      if (password.length < 8) return fail(res, 400, 'WEAK_PASSWORD', 'Password must be at least 8 characters');
      if (password.length > MAX_PASSWORD_CHARS) return fail(res, 400, 'LONG_PASSWORD', 'Password is too long');
      try {
        return signIn(await storage.createUser({ email, displayName: name, passwordHash: await hashPassword(password) }), 201);
      } catch (err) {
        if (err.code === 'EMAIL_TAKEN') return fail(res, 409, 'EMAIL_TAKEN', 'An account with this email already exists');
        throw err;
      }
    }

    // login
    if (!EMAIL_RE.test(email) || !password || password.length > MAX_PASSWORD_CHARS) {
      return fail(res, 401, 'BAD_CREDENTIALS', 'Wrong email or password');
    }
    const limitKey = `${req.socket.remoteAddress}|${email}`;
    if (loginLimiter.tooMany(limitKey)) {
      return fail(res, 429, 'TOO_MANY_ATTEMPTS', 'Too many sign-in attempts. Try again in 15 minutes.');
    }
    const user = await storage.getUserByEmail(email);
    const ok = user ? await verifyPassword(password, user.password_hash) : await burnPasswordCheck(password);
    if (!user || !ok) return fail(res, 401, 'BAD_CREDENTIALS', 'Wrong email or password');
    loginLimiter.reset(limitKey);
    return signIn(user);
  }

  async function handleChat(req, res, sessionId) {
    if (!SESSION_ID_RE.test(sessionId)) return fail(res, 400, 'BAD_SESSION_ID', 'Invalid chat session id');
    let body;
    try { body = await readJsonBody(req); }
    catch (err) { return fail(res, err.statusCode || 400, 'BAD_REQUEST', err.message); }

    let message;
    try {
      message = sanitizeChatPrompt(body.message, { maxLength: MAX_MESSAGE_CHARS });
    } catch (err) {
      return fail(res, err.statusCode || 400, err.errorCode || 'INVALID_INPUT', err.message);
    }

    const courseTag = typeof body.course_tag === 'string' && body.course_tag.trim() ? body.course_tag.trim().slice(0, 100) : null;
    const lessonId = typeof body.lesson_id === 'string' && body.lesson_id.trim() ? body.lesson_id.trim().slice(0, 80) : null;
    const chatType = body.chat_type === 'fast' ? 'fast' : 'lesson';
    // Learning chats inside a course notebook default to Tutor mode; Fast chats (or explicit mode='answer') answer directly
    const mode = body.mode === 'answer' || body.mode === 'tutor'
      ? body.mode
      : (courseTag && chatType !== 'fast' ? 'tutor' : 'answer');
    const sourceIds = Array.isArray(body.source_ids) ? body.source_ids.map(String).filter(Boolean).slice(0, 50) : [];
    const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim().slice(0, 100) : null;

    // Signed-in users chat as themselves; guests share the guest user and may only use General (contract).
    const signedInId = sessionUserId(req);
    if (!signedInId && courseTag) return fail(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to use course notebooks');

    const effectiveUserId = signedInId || userId;
    try {
      await chatRateLimiter.checkAndIncrement(`chat:${effectiveUserId}`);
    } catch (err) {
      return fail(res, err.statusCode || 429, err.errorCode || 'RATE_LIMIT_EXCEEDED', err.message);
    }

    if (!aiClient) {
      return fail(res, 503, 'LLM_NOT_CONFIGURED', 'The AI model is not configured on the server (set LLM_API_KEY and LLM_MODEL).');
    }

    // Hydrate full notebook context (roadmap, today's session goal & live checklist, adaptive learner profile, resources, rules)
    let roadmapContext = null;
    let sessionChecklistContext = null;
    let adaptiveContext = null;
    let resourceNames = [];
    let customInstructions = null;
    if (signedInId) {
      const [prefs, courseObj, roadmap, courseSources, sessionPlan, userEvents, adaptiveProfile] = await Promise.all([
        featureStore.getPreferences(signedInId),
        courseTag ? featureStore.getCourse(signedInId, courseTag) : null,
        courseTag ? featureStore.getNotebookRoadmap(signedInId, courseTag) : null,
        courseTag ? featureStore.listSources(signedInId, courseTag) : [],
        courseTag ? featureStore.getSessionPlan(signedInId, sessionId) : null,
        courseTag ? featureStore.listEvents(signedInId) : [],
        courseTag
          ? buildAdaptiveLearnerProfile({
              userId: signedInId,
              courseTag,
              featureStore,
              storagePort: storage,
              knowledgeGraphEngine,
            })
          : null,
      ]);
      roadmapContext = formatRoadmapForSystemPrompt(roadmap, lessonId);
      adaptiveContext = formatAdaptivePromptBlock(adaptiveProfile);
      resourceNames = (courseSources || []).map((s) => s.name);
      customInstructions = [prefs?.instructions, courseObj?.rules].filter(Boolean).join(' | ') || null;

      if (typeof featureStore.upsertChatMeta === 'function') {
        await featureStore.upsertChatMeta(signedInId, {
          id: sessionId,
          title: message.slice(0, 60),
          folder: courseTag || null,
        });
      }

      if (courseTag && chatType !== 'fast') {
        const d = new Date();
        const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const todayEvent = (userEvents || []).find(
          (e) => e.date === todayStr && e.status !== 'done' && e.kind === 'study' && e.course === courseTag
        );
        const targetLesson =
          (lessonId && roadmap?.lessons?.find((l) => l.lesson_id === lessonId)) ||
          (todayEvent?.lesson_id && roadmap?.lessons?.find((l) => l.lesson_id === todayEvent.lesson_id)) ||
          roadmap?.lessons?.find((l) => l.status !== 'done') ||
          null;
        const goalTitle = todayEvent?.title || targetLesson?.title || `${courseTag} study session`;

        if (!sessionPlan) {
          sessionChecklistContext =
            `SESSION PLAN PROTOCOL: Today's goal for ${courseTag} is "${goalTitle}"` +
            `${targetLesson ? ` (lesson_id: ${targetLesson.lesson_id})` : ''}. ` +
            `Before diving into teaching, FIRST call \`set_session_checklist\` to create an ordered 3–5 step checklist for this session, then guide the student starting with Step 1. ` +
            `As the student completes each step, call \`update_session_checklist\` to tick it off; on the final step include \`draft_summary\` (main_theory, formulas, ref_links, subject tags) so the server prompts the student to confirm ticking off today's goal.`;
        } else {
          const itemsStr = sessionPlan.items
            .map((i) => `[${i.done ? 'x' : ' '}] ${i.id}: ${i.title}`)
            .join('; ');
          sessionChecklistContext =
            `ACTIVE SESSION CHECKLIST for "${sessionPlan.goal_title}": ${itemsStr}. ` +
            `Continue teaching the next unchecked step and call \`update_session_checklist\` when the student completes it (attach \`draft_summary\` on the last unchecked step).`;
        }
      }
    }

    try {
      await runAgentChatTurn({
        sessionId,
        userId: effectiveUserId,
        userMessage: message,
        courseTag,
        mode,
        sourceIds,
        model,
        roadmapContext,
        sessionChecklistContext,
        adaptiveContext,
        resourceNames,
        customInstructions,
        conceptHighlighter,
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
      // Error after streaming started (headers already sent): report it in-stream.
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
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.writeHead(204);
      return res.end();
    }

    const urlObj = new URL(req.url, 'http://localhost');
    const path = urlObj.pathname;
    if (req.method === 'GET' && path === '/api/v1/health') {
      return sendJson(res, 200, { ok: true, llm_configured: Boolean(aiClient) });
    }
    const a = path.match(AUTH_ROUTE_RE);
    if (a && req.method === (a[1] === 'me' ? 'GET' : 'POST')) {
      return handleAuth(req, res, a[1]).catch((err) => {
        console.error('[auth]', err.message);
        if (!res.headersSent) fail(res, 500, 'INTERNAL_ERROR', 'Unexpected server error');
      });
    }
    const m = path.match(CHAT_ROUTE_RE);
    if (m && req.method === 'POST') {
      return handleChat(req, res, decodeURIComponent(m[1])).catch((err) => {
        console.error('[chat]', err);
        if (!res.headersSent) fail(res, 500, 'INTERNAL_ERROR', 'Unexpected server error');
        else res.end();
      });
    }
    return handleApiRoute(req, res, urlObj)
      .then((handled) => {
        if (!handled && !res.headersSent) {
          fail(res, 404, 'NOT_FOUND', `Unknown endpoint ${req.method} ${path}`);
        }
      })
      .catch((err) => {
        const status = err instanceof SecurityValidationError ? err.statusCode : (err.statusCode || 500);
        const code = err instanceof SecurityValidationError ? err.errorCode : 'INTERNAL_ERROR';
        if (status >= 500) console.error('[api]', err);
        if (!res.headersSent) fail(res, status, code, err.message || 'Unexpected server error');
      });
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
  // users.user_id là UUID trong schema.sql -> id dev cũng phải là UUID
  const userId = process.env.DEV_USER_ID || '00000000-0000-4000-8000-000000000001';

  // ── Storage: PostgreSQL khi có DATABASE_URL, ngược lại dùng memory (dev) ──
  let storage;
  let cache = null;
  if (process.env.DATABASE_URL) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
      console.error(`[server] DEV_USER_ID must be a UUID when DATABASE_URL is set (got "${userId}").`);
      process.exit(1);
    }
    console.log('[server] Using PostgreSQL storage (DATABASE_URL is set).');
    const { createPostgresStorage } = await import('./db/postgres_storage.js');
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
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    const { createRedisCache } = await import('./db/redis_cache.js');
    cache = createRedisCache();
  }

  const featureStore = createFeatureStore({
    persistFilePath: process.env.FEATURE_STORE_PATH || null,
  });

  const server = createAppServer({
    storage,
    featureStore,
    cache,
    aiClient: aiClientFromEnv(process.env),
    userId,
    sessionSecret: process.env.SESSION_SECRET,
  });
  if (!process.env.SESSION_SECRET) {
    console.warn('[server] SESSION_SECRET not set – using a random key: everyone is signed out on every restart.');
  }
  server.listen(port, '127.0.0.1', () => {
    console.log(`[server] Study assistant API on http://127.0.0.1:${port}`);
  });
}
