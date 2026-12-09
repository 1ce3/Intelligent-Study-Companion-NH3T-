/**
 * Deterministic Weekly Study Planner
 * Path: src/module/planner/weekly_scheduler.js
 *
 * Giờ rảnh = khoảng giờ theo từng thứ (planner/study_prefs.js; khối cũ morning/afternoon/evening được đổi sang khoảng giờ).
 * Phiên 45 hoặc 90 phút, giới hạn ngày 90–360 phút theo bước 45. Luật xếp lịch A–F ghi ở buildWeeklyDraft.
 * Không sửa /api/events khi tạo nháp; mục không xếp được nằm trong `unplaced[]` kèm lý do; validateDraftItem kiểm lại lúc approve.
 */

import { randomUUID } from 'node:crypto';
import { DEFAULT_USER_PREFERENCES } from '../storage/feature_store.js';
import { dayWindows, normalizeStudy, isValidAvailability, studyError, SESSION_CHOICES, DAILY_MIN, DAILY_MAX } from './study_prefs.js';
import { getAllLangPacks } from '../i18n/index.js';

export const PLAN_DAYS = 7;
export const ALLOWED_SESSION_MINUTES = SESSION_CHOICES;

export function formatLocalDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysToDateStr(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return formatLocalDate(d);
}

function diffDaysStr(a, b) {
  const da = new Date(`${a}T00:00:00`).getTime();
  const db = new Date(`${b}T00:00:00`).getTime();
  return Math.round((da - db) / 86_400_000);
}

export function timeToMinutes(hhmm = '08:00') {
  const [h, m] = String(hhmm).split(':').map(Number);
  return (Number.isFinite(h) ? h : 8) * 60 + (Number.isFinite(m) ? m : 0);
}

export function minutesToTime(totalMinutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Monday = 0 ... Sunday = 6 */
export function weekdayIndex(dateStr) {
  return (new Date(`${dateStr}T00:00:00`).getDay() + 6) % 7;
}

export function intervalsOverlap(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

/**
 * Validates `PUT /api/me/preferences` payload strictly on the server (R7). Dữ liệu cũ được chuẩn hóa trước khi kiểm.
 */
export function validatePreferencesPayload(prefs) {
  if (!prefs || typeof prefs !== 'object') return { valid: false, error: 'Preferences must be an object' };
  const s = prefs.study;
  if (s) {
    const err = studyError(normalizeStudy(s));
    if (err) return { valid: false, error: err };
    if (s.reminder_days !== undefined) {
      const rd = Number(s.reminder_days);
      if (!Number.isInteger(rd) || rd < 1 || rd > 7) return { valid: false, error: 'reminder_days must be between 1 and 7' };
    }
    if (s.default_mode !== undefined && !['answer', 'tutor'].includes(s.default_mode)) return { valid: false, error: 'default_mode must be answer or tutor' };
  }
  if (prefs.confidence && typeof prefs.confidence === 'object') {
    for (const [k, v] of Object.entries(prefs.confidence)) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 5) return { valid: false, error: `confidence for "${k}" must be an integer 1–5` };
    }
  }
  if (typeof prefs.instructions === 'string' && prefs.instructions.length > 2000) return { valid: false, error: 'Instructions must be 2000 characters or fewer' };
  return { valid: true };
}

/**
 * Deterministic server-side validator for every item on `POST /api/plan/drafts/:id/approve`.
 */
