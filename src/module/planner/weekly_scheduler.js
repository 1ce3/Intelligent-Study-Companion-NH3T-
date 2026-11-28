/**
 * Deterministic CS Algorithm #7: Interval Conflict & Bin-Packing Weekly Scheduler
 * Path: src/module/planner/weekly_scheduler.js
 *
 * Connects Notebook Roadmaps -> 7-Day Weekly Plan (Draft -> Review -> Approve):
 * - Student picks which notebooks (`notebook_ids` / `course_ids`) to include this week.
 * - Pulls the next uncompleted `roadmap_lessons` (in week/day/DAG order) from each selected notebook,
 *   plus upcoming deadlines and profile preferences (`availability`, `session_minutes`, `max_minutes_per_day`, `confidence`).
 * - Packs study sessions into non-overlapping free slots across `today .. today + 6`.
 * - NEVER mutates `/api/events` during draft; re-validates bounds & clashes on `approve`.
 */

import { randomUUID } from 'node:crypto';
import { DEFAULT_USER_PREFERENCES } from '../storage/feature_store.js';

export const BLOCK_START_MINUTES = Object.freeze({
  morning: 9 * 60,     // 09:00
  afternoon: 14 * 60,  // 14:00
  evening: 19 * 60,    // 19:00
});

export const BLOCK_END_MINUTES = Object.freeze({
  morning: 12 * 60,    // 12:00
  afternoon: 17 * 60,  // 17:00
  evening: 22 * 60,    // 22:00
});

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

