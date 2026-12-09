/**
 * Pluggable Feature Store (`IFeatureStore`)
 * Path: src/module/storage/feature_store.js
 *
 * Isolates all new domain persistence cleanly from `src/module/db/*` (which stays 100% untouched):
 * - Courses / Notebooks (`goal`, `duration_weeks`, `rules`)
 * - Notebook Roadmaps & Week/Day Lessons (`status: 'todo' | 'in_progress' | 'done'`, `summary_note_id`)
 * - Uploaded Sources & `source_ids`-filterable RAG chunks
 * - Structured Lesson Summary Notes (`main_theory`, `formulas`, `ref_links`, subject `tags`)
 * - User Preferences & Modular Dashboard Layout
 * - Weekly Study Events & Plan Drafts
 * - Personal Streaks, Study Groups, Group Streaks & Leaderboard
 * - Community & Study Group Sharing (`notes`, `agent_rules`, `dashboard_layouts`, `chats`)
 * - Google Calendar OAuth Connections
 * - In-memory Knowledge Graph mirror (when `storagePort` lacks `upsertGraphNodesAndEdges`)
 *
 * Security: Every read/write enforces strict `userId` ownership isolation.
 * Optional `persistFilePath` snapshots state to disk in dev so data survives restarts.
 */

import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { tokenizeUnicode, foldVietnamese, combinedStopWords } from '../i18n/index.js';

export const DEFAULT_USER_PREFERENCES = Object.freeze({
  profile: { display_name: 'Student', program: '', year: '', language: 'auto' },
  study: {
    availability: [   // khoảng giờ rảnh mỗi thứ (Thứ Hai..Chủ nhật) – planner/study_prefs.js
      ['19:00-22:00'], ['19:00-22:00'], ['19:00-22:00'], ['19:00-22:00'], ['14:00-17:00', '19:00-22:00'],
      ['08:00-11:00', '14:00-17:00'], ['08:00-11:00'],
    ],
    max_minutes_per_day: 135,
    session_minutes: 45,
    horizon_days: 7,
    reminder_days: 2,
    spaced_review: true,
    default_mode: 'tutor',
  },
  confidence: {},
  instructions: '',
});

