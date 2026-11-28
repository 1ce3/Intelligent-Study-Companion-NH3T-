/**
 * Notebook Goal -> Week/Day Roadmap Generator
 * Path: src/module/roadmap/roadmap_generator.js
 *
 * Given a student's notebook goal (e.g. "Learn OpenGL in 3 months"), optional duration,
 * and uploaded course resources:
 * 1. Parses duration weeks from natural language when not explicitly given.
 * 2. Generates a structured Week/Day curriculum (using LLM when available, or deterministic
 *    resource + phase decomposition as a reliable fallback).
 * 3. Validates & ranks prerequisite dependencies via Module 6 (`buildRankedStudyRoadmap` — Kahn's DAG sort).
 */

import { randomUUID } from 'node:crypto';
import { buildRankedStudyRoadmap } from '../knowledge_graph/roadmap_ranker.js';

/**
 * Extracts duration in weeks from a natural goal string (e.g. "in 3 months" -> 12, "in 6 weeks" -> 6).
 */
export function parseDurationWeeks(goal = '', explicitWeeks = null) {
  if (explicitWeeks && Number(explicitWeeks) >= 1) {
    return Math.max(1, Math.min(52, Math.round(Number(explicitWeeks))));
  }
  const text = String(goal || '').toLowerCase();
  const monthsMatch = text.match(/(\d+)\s*month/);
  if (monthsMatch) return Math.max(1, Math.min(52, Number(monthsMatch[1]) * 4));
  const weeksMatch = text.match(/(\d+)\s*week/);
  if (weeksMatch) return Math.max(1, Math.min(52, Number(weeksMatch[1])));
  const daysMatch = text.match(/(\d+)\s*day/);
  if (daysMatch) return Math.max(1, Math.min(52, Math.ceil(Number(daysMatch[1]) / 7)));
  return 4;
}

/**
 * Deterministic fallback curriculum builder based on goal + uploaded resources.
 * Produces structured weeks & days with prerequisite chains ready for Kahn's DAG sort.
 */
function buildDeterministicLessons({ courseName, goal, totalWeeks, sources = [], daysPerWeek = 3 }) {
  const topicLabel = String(courseName || goal || 'Course').trim();
  const cappedWeeks = Math.min(totalWeeks, 12); // Cap initial syllabus generation to 12 weeks for clarity
  const phases = [
    'Foundations & Core Mental Models',
    'Core Mechanics & Building Blocks',
    'Applied Problem Solving & Techniques',
    'Intermediate Patterns & Integration',
    'Advanced Concepts & Optimization',
    'Synthesis, Edge Cases & Capstone Review',
  ];

  const sourceTitles = sources.map((s) => String(s.name || s.file_name || '').replace(/\.[^.]+$/, '')).filter(Boolean);
  const lessons = [];
  let prevId = null;
  let seq = 0;

  for (let w = 1; w <= cappedWeeks; w += 1) {
    const phaseIdx = Math.min(phases.length - 1, Math.floor(((w - 1) / cappedWeeks) * phases.length));
    const phaseName = phases[phaseIdx];

    for (let d = 1; d <= daysPerWeek; d += 1) {
      seq += 1;
      const id = `lesson_w${w}_d${d}`;
      const srcHint = sourceTitles[(seq - 1) % sourceTitles.length];
      const dayRole = d === 1 ? 'Theory & Concepts' : d === 2 ? 'Guided Practice' : 'Checkpoint & Synthesis';
      const title = srcHint
        ? `Week ${w} Day ${d}: ${srcHint} (${dayRole})`
        : `Week ${w} Day ${d}: ${topicLabel} — ${phaseName} (${dayRole})`;

      lessons.push({
        id,
        lesson_id: id,
        week_number: w,
        day_number: d,
        order_index: seq,
        title,
        description: `Focus on ${phaseName.toLowerCase()} toward goal: ${goal || topicLabel}.`,
        prerequisite_ids: prevId ? [prevId] : [],
        estimated_minutes: 45,
        status: 'todo',
        summary_note_id: null,
        completed_at: null,
      });
      prevId = id;
    }
  }
  return lessons;
}

/**
 * Optional LLM-assisted curriculum extractor (parses strict JSON array of lessons; falls back safely).
 */