export function validateDraftItem(item, existingEvents = [], { todayStr = formatLocalDate() } = {}) {
  const errors = [];
  const warnings = [];
  const planEnd = addDaysToDateStr(todayStr, PLAN_DAYS - 1);

  const title = String(item?.title || '').trim();
  if (!title) errors.push('Title is required');

  const date = String(item?.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    errors.push('Invalid date format (expected YYYY-MM-DD)');
  } else if (date < todayStr) {
    errors.push('This date is in the past');
  } else if (date > planEnd) {
    errors.push('Only the next 7 days can be planned');
  }

  const time = String(item?.time || '');
  if (!/^\d{2}:\d{2}$/.test(time)) {
    errors.push('Invalid time format (expected HH:MM)');
  }

  const minutes = Number(item?.minutes ?? 45);
  if (!Number.isFinite(minutes) || minutes < 5 || minutes > 480) {
    errors.push('Minutes must be between 5 and 480');
  }

  if (errors.length === 0) {
    const start = timeToMinutes(time);
    const end = start + minutes;
    const clash = existingEvents.find((ev) => {
      if (ev.status === 'done' || ev.kind === 'deadline') return false;
      if (item.event_id && String(ev.id) === String(item.event_id)) return false;
      if (ev.date !== date) return false;
      const evStart = timeToMinutes(ev.time || '08:00');
      const evLen = Number(ev.minutes || 60);
      return intervalsOverlap(start, end, evStart, evStart + evLen);
    });
    if (clash) {
      warnings.push(`Overlaps with "${clash.title}" (${clash.time})`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Sweep-line interval merger: merges overlapping `[start, end)` intervals in O(B log B).
 */
export function mergeIntervals(intervals = []) {
  if (!intervals.length) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    const last = merged[merged.length - 1];
    if (cur.start <= last.end) {
      last.end = Math.max(last.end, cur.end);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/**
 * Interval subtraction: removes all merged `busy` intervals from a list of `free` windows.
 */
export function subtractIntervals(freeWindows = [], busyIntervals = []) {
  const mergedBusy = mergeIntervals(busyIntervals);
  const result = [];
  for (const win of freeWindows) {
    let cursor = win.start;
    for (const busy of mergedBusy) {
      if (busy.end <= cursor) continue;
      if (busy.start >= win.end) break;
      if (busy.start > cursor) {
        result.push({ start: cursor, end: Math.min(busy.start, win.end) });
      }
      cursor = Math.max(cursor, busy.end);
      if (cursor >= win.end) break;
    }
    if (cursor < win.end) {
      result.push({ start: cursor, end: win.end });
    }
  }
  return result;
}

/**
 * Khoảng trống trong ngày (giờ rảnh − sự kiện đã có − 10 phút nghỉ) + giới hạn phút học / ngày.
 * Phiên 90 chiếm 100 phút (45 + nghỉ 10 + 45). Chỉ buổi học (kind "study") tính vào giới hạn ngày.
 * Luật E: không xếp cùng notebook liền nhau nếu còn chỗ khác (allocate trả null khi chỉ còn chỗ liền kề, trừ khi cho phép).
 */
const BREAK_MIN = 10;
const footprint = (minutes) => minutes + (minutes >= 90 ? BREAK_MIN : 0);
function createCalendarAllocator({ days, todayStr, nowMinutes, availability, maxPerDay, existingEvents }) {
  const free = new Map(), used = new Map(), placed = new Map();
  for (const dateStr of days) {
    let wins = dayWindows(availability[weekdayIndex(dateStr)] || []);
    if (dateStr === todayStr) {
      const from = Math.ceil(nowMinutes / 15) * 15;
      wins = wins.map((w) => ({ start: Math.max(w.start, from), end: w.end })).filter((w) => w.start < w.end);
    }
    const busy = [], plc = [];
    let mins = 0;
    for (const ev of existingEvents) {
      if (ev.date !== dateStr || ev.status === 'done' || ev.kind === 'deadline' || !ev.time) continue;   // deadline = mốc, không chiếm giờ
      const start = timeToMinutes(ev.time), len = Number(ev.minutes || 60);
      busy.push({ start, end: start + len + BREAK_MIN });
      if (ev.kind === 'study') { mins += len; plc.push({ start, end: start + len, course: ev.course }); }
    }
    free.set(dateStr, subtractIntervals(wins, busy));
    used.set(dateStr, mins);
    placed.set(dateStr, plc);
  }
  const adjacentSame = (dateStr, start, end, course) => course && (placed.get(dateStr) || []).some(
    (p) => p.course === course && (Math.abs(p.end + BREAK_MIN - start) <= 1 || Math.abs(end + BREAK_MIN - p.start) <= 1));
  const findSlot = (dateStr, minutes, course, allowAdjacent) => {
    if ((used.get(dateStr) || 0) + minutes > maxPerDay) return null;
    const need = footprint(minutes);
    for (const [i, w] of (free.get(dateStr) || []).entries()) {
      if (w.end - w.start < need) continue;
      if (!allowAdjacent && adjacentSame(dateStr, w.start, w.start + need, course)) continue;
      return { i, start: w.start, need };
    }
    return null;
  };
  return {
    usedMinutes: (dateStr) => used.get(dateStr) || 0,
    freeMinutes: (dateStr) => (free.get(dateStr) || []).reduce((s, w) => s + w.end - w.start, 0),
    courseCount: (dateStr, course) => (placed.get(dateStr) || []).filter((p) => p.course === course).length,
    canFit: (dateStr, minutes, course, allowAdjacent = false) => !!findSlot(dateStr, minutes, course, allowAdjacent),
    allocate(dateStr, minutes, course, allowAdjacent = false) {
      const slot = findSlot(dateStr, minutes, course, allowAdjacent);
      if (!slot) return null;
      const wins = free.get(dateStr), w = wins[slot.i], next = slot.start + slot.need + BREAK_MIN;
      if (next >= w.end) wins.splice(slot.i, 1); else wins[slot.i] = { start: next, end: w.end };
      used.set(dateStr, (used.get(dateStr) || 0) + minutes);
      placed.get(dateStr).push({ start: slot.start, end: slot.start + slot.need, course });
      return slot.start;
    },
  };
}

/**
 * Parses lightweight explicit constraints from the optional weekly `note` field (EN + VI),
 * including comma/conjunction-chained busy days:
 * e.g. "away on Sunday", "busy Tue, Thu and Sat", "bận thứ 3, thứ 5, nghỉ Chủ nhật", "không học t7, cn".
 */
function applyNoteBlockedDays(availability, note = '') {
  const lower = String(note || '').normalize('NFC').toLowerCase();
  if (!lower) return availability;
  const next = availability.map((d) => [...d]);
  // Split into independent clauses on strong separators / positive-availability pivots
  const clauses = lower.split(/(?:[.;!\n]|\b(?:but|however|except|free|available|nhưng|trừ|còn|rảnh)\b)/iu);
  for (const pack of getAllLangPacks()) {
    const cfg = pack.plannerBusyDays;
    if (!cfg || !Array.isArray(cfg.days)) continue;
    const verbRe = new RegExp(`(?:^|[^\\p{L}\\p{N}])${cfg.verbs}(?=$|[^\\p{L}\\p{N}])`, 'iu');
    for (const clause of clauses) {
      const m = verbRe.exec(clause);
      if (!m) continue;
      // Everything following the busy verb inside this clause applies to any listed weekday(s)
      const tail = clause.slice(m.index + m[0].length);
      cfg.days.forEach((aliases, idx) => {
        const escaped = aliases.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
        const dayRe = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${escaped})(?=$|[^\\p{L}\\p{N}])`, 'iu');
        if (dayRe.test(tail)) next[idx] = [];
      });
    }
  }
  return next;
}

const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dayName = (dateStr) => WEEKDAY[weekdayIndex(dateStr)];
const baseTitle = (t) => String(t || '').replace(/^(Catch up|Prep|Review|Study|Work on):\s*/i, '').replace(/\s*\((part )?\d+ (of|\/) \d+\)$/i, '').trim();

/**
 * Bản nháp 7 ngày. Luật (đã thống nhất với người dùng):
 *  A. bài đã có trên lịch (chưa xong, từ hôm nay) không thêm lần nữa;
 *  B. buổi học đã qua mà chưa tick "done" (14 ngày gần đây) -> "Catch up: …" xếp trước, không tạo bản sao khác;
 *  C. test / deadline: buổi ôn cách 5, 3, 1 ngày trước hạn – tự tin 1–2: 3 buổi, 3: 2 buổi, 4–5: 1 buổi;
 *  D. lấy bài roadmap tới khi dùng ~80% giờ rảnh còn lại của tuần (không cố định 3 bài / notebook), 20% để dư;
 *  E. mỗi buổi một notebook, xen kẽ các notebook trong ngày;
 *  F. mỗi mục có lý do.
 *  + Ôn tập: tối đa một khối "Review" 45 phút / ngày, chỉ ngày có bài cần nhắc lại (+1, +3 ngày) hoặc có thẻ đến hạn.
 *  + Quiz cuối tuần 45 phút khi tuần có ≥ 2 bài.
 *  Phiên 45 hoặc 90 phút; giới hạn ngày là bội số 45.
 */
export function buildWeeklyDraft({
  courses = [],
  roadmaps = [],
  sources = [],
  events = [],
  preferences = DEFAULT_USER_PREFERENCES,
  selectedCourseIds = [],
  courseFilter = null,
  sourceIds = [],
  note = '',
  rescheduleEventIds = [],
  weakTopicIds = [],
  decayingTopics = [],
  dueFlashcards = 0,
  todayStr = formatLocalDate(),
  nowMinutes = null,
} = {}) {
  const studyPrefs = normalizeStudy({ ...DEFAULT_USER_PREFERENCES.study, ...(preferences?.study || {}) });
  const confidence = preferences?.confidence || {};
  const confOf = (c) => Math.max(1, Math.min(5, Number(confidence[c] ?? 3)));
  const unit = SESSION_CHOICES.includes(Number(studyPrefs.session_minutes)) ? Number(studyPrefs.session_minutes) : 45;
  const maxPerDay = Math.max(DAILY_MIN, Math.min(DAILY_MAX, Number(studyPrefs.max_minutes_per_day) || 135));
  const availability = applyNoteBlockedDays(isValidAvailability(studyPrefs.availability) ? studyPrefs.availability : normalizeStudy(DEFAULT_USER_PREFERENCES.study).availability, note);
  const spacedReviewOn = Boolean(studyPrefs.spaced_review);

  const days = Array.from({ length: PLAN_DAYS }, (_, i) => addDaysToDateStr(todayStr, i));
  const planEndExclusive = addDaysToDateStr(todayStr, PLAN_DAYS);
  const currentMinutes =
    nowMinutes ?? (todayStr === formatLocalDate() ? (new Date().getHours() * 60 + new Date().getMinutes() + 1) : 0);

  const selectedIdSet = new Set((selectedCourseIds || []).map(String));
  const hasExplicitFilter = selectedIdSet.size > 0 || Boolean(courseFilter);
  const includedCourses = courses.filter((c) => (selectedIdSet.size ? selectedIdSet.has(String(c.id)) || selectedIdSet.has(String(c.name))
    : courseFilter ? c.name === courseFilter || String(c.id) === String(courseFilter) : true));
  const included = (course) => {
    if (!course || String(course).toLowerCase() === 'general') return !hasExplicitFilter;
    return includedCourses.some((c) => c.name === course);
  };
  const includedCourseIds = new Set(includedCourses.map((c) => String(c.id)));

  // Pre-detect stale prep sessions whose deadline was edited (e.g., deadline moved earlier/later)
  // so their old slot is freed in the allocator and they get rescheduled cleanly instead of skipped.
  const stalePrepIds = new Set();
  const stalePrepByDeadline = new Map();
  if (!(Array.isArray(rescheduleEventIds) && rescheduleEventIds.length > 0)) {
    const upcomingStudy = events.filter((e) => e.date >= todayStr && e.status !== 'done' && e.kind === 'study');
    for (const dl of events) {
      if (!['deadline', 'test'].includes(dl.kind) || dl.status === 'done' || dl.date < todayStr || !included(dl.course)) continue;
      const c = confOf(dl.course);
      const n = dl.date === todayStr ? 1 : (c <= 2 ? 3 : c === 3 ? 2 : 1);
      const offsets = dl.date === todayStr ? [0] : [5, 3, 1].slice(3 - n);
      const expectedTargets = offsets.map((off) => {
        const t = addDaysToDateStr(dl.date, -off);
        return t < todayStr ? todayStr : t;
      });
      const prefix = `Prep: ${dl.title}`;
      const matched = upcomingStudy.filter((e) =>
        (e.deadline_id && String(e.deadline_id) === String(dl.id))
        || e.title === prefix
        || e.title.startsWith(`${prefix} (`)
      ).sort((a, b) => a.date.localeCompare(b.date));
      const stale = [];
      matched.forEach((ev, idx) => {
        const target = expectedTargets[idx] || expectedTargets[expectedTargets.length - 1];
        const pastOrOnDeadline = dl.date > todayStr && ev.date >= dl.date;
        const shiftedTooFar = target && target < planEndExclusive && Math.abs(diffDaysStr(ev.date, target)) >= 2;
        if (pastOrOnDeadline || shiftedTooFar) {
          stalePrepIds.add(String(ev.id));
          stale.push(ev);
        }
      });
      if (stale.length) stalePrepByDeadline.set(String(dl.id), stale);
    }
  }

  const allocatorEvents = stalePrepIds.size ? events.filter((e) => !stalePrepIds.has(String(e.id))) : events;
  const allocator = createCalendarAllocator({ days, todayStr, nowMinutes: currentMinutes, availability, maxPerDay, existingEvents: allocatorEvents });

  // sức chứa tuần = Σ min(giới hạn ngày, giờ rảnh của ngày) – công thức hiện ở Settings
  const weeklyUsableMinutes = days.reduce((s, d) => s + Math.min(maxPerDay, dayWindows(availability[weekdayIndex(d)] || []).reduce((t, w) => t + w.end - w.start, 0)), 0);
  const remainingMinutes = days.reduce((s, d) => s + Math.max(0, Math.min(maxPerDay - allocator.usedMinutes(d), allocator.freeMinutes(d))), 0);
  const lessonTarget = Math.floor((0.8 * remainingMinutes) / 45) * 45;   // luật D

  const items = [], unplaced = [];
  let tmpCounter = 1;
  const pushItem = (it) => items.push({ tmp_id: `tmp_${tmpCounter++}`, minutes: unit, ...it });

  if (Array.isArray(rescheduleEventIds) && rescheduleEventIds.length > 0) {
    // ── Mode 1: dời buổi đã lỡ sang chỗ trống sớm nhất ──
    const idSet = new Set(rescheduleEventIds.map(String));
    for (const ev of events) {
      if (!idSet.has(String(ev.id))) continue;
      const dur = Number(ev.minutes || unit);
      const dateStr = days.find((d) => allocator.canFit(d, dur, ev.course, true));
      const start = dateStr ? allocator.allocate(dateStr, dur, ev.course, true) : null;
      if (start === null) {
        unplaced.push({ title: ev.title, course: ev.course, reason: `No free ${dur}-min slot in the next ${PLAN_DAYS} days – add free time or raise your daily limit in Settings` });
        continue;
      }
      pushItem({ event_id: ev.id, from_date: ev.date, title: ev.title, course: ev.course, course_id: ev.course_id || null, lesson_id: ev.lesson_id || null,
        date: dateStr, time: minutesToTime(start), minutes: dur, reason: `Missed on ${dayName(ev.date)} ${ev.date.slice(5)} – moved to your next free slot` });
    }
  } else {
    // đã có trên lịch từ hôm nay (luật A) — trừ các buổi ôn cũ của deadline vừa bị đổi ngày
    const upcoming = events.filter((e) => e.date >= todayStr && e.status !== 'done' && e.kind === 'study' && !stalePrepIds.has(String(e.id)));
    const plannedLessons = new Set(upcoming.map((e) => e.lesson_id).filter(Boolean).map(String));
    const plannedTitles = new Set(upcoming.map((e) => baseTitle(e.title).toLowerCase()));
    const isPlanned = (title, lessonId) => (lessonId && plannedLessons.has(String(lessonId))) || plannedTitles.has(baseTitle(title).toLowerCase());

    const tasks = [];
    // B. buổi đã lỡ -> "Catch up" (mỗi buổi một lần; nếu đã được xếp lại thì bỏ qua)
    const since = addDaysToDateStr(todayStr, -14);
    for (const e of events) {
      if (e.kind !== 'study' || e.status === 'done' || e.date >= todayStr || e.date < since || !included(e.course)) continue;
      if (isPlanned(e.title, e.lesson_id)) continue;
      plannedTitles.add(baseTitle(e.title).toLowerCase()); if (e.lesson_id) plannedLessons.add(String(e.lesson_id));
      tasks.push({ kind: 'catchup', title: `Catch up: ${baseTitle(e.title)}`, course: e.course, course_id: e.course_id || null, lesson_id: e.lesson_id || null,
        due: planEndExclusive, prefer: 0, reason: `Catch-up – missed on ${dayName(e.date)} ${e.date.slice(5)}` });
    }
    // C. ôn cho test / deadline, cách 5–3–1 ngày, số buổi theo độ tự tin (tự động dời lại khi deadline đổi ngày)
    for (const dl of events) {
      if (!['deadline', 'test'].includes(dl.kind) || dl.status === 'done' || dl.date < todayStr || !included(dl.course)) continue;
      const c = confOf(dl.course);
      const isToday = dl.date === todayStr;
      const n = isToday ? 1 : (c <= 2 ? 3 : c === 3 ? 2 : 1);
      const offsets = isToday ? [0] : [5, 3, 1].slice(3 - n);
      const stalePool = [...(stalePrepByDeadline.get(String(dl.id)) || [])];
      const dueExclusive = isToday ? addDaysToDateStr(todayStr, 1) : dl.date;
      offsets.forEach((off, k) => {
        const target = addDaysToDateStr(dl.date, -off);
        if (target >= planEndExclusive) return;   // để tuần sau
        const title = `Prep: ${dl.title}${n > 1 ? ` (${k + 1} of ${n})` : ''}`;
        // Nếu đã có buổi ôn hợp lệ trên lịch cho đúng mốc này thì giữ nguyên
        if (upcoming.some((e) => e.title === title || (e.deadline_id && String(e.deadline_id) === String(dl.id) && Math.abs(diffDaysStr(e.date, target < todayStr ? todayStr : target)) < 2))) return;
        const movingEv = stalePool.shift() || null;
        tasks.push({
          kind: 'prep',
          event_id: movingEv ? movingEv.id : null,
          from_date: movingEv ? movingEv.date : null,
          deadline_id: dl.id,
          title,
          course: dl.course || 'General',
          course_id: dl.course_id || null,
          due: dueExclusive,
          prefer: Math.max(0, days.indexOf(target) >= 0 ? days.indexOf(target) : 0),
          reason: movingEv
            ? `Rescheduled for updated ${dl.kind === 'test' ? 'test' : 'deadline'} – ${dl.title} now on ${dayName(dl.date)} ${dl.date.slice(5)}`
            : `${dl.kind === 'test' ? 'Test' : 'Deadline'} prep – ${dl.title} on ${dayName(dl.date)} ${dl.date.slice(5)}${n > 1 ? ` (${k + 1} of ${n})` : ''}`,
        });
      });
    }
    // A + D. bài roadmap (bỏ bài đã xếp), xen kẽ notebook – tự tin thấp đi trước, chủ đề yếu / đang quên được đẩy lên
    const weak = new Set((weakTopicIds || []).map((x) => String(x).toLowerCase()));
    const decayingList = (Array.isArray(decayingTopics) ? decayingTopics : []).filter((d) => d && d.name && included(d.course));
    const decayingNames = new Set(decayingList.map((d) => String(d.name).toLowerCase()));
    // Queue targeted forgetting-prevention refreshers (top 2 highest-risk decaying concepts)
    for (const dec of decayingList.slice(0, 2)) {
      const refTitle = `Refresh: ${dec.name}`;
      if (isPlanned(refTitle)) continue;
      plannedTitles.add(baseTitle(refTitle).toLowerCase());
      tasks.push({
        kind: 'prep',
        title: refTitle,
        course: dec.course || 'General',
        course_id: dec.course_id || null,
        due: addDaysToDateStr(todayStr, 3),
        prefer: 0,
        reason: `Memory refresher – ${dec.name} retention dropped to ${Math.round((dec.retention ?? 0.55) * 100)}% (forgetting-curve alert)`,
      });
    }
    const queues = includedCourses.map((c) => {
      const rm = roadmaps.find((r) => String(r.course_id) === String(c.id) || r.course_tag === c.name);
      const all = rm?.lessons || [];
      const left = all.filter((l) => l.status !== 'done' && !isPlanned(l.title, l.lesson_id || l.id));
      const isWeak = (l) => weak.has(String(l.lesson_id || l.id).toLowerCase()) || weak.has(String(l.title).toLowerCase()) || l.status_tag === 'needs_focus'
        || (l.mastery_score != null && l.mastery_score > 0 && l.mastery_score < 0.6);
      const isDecaying = (l) => decayingNames.has(String(l.title).toLowerCase()) || l.status_tag === 'decaying';
      left.sort((a, b) =>
        (Number(isWeak(b)) - Number(isWeak(a))) ||
        (Number(isDecaying(b)) - Number(isDecaying(a))) ||
        (Number(a.priority_rank ?? 999) - Number(b.priority_rank ?? 999)) ||
        (Number(a.order_index ?? 0) - Number(b.order_index ?? 0))
      );
      const qs = left.map((l) => ({ kind: 'lesson', title: l.title, course: c.name, course_id: c.id, lesson_id: l.lesson_id || l.id, due: planEndExclusive, prefer: 0,
        reason: `Roadmap lesson ${all.indexOf(l) + 1} of ${all.length}${isWeak(l) ? ' – Adaptive boost: weak mastery' : isDecaying(l) ? ' – Adaptive boost: forgetting risk' : l.condensed ? ' – Condensed refresher' : ''}` }));
      if (!rm && !qs.length) {   // chưa có roadmap: học từ tệp đã chọn
        const srcIds = new Set((sourceIds || []).map(String));
        for (const s of sources.filter((x) => x.course === c.name && (!srcIds.size || srcIds.has(String(x.id))))) {
          const title = `Study ${String(s.name || 'material').replace(/\.\w+$/, '')}`;
          if (!isPlanned(title)) qs.push({ kind: 'lesson', title, course: c.name, course_id: c.id, due: planEndExclusive, prefer: 0, source: s.name, reason: 'From your files – this notebook has no roadmap yet' });
        }
      }
      return { course: c.name, conf: confOf(c.name), qs };
    }).filter((q) => q.qs.length).sort((a, b) => a.conf - b.conf);
    const lessons = [];
    for (let round = 0; queues.some((q) => q.qs.length); round += 1) for (const q of queues) if (q.qs.length) lessons.push(q.qs.shift());

    // xếp: catch-up -> prep (hạn gần trước) -> bài học (tới khi đủ ~80% giờ rảnh)
    tasks.sort((a, b) => (a.kind === b.kind ? a.due.localeCompare(b.due) || a.prefer - b.prefer : a.kind === 'catchup' ? -1 : 1));
    const placedLessonDay = new Map();   // course -> ngày (index) của bài gần nhất, giữ thứ tự bài
    let lessonMinutes = 0;
    const onlyOneCourse = new Set([...tasks, ...lessons].map((t) => t.course)).size <= 1;
    const place = (t) => {
      const minDay = t.kind === 'lesson' ? placedLessonDay.get(t.course) ?? 0 : 0;
      let best = null;
      for (let d = minDay; d < PLAN_DAYS; d += 1) {
        if (days[d] >= t.due) break;
        if (t.kind === 'lesson' && allocator.courseCount(days[d], t.course) >= 2) continue;   // không dồn > 2 buổi một notebook vào một ngày
        for (const allowAdjacent of onlyOneCourse ? [true] : [false, true]) {
          if (!allocator.canFit(days[d], unit, t.course, allowAdjacent)) continue;
          const cost = allocator.usedMinutes(days[d]) + allocator.courseCount(days[d], t.course) * 60 + (allowAdjacent ? 120 : 0)
            + (t.kind === 'prep' ? Math.abs(d - t.prefer) * 90 : d * (t.kind === 'catchup' ? 40 : 12));
          if (!best || cost < best.cost) best = { d, cost, allowAdjacent };
          break;
        }
      }
      if (!best && t.kind === 'lesson') return false;   // bài thêm cho đủ tuần là tùy chọn: hết chỗ thì dừng, không báo lỗi
      if (!best) { unplaced.push({ title: t.title, course: t.course, reason: `No free ${unit}-min slot before ${t.due === planEndExclusive ? 'the end of the week' : t.due} – add free time or raise your daily limit (${maxPerDay} min/day) in Settings` }); return false; }
      const start = allocator.allocate(days[best.d], unit, t.course, best.allowAdjacent);
      pushItem({
        ...(t.event_id ? { event_id: t.event_id, from_date: t.from_date } : {}),
        ...(t.deadline_id ? { deadline_id: t.deadline_id } : {}),
        title: t.title, course: t.course, course_id: t.course_id || null, lesson_id: t.lesson_id || null,
        date: days[best.d], time: minutesToTime(start), minutes: unit, reason: t.reason, kind: t.kind,
        ...(t.source ? { source: t.source } : {}),
      });
      if (t.kind === 'lesson') placedLessonDay.set(t.course, best.d);
      return true;
    };
    tasks.forEach(place);
    for (const t of lessons) {
      if (lessonMinutes + unit > lessonTarget) break;   // 20% giờ rảnh còn lại để dư
      if (!place(t)) break;   // bài sau phải sau bài trước: một bài không vừa thì các bài sau cũng không
      lessonMinutes += unit;
    }

    // Ôn tập: tối đa một khối Review 45 phút / ngày
    if (spacedReviewOn) {
      const recall = new Map();
      for (const it of items.filter((x) => x.kind === 'lesson' || x.kind === 'catchup')) {
        const d = days.indexOf(it.date);
        for (const gap of [1, 3]) if (d + gap < PLAN_DAYS) (recall.get(d + gap) || recall.set(d + gap, []).get(d + gap)).push(it);
      }
      if (dueFlashcards > 0 && !recall.has(0)) recall.set(0, []);
      for (const d of [...recall.keys()].sort((a, b) => a - b)) {
        const list = recall.get(d), names = [...new Set(list.map((x) => baseTitle(x.title)))];
        const courseOf = list[0]?.course || includedCourses[0]?.name || 'General';
        const start = allocator.allocate(days[d], 45, list.length && list.every((x) => x.course === courseOf) ? courseOf : null, true);
        if (start === null) continue;
        const cards = d === 0 && dueFlashcards > 0 ? `${dueFlashcards} flashcard${dueFlashcards === 1 ? '' : 's'} due` : '';
        pushItem({ title: `Review: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}${!names.length ? 'flashcards' : ''}`,
          course: courseOf, date: days[d], time: minutesToTime(start), minutes: 45, kind: 'review',
          reason: `Spaced review${names.length ? ` of ${names.join(', ')}` : ''}${names.length && cards ? '; ' : names.length ? '' : ': '}${cards}` });
      }
    }
    // Quiz cuối tuần (45 phút) khi tuần có ≥ 2 bài
    const weekLessons = items.filter((x) => x.kind === 'lesson');
    if (weekLessons.length >= 2) {
      const counts = {}; weekLessons.forEach((x) => (counts[x.course] = (counts[x.course] || 0) + 1));
      const quizCourse = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
      for (let d = PLAN_DAYS - 1; d >= 0; d -= 1) {
        const start = allocator.allocate(days[d], 45, quizCourse, true);
        if (start === null) continue;
        pushItem({ title: 'Weekly review quiz', course: quizCourse, date: days[d], time: minutesToTime(start), minutes: 45, kind: 'quiz',
          reason: `Mixed questions on this week's ${weekLessons.length} lessons` });
        break;
      }
    }
  }

  items.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const plannedMinutes = items.reduce((s, it) => s + Number(it.minutes || 0), 0);
  const summary = rescheduleEventIds?.length
    ? `Rescheduled ${items.length} missed session${items.length === 1 ? '' : 's'} into your next ${PLAN_DAYS} days.`
    : `${items.length} sessions (${(plannedMinutes / 60).toFixed(1)} h of ${(weeklyUsableMinutes / 60).toFixed(1)} h usable) across ${days[0]} to ${days[PLAN_DAYS - 1]}${note ? ` (note: ${note.slice(0, 80)})` : ''}.`;

  return {
    id: `draft_${randomUUID().slice(0, 8)}`,
    selected_course_ids: [...includedCourseIds],
    weekly_usable_minutes: weeklyUsableMinutes,
    planned_minutes: plannedMinutes,
    summary,
    items,
    unplaced,
    created_at: new Date().toISOString(),
  };
}
