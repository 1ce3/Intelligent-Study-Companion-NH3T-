/**
 * REST routes for personal data, notebooks, notes, bookmarks, roadmap, sources and admin settings.
 * Contract: top of Frontend/shared/api.js. Every route here requires a signed-in user (401 otherwise) and
 * passes the verified userId to storage, which scopes every statement by it (other users' rows -> 404).
 * /api/admin/* additionally require users.is_admin (403).
 */

import { readRawBody, parseMultipart, detectType, mimeTypeOf, extractPages } from './source_upload.js';
import { validateSettingsPatch, SECRET_NAME_RE } from './config/runtime_config.js';
import { normalizeStudy, studyError } from './planner/study_prefs.js';

const MAX_JSON_BYTES = 64 * 1024;
const MAX_SNAPSHOT_BYTES = 60 * 1024;
const MAX_ROADMAP_NODES = 100;
const MAX_ROADMAP_EDGES = 300;
const MAX_SECRET_CHARS = 500;
const BOOKMARK_KINDS = ['quiz', 'answer', 'article', 'source', 'flashcard'];
const NODE_STATUSES = ['not_started', 'in_progress', 'done'];
const AVATAR_ITEM_RE = /^[a-z0-9_-]{1,40}$/;
const DEFAULT_STUDY = {
  availability: [['19:00-22:00'], ['19:00-22:00'], ['19:00-22:00'], ['19:00-22:00'], ['19:00-22:00'], ['08:00-11:00', '14:00-17:00'], ['14:00-17:00']],
  max_minutes_per_day: 135, session_minutes: 45, horizon_days: 7, reminder_days: 3, spaced_review: true, default_mode: 'answer',
};

const ERROR_CODES = { 404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'PAYLOAD_TOO_LARGE', 415: 'UNSUPPORTED_FILE_TYPE' };
const bad = (message, status = 400) => Object.assign(new Error(message), { statusCode: status, expose: true });
const isStr = (v, max) => typeof v === 'string' && v.length <= max;

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_JSON_BYTES) { reject(bad('Request body too large', 413)); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(bad('Body must be valid JSON')); }
    });
    req.on('error', reject);
  });
}

// ── Validation (R7: never trust the browser) ─────────────────────────────────

export function validatePreferences(p) {
  if (!p || typeof p !== 'object' || !p.profile || !p.study || !p.confidence) throw bad('Preferences are incomplete');
  const name = String(p.profile.display_name ?? '').trim();
  if (!name) throw bad('Enter your name');
  if (name.length > 40) throw bad('Name must be 40 characters or fewer');
  if (p.profile.program != null && !isStr(p.profile.program, 80)) throw bad('Program must be 80 characters or fewer');
  if (p.profile.year != null && !isStr(p.profile.year, 30)) throw bad('Year must be 30 characters or fewer');
  if (p.profile.theme != null && !['system', 'light', 'dark'].includes(p.profile.theme)) throw bad('Theme must be system, light or dark');
  if (p.profile.language != null && !['auto', 'en', 'vi'].includes(p.profile.language)) throw bad('Language must be auto, en or vi');
  // giờ rảnh = khoảng giờ, phiên 45/90, giới hạn ngày bước 45 (planner/study_prefs.js); dữ liệu cũ được đổi trước khi kiểm
  const s = normalizeStudy({ ...p.study, horizon_days: p.study.horizon_days ?? DEFAULT_STUDY.horizon_days });   // omitted → default plan length
  if (!Array.isArray(s.availability)) throw bad('Availability is not valid');
  const studyErr = studyError(s);
  if (studyErr) throw bad(studyErr);
  if (![7, 14].includes(s.horizon_days)) throw bad('Plan length must be 7 or 14 days');
  if (!(Number.isInteger(s.reminder_days) && s.reminder_days >= 1 && s.reminder_days <= 7)) throw bad('Reminder window must be 1–7 days');
  if (typeof s.spaced_review !== 'boolean') throw bad('Spaced review must be on or off');
  if (!['answer', 'tutor'].includes(s.default_mode)) throw bad('Unknown answer style');
  const conf = p.confidence;
  if (typeof conf !== 'object' || Array.isArray(conf) || Object.keys(conf).length > 100) throw bad('Confidence is not valid');
  for (const [k, v] of Object.entries(conf)) if (k.length > 60 || !(Number.isInteger(v) && v >= 1 && v <= 5)) throw bad('Confidence must be 1–5');
  if (p.instructions != null && !isStr(p.instructions, 2000)) throw bad('Instructions must be 2000 characters or fewer');
  return {
    profile: { display_name: name, program: p.profile.program ?? '', year: p.profile.year ?? '', theme: p.profile.theme ?? 'system', language: p.profile.language ?? 'auto' },   // theme + language trong profile (jsonb): không cần cột mới
    study: {
      availability: s.availability, max_minutes_per_day: s.max_minutes_per_day, session_minutes: s.session_minutes,
      horizon_days: s.horizon_days, reminder_days: s.reminder_days, spaced_review: s.spaced_review, default_mode: s.default_mode,
    },
    confidence: conf,
    instructions: p.instructions ?? '',
  };
}