async function tryGenerateLessonsWithLLM({ aiClient, courseName, goal, totalWeeks, sources = [], daysPerWeek = 3 }) {
  if (!aiClient || typeof aiClient.streamChatStep !== 'function') return null;

  const sourceList = sources.map((s) => s.name || s.file_name).filter(Boolean).slice(0, 10).join(', ');
  const cappedWeeks = Math.min(totalWeeks, 12);
  const prompt = [
    `Create a structured study roadmap for "${courseName}".`,
    `Student goal: "${goal || courseName}".`,
    `Duration: ${cappedWeeks} weeks (${daysPerWeek} lessons/week).`,
    sourceList ? `Available resources: ${sourceList}.` : null,
    'Return ONLY a valid JSON array (no markdown fences) of objects with fields:',
    '{"id":"w1_d1","week_number":1,"day_number":1,"title":"...","description":"...","prerequisite_ids":[],"estimated_minutes":45}',
  ].filter(Boolean).join('\n');

  try {
    let raw = '';
    for await (const chunk of aiClient.streamChatStep({
      messages: [
        { role: 'system', content: 'You are a curriculum architect. Output strictly valid JSON array only.' },
        { role: 'user', content: prompt },
      ],
      tools: [],
      remainingTokens: 2000,
    })) {
      if (chunk?.type === 'text_delta' && typeof chunk.delta === 'string') {
        raw += chunk.delta;
      }
    }
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed) || parsed.length < 2) return null;

    return parsed.map((item, idx) => {
      const w = Math.max(1, Number(item.week_number) || Math.floor(idx / daysPerWeek) + 1);
      const d = Math.max(1, Number(item.day_number) || (idx % daysPerWeek) + 1);
      const id = String(item.id || `lesson_w${w}_d${d}`).replace(/[^a-zA-Z0-9_-]/g, '_');
      return {
        id,
        lesson_id: id,
        week_number: w,
        day_number: d,
        order_index: idx + 1,
        title: String(item.title || `Week ${w} Day ${d}`).slice(0, 120),
        description: String(item.description || '').slice(0, 400),
        prerequisite_ids: Array.isArray(item.prerequisite_ids) ? item.prerequisite_ids.map(String) : [],
        estimated_minutes: Math.max(15, Math.min(180, Number(item.estimated_minutes) || 45)),
        status: 'todo',
        summary_note_id: null,
        completed_at: null,
      };
    });
  } catch {
    return null;
  }
}

/**
 * Generates and DAG-ranks a complete Week/Day Notebook Roadmap.
 */
export async function generateNotebookRoadmap({
  courseId,
  courseName,
  goal = '',
  durationWeeks = null,
  sources = [],
  daysPerWeek = 3,
  aiClient = null,
  useLLM = true,
}) {
  const totalWeeks = parseDurationWeeks(goal, durationWeeks);

  let rawLessons = null;
  if (useLLM && aiClient) {
    rawLessons = await tryGenerateLessonsWithLLM({
      aiClient,
      courseName,
      goal,
      totalWeeks,
      sources,
      daysPerWeek,
    });
  }
  if (!rawLessons || rawLessons.length === 0) {
    rawLessons = buildDeterministicLessons({
      courseName,
      goal,
      totalWeeks,
      sources,
      daysPerWeek,
    });
  }

  // Validate prerequisite DAG & assign priority ranks via Module 6 (Kahn's Topological Sort)
  const ranked = buildRankedStudyRoadmap({
    courseTag: courseName,
    topic: goal || courseName,
    nodes: rawLessons,
    daysUntilExam: totalWeeks * 7,
  });

  // Merge DAG metadata back onto week/day ordered lessons
  const metaById = new Map(ranked.nodes.map((n) => [n.id, n]));
  const lessons = rawLessons
    .map((l, idx) => {
      const dag = metaById.get(l.id) || {};
      return {
        ...l,
        order_index: idx + 1,
        dag_depth: dag.dag_depth ?? 0,
        priority_rank: dag.priority_rank ?? idx + 1,
      };
    })
    .sort((a, b) => a.week_number - b.week_number || a.day_number - b.day_number || a.order_index - b.order_index);

  // Group summary by week for UI convenience
  const weeksMap = new Map();
  for (const lesson of lessons) {
    if (!weeksMap.has(lesson.week_number)) {
      weeksMap.set(lesson.week_number, { week_number: lesson.week_number, lessons: [] });
    }
    weeksMap.get(lesson.week_number).lessons.push(lesson);
  }

  return {
    roadmap_id: randomUUID(),
    course_id: courseId,
    course_tag: courseName,
    title: goal ? `${courseName}: ${goal}` : `${courseName} Study Roadmap`,
    goal: goal || courseName,
    total_weeks: totalWeeks,
    cycles_removed: ranked.cycles_removed,
    lessons,
    weeks: [...weeksMap.values()],
    edges: ranked.edges,
    created_at: new Date().toISOString(),
  };
}

/**
 * Formats a notebook's roadmap concisely for injection into the AI chat system prompt.
 */
export function formatRoadmapForSystemPrompt(roadmap, activeLessonId = null) {
  if (!roadmap || !Array.isArray(roadmap.lessons) || roadmap.lessons.length === 0) return null;

  const doneCount = roadmap.lessons.filter((l) => l.status === 'done').length;
  const activeLesson =
    (activeLessonId && roadmap.lessons.find((l) => l.lesson_id === activeLessonId)) ||
    roadmap.lessons.find((l) => l.status !== 'done') ||
    roadmap.lessons.at(-1);

  const upcoming = roadmap.lessons
    .filter((l) => l.status !== 'done')
    .slice(0, 5)
    .map((l) => `[${l.lesson_id}] W${l.week_number}D${l.day_number}: ${l.title} (${l.status})`)
    .join('; ');

  return [
    `Notebook Roadmap "${roadmap.title}" (${doneCount}/${roadmap.lessons.length} lessons completed).`,
    activeLesson
      ? `Current Active Lesson: [${activeLesson.lesson_id}] Week ${activeLesson.week_number} Day ${activeLesson.day_number} — "${activeLesson.title}" (${activeLesson.description || 'Core lesson'}).`
      : null,
    upcoming ? `Upcoming lessons: ${upcoming}.` : 'All roadmap lessons completed!',
    'When the student finishes understanding and practicing the active lesson, confirm completion by calling the `complete_roadmap_lesson` tool with the lesson_id and a structured summary (main_theory, formulas, ref_links, subject tags).',
  ].filter(Boolean).join(' ');
}
