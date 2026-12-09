/**
 * Personal Daily Streak & Study Group Streak Evaluator
 * Path: src/module/streaks/streak_evaluator.js
 *
 * - Personal Daily Streak: Increments when the user completes ALL scheduled daily work for that day.
 * - Group Streak Leaderboard: Ranks Study Groups by longest active Group Streak.
 *   A group's streak increments for a day IF AND ONLY IF every member in the group completes their daily plan.
 */

import { addDaysToDateStr, formatLocalDate } from '../planner/weekly_scheduler.js';

export function computeNextStreak(prev, dateStr) {
  const current = Number(prev?.current_streak || 0);
  const longest = Number(prev?.longest_streak || 0);
  const lastDate = prev?.last_completed_date ? String(prev.last_completed_date).slice(0, 10) : null;

  if (lastDate && lastDate >= dateStr) {
    return {
      current_streak: current,
      longest_streak: longest,
      last_completed_date: lastDate,
      incremented: false,
    };
  }

  const yesterday = addDaysToDateStr(dateStr, -1);
  const nextCurrent = lastDate === yesterday ? current + 1 : 1;
  const nextLongest = Math.max(longest, nextCurrent);

  return {
    current_streak: nextCurrent,
    longest_streak: nextLongest,
    last_completed_date: dateStr,
    incremented: true,
  };
}

async function advancePersonalAndGroupStreaks({ featureStore, userId, dateStr }) {
  // 1. Update personal user streak
  const prevUserStreak = await featureStore.getUserStreak(userId);
  const nextUserStreak = computeNextStreak(prevUserStreak, dateStr);
  const savedUserStreak = await featureStore.upsertUserStreak(userId, nextUserStreak);

  // 2. Check all study groups the user belongs to
  const updatedGroups = [];
  const groups = await featureStore.listUserStudyGroups(userId);
  for (const group of groups) {
    const memberStreaks = await featureStore.getGroupMemberStreaks(group.group_id);
    if (!Array.isArray(memberStreaks) || memberStreaks.length === 0) continue;

    // Group streak increments IFF EVERY member completed their daily plan/study for dateStr
    const everyMemberCompleted = memberStreaks.every(
      (m) => m.last_completed_date && String(m.last_completed_date).slice(0, 10) >= dateStr
    );

    if (everyMemberCompleted) {
      const prevGroupStreak = {
        current_streak: group.current_group_streak || 0,
        longest_streak: group.longest_group_streak || 0,
        last_completed_date: group.last_all_completed_date || null,
      };
      const nextGroupStreak = computeNextStreak(prevGroupStreak, dateStr);
      if (nextGroupStreak.incremented) {
        const saved = await featureStore.upsertGroupStreak(group.group_id, {
          current_group_streak: nextGroupStreak.current_streak,
          longest_group_streak: nextGroupStreak.longest_streak,
          last_all_completed_date: nextGroupStreak.last_completed_date,
        });
        updatedGroups.push({ group_id: group.group_id, name: group.name, ...saved });
      }
    }
  }

  return {
    user_completed_day: true,
    user_streak: savedUserStreak,
    updated_groups: updatedGroups,
  };
}

export async function evaluateDailyStreaks({ featureStore, userId, dateStr = formatLocalDate() }) {
  if (!featureStore || typeof featureStore.listEvents !== 'function') {
    return { user_completed_day: false, user_streak: null, updated_groups: [] };
  }

  const allEvents = await featureStore.listEvents(userId);
  const dayPlanEvents = allEvents.filter(
    (ev) => ev.date === dateStr && (ev.kind === 'study' || ev.kind === 'activity' || ev.kind === 'test')
  );

  if (dayPlanEvents.length === 0 || !dayPlanEvents.every((ev) => ev.status === 'done')) {
    return { user_completed_day: false, user_streak: null, updated_groups: [] };
  }

  return advancePersonalAndGroupStreaks({ featureStore, userId, dateStr });
}

/**
 * Records a completed active-study milestone (quiz, adaptive quiz, Feynman recall, quick-check,
 * SM-2 flashcard review, or completed roadmap lesson) toward the student's daily streak even
 * when they have not scheduled calendar events for today (#20 / B-27).
 */
export async function recordStudyActivityStreak({ featureStore, userId, dateStr = formatLocalDate() }) {
  if (!featureStore || typeof featureStore.getUserStreak !== 'function') {
    return { user_completed_day: false, user_streak: null, updated_groups: [] };
  }
  return advancePersonalAndGroupStreaks({ featureStore, userId, dateStr });
}
