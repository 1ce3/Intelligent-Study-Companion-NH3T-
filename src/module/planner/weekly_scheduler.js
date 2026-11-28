/**
 * Deterministic Weekly Study Planner Algorithm (R2)
 * Path: src/module/planner/weekly_scheduler.js
 *
 * Strictly honors EVERY Profile › Personalize preference from `Frontend/AI_study_assistant/js/profile.js`
 * and `Frontend/shared/api.js` (`GET/PUT /api/me/preferences`), combined with per-notebook Roadmaps:
 *
 * 1. Exact Time Windows (`availability[0..6]` Mon..Sun):
 *    - `morning`   : 08:00 – 11:00 (180 min)
 *    - `afternoon` : 14:00 – 17:00 (180 min)
 *    - `evening`   : 19:00 – 22:00 (180 min)
 *    Sessions are ONLY placed inside enabled free windows; today skips slots `<= now`.
 * 2. Exact Limits & Breaks:
 *    - `session_minutes` (25 | 45 | 60 | 90) — lessons longer than this split cleanly into parts.
 *    - `max_minutes_per_day` (60 – 360) — strict daily cap (deadlines do not consume daily study minutes).
 *    - Transition break between sessions in the same block: 5 min if `minutes <= 25`, else 10 min.
 * 3. Learner Model (`confidence[course]` = 1..5):
 *    - Courses rated 1–2 ("Lost" / "Shaky") are ranked earlier AND their deadlines get 2 prep sessions instead of 1.
 * 4. Selected Notebook Roadmaps + Sources + Deadlines:
 *    - Pulls upcoming deadlines (strictly before due date) + next uncompleted `roadmap_lessons`
 *      from the student's chosen notebooks (`notebook_ids`/`course_ids`, respecting prerequisite order)
 *      + selected sources when a notebook has no roadmap yet.
 * 5. Spaced Review (`spaced_review === true`):
 *    - Adds short "Recall" sessions (+1 day and +3 days later, duration `max(20, round(session_minutes/2 / 5)*5)`).
 * 6. Weekly Review Quiz:
 *    - Places one 30-min "Weekly review quiz" in the last available free slot of the 7-day window.
 * 7. Transparency & Safety:
 *    - Never mutates `/api/events` on draft; unplaceable items are reported in `unplaced[]` with exact reasons.
 *    - `validateDraftItem()` re-validates 7-day bounds and time clashes on `approve`.
 */

import { randomUUID } from 'node:crypto';
import { DEFAULT_USER_PREFERENCES } from '../storage/feature_store.js';

export const PLAN_DAYS = 7;

// Exact match with `Frontend/AI_study_assistant/js/profile.js` BLOCKS & `api.js` PREF_BLOCKS
export const BLOCK_START_MINUTES = Object.freeze({
  morning: 8 * 60,     // 08:00 – 11:00
  afternoon: 14 * 60,  // 14:00 – 17:00
  evening: 19 * 60,    // 19:00 – 22:00
});

export const BLOCK_DURATION_MINUTES = 180; // 3 hours per block

export const BLOCK_END_MINUTES = Object.freeze({
  morning: BLOCK_START_MINUTES.morning + BLOCK_DURATION_MINUTES,     // 11:00
  afternoon: BLOCK_START_MINUTES.afternoon + BLOCK_DURATION_MINUTES, // 17:00
  evening: BLOCK_START_MINUTES.evening + BLOCK_DURATION_MINUTES,     // 22:00
});

export const ALLOWED_SESSION_MINUTES = Object.freeze([25, 45, 60, 90]);
export const ALLOWED_BLOCKS = Object.freeze(['morning', 'afternoon', 'evening']);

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
 * Validates `PUT /api/me/preferences` payload strictly on the server (R7).
 */