function validateLayout(l) {
  if (l === null) return null;
  const ok = (a) => Array.isArray(a) && a.length <= 30 && a.every((w) => typeof w === 'string' && /^[a-z0-9_-]{1,40}$/.test(w));
  if (!l || typeof l !== 'object' || !ok(l.main) || !ok(l.side) || !ok(l.hidden ?? [])) throw bad('Layout is not valid');
  return { main: l.main, side: l.side, hidden: l.hidden ?? [] };
}

function validateAvatar(a) {
  if (!a || typeof a !== 'object') throw bad('Avatar is not valid');
  const out = {};
  for (const slot of ['face', 'head', 'top']) {
    const v = a[slot] ?? null;
    if (v !== null && !(typeof v === 'string' && AVATAR_ITEM_RE.test(v))) throw bad('Avatar is not valid');
    out[slot] = v;
  }
  return out;
}

function validateRoadmap(body) {
  const nodes = body?.nodes, edges = body?.edges ?? [];
  if (!Array.isArray(nodes) || nodes.length > MAX_ROADMAP_NODES) throw bad(`A roadmap has at most ${MAX_ROADMAP_NODES} steps`);
  if (!Array.isArray(edges) || edges.length > MAX_ROADMAP_EDGES) throw bad(`A roadmap has at most ${MAX_ROADMAP_EDGES} links`);
  const ids = new Set();
  const cleanNodes = nodes.map((n) => {
    if (!n || typeof n !== 'object') throw bad('Roadmap step is not valid');
    const id = String(n.id ?? '');
    if (!id || id.length > 64 || ids.has(id)) throw bad('Every roadmap step needs a unique id');
    ids.add(id);
    const title = String(n.title ?? '').trim();
    if (!title || title.length > 120) throw bad('Step titles must be 1–120 characters');
    const description = String(n.description ?? '');
    if (description.length > 1000) throw bad('Step descriptions must be 1000 characters or fewer');
    const status = n.status ?? 'not_started';
    if (!NODE_STATUSES.includes(status)) throw bad('Unknown step status');
    const x = Math.round(Number(n.x ?? 0)), y = Math.round(Number(n.y ?? 0));
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 100000 || Math.abs(y) > 100000) throw bad('Step position is not valid');
    const doneAt = n.done_at && !Number.isNaN(Date.parse(n.done_at)) ? new Date(n.done_at).toISOString() : null;
    return { id, title, description, status, x, y, done_at: doneAt };
  });
  const cleanEdges = edges.map((e) => {
    const from = String(e?.from ?? ''), to = String(e?.to ?? '');
    if (!ids.has(from) || !ids.has(to) || from === to) throw bad('Roadmap links must join two different steps');
    return { from, to };
  });
  return { nodes: cleanNodes, edges: cleanEdges };
}