export function timeToMinutes(hhmm = '09:00') {
  const [h, m] = String(hhmm).split(':').map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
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
 * Deterministic server-side validator for every item submitted on `POST /api/plan/drafts/:id/approve`.
 */
export function validateDraftItem(item, existingEvents = [], { todayStr = formatLocalDate() } = {}) {
  const errors = [];
  const warnings = [];
  const planEnd = addDaysToDateStr(todayStr, 6);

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
      if (ev.status === 'done') return false;
      if (item.event_id && String(ev.id) === String(item.event_id)) return false;
      if (ev.date !== date) return false;
      const evStart = timeToMinutes(ev.time || '09:00');
      const evLen = Number(ev.minutes || (ev.kind === 'deadline' ? 30 : 60));
      return intervalsOverlap(start, end, evStart, evStart + evLen);
    });
    if (clash) {
      warnings.push(`Overlaps with "${clash.title}" (${clash.time})`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

function findFreeSlotOnDay({ durationMinutes, dayBlocks, busyIntervals, minStartMinutes = 0 }) {
  const blocks = Array.isArray(dayBlocks) && dayBlocks.length > 0 ? dayBlocks : ['evening'];

  for (const blockName of blocks) {
    const blockStart = BLOCK_START_MINUTES[blockName] ?? 19 * 60;
    const blockEnd = BLOCK_END_MINUTES[blockName] ?? 22 * 60;
    let cursor = Math.max(blockStart, minStartMinutes);

    while (cursor + durationMinutes <= blockEnd) {
      const candidateEnd = cursor + durationMinutes;
      const conflict = busyIntervals.find((b) => intervalsOverlap(cursor, candidateEnd, b.start, b.end));
      if (!conflict) {
        return { start: cursor, end: candidateEnd };
      }
      cursor = conflict.end + 15;
    }
  }
  return null;
}

/**
 * Generates a deterministic 7-day study plan draft synthesized from:
 * - Selected notebooks (`selectedCourseIds` / `courseFilter`) and their uncompleted `roadmap_lessons`
 * - Upcoming deadlines
 * - Selected sources (fallback when a notebook has no roadmap yet)
 * - User preferences (`availability`, `session_minutes`, `max_minutes_per_day`, `confidence`)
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
  const sessionMinutes = Math.max(15, Math.min(180, Number(studyPrefs.session_minutes || 45)));
  const maxPerDay = Math.max(sessionMinutes, Math.min(480, Number(studyPrefs.max_minutes_per_day || 120)));
  const availability = Array.isArray(studyPrefs.availability) && studyPrefs.availability.length === 7
    ? studyPrefs.availability
    : DEFAULT_USER_PREFERENCES.study.availability;

  const days = Array.from({ length: 7 }, (_, i) => addDaysToDateStr(todayStr, i));
  const currentMinutes = nowMinutes ?? (new Date().getHours() * 60 + new Date().getMinutes() + 15);

  const busyByDay = new Map(days.map((d) => [d, []]));
  const plannedMinsByDay = new Map(days.map((d) => [d, 0]));

  for (const ev of events) {
    if (ev.status === 'done' || !busyByDay.has(ev.date)) continue;
    const start = timeToMinutes(ev.time || '09:00');
    const len = Number(ev.minutes || (ev.kind === 'deadline' ? 30 : 60));
    busyByDay.get(ev.date).push({ start, end: start + len });
    if (ev.kind === 'study') {
      plannedMinsByDay.set(ev.date, (plannedMinsByDay.get(ev.date) || 0) + len);
    }
  }

  // Filter which notebooks are included in this week's plan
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

  const tasks = [];

  if (Array.isArray(rescheduleEventIds) && rescheduleEventIds.length > 0) {
    // Mode 1: Reschedule missed study sessions (carries event_id + from_date)
    const idSet = new Set(rescheduleEventIds.map(String));
    for (const ev of events) {
      if (idSet.has(String(ev.id))) {
        tasks.push({
          title: ev.title,
          course: ev.course,
          course_id: ev.course_id || null,
          lesson_id: ev.lesson_id || null,
          minutes: Number(ev.minutes || sessionMinutes),
          priority: 100,
          deadlineDate: days[6],
          reason: `Rescheduled missed session from ${ev.date}`,
          event_id: ev.id,
          from_date: ev.date,
        });
      }
    }
  } else {
    // Mode 2A: Pull upcoming deadlines for included notebooks
    const upcomingDeadlines = events
      .filter((e) => {
        if (e.kind !== 'deadline' || e.status === 'done' || e.date < todayStr) return false;
        if (includedCourseNames.size > 0 && !includedCourseNames.has(e.course)) return false;
        if (courseFilter && e.course !== courseFilter) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    for (const dl of upcomingDeadlines) {
      const conf = Number(confidence[dl.course] ?? 3);
      tasks.push({
        title: `Prep: ${dl.title}`,
        course: dl.course,
        minutes: sessionMinutes,
        priority: 95 + (6 - conf) * 4,
        deadlineDate: dl.date <= days[6] ? dl.date : days[6],
        reason: `Upcoming deadline on ${dl.date} (confidence ${conf}/5)`,
      });
    }

    // Mode 2B: Pull the next uncompleted roadmap lessons from EACH selected notebook
    const matchedRoadmaps = roadmaps.filter((rm) => {
      if (selectedIdSet.size > 0) {
        return includedCourseIds.has(String(rm.course_id)) || includedCourseNames.has(rm.course_tag);
      }
      if (courseFilter) return rm.course_tag === courseFilter || String(rm.course_id) === String(courseFilter);
      return true;
    });

    const weakIdSet = new Set((Array.isArray(weakTopicIds) ? weakTopicIds : []).map((x) => String(x).toLowerCase()));

    for (const rm of matchedRoadmaps) {
      const conf = Number(confidence[rm.course_tag] ?? 3);
      const nextLessons = (rm.lessons || [])
        .filter((l) => l.status !== 'done')
        .sort((a, b) => {
          const pA = Number(a.priority_rank ?? 999);
          const pB = Number(b.priority_rank ?? 999);
          if (pA !== pB) return pA - pB;
          return Number(a.order_index ?? 0) - Number(b.order_index ?? 0);
        })
        .slice(0, 3); // Up to 3 highest-priority upcoming lessons per notebook for a 7-day week

      nextLessons.forEach((lesson, idx) => {
        const lid = String(lesson.lesson_id || lesson.id || '').toLowerCase();
        const titleLow = String(lesson.title || '').toLowerCase();
        const mastery = lesson.mastery_score !== undefined && lesson.mastery_score !== null ? Number(lesson.mastery_score) : null;
        const isWeak =
          weakIdSet.has(lid) ||
          weakIdSet.has(titleLow) ||
          lesson.status_tag === 'needs_focus' ||
          (mastery !== null && mastery > 0 && mastery < 0.6);

        const weakBoost = isWeak ? 18 : 0;
        tasks.push({
          title: lesson.title,
          course: rm.course_tag,
          course_id: rm.course_id,
          lesson_id: lesson.lesson_id || lesson.id,
          minutes: Number(lesson.estimated_minutes || sessionMinutes),
          priority: 80 + (6 - conf) * 5 + weakBoost - idx * 6,
          deadlineDate: days[6],
          reason: isWeak
            ? `Adaptive boost: weak topic (priority #${lesson.priority_rank ?? idx + 1}) from "${rm.course_tag}"`
            : `Roadmap W${lesson.week_number}D${lesson.day_number} from "${rm.course_tag}"`,
        });
      });
    }

    // Mode 2C: Fallback to selected sources if no roadmap lessons were queued
    if (tasks.length === 0) {
      const srcIdSet = new Set((sourceIds || []).map(String));
      const activeSources = sources.filter((s) => {
        if (includedCourseNames.size > 0 && !includedCourseNames.has(s.course)) return false;
        if (courseFilter && s.course !== courseFilter) return false;
        if (srcIdSet.size > 0 && !srcIdSet.has(String(s.id))) return false;
        return true;
      });
      for (const src of activeSources) {
        const conf = Number(confidence[src.course] ?? 3);
        const cleanName = String(src.name || 'Study material').replace(/\.[^.]+$/, '');
        tasks.push({
          title: `Study: ${cleanName}`,
          course: src.course,
          minutes: sessionMinutes,
          priority: 60 + (6 - conf) * 6,
          deadlineDate: days[6],
          reason: `Based on source "${src.name}"`,
          source: src.name,
        });
      }
    }
  }

  tasks.sort((a, b) => b.priority - a.priority || a.deadlineDate.localeCompare(b.deadlineDate));

  const items = [];
  const unplaced = [];
  let tmpCounter = 1;

  for (const task of tasks) {
    let placed = false;
    for (const dayStr of days) {
      if (dayStr > task.deadlineDate) break;
      const usedMins = plannedMinsByDay.get(dayStr) || 0;
      if (usedMins + task.minutes > maxPerDay) continue;

      const dayBlocks = availability[weekdayIndex(dayStr)] || [];
      if (dayBlocks.length === 0) continue;

      const slot = findFreeSlotOnDay({
        durationMinutes: task.minutes,
        dayBlocks,
        busyIntervals: busyByDay.get(dayStr),
        minStartMinutes: dayStr === todayStr ? currentMinutes : 0,
      });

      if (slot) {
        busyByDay.get(dayStr).push(slot);
        plannedMinsByDay.set(dayStr, usedMins + task.minutes);
        items.push({
          tmp_id: `tmp_${tmpCounter++}`,
          title: task.title,
          course: task.course,
          course_id: task.course_id || null,
          lesson_id: task.lesson_id || null,
          date: dayStr,
          time: minutesToTime(slot.start),
          minutes: task.minutes,
          reason: task.reason,
          ...(task.source ? { source: task.source } : {}),
          ...(task.event_id ? { event_id: task.event_id, from_date: task.from_date } : {}),
        });
        placed = true;
        break;
      }
    }

    if (!placed) {
      unplaced.push({
        title: task.title,
        course: task.course,
        reason: `No free ${task.minutes}-min slot available before ${task.deadlineDate} within daily limit (${maxPerDay} min/day)`,
      });
    }
  }

  items.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const summary = rescheduleEventIds?.length
    ? `Rescheduled ${items.length} missed session${items.length === 1 ? '' : 's'} into your next 7 days.`
    : `Planned ${items.length} session${items.length === 1 ? '' : 's'} from ${includedCourses.length || 'all'} selected notebook(s) across ${days[0]} to ${days[6]}${note ? ` (note: ${note.slice(0, 80)})` : ''}.`;

  return {
    id: `draft_${randomUUID().slice(0, 8)}`,
    selected_course_ids: [...includedCourseIds],
    summary,
    items,
    unplaced,
    created_at: new Date().toISOString(),
  };
}