export function validatePreferencesPayload(prefs) {
  if (!prefs || typeof prefs !== 'object') return { valid: false, error: 'Preferences must be an object' };
  const s = prefs.study;
  if (s) {
    if (s.availability !== undefined) {
      if (!Array.isArray(s.availability) || s.availability.length !== 7) {
        return { valid: false, error: 'availability must have 7 day entries (Mon–Sun)' };
      }
      for (const day of s.availability) {
        if (!Array.isArray(day) || day.some((b) => !ALLOWED_BLOCKS.includes(b))) {
          return { valid: false, error: 'availability blocks must be morning, afternoon, or evening' };
        }
      }
    }
    if (s.max_minutes_per_day !== undefined) {
      const m = Number(s.max_minutes_per_day);
      if (!Number.isFinite(m) || m < 60 || m > 360) {
        return { valid: false, error: 'max_minutes_per_day must be between 60 and 360' };
      }
    }
    if (s.session_minutes !== undefined) {
      const sm = Number(s.session_minutes);
      if (!ALLOWED_SESSION_MINUTES.includes(sm)) {
        return { valid: false, error: 'session_minutes must be 25, 45, 60, or 90' };
      }
    }
    if (s.reminder_days !== undefined) {
      const rd = Number(s.reminder_days);
      if (!Number.isInteger(rd) || rd < 1 || rd > 7) {
        return { valid: false, error: 'reminder_days must be between 1 and 7' };
      }
    }
    if (s.default_mode !== undefined && !['answer', 'tutor'].includes(s.default_mode)) {
      return { valid: false, error: 'default_mode must be answer or tutor' };
    }
  }
  if (prefs.confidence && typeof prefs.confidence === 'object') {
    for (const [k, v] of Object.entries(prefs.confidence)) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 5) {
        return { valid: false, error: `confidence for "${k}" must be an integer 1–5` };
      }
    }
  }
  if (typeof prefs.instructions === 'string' && prefs.instructions.length > 2000) {
    return { valid: false, error: 'Instructions must be 2000 characters or fewer' };
  }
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
 * Computes weekly usable capacity (matching `profile.js` line 116) and per-day open windows.
 */
function createCalendarAllocator({ days, todayStr, nowMinutes, availability, maxPerDay, existingEvents }) {
  const freeWindowsByDay = new Map();
  const usedMinutesByDay = new Map();
  const coursesCountByDay = new Map();

  for (const dateStr of days) {
    const dayBlocks = availability[weekdayIndex(dateStr)] || [];
    const baseWindows = ALLOWED_BLOCKS
      .filter((b) => dayBlocks.includes(b))
      .map((b) => ({
        start: dateStr === todayStr ? Math.max(BLOCK_START_MINUTES[b], nowMinutes) : BLOCK_START_MINUTES[b],
        end: BLOCK_END_MINUTES[b],
      }))
      .filter((w) => w.start < w.end);

    // Deadlines are due-date milestones, NOT study-time blocks (matches Frontend `api.js` line 908)
    const dayBusy = [];
    let existingMinutes = 0;
    for (const ev of existingEvents) {
      if (ev.date !== dateStr || ev.status === 'done' || ev.kind === 'deadline') continue;
      const start = timeToMinutes(ev.time || '08:00');
      const len = Number(ev.minutes || 60);
      const gap = len <= 25 ? 5 : 10;
      dayBusy.push({ start, end: start + len + gap });
      existingMinutes += len;
    }

    freeWindowsByDay.set(dateStr, subtractIntervals(baseWindows, dayBusy));
    usedMinutesByDay.set(dateStr, existingMinutes);
    coursesCountByDay.set(dateStr, new Map());
  }

  return {
    getUsedMinutes: (dateStr) => usedMinutesByDay.get(dateStr) || 0,
    getCourseCountOnDay: (dateStr, course) => coursesCountByDay.get(dateStr)?.get(course) || 0,
    canFit(dateStr, durationMinutes) {
      if ((usedMinutesByDay.get(dateStr) || 0) + durationMinutes > maxPerDay) return false;
      const wins = freeWindowsByDay.get(dateStr) || [];
      return wins.some((w) => w.end - w.start >= durationMinutes);
    },
    allocate(dateStr, durationMinutes, course) {
      const used = usedMinutesByDay.get(dateStr) || 0;
      if (used + durationMinutes > maxPerDay) return null;

      const wins = freeWindowsByDay.get(dateStr) || [];
      const winIdx = wins.findIndex((w) => w.end - w.start >= durationMinutes);
      if (winIdx === -1) return null;

      const chosen = wins[winIdx];
      const start = chosen.start;
      const breakMins = durationMinutes <= 25 ? 5 : 10;
      const nextStart = start + durationMinutes + breakMins;

      if (nextStart >= chosen.end) {
        wins.splice(winIdx, 1);
      } else {
        wins[winIdx] = { start: nextStart, end: chosen.end };
      }

      usedMinutesByDay.set(dateStr, used + durationMinutes);
      const cMap = coursesCountByDay.get(dateStr);
      if (cMap && course) cMap.set(course, (cMap.get(course) || 0) + 1);
      return start;
    },
  };
}