/**
 * @param {Object} deps
 * @param {Object} deps.storage
 * @param {Object} deps.config - runtime_config (get / invalidate)
 * @returns {(req, res, ctx:{path, userId, send, fail}) => Promise<boolean>} true if the route matched
 */
export function createApiRoutes({ storage, config, lessonRoadmap = null }) {
  /** Resolves a contract `course` value (notebook name; "" / null = General) to a course row. */
  async function courseFromName(userId, name) {
    if (name == null || name === '' || String(name).toLowerCase() === 'general') return null;
    const c = await storage.getCourseByName(userId, String(name).slice(0, 60));
    if (!c) throw bad('Notebook not found', 404);
    return c;
  }
  async function currentPrefs(userId) {
    const p = await storage.getPreferences(userId);
    return {
      profile: { display_name: '', program: '', year: '', ...p?.profile },
      study: normalizeStudy({ ...DEFAULT_STUDY, ...p?.study }),   // dữ liệu cũ (khối giờ, phiên 25/60) đọc ra dạng mới
      confidence: p?.confidence || {},
      instructions: p?.instructions || '',
    };
  }

  async function ownCourse(userId, id) {
    const c = await storage.getCourse(userId, id);
    if (!c) throw bad('Notebook not found', 404);
    return c;
  }

  // [method, regex, handler(match, body, ctx)] – body is read lazily for JSON routes
  const routes = [
    // ── personal data ──
    ['GET', /^\/api\/me\/preferences$/, async (_m, ctx) => currentPrefs(ctx.userId)],
    ['PUT', /^\/api\/me\/preferences$/, async (_m, ctx) => {
      const body = await readJson(ctx.req);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Preferences are incomplete');
      // Partial updates merge into the saved preferences; the merged result is validated as a whole.
      const cur = await currentPrefs(ctx.userId);
      await storage.savePreferences(ctx.userId, validatePreferences({
        profile: { ...cur.profile, ...body.profile },
        study: { ...cur.study, ...body.study },
        confidence: body.confidence ?? cur.confidence,
        instructions: body.instructions ?? cur.instructions,
      }));
      return { ok: true };
    }],
    ['GET', /^\/api\/me\/layout$/, async (_m, ctx) => storage.getPreferenceField(ctx.userId, 'layout')],
    ['PUT', /^\/api\/me\/layout$/, async (_m, ctx) => {
      await storage.setPreferenceField(ctx.userId, 'layout', validateLayout(await readJson(ctx.req)));
      return { ok: true };
    }],
    ['GET', /^\/api\/me\/avatar$/, async (_m, ctx) => (await storage.getPreferenceField(ctx.userId, 'avatar')) || { face: null, head: null, top: null }],
    ['PUT', /^\/api\/me\/avatar$/, async (_m, ctx) => {
      const a = validateAvatar(await readJson(ctx.req));
      await storage.setPreferenceField(ctx.userId, 'avatar', a);
      return a;
    }],

    // ── notebooks ──
    ['GET', /^\/api\/courses$/, async (_m, ctx) => storage.listCourses(ctx.userId)],
    ['POST', /^\/api\/courses$/, async (_m, ctx) => {
      const name = String((await readJson(ctx.req)).name ?? '').trim();
      if (!name || name.length > 60) throw bad('Notebook names must be 1–60 characters');
      if (name.toLowerCase() === 'general') throw bad('"General" is reserved', 409);
      try { return await storage.createCourse(ctx.userId, name); }
      catch (err) { if (err.code === 'COURSE_EXISTS') throw bad('A notebook with this name already exists', 409); throw err; }
    }],
    ['DELETE', /^\/api\/courses\/([^/]+)$/, async (m, ctx) => {
      if (!(await storage.deleteCourse(ctx.userId, m[1]))) throw bad('Notebook not found', 404);
      return { ok: true };
    }],
    ['GET', /^\/api\/courses\/([^/]+)\/instructions$/, async (m, ctx) => ({ text: (await ownCourse(ctx.userId, m[1])).instructions })],
    ['PUT', /^\/api\/courses\/([^/]+)\/instructions$/, async (m, ctx) => {
      const { text } = await readJson(ctx.req);
      if (!isStr(text, 2000)) throw bad('Instructions must be 2000 characters or fewer');
      if (!(await storage.updateCourse(ctx.userId, m[1], { instructions: text }))) throw bad('Notebook not found', 404);
      return { ok: true };
    }],

    // ── Notes (course_notes): view + delete only ──
    ['GET', /^\/api\/courses\/([^/]+)\/notes$/, async (m, ctx) => {
      const c = await ownCourse(ctx.userId, m[1]);
      return { enabled: c.memory_enabled, items: await storage.listCourseNotes(ctx.userId, c.course_id) };
    }],
    ['PUT', /^\/api\/courses\/([^/]+)\/notes$/, async (m, ctx) => {
      const { enabled } = await readJson(ctx.req);
      if (typeof enabled !== 'boolean') throw bad('enabled must be true or false');
      if (!(await storage.updateCourse(ctx.userId, m[1], { memory_enabled: enabled }))) throw bad('Notebook not found', 404);
      return { ok: true };
    }],
    // Scoped under the course: plain DELETE /api/notes/:id belongs to the structured-notes router (routes/api_routes.js)
    ['DELETE', /^\/api\/courses\/([^/]+)\/notes\/([^/]+)$/, async (m, ctx) => {
      await ownCourse(ctx.userId, m[1]);
      if (!(await storage.deleteCourseNote(ctx.userId, m[2]))) throw bad('Note not found', 404);
      return { ok: true };
    }],

    // ── bookmarks ──
    ['GET', /^\/api\/bookmarks$/, async (_m, ctx) => {
      const q = ctx.url.searchParams;
      if (!q.has('course')) return storage.listBookmarks(ctx.userId, undefined);
      const c = await courseFromName(ctx.userId, q.get('course'));
      return storage.listBookmarks(ctx.userId, c ? c.course_id : null);
    }],
    ['POST', /^\/api\/bookmarks$/, async (_m, ctx) => {
      const b = await readJson(ctx.req);
      if (!BOOKMARK_KINDS.includes(b.kind)) throw bad(`kind must be one of: ${BOOKMARK_KINDS.join(', ')}`);
      if (b.ref_id != null && !isStr(String(b.ref_id), 200)) throw bad('ref_id must be 200 characters or fewer');
      if (b.snapshot == null || typeof b.snapshot !== 'object' || Array.isArray(b.snapshot)) throw bad('snapshot must be an object');
      if (Buffer.byteLength(JSON.stringify(b.snapshot)) > MAX_SNAPSHOT_BYTES) throw bad('This item is too large to bookmark', 413);
      const c = await courseFromName(ctx.userId, b.course);
      return storage.addBookmark(ctx.userId, { course_id: c?.course_id ?? null, kind: b.kind, ref_id: b.ref_id == null ? null : String(b.ref_id), snapshot: b.snapshot });
    }],
    ['DELETE', /^\/api\/bookmarks\/([^/]+)$/, async (m, ctx) => {
      if (!(await storage.deleteBookmark(ctx.userId, m[1]))) throw bad('Bookmark not found', 404);
      return { ok: true };
    }],

    // ── roadmap ──
    ['GET', /^\/api\/courses\/([^/]+)\/roadmap$/, async (m, ctx) => {
      const c = await ownCourse(ctx.userId, m[1]);
      const graph = await storage.getRoadmap(ctx.userId, c.course_id);
      // Week/day lesson roadmap (feature store) rides along; its DAG edges become lesson_edges so {nodes, edges} keep their meaning
      const lessons = await lessonRoadmap?.(ctx.userId, c.course_id);
      if (!lessons) return graph;
      const { edges: lesson_edges, ...rest } = lessons;
      return { ...rest, lesson_edges, ...graph };
    }],
    ['PUT', /^\/api\/courses\/([^/]+)\/roadmap$/, async (m, ctx) => {
      const c = await ownCourse(ctx.userId, m[1]);
      return storage.replaceRoadmap(ctx.userId, c.course_id, validateRoadmap(await readJson(ctx.req)));
    }],
    ['PATCH', /^\/api\/roadmap\/nodes\/([^/]+)$/, async (m, ctx) => {
      const { status } = await readJson(ctx.req);
      if (!NODE_STATUSES.includes(status)) throw bad(`status must be one of: ${NODE_STATUSES.join(', ')}`);
      const node = await storage.setRoadmapNodeStatus(ctx.userId, m[1], status);
      if (!node) throw bad('Roadmap step not found', 404);
      return node;
    }],

    // ── sources ──
    ['GET', /^\/api\/sources$/, async (_m, ctx) => storage.listSources(ctx.userId)],
    ['POST', /^\/api\/sources$/, async (_m, ctx) => {
      const { fields, file } = parseMultipart(await readRawBody(ctx.req), ctx.req.headers['content-type']);
      if (!file || file.field !== 'file' || !file.data.length) throw bad('Choose a file to upload');
      const fileName = file.filename
        .replace(/^.*[/\\]/, '')
        .replace(/\.\.+/g, '.')
        .replace(/[\\/\x00-\x1f]/g, '_')
        .trim()
        .slice(0, 200);
      if (!fileName) throw bad('The file needs a name');
      const type = detectType(fileName, file.data);
      const course = await courseFromName(ctx.userId, fields.course);
      const pages = await extractPages(type, file.data);
      return storage.createSource(ctx.userId, { course, fileName, fileType: type, mimeType: mimeTypeOf(type), bytes: file.data, pages });
    }],
    ['PATCH', /^\/api\/sources\/([^/]+)$/, async (m, ctx) => {
      const { course } = await readJson(ctx.req);
      const c = await courseFromName(ctx.userId, course);
      if (!(await storage.moveSource(ctx.userId, m[1], c))) throw bad('Source not found', 404);
      return { ok: true };
    }],
    ['DELETE', /^\/api\/sources\/([^/]+)$/, async (m, ctx) => {
      if (!(await storage.deleteSource(ctx.userId, m[1]))) throw bad('Source not found', 404);
      return { ok: true };
    }],
    ['GET', /^\/api\/sources\/([^/]+)\/content$/, async (m, ctx) => {
      const raw = ctx.url.searchParams.get('format') === 'file';
      const s = await storage.getSourceContent(ctx.userId, m[1], { withFile: raw });
      if (!s) throw bad('Source not found', 404);
      if (!raw) return s;
      if (!s.file) throw bad('The original file is not stored for this source', 404);
      const etag = `"src-${s.id}-${s.file.length}"`;
      const ifNoneMatch = String(ctx.req.headers['if-none-match'] || '').trim();
      const baseHeaders = {
        'Content-Type': s.mime_type || 'application/octet-stream',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(s.name)}`,
        'X-Content-Type-Options': 'nosniff',
        // CSP `sandbox` makes Chromium refuse to run its PDF viewer (blank iframe). PDFs are signature-checked on
        // upload (source_upload.js) and the viewer is sandboxed by the browser, so they only get frame-ancestors.
        'Content-Security-Policy': s.mime_type === 'application/pdf' ? "frame-ancestors 'self'" : "default-src 'none'; sandbox",
        'ETag': etag,
        'Cache-Control': 'private, max-age=86400',
        'Vary': 'Cookie',
      };
      if (ifNoneMatch === etag) {
        ctx.res.writeHead(304, baseHeaders);
        ctx.res.end();
        return undefined;
      }
      ctx.res.writeHead(200, {
        ...baseHeaders,
        'Content-Length': s.file.length,
      });
      ctx.res.end(s.file);
      return undefined;
    }],
  ];

  const adminRoutes = [
    // Non-secret settings + masked secret status. Provider keys are never returned: only "set" + last 4 characters.
    ['GET', /^\/api\/admin\/settings$/, async () => {
      const settings = await storage.getAppSettings();
      const masked = await storage.listSecretsMasked();
      const cfg = await config.get();
      return {
        settings,
        secrets: masked.map((s) => ({ name: s.name, set: true, masked: `••••${s.last4 || ''}`, updated_at: s.updated_at })),
        source: cfg.source,   // 'db' | 'env' | 'none' – which config the server is using right now
      };
    }],
    ['PUT', /^\/api\/admin\/settings$/, async (_m, ctx) => {
      const current = await storage.getAppSettings();
      const v = validateSettingsPatch(await readJson(ctx.req), current);
      if (!v.ok) throw bad(v.error);
      for (const [k, val] of Object.entries(v.value)) await storage.setAppSetting(k, val, ctx.userId);
      config.invalidate();
      return { ok: true, updated: Object.keys(v.value) };
    }],
    // Write-only: the value is stored in Vault and never echoed.
    ['PUT', /^\/api\/admin\/secrets\/([^/]+)$/, async (m, ctx) => {
      const name = decodeURIComponent(m[1]);
      if (!SECRET_NAME_RE.test(name)) throw bad('Secret names look like provider:<name>:api_key or service:<name>:<key>');
      const { value } = await readJson(ctx.req);
      if (typeof value !== 'string' || !value.trim() || value.length > MAX_SECRET_CHARS || /\s/.test(value.trim())) {
        throw bad(`The secret must be 1–${MAX_SECRET_CHARS} characters with no spaces`);
      }
      await storage.setSecret(name, value.trim());
      config.invalidate();
      return { ok: true, name };
    }],
  ];

  return async function handle(req, res, ctx) {
    const isAdmin = ctx.path.startsWith('/api/admin/');
    const table = isAdmin ? adminRoutes : routes;
    let match = null;
    let handler = null;
    let pathKnown = false;
    for (const [method, re, fn] of table) {
      const m = ctx.path.match(re);
      if (!m) continue;
      pathKnown = true;
      if (method === req.method) { match = m; handler = fn; break; }
    }
    if (!pathKnown) return false;
    if (!handler) { ctx.fail(405, 'METHOD_NOT_ALLOWED', `${req.method} is not allowed here`); return true; }
    if (!ctx.userId) { ctx.fail(401, 'SIGN_IN_REQUIRED', 'Sign in first'); return true; }
    if (isAdmin) {
      const user = await storage.getUserById(ctx.userId);
      if (!user?.is_admin) { ctx.fail(403, 'FORBIDDEN', 'Admins only'); return true; }
    }
    try {
      let args;
      try { args = match.map((g, i) => (i ? decodeURIComponent(g) : g)); } catch { throw bad('Malformed URL'); }
      const result = await handler(args, { ...ctx, req, res });
      if (result !== undefined) ctx.send(req.method === 'POST' ? 201 : 200, result);   // every POST here creates
    } catch (err) {
      if (err.statusCode && err.statusCode < 500) ctx.fail(err.statusCode, ERROR_CODES[err.statusCode] || 'BAD_REQUEST', err.message);
      else { console.error('[api]', req.method, ctx.path, err.message); if (!res.headersSent) ctx.fail(500, 'INTERNAL_ERROR', 'Unexpected server error'); }
    }
    return true;
  };
}