export function createFeatureStore({ persistFilePath = null } = {}) {
  let state = {
    courses: {},           // userId -> Course[]
    roadmaps: {},          // userId -> { [courseId]: Roadmap }
    sources: {},           // userId -> Source[]
    chunks: [],            // Chunk[]
    notes: {},             // userId -> Note[]
    preferences: {},       // userId -> Prefs
    layouts: {},           // userId -> Layout
    events: {},            // userId -> Event[]
    drafts: {},            // draftId -> { userId, draft }
    userStreaks: {},       // userId -> Streak
    studyGroups: {},       // groupId -> Group
    groupStreaks: {},      // groupId -> GroupStreak
    communityShares: [],   // Share[]
    calendarConns: {},     // userId -> Conn
    graphNodes: {},        // userId -> { [nodeId]: Node }
    graphEdges: {},        // userId -> { [edgeId]: Edge }
    reviewHistory: {},     // userId -> ReviewAttempt[]
    sessionPlans: {},      // sessionId -> { userId, session_id, course_tag, lesson_id, event_id, goal_title, items[], draft_summary, goal_reached, confirmed }
    flashcards: {},        // userId -> Flashcard[]
    chatMetas: {},         // userId -> ChatMeta[] ({ id, title, folder, updated })
    feedback: {},          // userId -> Feedback[]
    recFeedback: {},       // userId -> RecFeedback[]
    materials: {},         // userId -> { [notebook name, chữ thường]: {items[], rejected, checked_at} } – Recommended material đã kiểm chứng
    masteryState: {},      // userId -> { [courseLower]: { [conceptId]: BktMasteryRecord } }
    questionBank: {},      // userId -> { [courseLower]: { source_hash, updated_at, items[] } }
    adaptiveQuizzes: {},   // quizSessionId -> { userId, id, course, ... }
    diagnostics: {},       // diagId -> { userId, id, course_id, ... }
    dismissedConcepts: {}, // userId -> string[] (normalized terms hidden from auto-highlight)
    conceptRatings: {},    // 'global' -> { [normalizedTerm]: { helpful, not_a_concept, voters[] } }
  };

  if (persistFilePath) {
    try {
      const raw = readFileSync(persistFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state = { ...state, ...parsed };
      }
    } catch {
      // Fresh store if file does not exist yet
    }
  }

  // ── Postgres write-through (feature_state, migration 003) ──
  // Enabled only by load(), so a cold store can never overwrite saved rows with empty ones.
  // shortcut: the whole store lives in memory and each write re-serializes it – fine for ONE server
  //           instance; for several instances or large data give each bucket its own table (implementation_plan.md §2).
  // calendarConns (Google OAuth tokens) is deliberately never persisted: no plaintext tokens in the database.
  // Every bucket is persisted unless listed in NEVER_PERSIST. Default: an object keyed by userId.
  const OWNER_OF = {
    drafts: (v) => v.userId,
    studyGroups: (v) => v.owner_id,
    groupStreaks: () => null,
    sessionPlans: (v) => v.userId,
    adaptiveQuizzes: (v) => v.userId,
    diagnostics: (v) => v.userId,
    conceptRatings: () => null,
  };
  const ARRAY_BUCKETS = { chunks: 'user_id', communityShares: 'author_id' };
  const NEVER_PERSIST = new Set(['calendarConns']);
  let persist = null;
  let saved = new Map();              // `${bucket}\0${key}` -> JSON last written
  let writeChain = Promise.resolve();
  let dirtyFailed = false;            // if a previous DB write failed, next flush reconciles all buckets

  function rowsOf() {
    const out = new Map();
    const put = (bucket, key, userId, data) => out.set(`${bucket}\u0000${key}`, { bucket, key: String(key), userId, json: JSON.stringify(data) });
    for (const b of Object.keys(state)) {
      if (NEVER_PERSIST.has(b) || b in OWNER_OF || b in ARRAY_BUCKETS) continue;
      for (const [k, v] of Object.entries(state[b])) put(b, k, k, v);
    }
    for (const [b, ownerOf] of Object.entries(OWNER_OF)) for (const [k, v] of Object.entries(state[b])) put(b, k, ownerOf(v), v);
    for (const [b, field] of Object.entries(ARRAY_BUCKETS)) {
      const groups = {};
      for (const item of state[b]) (groups[item[field]] ||= []).push(item);
      for (const [k, v] of Object.entries(groups)) put(b, k, k, v);
    }
    return out;
  }

  function rowFor(bucket, key) {
    if (NEVER_PERSIST.has(bucket)) return null;
    if (bucket in ARRAY_BUCKETS) {
      const field = ARRAY_BUCKETS[bucket];
      const items = state[bucket].filter((it) => String(it[field]) === String(key));
      return items.length ? { bucket, key: String(key), userId: String(key), json: JSON.stringify(items) } : null;
    }
    const val = state[bucket]?.[key];
    if (val === undefined) return null;
    const ownerId = bucket in OWNER_OF ? OWNER_OF[bucket](val) : String(key);
    return { bucket, key: String(key), userId: ownerId, json: JSON.stringify(val) };
  }

  /**
   * Writes changed (bucket, owner) documents; rejects if the database write fails so the caller answers 500.
   * When `(dirtyBucket, dirtyKey)` is passed, serializes ONLY that 1 row in O(1) instead of JSON.stringify-ing every user!
   */
  function flush(dirtyBucket = null, dirtyKey = null) {
    if (persistFilePath) {
      try {
        mkdirSync(dirname(persistFilePath), { recursive: true });
        writeFileSync(persistFilePath, JSON.stringify(state, null, 2), 'utf8');
      } catch {
        // Non-fatal persistence error
      }
    }
    if (!persist) return Promise.resolve();
    const step = writeChain.catch(() => {}).then(async () => {
      try {
        if (dirtyBucket && dirtyKey !== null && dirtyKey !== undefined && !dirtyFailed) {
          const k = `${dirtyBucket}\u0000${dirtyKey}`;
          const r = rowFor(dirtyBucket, dirtyKey);
          const writes = [];
          if (r) {
            if (saved.get(k) !== r.json) writes.push(r);
          } else if (saved.has(k)) {
            writes.push({ bucket: dirtyBucket, key: String(dirtyKey), json: null });
          }
          if (writes.length) {
            await persist.saveFeatureRows(writes);
            if (r) saved.set(k, r.json);
            else saved.delete(k);
          }
          return;
        }
        const next = rowsOf();
        const writes = [];
        for (const [k, r] of next) if (saved.get(k) !== r.json) writes.push(r);
        for (const k of saved.keys()) {
          if (!next.has(k)) { const [bucket, key] = k.split('\u0000'); writes.push({ bucket, key, json: null }); }
        }
        if (writes.length) {
          await persist.saveFeatureRows(writes);
        }
        saved = new Map([...next].map(([k, r]) => [k, r.json]));   // only after success: a failed write is retried next time
        dirtyFailed = false;
      } catch (err) {
        dirtyFailed = true;
        throw err;
      }
    });
    writeChain = step;
    return step;
  }

  // ── Shared tables: notebooks, the source list, preferences and layout live in storagePort ──
  let backing = null;
  const courseOut = (c) => (c ? {
    id: c.course_id ?? c.id, name: c.name, goal: c.goal ?? '', duration_weeks: c.duration_weeks ?? 4,
    rules: c.instructions ?? '', created_at: c.created_at ?? null,
    ...(c.source_count !== undefined && { source_count: c.source_count, updated: c.updated }),
  } : null);
  const clampWeeks = (w, fallback) => Math.max(1, Math.min(52, Number(w) || fallback));

  const arrOf = (bucket, userId) => {
    if (!bucket[userId]) bucket[userId] = [];
    return bucket[userId];
  };

  return {
    /** Read/write notebooks, sources, preferences and layout through storagePort (one source of truth). */
    useStorage(storage) { backing = storage; },

    /** Loads saved rows from storagePort and turns on write-through. Call once at startup, before serving. */
    async load(storage) {
      for (const r of await storage.loadFeatureRows()) {
        if (r.bucket in ARRAY_BUCKETS) state[r.bucket].push(...r.data);
        else if (r.bucket in state && !NEVER_PERSIST.has(r.bucket)) state[r.bucket][r.owner_key] = r.data;
      }
      state.communityShares.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      saved = new Map([...rowsOf()].map(([k, r]) => [k, r.json]));
      persist = storage;
    },

    // ── Courses / Notebooks (Goal, Duration, Rules) ──────────────
    async listCourses(userId, { q = null } = {}) {
      const list = backing ? (await backing.listCourses(userId)).map(courseOut) : arrOf(state.courses, userId);
      const needle = q ? String(q).trim().toLowerCase() : '';
      return list
        .filter((c) => !needle || c.name.toLowerCase().includes(needle) || (c.goal || '').toLowerCase().includes(needle))
        .map((c) => ({ ...c }));
    },

    async getCourse(userId, courseIdOrName) {
      if (backing) {
        const k = String(courseIdOrName || '').trim();
        return courseOut((await backing.getCourse(userId, k)) || (await backing.getCourseByName(userId, k)));
      }
      const list = arrOf(state.courses, userId);
      const key = String(courseIdOrName || '').trim().toLowerCase();
      const found = list.find((c) => String(c.id).toLowerCase() === key || c.name.toLowerCase() === key);
      return found ? { ...found } : null;
    },

    async createCourse(userId, { name, goal = '', duration_weeks = 4, rules = '' }) {
      const cleanName = String(name || '').trim();
      if (backing) {
        // "General" is the virtual default notebook in the frontend contract (api_routes.js)
        if (cleanName.toLowerCase() === 'general') throw Object.assign(new Error('"General" is reserved'), { code: 'COURSE_EXISTS' });
        const created = await backing.createCourse(userId, cleanName, {
          goal: String(goal || '').trim(), duration_weeks: clampWeeks(duration_weeks, 4), instructions: String(rules || '').trim(),
        });
        return this.getCourse(userId, created.id);
      }
      const list = arrOf(state.courses, userId);
      if (list.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
        throw Object.assign(new Error('A notebook with this name already exists'), { code: 'COURSE_EXISTS' });
      }
      const course = {
        id: randomUUID(),
        name: cleanName,
        goal: String(goal || '').trim(),
        duration_weeks: Math.max(1, Math.min(52, Number(duration_weeks) || 4)),
        rules: String(rules || '').trim(),
        created_at: new Date().toISOString(),
      };
      list.push(course);
      await flush();
      return { ...course };
    },

    async updateCourse(userId, courseId, patch = {}) {
      const prev = await this.getCourse(userId, courseId);
      if (!prev) return null;
      const oldName = prev.name;
      const cleanName = patch.name !== undefined ? String(patch.name || '').trim() : undefined;
      if (cleanName !== undefined && cleanName.toLowerCase() === 'general') {
        throw Object.assign(new Error('"General" is reserved'), { code: 'COURSE_EXISTS' });
      }
      const cascadeName = async (newName) => {
        if (!newName || newName === oldName) return;
        const rm = state.roadmaps[userId]?.[prev.id];
        if (rm) rm.course_tag = newName;
        for (const n of arrOf(state.notes, userId)) {
          if (n.course && n.course.toLowerCase() === oldName.toLowerCase()) n.course = newName;
          if (n.notebook_id && String(n.notebook_id).toLowerCase() === oldName.toLowerCase()) n.notebook_id = newName;
        }
        for (const e of arrOf(state.events, userId)) {
          if (e.course && e.course.toLowerCase() === oldName.toLowerCase()) e.course = newName;
        }
        for (const s of arrOf(state.sources, userId)) {
          if (s.course && s.course.toLowerCase() === oldName.toLowerCase()) s.course = newName;
        }
        for (const ch of state.chunks) {
          if (ch.user_id === userId && ch.course_tag && ch.course_tag.toLowerCase() === oldName.toLowerCase()) ch.course_tag = newName;
        }
        const pref = state.preferences[userId];
        if (pref?.confidence && Object.prototype.hasOwnProperty.call(pref.confidence, oldName)) {
          pref.confidence[newName] = pref.confidence[oldName];
          delete pref.confidence[oldName];
        }
        await flush();
      };
      if (backing) {
        const ok = await backing.updateCourse(userId, courseId, {
          name: cleanName,
          goal: patch.goal !== undefined ? String(patch.goal).trim() : undefined,
          duration_weeks: patch.duration_weeks !== undefined ? clampWeeks(patch.duration_weeks, 4) : undefined,
          instructions: patch.rules !== undefined ? String(patch.rules).trim() : undefined,
        });
        if (!ok) return null;
        if (cleanName && cleanName !== oldName) await cascadeName(cleanName);
        return this.getCourse(userId, courseId);
      }
      const list = arrOf(state.courses, userId);
      const course = list.find((c) => String(c.id) === String(courseId));
      if (!course) return null;
      if (cleanName !== undefined) {
        if (list.some((c) => String(c.id) !== String(courseId) && c.name.toLowerCase() === cleanName.toLowerCase())) {
          throw Object.assign(new Error('A notebook with this name already exists'), { code: 'COURSE_EXISTS' });
        }
        course.name = cleanName;
      }
      if (patch.goal !== undefined) course.goal = String(patch.goal).trim();
      if (patch.duration_weeks !== undefined) {
        course.duration_weeks = Math.max(1, Math.min(52, Number(patch.duration_weeks) || course.duration_weeks));
      }
      if (patch.rules !== undefined) course.rules = String(patch.rules).trim();
      await cascadeName(cleanName);
      await flush();
      return { ...course };
    },

    async deleteCourse(userId, courseId) {
      if (backing) {
        if (!(await backing.deleteCourse(userId, courseId))) return false;
        if (state.roadmaps[userId]) delete state.roadmaps[userId][courseId];
        await flush();
        return true;
      }
      const list = arrOf(state.courses, userId);
      const idx = list.findIndex((c) => String(c.id) === String(courseId));
      if (idx === -1) return false;
      list.splice(idx, 1);
      if (state.roadmaps[userId]) delete state.roadmaps[userId][courseId];
      await flush();
      return true;
    },

    // ── Notebook Roadmaps & Week/Day Lessons ─────────────────────
    async saveNotebookRoadmap(userId, courseId, roadmap) {
      if (!state.roadmaps[userId]) state.roadmaps[userId] = {};
      const record = {
        ...structuredClone(roadmap),
        roadmap_id: roadmap.roadmap_id || randomUUID(),
        course_id: courseId,
        user_id: userId,
        updated_at: new Date().toISOString(),
      };
      state.roadmaps[userId][courseId] = record;
      await flush('roadmaps', userId);
      return structuredClone(record);
    },

    async getNotebookRoadmap(userId, courseIdOrName) {
      const course = await this.getCourse(userId, courseIdOrName);
      const key = course ? course.id : courseIdOrName;
      const map = state.roadmaps[userId]?.[key];
      return map ? structuredClone(map) : null;
    },

    async listAllUserRoadmaps(userId) {
      const userMaps = state.roadmaps[userId] || {};
      return Object.values(userMaps).map((r) => structuredClone(r));
    },

    async updateRoadmapLessonStatus(userId, courseIdOrName, lessonId, { status, summaryNoteId = null }) {
      const course = await this.getCourse(userId, courseIdOrName);
      const key = course ? course.id : courseIdOrName;
      const roadmap = state.roadmaps[userId]?.[key];
      if (!roadmap || !Array.isArray(roadmap.lessons)) return null;

      const lesson = roadmap.lessons.find(
        (l) => String(l.lesson_id) === String(lessonId) || String(l.id) === String(lessonId)
      );
      if (!lesson) return null;

      lesson.status = status;
      if (summaryNoteId) lesson.summary_note_id = summaryNoteId;
      if (status === 'done') lesson.completed_at = new Date().toISOString();
      roadmap.updated_at = new Date().toISOString();
      await flush('roadmaps', userId);
      return { lesson: { ...lesson }, roadmap: structuredClone(roadmap) };
    },

    // ── Sources & RAG Chunks (with source_ids filtering) ─────────
    async listSources(userId, courseTag = null) {
      const all = backing ? await backing.listSources(userId) : arrOf(state.sources, userId);
      if (!courseTag) return all.map((s) => ({ ...s }));
      return all.filter((s) => s.course === courseTag).map((s) => ({ ...s }));
    },

    async createSourceWithChunks(userId, { courseTag, fileName, fileType = 'txt', pageCount = 1, chunks = [] }) {
      const source = {
        id: randomUUID(),
        name: fileName,
        type: fileType,
        pages: pageCount,
        course: courseTag,
        created_at: new Date().toISOString(),
      };
      arrOf(state.sources, userId).push(source);
      for (const c of chunks) {
        state.chunks.push({
          chunk_id: randomUUID(),
          source_id: source.id,
          user_id: userId,
          course_tag: courseTag,
          file_name: fileName,
          page_number: c.page_number ?? 1,
          content_text: c.content_text,
          embedding: c.embedding || null,
        });
      }
      await flush();
      return { ...source };
    },

    async moveSource(userId, sourceId, courseTag) {
      const s = arrOf(state.sources, userId).find((x) => String(x.id) === String(sourceId));
      if (!s) return false;
      s.course = courseTag;
      for (const c of state.chunks) {
        if (c.user_id === userId && String(c.source_id) === String(sourceId)) c.course_tag = courseTag;
      }
      await flush();
      return true;
    },

    async deleteSource(userId, sourceId) {
      const list = arrOf(state.sources, userId);
      const idx = list.findIndex((x) => String(x.id) === String(sourceId));
      if (idx === -1) return false;
      list.splice(idx, 1);
      state.chunks = state.chunks.filter((c) => !(c.user_id === userId && String(c.source_id) === String(sourceId)));
      await flush();
      return true;
    },

    async searchSourceChunks({ userId, courseTag, queryText = '', queryEmbedding = null, sourceIds = null, topK = 4 }) {
      const idSet = Array.isArray(sourceIds) && sourceIds.length ? new Set(sourceIds.map(String)) : null;
      const filtered = state.chunks.filter((c) => {
        if (c.user_id !== userId) return false;
        if (courseTag && courseTag !== 'GENERAL' && c.course_tag !== courseTag) return false;
        if (idSet && !idSet.has(String(c.source_id))) return false;
        return true;
      });
      if (!filtered.length) return [];

      const stopWords = combinedStopWords();
      const rawWords = tokenizeUnicode(String(queryText || '').normalize('NFC'), { minLen: 2 });
      const filteredWords = rawWords.filter((w) => !stopWords.has(w)).slice(0, 12);
      const qWords = filteredWords.length ? filteredWords : rawWords.slice(0, 8);
      const foldedWords = qWords.map((w) => foldVietnamese(w));

      const cosine = (a, b) => {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
        let dot = 0, na = 0, nb = 0;
        for (let i = 0; i < a.length; i += 1) {
          dot += a[i] * b[i];
          na += a[i] * a[i];
          nb += b[i] * b[i];
        }
        return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
      };

      const scored = filtered.map((c) => {
        const vecScore = queryEmbedding && c.embedding ? cosine(queryEmbedding, c.embedding) * 10 : 0;
        const lower = String(c.content_text || '').normalize('NFC').toLowerCase();
        const folded = foldVietnamese(lower);
        let kwScore = 0;
        for (let i = 0; i < qWords.length; i += 1) {
          if (lower.includes(qWords[i])) kwScore += 2;
          else if (foldedWords[i].length >= 2 && folded.includes(foldedWords[i])) kwScore += 1;
        }
        return { c, score: vecScore + kwScore };
      });
      const matched = (qWords.length > 0 && !queryEmbedding)
        ? scored.filter((s) => s.score > 0)
        : scored;
      matched.sort((a, b) => b.score - a.score);

      return matched.slice(0, topK).map(({ c, score }) => ({
        chunk_id: c.chunk_id,
        source_id: c.source_id,
        course_tag: c.course_tag,
        file_name: c.file_name,
        page_number: c.page_number,
        content_text: c.content_text,
        similarity_score: Number(score.toFixed(4)),
        file: c.file_name,
        page: c.page_number,
        excerpt: c.content_text,
      }));
    },

    // ── Structured Notes (Lesson Summaries + Quick Saves) ────────
    async listNotes(userId, { courseTag = null, tag = null } = {}) {
      const all = arrOf(state.notes, userId);
      return all
        .filter((n) => {
          if (courseTag !== null && courseTag !== undefined && n.course !== courseTag) return false;
          if (tag && !(n.tags || []).some((t) => t.toLowerCase() === tag.toLowerCase())) return false;
          return true;
        })
        .map((n) => ({ ...n }));
    },

    async getNoteById(userId, noteId) {
      const found = arrOf(state.notes, userId).find((n) => String(n.id) === String(noteId));
      return found ? { ...found } : null;
    },

    async createNote(userId, note) {
      const record = {
        id: randomUUID(),
        notebook_id: note.notebook_id || note.course || 'general',
        course: note.course ?? '',
        title: String(note.title || '').trim(),
        text: String(note.text || note.content || '').trim(),
        main_theory: String(note.main_theory || '').trim(),
        formulas: Array.isArray(note.formulas) ? note.formulas : [],
        ref_links: Array.isArray(note.ref_links) ? note.ref_links : [],
        citations: Array.isArray(note.citations) ? note.citations : [],
        tags: Array.isArray(note.tags)
          ? [...new Set(note.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))]
          : [],
        chat_id: note.chat_id ?? null,
        lesson_id: note.lesson_id ?? null,
        is_finalized: Boolean(note.is_finalized),
        created: new Date().toISOString().slice(0, 10),
        created_at: new Date().toISOString(),
      };
      arrOf(state.notes, userId).unshift(record);
      await flush('notes', userId);
      return { ...record };
    },

    async deleteNote(userId, noteId) {
      const list = arrOf(state.notes, userId);
      const idx = list.findIndex((n) => String(n.id) === String(noteId));
      if (idx === -1) return false;
      list.splice(idx, 1);
      await flush();
      return true;
    },

    // ── Preferences & Modular Dashboard Layout ───────────────────
    async getPreferences(userId) {
      if (backing) {
        const p = await backing.getPreferences(userId);
        const d = structuredClone(DEFAULT_USER_PREFERENCES);
        return { ...d, ...p, profile: { ...d.profile, ...p.profile }, study: { ...d.study, ...p.study } };
      }
      return state.preferences[userId]
        ? structuredClone(state.preferences[userId])
        : structuredClone(DEFAULT_USER_PREFERENCES);
    },
    async savePreferences(userId, prefs) {
      if (backing) { await backing.savePreferences(userId, prefs); return true; }
      state.preferences[userId] = structuredClone(prefs);
      await flush();
      return true;
    },
    async getLayout(userId) {
      if (backing) return backing.getPreferenceField(userId, 'layout');
      return state.layouts[userId] !== undefined ? structuredClone(state.layouts[userId]) : null;
    },
    async saveLayout(userId, layout) {
      if (backing) { await backing.setPreferenceField(userId, 'layout', layout); return true; }
      state.layouts[userId] = structuredClone(layout);
      await flush();
      return true;
    },

    // ── Study Events & Weekly Plan Drafts ────────────────────────
    async listEvents(userId) {
      return arrOf(state.events, userId).map((e) => ({ ...e }));
    },
    async createEvent(userId, ev) {
      const record = {
        id: randomUUID(),
        title: ev.title,
        course: ev.course || '',
        course_id: ev.course_id || null,
        lesson_id: ev.lesson_id || null,
        deadline_id: ev.deadline_id || null,
        date: ev.date,
        time: ev.time || '09:00',
        minutes: Number(ev.minutes ?? 45),
        description: ev.description || '',
        kind: ev.kind || 'activity',
        status: ev.status || 'todo',
        plan_id: ev.plan_id ?? null,
      };
      arrOf(state.events, userId).push(record);
      await flush('events', userId);
      return { ...record };
    },
    async updateEventStatus(userId, eventId, status) {
      const ev = arrOf(state.events, userId).find((e) => String(e.id) === String(eventId));
      if (!ev) return null;
      ev.status = status;
      await flush('events', userId);
      return { ...ev };
    },
    async updateEvent(userId, eventId, patch = {}) {
      const ev = arrOf(state.events, userId).find((e) => String(e.id) === String(eventId));
      if (!ev) return null;
      if (patch.title !== undefined) ev.title = patch.title;
      if (patch.course !== undefined) ev.course = patch.course;
      if (patch.course_id !== undefined) ev.course_id = patch.course_id;
      if (patch.lesson_id !== undefined) ev.lesson_id = patch.lesson_id;
      if (patch.deadline_id !== undefined) ev.deadline_id = patch.deadline_id;
      if (patch.date !== undefined) ev.date = patch.date;
      if (patch.time !== undefined) ev.time = patch.time;
      if (patch.minutes !== undefined) ev.minutes = Number(patch.minutes);
      if (patch.description !== undefined) ev.description = patch.description;
      if (patch.kind !== undefined) ev.kind = patch.kind;
      if (patch.status !== undefined) ev.status = patch.status;
      if (patch.plan_id !== undefined) ev.plan_id = patch.plan_id;
      await flush('events', userId);
      return { ...ev };
    },
    async moveEvent(userId, eventId, patch) {
      return this.updateEvent(userId, eventId, patch);
    },
    async deleteEvent(userId, eventId) {
      const list = arrOf(state.events, userId);
      const idx = list.findIndex((e) => String(e.id) === String(eventId));
      if (idx === -1) return { deleted: false, reason: 'not_found' };
      list.splice(idx, 1);
      await flush('events', userId);
      return { deleted: true };
    },
    async savePlanDraft(userId, draft) {
      state.drafts[draft.id] = { userId, draft: structuredClone(draft) };
      await flush();
      return draft;
    },
    async getPlanDraft(userId, draftId) {
      const entry = state.drafts[draftId];
      if (!entry || entry.userId !== userId) return null;
      return structuredClone(entry.draft);
    },
    async deletePlanDraft(userId, draftId) {
      const entry = state.drafts[draftId];
      if (!entry || entry.userId !== userId) return false;
      delete state.drafts[draftId];
      await flush();
      return true;
    },

    // ── Streaks, Study Groups & Leaderboard ──────────────────────
    async getUserStreak(userId) {
      return state.userStreaks[userId]
        ? { ...state.userStreaks[userId] }
        : { current_streak: 0, longest_streak: 0, last_completed_date: null };
    },
    async upsertUserStreak(userId, streak) {
      state.userStreaks[userId] = {
        current_streak: Number(streak.current_streak || 0),
        longest_streak: Number(streak.longest_streak || 0),
        last_completed_date: streak.last_completed_date || null,
      };
      await flush();
      return { ...state.userStreaks[userId] };
    },
    async createStudyGroup(userId, { name, isPublic = true }) {
      const groupId = randomUUID();
      const inviteCode = groupId.slice(0, 8).toUpperCase();
      const group = {
        group_id: groupId,
        name: String(name || 'Study Group').trim(),
        is_public: Boolean(isPublic),
        owner_id: userId,
        invite_code: inviteCode,
        member_ids: [userId],
        created_at: new Date().toISOString(),
      };
      state.studyGroups[groupId] = group;
      state.groupStreaks[groupId] = {
        current_group_streak: 0,
        longest_group_streak: 0,
        last_all_completed_date: null,
      };
      await flush();
      return {
        group_id: group.group_id,
        name: group.name,
        is_public: group.is_public,
        owner_id: group.owner_id,
        invite_code: group.invite_code,
        member_count: 1,
      };
    },
    async joinStudyGroup(userId, groupIdOrCode) {
      const target =
        state.studyGroups[groupIdOrCode] ||
        Object.values(state.studyGroups).find(
          (g) => g.invite_code === String(groupIdOrCode).toUpperCase()
        );
      if (!target) return null;
      const alreadyMember = target.member_ids.includes(userId);
      if (!alreadyMember) target.member_ids.push(userId);
      await flush();
      return {
        group_id: target.group_id,
        name: target.name,
        is_public: target.is_public,
        member_count: target.member_ids.length,
        already_member: alreadyMember,
      };
    },
    /** Leave a group; the last member leaving deletes it (and its leaderboard row). → false if not a member. */
    async leaveStudyGroup(userId, groupId) {
      const g = state.studyGroups[groupId];
      if (!g || !g.member_ids.includes(userId)) return false;
      g.member_ids = g.member_ids.filter((id) => id !== userId);
      if (g.member_ids.length === 0) {
        delete state.studyGroups[groupId];
        delete state.groupStreaks[groupId];
      } else if (g.owner_id === userId) {
        g.owner_id = g.member_ids[0];
      }
      await flush();
      return true;
    },
    async isGroupMember(userId, groupId) {
      const g = state.studyGroups[groupId];
      return Boolean(g && g.member_ids.includes(userId));
    },
    async listUserStudyGroups(userId) {
      return Object.values(state.studyGroups)
        .filter((g) => g.member_ids.includes(userId))
        .map((g) => ({
          group_id: g.group_id,
          name: g.name,
          is_public: g.is_public,
          invite_code: g.invite_code,
          member_count: g.member_ids.length,
          ...(state.groupStreaks[g.group_id] || {
            current_group_streak: 0,
            longest_group_streak: 0,
            last_all_completed_date: null,
          }),
        }));
    },
    async getGroupMemberStreaks(groupId) {
      const g = state.studyGroups[groupId];
      if (!g) return [];
      return g.member_ids.map((uid) => ({
        user_id: uid,
        ...(state.userStreaks[uid] || { current_streak: 0, longest_streak: 0, last_completed_date: null }),
      }));
    },
    async upsertGroupStreak(groupId, streak) {
      state.groupStreaks[groupId] = {
        current_group_streak: Number(streak.current_group_streak || 0),
        longest_group_streak: Number(streak.longest_group_streak || 0),
        last_all_completed_date: streak.last_all_completed_date || null,
      };
      await flush();
      return { ...state.groupStreaks[groupId] };
    },
    async getGroupStreakLeaderboard(limit = 20) {
      return Object.values(state.studyGroups)
        .filter((g) => g.is_public)
        .map((g) => ({
          group_id: g.group_id,
          name: g.name,
          member_count: g.member_ids.length,
          ...(state.groupStreaks[g.group_id] || {
            current_group_streak: 0,
            longest_group_streak: 0,
            last_all_completed_date: null,
          }),
        }))
        .sort((a, b) => b.current_group_streak - a.current_group_streak || b.longest_group_streak - a.longest_group_streak)
        .slice(0, limit);
    },

    // ── Community Sharing & Calendar Sync ────────────────────────
    async listCommunityShares({ visibility = 'public', groupId = null, shareType = null, course = null, q = null } = {}) {
      return state.communityShares.filter((s) => {
        if (groupId) {
          if (s.group_id !== groupId) return false;
        } else if (visibility && s.visibility !== visibility) {
          return false;
        }
        if (shareType && s.share_type !== shareType) return false;
        if (course && s.course_tag.toLowerCase() !== course.toLowerCase()) return false;
        if (q) {
          const needle = q.toLowerCase();
          const hay = `${s.title} ${s.description} ${s.course_tag} ${(s.tags || []).join(' ')}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        return true;
      });
    },
    async createCommunityShare(userId, share) {
      const record = {
        id: randomUUID(),
        author_id: userId,
        author: share.author || 'Student',
        group_id: share.group_id || null,
        share_type: share.share_type || 'notes',
        visibility: share.group_id ? 'group' : (share.visibility || 'public'),
        title: share.title,
        course_tag: share.course_tag || '',
        category: share.category || 'Summary',
        tags: Array.isArray(share.tags) ? share.tags : [],
        description: share.description || '',
        payload: share.payload || {},
        created_at: new Date().toISOString(),
      };
      state.communityShares.unshift(record);
      await flush();
      return { ...record };
    },
    async deleteCommunityShare(userId, shareId) {
      const idx = state.communityShares.findIndex((s) => s.id === shareId && s.author_id === userId);
      if (idx === -1) return false;
      state.communityShares.splice(idx, 1);
      await flush();
      return true;
    },
    async getCalendarConnection(userId) {
      return state.calendarConns[userId] ? { ...state.calendarConns[userId] } : null;
    },
    async saveCalendarConnection(userId, conn) {
      state.calendarConns[userId] = { ...conn, user_id: userId, updated_at: new Date().toISOString() };
      await flush();
      return { ...state.calendarConns[userId] };
    },

    // ── Knowledge Graph Fallback & Review History ────────────────
    async upsertGraphNodesAndEdges(userId, nodesArr = [], edgesArr = []) {
      if (!state.graphNodes[userId]) state.graphNodes[userId] = {};
      if (!state.graphEdges[userId]) state.graphEdges[userId] = {};
      for (const n of nodesArr) {   // gộp: mastery và tóm tắt cùng sống
        const prev = state.graphNodes[userId][n.id];
        state.graphNodes[userId][n.id] = prev ? { ...prev, ...n, metadata: { ...prev.metadata, ...n.metadata }, mastery_score: n.mastery_score ?? prev.mastery_score } : { ...n };
      }
      for (const e of edgesArr) state.graphEdges[userId][e.id] = { ...e };
      await flush();
    },
    async getKnowledgeSubgraph(userId, courseTag = null) {
      const nMap = state.graphNodes[userId] || {};
      const eMap = state.graphEdges[userId] || {};
      const nodesOut = Object.values(nMap).filter(
        (n) => !courseTag || courseTag === 'GENERAL' || n.course_tag === courseTag
      );
      const ids = new Set(nodesOut.map((n) => n.id));
      const edgesOut = Object.values(eMap).filter((e) => ids.has(e.fromNode) && ids.has(e.toNode));
      return { nodes: nodesOut, edges: edgesOut };
    },
    async updateNodeMastery(userId, nodeId, deltaScore) {
      const node = state.graphNodes[userId]?.[nodeId];
      if (!node) return null;
      const prev = Number(node.mastery_score ?? 0.5);
      node.mastery_score = Number(Math.max(0, Math.min(1, prev + deltaScore)).toFixed(2));
      await flush();
      return { ...node };
    },
    async setNodeMastery(userId, nodeId, masteryScore, meta = {}) {
      if (!state.graphNodes[userId]) state.graphNodes[userId] = {};
      const existing = state.graphNodes[userId][nodeId] || { id: nodeId };
      const score = Number(Math.max(0, Math.min(1, Number(masteryScore ?? 0))).toFixed(2));
      state.graphNodes[userId][nodeId] = {
        ...existing,
        ...meta,
        id: nodeId,
        mastery_score: score,
      };
      await flush();
      return { ...state.graphNodes[userId][nodeId] };
    },
    async saveFlashcards(userId, courseTag = 'GENERAL', topic = 'General Study', inputCards = []) {
      const list = arrOf(state.flashcards, userId);
      const normCourse = String(courseTag || 'GENERAL').trim().toLowerCase();
      const normText = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const saved = [];
      for (const raw of Array.isArray(inputCards) ? inputCards : []) {
        const front = String(raw.front || raw.front_text || '').trim();
        const back = String(raw.back || raw.back_text || '').trim();
        if (!front || !back) continue;
        const frontKey = normText(front);
        const existingByIdIdx = raw.card_id || raw.id
          ? list.findIndex((c) => String(c.card_id || c.id) === String(raw.card_id || raw.id))
          : -1;
        const existingByFrontIdx = existingByIdIdx >= 0
          ? existingByIdIdx
          : list.findIndex(
              (c) =>
                String(c.course_tag || '').trim().toLowerCase() === normCourse &&
                normText(c.front || c.front_text) === frontKey
            );

        if (existingByFrontIdx >= 0) {
          // Deduplicate without resetting existing SM-2 spaced-repetition progress
          const prev = list[existingByFrontIdx];
          const merged = {
            ...prev,
            topic: prev.topic || topic,
            back: back || prev.back,
            back_text: back || prev.back_text,
            ...(raw.source_citation && !prev.source_citation ? { source_citation: String(raw.source_citation) } : {}),
            ...(raw.source_file && !prev.source_file ? { source_file: String(raw.source_file) } : {}),
            ...(raw.page != null && prev.page == null ? { page: Number(raw.page) || raw.page } : {}),
            ...(raw.source_id && !prev.source_id ? { source_id: String(raw.source_id) } : {}),
            ...(raw.concept_id && !prev.concept_id ? { concept_id: String(raw.concept_id) } : {}),
            ...(raw.lesson_id && !prev.lesson_id ? { lesson_id: String(raw.lesson_id) } : {}),
          };
          list[existingByFrontIdx] = merged;
          saved.push({ ...merged });
          continue;
        }

        const cardId = raw.card_id || raw.id || randomUUID();
        const record = {
          id: cardId,
          card_id: cardId,
          user_id: userId,
          course_tag: courseTag,
          topic,
          front,
          back,
          front_text: front,
          back_text: back,
          difficulty: raw.difficulty || 'medium',
          interval_days: Number(raw.interval_days ?? 1),
          ease_factor: Number(raw.ease_factor ?? 2.5),
          repetitions: Number(raw.repetitions ?? 0),
          next_review_at: raw.next_review_at || new Date().toISOString(),
          created_at: raw.created_at || new Date().toISOString(),
          ...(raw.source_citation ? { source_citation: String(raw.source_citation) } : {}),
          ...(raw.source_file ? { source_file: String(raw.source_file) } : {}),
          ...(raw.page != null ? { page: Number(raw.page) || raw.page } : {}),
          ...(raw.source_id ? { source_id: String(raw.source_id) } : {}),
          ...(raw.concept_id ? { concept_id: String(raw.concept_id) } : {}),
          ...(raw.lesson_id ? { lesson_id: String(raw.lesson_id) } : {}),
        };
        list.push(record);
        saved.push({ ...record });
      }
      await flush('flashcards', userId);
      return saved;
    },
    async listFlashcards(userId, courseTag = null) {
      const list = arrOf(state.flashcards, userId);
      const needle = courseTag ? String(courseTag).trim().toLowerCase() : null;
      return list
        .filter((c) => !needle || String(c.course_tag || '').trim().toLowerCase() === needle)
        .map((c) => ({ ...c }));
    },
    async getFlashcardById(userId, cardId) {
      const found = arrOf(state.flashcards, userId).find((c) => String(c.card_id || c.id) === String(cardId));
      return found ? { ...found } : null;
    },
    async updateFlashcard(userId, cardId, patch = {}) {
      const found = arrOf(state.flashcards, userId).find((c) => String(c.card_id || c.id) === String(cardId));
      if (!found) return null;
      if (patch.difficulty !== undefined) found.difficulty = patch.difficulty;
      if (patch.interval_days !== undefined) found.interval_days = Number(patch.interval_days);
      if (patch.ease_factor !== undefined) found.ease_factor = Number(patch.ease_factor);
      if (patch.repetitions !== undefined) found.repetitions = Number(patch.repetitions);
      if (patch.next_review_at !== undefined) found.next_review_at = patch.next_review_at;
      await flush();
      return { ...found };
    },
    async recordReviewAttempt(userId, attempt) {
      const record = { id: randomUUID(), ...attempt, created_at: new Date().toISOString() };
      arrOf(state.reviewHistory, userId).unshift(record);
      await flush();
      return record;
    },
    async listReviewHistory(userId, courseTag = null) {
      return arrOf(state.reviewHistory, userId)
        .filter((r) => !courseTag || r.course === courseTag)
        .map((r) => ({ ...r }));
    },

    // ── Level-3 In-Session Learning Checklist & Goal Confirmation ──
    async upsertSessionPlan(userId, sessionId, plan) {
      const existing = state.sessionPlans[sessionId];
      if (existing && existing.userId !== userId) {
        throw new Error('Session checklist belongs to another user');
      }
      const items = Array.isArray(plan.items)
        ? plan.items.map((it, idx) => ({
            id: String(it.id || `step_${idx + 1}`),
            title: String(it.title || `Step ${idx + 1}`).trim(),
            done: Boolean(it.done),
            pending_confirm: Boolean(it.pending_confirm && !it.done),
          }))
        : [];
      const goalReached = items.length > 0 && items.every((i) => i.done);
      const record = {
        userId,
        session_id: sessionId,
        course_tag: plan.course_tag || existing?.course_tag || 'GENERAL',
        lesson_id: plan.lesson_id ?? existing?.lesson_id ?? null,
        event_id: plan.event_id ?? existing?.event_id ?? null,
        goal_title: String(plan.goal_title || existing?.goal_title || 'Study Session').trim(),
        items,
        draft_summary: plan.draft_summary ?? existing?.draft_summary ?? null,
        goal_reached: goalReached,
        confirmed: Boolean(existing?.confirmed),
        summary_note_id: existing?.summary_note_id ?? null,
        updated_at: new Date().toISOString(),
      };
      state.sessionPlans[sessionId] = record;
      await flush('sessionPlans', sessionId);
      const { userId: _u, ...publicPlan } = record;
      return structuredClone(publicPlan);
    },

    async getSessionPlan(userId, sessionId) {
      const existing = state.sessionPlans[sessionId];
      if (!existing || existing.userId !== userId) return null;
      const { userId: _u, ...publicPlan } = existing;
      return structuredClone(publicPlan);
    },

    async updateSessionChecklistItem(userId, sessionId, { stepId, done = undefined, pendingConfirm = undefined, draftSummary = null }) {
      const existing = state.sessionPlans[sessionId];
      if (!existing || existing.userId !== userId) return null;
      const step = existing.items.find((i) => String(i.id) === String(stepId));
      if (!step) return null;
      if (pendingConfirm !== undefined) {
        // Agent proposing completion: never silently mark done; wait for student confirmation!
        if (!step.done) step.pending_confirm = Boolean(pendingConfirm);
      }
      if (done !== undefined) {
        step.done = Boolean(done);
        step.pending_confirm = false;
      }
      if (draftSummary && typeof draftSummary === 'object') {
        existing.draft_summary = structuredClone(draftSummary);
      }
      existing.goal_reached = existing.items.length > 0 && existing.items.every((i) => i.done);
      existing.updated_at = new Date().toISOString();
      await flush('sessionPlans', sessionId);
      const { userId: _u, ...publicPlan } = existing;
      return structuredClone(publicPlan);
    },

    async markSessionGoalConfirmed(userId, sessionId, { summaryNoteId = null } = {}) {
      const existing = state.sessionPlans[sessionId];
      if (!existing || existing.userId !== userId) return null;
      existing.confirmed = true;
      if (summaryNoteId) existing.summary_note_id = summaryNoteId;
      existing.updated_at = new Date().toISOString();
      await flush();
      const { userId: _u, ...publicPlan } = existing;
      return structuredClone(publicPlan);
    },

    // ── Chat Session Metadata & Feedback (Frontend Contract Parity) ──
    async upsertChatMeta(userId, { id, title, folder = null, updated = null }) {
      const list = arrOf(state.chatMetas, userId);
      const today = updated || new Date().toISOString().slice(0, 10);
      const existing = list.find((c) => String(c.id) === String(id));
      if (existing) {
        existing.updated = today;
        if (folder !== undefined && existing.folder === null) existing.folder = folder;
        await flush();
        return { ...existing };
      }
      const rec = {
        id: String(id),
        title: String(title || 'New chat').trim().slice(0, 80),
        folder: folder || null,
        updated: today,
        created_at: new Date().toISOString(),
      };
      list.unshift(rec);
      await flush();
      return { ...rec };
    },
    async listChatMetas(userId) {
      return arrOf(state.chatMetas, userId).map((c) => ({ ...c }));
    },
    async getChatMeta(userId, sessionId) {
      const found = arrOf(state.chatMetas, userId).find((c) => String(c.id) === String(sessionId));
      return found ? { ...found } : null;
    },
    async moveChatMeta(userId, sessionId, folder) {
      const found = arrOf(state.chatMetas, userId).find((c) => String(c.id) === String(sessionId));
      if (!found) return null;
      found.folder = folder || null;
      found.updated = new Date().toISOString().slice(0, 10);
      await flush('chatMetas', userId);
      return { ...found };
    },
    async setChatSocraticState(userId, sessionId, socratic) {
      if (!userId || !sessionId || !socratic) return null;
      const list = arrOf(state.chatMetas, userId);
      let found = list.find((c) => String(c.id) === String(sessionId));
      if (!found) {
        found = {
          id: String(sessionId),
          title: 'Study chat',
          folder: null,
          updated: new Date().toISOString().slice(0, 10),
          created_at: new Date().toISOString(),
        };
        list.unshift(found);
      }
      found.socratic = {
        hintLevel: Math.max(0, Math.min(3, Number(socratic.hintLevel ?? 0))),
        turnCount: Math.max(0, Number(socratic.turnCount ?? 0)),
      };
      await flush('chatMetas', userId);
      return { ...found.socratic };
    },
    async recordConceptHighlightFeedback(userId, { term, rating = 'not_a_concept' } = {}) {
      const cleanTerm = String(term || '').normalize('NFC').trim();
      const normKey = cleanTerm.toLowerCase().replace(/\s+/g, ' ');
      if (!normKey || normKey.length < 2) return null;
      const isBad = rating !== 'helpful';

      // 1. Per-user suppression list (hide immediately if rated 'not_a_concept'; unhide if rated 'helpful')
      const userList = arrOf(state.dismissedConcepts, userId);
      const idx = userList.indexOf(normKey);
      if (isBad && idx === -1) {
        userList.push(normKey);
        if (userList.length > 300) userList.shift();
        await flush('dismissedConcepts', userId);
      } else if (!isBad && idx >= 0) {
        userList.splice(idx, 1);
        await flush('dismissedConcepts', userId);
      }

      // 2. Compact global tally (1 vote per user per term; auto-suppresses globally at >= 3 net bad votes)
      if (!state.conceptRatings.global || typeof state.conceptRatings.global !== 'object') {
        state.conceptRatings.global = {};
      }
      const tally = (state.conceptRatings.global[normKey] ||= { helpful: 0, not_a_concept: 0, voters: {} });
      const prevVote = tally.voters?.[userId];
      if (prevVote !== rating) {
        if (prevVote === 'helpful') tally.helpful = Math.max(0, tally.helpful - 1);
        if (prevVote === 'not_a_concept') tally.not_a_concept = Math.max(0, tally.not_a_concept - 1);
        if (isBad) tally.not_a_concept += 1;
        else tally.helpful += 1;
        tally.voters = { ...(tally.voters || {}), [userId]: rating };
        await flush('conceptRatings', 'global');
      }

      const globallySuppressed = tally.not_a_concept >= 3 && tally.not_a_concept > tally.helpful;
      return {
        term: cleanTerm,
        normalized: normKey,
        rating: isBad ? 'not_a_concept' : 'helpful',
        hidden_for_user: isBad,
        globally_suppressed: globallySuppressed,
        counts: { helpful: tally.helpful, not_a_concept: tally.not_a_concept },
      };
    },
    async getSuppressedConceptTerms(userId) {
      const out = new Set();
      if (userId && Array.isArray(state.dismissedConcepts[userId])) {
        for (const t of state.dismissedConcepts[userId]) out.add(String(t).toLowerCase());
      }
      const globalMap = state.conceptRatings?.global;
      if (globalMap && typeof globalMap === 'object') {
        for (const [term, stats] of Object.entries(globalMap)) {
          if (stats && Number(stats.not_a_concept || 0) >= 3 && Number(stats.not_a_concept || 0) > Number(stats.helpful || 0)) {
            out.add(term.toLowerCase());
          }
        }
      }
      return out;
    },
    async recordFeedback(userId, entry) {
      const bucketKey = userId || 'guest';
      const rec = {
        id: randomUUID(),
        chat_id: entry.chat_id ?? null,
        message_index: Number(entry.message_index ?? 0),
        useful: Boolean(entry.useful),
        route: String(entry.route || 'chat').slice(0, 40),
        model: String(entry.model || 'auto').slice(0, 80),
        created_at: new Date().toISOString(),
      };
      arrOf(state.feedback, bucketKey).unshift(rec);
      await flush();
      return { ...rec };
    },
    async listFeedback(userId) {
      return arrOf(state.feedback, userId).map((f) => ({ ...f }));
    },
    // ── Recommended material (external_hub/material_finder.js): kết quả đã kiểm chứng, lưu theo notebook ──
    async getMaterials(userId, course) {
      const rec = state.materials[userId]?.[String(course).toLowerCase()];
      return rec ? structuredClone(rec) : null;
    },
    async saveMaterials(userId, course, record) {
      (state.materials[userId] ||= {})[String(course).toLowerCase()] = record;
      await flush();
      return structuredClone(record);
    },

    async recordRecommendationFeedback(userId, recId, useful) {
      const rec = {
        id: String(recId),
        useful: Boolean(useful),
        created_at: new Date().toISOString(),
      };
      arrOf(state.recFeedback, userId).unshift(rec);
      await flush('recFeedback', userId);
      return { ...rec };
    },

    // ── Adaptive Mastery State (BKT + Forgetting Curve + Misconceptions) ──
    async getCourseMasteryMap(userId, courseKey) {
      const key = String(courseKey || 'general').trim().toLowerCase();
      const map = state.masteryState[userId]?.[key];
      return map ? structuredClone(map) : {};
    },
    async saveConceptMastery(userId, courseKey, conceptId, record) {
      const key = String(courseKey || 'general').trim().toLowerCase();
      const userMap = (state.masteryState[userId] ||= {});
      const courseMap = (userMap[key] ||= {});
      courseMap[String(conceptId)] = structuredClone(record);
      await flush('masteryState', userId);
      return structuredClone(record);
    },
    async saveCourseMasteryMap(userId, courseKey, courseMap) {
      const key = String(courseKey || 'general').trim().toLowerCase();
      (state.masteryState[userId] ||= {})[key] = structuredClone(courseMap || {});
      await flush('masteryState', userId);
      return structuredClone(state.masteryState[userId][key]);
    },

    // ── Hybrid Cached Question Bank ──────────────────────────────
    async getQuestionBank(userId, courseKey) {
      const key = String(courseKey || 'general').trim().toLowerCase();
      const bank = state.questionBank[userId]?.[key];
      return bank ? structuredClone(bank) : null;
    },
    async saveQuestionBank(userId, courseKey, bankRecord) {
      const key = String(courseKey || 'general').trim().toLowerCase();
      (state.questionBank[userId] ||= {})[key] = structuredClone(bankRecord);
      await flush('questionBank', userId);
      return structuredClone(bankRecord);
    },
    async invalidateQuestionBank(userId, courseKey) {
      const key = String(courseKey || 'general').trim().toLowerCase();
      if (state.questionBank[userId]?.[key]) {
        delete state.questionBank[userId][key];
        await flush('questionBank', userId);
      }
      return true;
    },

    // ── Stateful CAT Adaptive Quiz Sessions ──────────────────────
    async saveAdaptiveQuiz(userId, session) {
      const id = String(session.id);
      state.adaptiveQuizzes[id] = { ...structuredClone(session), userId };
      await flush('adaptiveQuizzes', id);
      return structuredClone(state.adaptiveQuizzes[id]);
    },
    async getAdaptiveQuiz(userId, quizId) {
      const rec = state.adaptiveQuizzes[String(quizId)];
      if (!rec || rec.userId !== userId) return null;
      return structuredClone(rec);
    },
    async listAdaptiveQuizzes(userId, courseKey = null) {
      const target = courseKey ? String(courseKey).trim().toLowerCase() : null;
      return Object.values(state.adaptiveQuizzes)
        .filter((q) => q && q.userId === userId && (!target || String(q.course || '').trim().toLowerCase() === target))
        .sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')))
        .map((q) => structuredClone(q));
    },

    // ── Adaptive DAG Diagnostic Sessions ─────────────────────────
    async saveDiagnosticSession(userId, session) {
      const id = String(session.id);
      state.diagnostics[id] = { ...structuredClone(session), userId };
      await flush('diagnostics', id);
      return structuredClone(state.diagnostics[id]);
    },
    async getDiagnosticSession(userId, diagId) {
      const rec = state.diagnostics[String(diagId)];
      if (!rec || rec.userId !== userId) return null;
      return structuredClone(rec);
    },
  };
}
