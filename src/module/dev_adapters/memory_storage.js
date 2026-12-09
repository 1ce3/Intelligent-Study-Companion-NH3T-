/**
 * DEV ONLY – in-memory stand-in for the Database team's `storagePort` (PostgreSQL).
 * Data lives in process memory and is lost on restart.
 * shortcut: no persistence, no per-user CHAT SESSION ownership check (all other data is owner-scoped); replace with the real Postgres adapter
 *           (same method names) when the Database team ships it – see docs/INTEGRATION.md.
 */

import { tokenizeUnicode, foldVietnamese, combinedStopWords } from '../i18n/index.js';
import { chunkDocumentPages } from '../rag/text_compressor.js';

const now = () => new Date().toISOString();
const clone = (v) => (v === undefined ? undefined : structuredClone(v));

export function createMemoryStorage({ tokenLimit = 200000 } = {}) {
  let defaultTokenLimit = null;
  const quotas = new Map();   // userId -> { token_limit, tokens_used }
  const sessions = new Map(); // sessionId -> MessageRecord[]
  const users = new Map();    // email (lowercase) -> { user_id, email, display_name, password_hash, is_admin }
  // Same tables as db/migrations/001 + 002, same ownership rules as db/postgres_storage.js
  const prefs = new Map();        // userId -> {profile, study, confidence, instructions, layout, avatar}
  const courses = new Map();      // course_id -> {course_id, user_id, name, instructions, memory_enabled, updated_at}
  const courseNotes = new Map();  // note_id -> {note_id, user_id, course_id, kind, text, created_at}
  const bookmarks = new Map();    // bookmark_id -> {...}
  const roadmapNodes = new Map(); // node_id -> {...}
  const roadmapEdges = new Map(); // edge_id -> {edge_id, user_id, course_id, from_node, to_node}
  const sources = new Map();      // source_id -> {..., file_bytes, pages[]}
  const settings = new Map();     // app_settings key -> value
  const secrets = new Map();      // Vault name -> value
  const featureRows = new Map();  // `${bucket}\0${owner_key}` -> {bucket, owner_key, data}
  const turnMeta = new Map();     // sessionId -> meta of last assistant message
  const emptyPrefs = (name) => ({ profile: { display_name: name }, study: {}, confidence: {}, instructions: '', layout: null, avatar: null });
  const ownCourse = (userId, id) => { const c = courses.get(id); return c && c.user_id === userId ? c : null; };
  const courseName = (id) => courses.get(id)?.name || '';
  const nodeOut = (n) => ({ id: n.node_id, title: n.title, description: n.description, status: n.status, done_at: n.done_at, x: n.x, y: n.y });
  const sourceOut = (s) => ({ id: s.source_id, name: s.file_name, type: s.file_type, pages: s.pages.length, course: courseName(s.course_id) });
  const bookmarkOut = (b) => ({ id: b.bookmark_id, kind: b.kind, ref_id: b.ref_id, snapshot: clone(b.snapshot), course: courseName(b.course_id), created: b.created_at });

  const quotaOf = (userId) => {
    if (!quotas.has(userId)) quotas.set(userId, { token_limit: defaultTokenLimit ?? tokenLimit, tokens_used: 0 });
    return quotas.get(userId);
  };

  return {
    // --- Accounts (server.js /api/auth/*) – same shape as db/postgres_storage.js ---
    async createUser({ email, displayName, passwordHash }) {
      const key = email.toLowerCase();
      if (users.has(key)) throw Object.assign(new Error('Email already registered'), { code: 'EMAIL_TAKEN' });
      const isAdmin = (settings.get('admin_emails') || []).includes(key);   // same rule as postgres_storage.js
      const user = { user_id: crypto.randomUUID(), email: key, display_name: displayName, password_hash: passwordHash, is_admin: isAdmin };
      users.set(key, user);
      prefs.set(user.user_id, emptyPrefs(displayName));   // signup creates the default preferences row
      return { ...user };
    },
    async getUserByEmail(email) {
      const u = users.get(String(email).toLowerCase());
      return u ? { ...u } : null;
    },
    async getUserById(userId) {
      for (const u of users.values()) if (u.user_id === userId) return { ...u };
      return null;
    },

    // --- Module 4 contract ---
    async getUserQuota(userId) {
      return { ...quotaOf(userId) };
    },
    async incrementUserTokens(userId, deltaTokens) {
      const q = quotaOf(userId);
      q.tokens_used += Math.max(0, Number(deltaTokens) || 0);
      return { ...q };
    },
    async getSessionOwner(sessionId) {
      const list = sessions.get(sessionId);
      return list && list.length > 0 ? (list[0].user_id || null) : null;
    },
    async getSessionMessages(sessionId, _userId, limit) {
      return (sessions.get(sessionId) || []).slice(-limit);
    },
    async appendMessage(record) {
      const list = sessions.get(record.session_id) || [];
      list.push(record);
      sessions.set(record.session_id, list);
      return record;
    },

    // --- Module 5 contract ---
    // Paragraph-chunked, Unicode NFC + accent-folded Vietnamese keyword search (matches postgres_storage.js).
    async searchDocumentChunks({ userId, courseTag, queryText, sourceIds = null, topK = 4 } = {}) {
      const stopWords = combinedStopWords();
      const rawTerms = tokenizeUnicode(String(queryText || '').normalize('NFC'), { minLen: 2 });
      const terms = rawTerms.filter((w) => !stopWords.has(w)).slice(0, 12);
      const effectiveTerms = terms.length ? terms : rawTerms.slice(0, 8);
      if (!effectiveTerms.length) return [];
      const foldedTerms = effectiveTerms.map((t) => foldVietnamese(t));
      const idSet = Array.isArray(sourceIds) && sourceIds.length ? new Set(sourceIds.map(String)) : null;

      const scored = [];
      for (const s of sources.values()) {
        const tag = s.course_id ? courseName(s.course_id) : 'GENERAL';
        if (s.user_id !== userId) continue;
        if (tag.toLowerCase() !== String(courseTag || 'GENERAL').toLowerCase()) continue;
        if (idSet && !idSet.has(String(s.source_id))) continue;
        const chunks = chunkDocumentPages(s.pages);
        chunks.forEach((c, idx) => {
          const text = String(c.content_text || '');
          const lower = text.normalize('NFC').toLowerCase();
          const folded = foldVietnamese(lower);
          let score = 0;
          for (let i = 0; i < effectiveTerms.length; i += 1) {
            if (lower.includes(effectiveTerms[i])) score += 2;
            else if (foldedTerms[i].length >= 2 && folded.includes(foldedTerms[i])) score += 1;
          }
          if (score > 0) {
            scored.push({
              score,
              row: { chunk_id: `${s.source_id}:${c.page_number}:${idx + 1}`, file: s.file_name, page: c.page_number, excerpt: text, source_id: s.source_id },
            });
          }
        });
      }
      scored.sort((a, b) => b.score - a.score);
      return scored.slice(0, topK).map((x) => x.row);
    },

    setDefaultTokenLimit(limit) { defaultTokenLimit = Number.isInteger(limit) && limit > 0 ? limit : null; },

    // --- Personal data ---
    async getPreferences(userId) {
      if (!prefs.has(userId)) prefs.set(userId, emptyPrefs([...users.values()].find((u) => u.user_id === userId)?.display_name || ''));
      return clone(prefs.get(userId));
    },
    async savePreferences(userId, p) {
      const cur = await this.getPreferences(userId);
      prefs.set(userId, { ...cur, ...clone(p) });
      for (const u of users.values()) if (u.user_id === userId && p.profile?.display_name) u.display_name = p.profile.display_name;
    },
    async getPreferenceField(userId, field) {
      if (field !== 'layout' && field !== 'avatar') throw new Error('Unknown preference field');
      return clone(prefs.get(userId)?.[field] ?? null);
    },
    async setPreferenceField(userId, field, value) {
      if (field !== 'layout' && field !== 'avatar') throw new Error('Unknown preference field');
      const cur = await this.getPreferences(userId);
      prefs.set(userId, { ...cur, [field]: clone(value) });
    },

    // --- Notebooks ---
    async listCourses(userId) {
      return [...courses.values()].filter((c) => c.user_id === userId).map((c) => ({
        id: c.course_id, name: c.name, updated: c.updated_at,
        goal: c.goal, duration_weeks: c.duration_weeks, instructions: c.instructions, created_at: c.created_at,
        source_count: [...sources.values()].filter((s) => s.course_id === c.course_id).length,
      })).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
    },
    async getCourse(userId, courseId) { const c = ownCourse(userId, courseId); return c ? { ...c } : null; },
    async getCourseByName(userId, name) {
      const c = [...courses.values()].find((x) => x.user_id === userId && x.name.toLowerCase() === String(name).toLowerCase());
      return c ? { ...c } : null;
    },
    async createCourse(userId, name, { goal = '', duration_weeks = 4, instructions = '' } = {}) {
      if (await this.getCourseByName(userId, name)) throw Object.assign(new Error('A notebook with this name already exists'), { code: 'COURSE_EXISTS' });
      const c = { course_id: crypto.randomUUID(), user_id: userId, name, instructions, goal, duration_weeks, memory_enabled: true, created_at: now(), updated_at: now() };
      courses.set(c.course_id, c);
      return { id: c.course_id, name, source_count: 0, updated: c.updated_at };
    },
    async deleteCourse(userId, courseId) {
      const c = ownCourse(userId, courseId);
      if (!c) return false;
      for (const s of sources.values()) if (s.course_id === courseId) s.course_id = null;   // sources move to General
      for (const m of [courseNotes, bookmarks, roadmapNodes, roadmapEdges]) {
        for (const [k, v] of m) if (v.course_id === courseId) m.delete(k);
      }
      courses.delete(courseId);
      return true;
    },
    async updateCourse(userId, courseId, patch) {
      const c = ownCourse(userId, courseId);
      if (!c) return false;
      if (patch.name !== undefined) {
        const nextName = String(patch.name || '').trim();
        if (!nextName) return false;
        if (nextName.toLowerCase() === 'general') throw Object.assign(new Error('"General" is reserved'), { code: 'COURSE_EXISTS' });
        const dup = await this.getCourseByName(userId, nextName);
        if (dup && dup.course_id !== c.course_id) {
          throw Object.assign(new Error('A notebook with this name already exists'), { code: 'COURSE_EXISTS' });
        }
        c.name = nextName;
      }
      if (patch.instructions !== undefined) c.instructions = patch.instructions;
      if (patch.memory_enabled !== undefined) c.memory_enabled = patch.memory_enabled;
      if (patch.goal !== undefined) c.goal = patch.goal;
      if (patch.duration_weeks !== undefined) c.duration_weeks = patch.duration_weeks;
      c.updated_at = now();
      return true;
    },

    // --- Notes (course_notes) ---
    async listCourseNotes(userId, courseId) {
      return [...courseNotes.values()].filter((n) => n.user_id === userId && n.course_id === courseId)
        .reverse().map((n) => ({ id: n.note_id, kind: n.kind, text: n.text, created: n.created_at }));
    },
    async addCourseNote(userId, courseId, { kind, text }) {
      const c = ownCourse(userId, courseId);
      if (!c || !c.memory_enabled) return null;
      const n = { note_id: crypto.randomUUID(), user_id: userId, course_id: courseId, kind, text, created_at: now() };
      courseNotes.set(n.note_id, n);
      return { id: n.note_id, kind, text, created: n.created_at };
    },
    async deleteCourseNote(userId, noteId) {
      const n = courseNotes.get(noteId);
      if (!n || n.user_id !== userId) return false;
      return courseNotes.delete(noteId);
    },

    // --- Bookmarks ---
    async listBookmarks(userId, courseId) {
      return [...bookmarks.values()].filter((b) => b.user_id === userId && (courseId === undefined || b.course_id === courseId))
        .reverse().map(bookmarkOut);
    },
    async addBookmark(userId, b) {
      const row = { bookmark_id: crypto.randomUUID(), user_id: userId, course_id: b.course_id ?? null, kind: b.kind,
                    ref_id: b.ref_id ?? null, snapshot: clone(b.snapshot ?? {}), created_at: now() };
      bookmarks.set(row.bookmark_id, row);
      return bookmarkOut(row);
    },
    async deleteBookmark(userId, id) {
      const b = bookmarks.get(id);
      if (!b || b.user_id !== userId) return false;
      return bookmarks.delete(id);
    },

    // --- Roadmap ---
    async getRoadmap(userId, courseId) {
      return {
        nodes: [...roadmapNodes.values()].filter((n) => n.user_id === userId && n.course_id === courseId).map(nodeOut),
        edges: [...roadmapEdges.values()].filter((e) => e.user_id === userId && e.course_id === courseId)
          .map((e) => ({ id: e.edge_id, from: e.from_node, to: e.to_node })),
      };
    },
    async replaceRoadmap(userId, courseId, { nodes, edges }) {
      for (const m of [roadmapNodes, roadmapEdges]) for (const [k, v] of m) if (v.user_id === userId && v.course_id === courseId) m.delete(k);
      const idOf = new Map();
      for (const n of nodes) {
        const row = { node_id: crypto.randomUUID(), user_id: userId, course_id: courseId, title: n.title, description: n.description,
                      status: n.status, done_at: n.status === 'done' ? (n.done_at || now()) : null, x: n.x, y: n.y };
        roadmapNodes.set(row.node_id, row);
        idOf.set(n.id, row.node_id);
      }
      const seen = new Set();
      for (const e of edges) {
        const from = idOf.get(e.from), to = idOf.get(e.to);
        if (!from || !to || from === to || seen.has(`${from}>${to}`)) continue;
        seen.add(`${from}>${to}`);
        const id = crypto.randomUUID();
        roadmapEdges.set(id, { edge_id: id, user_id: userId, course_id: courseId, from_node: from, to_node: to });
      }
      return this.getRoadmap(userId, courseId);
    },
    async setRoadmapNodeStatus(userId, nodeId, status) {
      const n = roadmapNodes.get(nodeId);
      if (!n || n.user_id !== userId) return null;
      n.status = status;
      n.done_at = status === 'done' ? now() : null;
      return nodeOut(n);
    },

    // --- Sources ---
    async listSources(userId) {
      return [...sources.values()].filter((s) => s.user_id === userId).reverse().map(sourceOut);
    },
    async createSource(userId, src) {
      const s = { source_id: crypto.randomUUID(), user_id: userId, course_id: src.course?.course_id ?? null, file_name: src.fileName,
                  file_type: src.fileType, mime_type: src.mimeType, file_bytes: Buffer.from(src.bytes), pages: [...src.pages] };
      sources.set(s.source_id, s);
      return sourceOut(s);
    },
    async moveSource(userId, sourceId, course) {
      const s = sources.get(sourceId);
      if (!s || s.user_id !== userId) return false;
      s.course_id = course?.course_id ?? null;
      return true;
    },
    async deleteSource(userId, sourceId) {
      const s = sources.get(sourceId);
      if (!s || s.user_id !== userId) return false;
      return sources.delete(sourceId);
    },
    async getSourceContent(userId, sourceId, { withFile = false } = {}) {
      const s = sources.get(sourceId);
      if (!s || s.user_id !== userId) return null;
      return {
        id: s.source_id, name: s.file_name, type: s.file_type, mime_type: s.mime_type, byte_size: s.file_bytes.length,
        pages: withFile ? [] : s.pages.map((text, i) => ({ page: i + 1, text })),
        ...(withFile ? { file: s.file_bytes } : {}),
      };
    },
    async updateSourcePageText(userId, sourceId, pageNumber, text) {
      const s = sources.get(sourceId);
      const pNum = Math.floor(Number(pageNumber));
      if (!s || s.user_id !== userId || !Number.isFinite(pNum) || pNum < 1) return false;
      s.pages[pNum - 1] = String(text || '').trim();
      return true;
    },

    // --- Runtime config + Vault stand-in ---
    // feature_state stand-in (same contract as postgres_storage.js)
    async loadFeatureRows() { return [...featureRows.values()].map(clone); },
    async saveFeatureRows(rows) {
      for (const r of rows) {
        const k = `${r.bucket}\u0000${r.key}`;
        if (r.json === null) featureRows.delete(k);
        else featureRows.set(k, { bucket: r.bucket, owner_key: r.key, data: JSON.parse(r.json) });
      }
    },
    async getAppSettings() { return Object.fromEntries([...settings].map(([k, v]) => [k, clone(v)])); },
    async setAppSetting(key, value) { settings.set(key, clone(value)); },
    async getSecrets(names) { return Object.fromEntries(names.filter((n) => secrets.has(n)).map((n) => [n, secrets.get(n)])); },
    async setSecret(name, value) { secrets.set(name, value); },
    async listSecretsMasked() {
      return [...secrets].sort().map(([name, v]) => ({ name, updated_at: null, last4: String(v).slice(-4) }));
    },
    async setLastAssistantMeta(_userId, sessionId, meta) {
      turnMeta.set(sessionId, clone(meta));
      const last = [...(sessions.get(sessionId) || [])].reverse().find((m) => m.role === 'assistant');
      if (last) last.meta = clone(meta);
    },
    /** test helper: read back the stored turn meta */
    getTurnMeta(sessionId) { return clone(turnMeta.get(sessionId) ?? null); },
    /** test helper: make a user admin (production does this with a manual UPDATE) */
    setAdmin(userId, isAdmin = true) { for (const u of users.values()) if (u.user_id === userId) u.is_admin = isAdmin; },
  };
}