/**
 * Parses lightweight explicit constraints from the optional weekly `note` field
 * (e.g. "away on Sunday", "busy Thursday").
 */
function applyNoteBlockedDays(availability, note = '') {
  const lower = String(note || '').toLowerCase();
  if (!lower) return availability;
  const dayAliases = [
    ['monday', 'mon'], ['tuesday', 'tue'], ['wednesday', 'wed'], ['thursday', 'thu'],
    ['friday', 'fri'], ['saturday', 'sat'], ['sunday', 'sun'],
  ];
  const next = availability.map((d) => [...d]);
  dayAliases.forEach((aliases, idx) => {
    const pattern = new RegExp(`(?:away|busy|off|no study|skip)\\s+(?:on\\s+)?(?:${aliases.join('|')})\\b`, 'i');
    if (pattern.test(lower)) next[idx] = [];
  });
  return next;
}

/**
 * Generates a deterministic 7-day study plan draft respecting EVERY Profile setting
 * (`availability`, `session_minutes`, `max_minutes_per_day`, `confidence`, `spaced_review`)
 * and selected Notebook Roadmaps.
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
  todayStr = formatLocalDate(),
  nowMinutes = null,
} = {}) {
  const studyPrefs = { ...DEFAULT_USER_PREFERENCES.study, ...(preferences?.study || {}) };
  const confidence = preferences?.confidence || {};
  const confOf = (c) => Math.max(1, Math.min(5, Number(confidence[c] ?? 3)));

  const sessionMinutes = ALLOWED_SESSION_MINUTES.includes(Number(studyPrefs.session_minutes))
    ? Number(studyPrefs.session_minutes)
    : 45;
  const maxPerDay = Math.max(60, Math.min(360, Number(studyPrefs.max_minutes_per_day || 120)));
  const rawAvailability = Array.isArray(studyPrefs.availability) && studyPrefs.availability.length === 7
    ? studyPrefs.availability
    : DEFAULT_USER_PREFERENCES.study.availability;
  const availability = applyNoteBlockedDays(rawAvailability, note);
  const spacedReviewOn = Boolean(studyPrefs.spaced_review);

  const days = Array.from({ length: PLAN_DAYS }, (_, i) => addDaysToDateStr(todayStr, i));
  const planEndExclusive = addDaysToDateStr(todayStr, PLAN_DAYS);
  const currentMinutes = nowMinutes ?? (new Date().getHours() * 60 + new Date().getMinutes() + 1);

  // Weekly usable minutes capacity (exact same formula shown to user in Profile › Personalize!)
  const weeklyUsableMinutes = days.reduce(
    (sum, d) => sum + Math.min((availability[weekdayIndex(d)]?.length || 0) * BLOCK_DURATION_MINUTES, maxPerDay),
    0
  );

  const allocator = createCalendarAllocator({
    days,
    todayStr,
    nowMinutes: currentMinutes,
    availability,
    maxPerDay,
    existingEvents: events,
  });

  // Determine which notebooks are included in this week's plan
  const selectedIdSet = new Set((selectedCourseIds || []).map(String));
  const includedCourses = courses.filter((c) => {
    if (selectedIdSet.size > 0) {
      return selectedIdSet.has(String(c.id)) || selectedIdSet.has(String(c.name));
    }
    if (courseFilter) return c.name === courseFilter || String(c.id) === String(courseFilter);
    return true;
  });
  const includedCourseNames = new Set(includedCourses.map((c) => c.name));
  const includedCourseIds = new Set(includedCourses.map((c) => String(c.id)));

  const items = [];
  const unplaced = [];
  let tmpCounter = 1;
  const pushItem = (it) => items.push({ tmp_id: `tmp_${tmpCounter++}`, minutes: sessionMinutes, ...it });

  if (Array.isArray(rescheduleEventIds) && rescheduleEventIds.length > 0) {
    // ── Mode 1: Reschedule missed sessions to earliest feasible free slot ──
    const idSet = new Set(rescheduleEventIds.map(String));
    for (const ev of events) {
      if (!idSet.has(String(ev.id))) continue;
      const dur = Number(ev.minutes || sessionMinutes);
      let placed = false;
      for (const dateStr of days) {
        const start = allocator.allocate(dateStr, dur, ev.course);
        if (start !== null) {
          pushItem({
            event_id: ev.id,
            from_date: ev.date,
            title: ev.title,
            course: ev.course,
            course_id: ev.course_id || null,
            lesson_id: ev.lesson_id || null,
            date: dateStr,
            time: minutesToTime(start),
            minutes: dur,
            reason: `Missed on ${ev.date} – moved to your next free slot`,
          });
          placed = true;
          break;
        }
      }
      if (!placed) {
        unplaced.push({
          title: ev.title,
          course: ev.course,
          reason: `No free ${dur}-min slot in the next ${PLAN_DAYS} days – add more free time or raise your daily limit in Profile`,
        });
      }
    }
  } else {
    // ── Mode 2: Synthesize weekly plan from Deadlines + Selected Notebook Roadmaps + Sources ──
    const tasks = [];

    // 2A. Deadlines (confidence <= 2 gets 2 prep sessions, matching Profile contract!)
    events
      .filter((e) => {
        if (e.kind !== 'deadline' || e.status === 'done' || e.date <= todayStr) return false;
        if (selectedIdSet.size > 0 && !includedCourseNames.has(e.course)) return false;
        if (courseFilter && e.course !== courseFilter) return false;
        return true;
      })
      .forEach((dl) => {
        const c = confOf(dl.course);
        const parts = c <= 2 ? 2 : 1;
        for (let i = 1; i <= parts; i += 1) {
          tasks.push({
            id: `dl_${dl.id}_p${i}`,
            title: `Work on: ${dl.title}${parts > 1 ? ` (part ${i}/${parts})` : ''}`,
            course: dl.course,
            due: dl.date,
            minutes: sessionMinutes,
            prereqTaskId: i > 1 ? `dl_${dl.id}_p${i - 1}` : null,
            reviewEligible: false,
            reason: `Due ${dl.date}${parts > 1 ? ` · ${dl.course} rated ${c}/5 (extra session)` : ''}`,
          });
        }
      });

    // 2B. Selected Notebook Roadmaps (pull next uncompleted lessons in week/day/DAG order)
    const matchedRoadmaps = roadmaps.filter((rm) => {
      if (selectedIdSet.size > 0) {
        return includedCourseIds.has(String(rm.course_id)) || includedCourseNames.has(rm.course_tag);
      }
      if (courseFilter) return rm.course_tag === courseFilter || String(rm.course_id) === String(courseFilter);
      return true;
    });

    const weakIdSet = new Set((Array.isArray(weakTopicIds) ? weakTopicIds : []).map((x) => String(x).toLowerCase()));

    for (const rm of matchedRoadmaps) {
      const c = confOf(rm.course_tag);
      const nextLessons = (rm.lessons || [])
        .filter((l) => l.status !== 'done')
        .sort((a, b) => {
          const pA = Number(a.priority_rank ?? 999);
          const pB = Number(b.priority_rank ?? 999);
          if (pA !== pB) return pA - pB;
          return Number(a.order_index ?? 0) - Number(b.order_index ?? 0);
        })
        .slice(0, 3);
      let prevTaskId = null;

      nextLessons.forEach((lesson, idx) => {
        const lid = String(lesson.lesson_id || lesson.id || '').toLowerCase();
        const titleLow = String(lesson.title || '').toLowerCase();
        const mastery =
          lesson.mastery_score !== undefined && lesson.mastery_score !== null
            ? Number(lesson.mastery_score)
            : null;
        const isWeak =
          weakIdSet.has(lid) ||
          weakIdSet.has(titleLow) ||
          lesson.status_tag === 'needs_focus' ||
          (mastery !== null && mastery > 0 && mastery < 0.6);

        const est = Number(lesson.estimated_minutes || sessionMinutes);
        // Split lessons larger than `session_minutes` into clean parts respecting the user's chosen session length
        const parts = Math.max(1, Math.min(3, Math.ceil(est / sessionMinutes)));
        for (let p = 1; p <= parts; p += 1) {
          const partMinutes = p === parts && est % sessionMinutes !== 0 && parts > 1
            ? Math.max(15, est % sessionMinutes)
            : sessionMinutes;
          const taskId = `rm_${rm.course_id}_${lesson.lesson_id || lesson.id}_p${p}`;
          tasks.push({
            id: taskId,
            title: parts > 1 ? `${lesson.title} (part ${p}/${parts})` : lesson.title,
            course: rm.course_tag,
            course_id: rm.course_id,
            lesson_id: lesson.lesson_id || lesson.id,
            due: planEndExclusive,
            minutes: partMinutes,
            isWeak,
            priorityRank: Number(lesson.priority_rank ?? idx + 1),
            prereqTaskId: isWeak ? null : prevTaskId,
            reviewEligible: p === parts,
            reason: isWeak
              ? `Adaptive boost: weak topic (priority #${lesson.priority_rank ?? idx + 1}) from "${rm.course_tag}"`
              : `Roadmap W${lesson.week_number}D${lesson.day_number} (${rm.course_tag} · confidence ${c}/5)`,
          });
          prevTaskId = taskId;
        }
      });
    }

    // 2C. Selected sources (for courses without a roadmap or explicitly ticked sources)
    const roadmappedCourses = new Set(matchedRoadmaps.map((r) => r.course_tag));
    const srcIdSet = new Set((sourceIds || []).map(String));
    sources
      .filter((s) => {
        if (roadmappedCourses.has(s.course) && srcIdSet.size === 0) return false;
        if (selectedIdSet.size > 0 && !includedCourseNames.has(s.course)) return false;
        if (courseFilter && s.course !== courseFilter) return false;
        if (srcIdSet.size > 0 && !srcIdSet.has(String(s.id))) return false;
        return true;
      })
      .forEach((s) => {
        const c = confOf(s.course);
        tasks.push({
          id: `src_${s.id}`,
          title: `Study ${String(s.name || 'material').replace(/\.\w+$/, '')}`,
          course: s.course,
          due: planEndExclusive,
          minutes: sessionMinutes,
          source: s.name,
          prereqTaskId: null,
          reviewEligible: true,
          reason: `From selected source · ${s.course} confidence ${c}/5`,
        });
      });

    // Rank tasks: Earliest Deadline First (EDF), adaptive weak topics first, then lowest confidence & priority_rank
    tasks.sort(
      (a, b) =>
        a.due.localeCompare(b.due) ||
        Number(Boolean(b.isWeak)) - Number(Boolean(a.isWeak)) ||
        confOf(a.course) - confOf(b.course) ||
        Number(a.priorityRank ?? 999) - Number(b.priorityRank ?? 999)
    );

    const scheduledDayIdxByTaskId = new Map();

    for (const task of tasks) {
      // Respect prerequisite chain: never schedule Part 2 / Lesson 2 before Part 1 / Lesson 1
      const minDayIdx = task.prereqTaskId && scheduledDayIdxByTaskId.has(task.prereqTaskId)
        ? scheduledDayIdxByTaskId.get(task.prereqTaskId)
        : 0;

      // Collect feasible days strictly before `task.due`
      const feasibleDays = [];
      for (let dayIdx = minDayIdx; dayIdx < PLAN_DAYS; dayIdx += 1) {
        const dateStr = days[dayIdx];
        if (dateStr >= task.due) break;
        if (allocator.canFit(dateStr, task.minutes)) {
          // Load-balanced + interleaved scoring:
          // Prefer days with fewer minutes scheduled and avoid stacking same-course sessions on one day
          const sameCoursePenalty = allocator.getCourseCountOnDay(dateStr, task.course) * 90;
          const loadPenalty = allocator.getUsedMinutes(dateStr);
          const spacingBonus = task.prereqTaskId && dayIdx === minDayIdx ? 45 : 0;
          const urgencyTie = task.due < planEndExclusive ? dayIdx * 15 : dayIdx * 5;
          feasibleDays.push({
            dayIdx,
            dateStr,
            cost: sameCoursePenalty + loadPenalty + spacingBonus + urgencyTie,
          });
        }
      }

      if (feasibleDays.length === 0) {
        unplaced.push({
          title: task.title,
          course: task.course,
          reason: `No free ${task.minutes}-min slot before ${task.due} – add free time or raise daily limit (${maxPerDay} min/day) in Profile`,
        });
        continue;
      }

      feasibleDays.sort((a, b) => a.cost - b.cost || a.dayIdx - b.dayIdx);
      const best = feasibleDays[0];
      const startMin = allocator.allocate(best.dateStr, task.minutes, task.course);
      scheduledDayIdxByTaskId.set(task.id, best.dayIdx);

      pushItem({
        title: task.title,
        course: task.course,
        course_id: task.course_id || null,
        lesson_id: task.lesson_id || null,
        date: best.dateStr,
        time: minutesToTime(startMin),
        minutes: task.minutes,
        reason: task.reason,
        ...(task.source ? { source: task.source } : {}),
      });

      // Spaced review (+1 and +3 days later) when enabled in Profile › Personalize!
      if (task.reviewEligible && spacedReviewOn) {
        const recallMins = Math.max(20, Math.round(sessionMinutes / 2 / 5) * 5);
        for (const gap of [1, 3]) {
          const rIdx = best.dayIdx + gap;
          if (rIdx >= PLAN_DAYS) continue;
          const rDate = days[rIdx];
          const rStart = allocator.allocate(rDate, recallMins, task.course);
          if (rStart !== null) {
            pushItem({
              title: `Recall: ${task.title.replace(/^(Study|Work on:)\s+/i, '')}`,
              course: task.course,
              course_id: task.course_id || null,
              lesson_id: task.lesson_id || null,
              date: rDate,
              time: minutesToTime(rStart),
              minutes: recallMins,
              reason: `Spaced review ${gap} day${gap > 1 ? 's' : ''} after studying it`,
            });
          }
        }
      }
    }

    // Weekly review quiz (30 min) in the last free slot of the 7-day window (matches Frontend contract)
    if (items.length > 0) {
      const quizCourse = courseFilter || includedCourses[0]?.name || items[0].course || 'General';
      for (let dayIdx = PLAN_DAYS - 1; dayIdx >= 0; dayIdx -= 1) {
        const startMin = allocator.allocate(days[dayIdx], 30, quizCourse);
        if (startMin !== null) {
          pushItem({
            title: 'Weekly review quiz',
            course: quizCourse,
            date: days[dayIdx],
            time: minutesToTime(startMin),
            minutes: 30,
            reason: 'Practice testing: quiz yourself on this week’s topics',
          });
          break;
        }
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
