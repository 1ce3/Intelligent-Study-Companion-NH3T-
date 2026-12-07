/**
 * Adaptive Prerequisite-DAG Diagnostic Placement Engine (Knowledge Space Theory / Binary Search)
 * Path: src/module/adaptive/diagnostic_engine.js
 *
 * Probes a student's prior knowledge across a course roadmap in 5–10 questions (0 LLM tokens):
 * 1. Builds the prerequisite DAG (ancestors & descendants) from `roadmap.lessons`.
 * 2. On each step, picks the unclassified lesson maximizing worst-case information gain:
 *    min(|unclassified ancestors| + 1, |unclassified descendants| + 1) — binary search on a DAG!
 * 3. Passing lesson L -> marks L `probed_pass` (0.88) & infers ancestors `inferred_known` (0.78).
 *    Failing lesson L -> marks L `probed_fail` (0.25) & marks strict descendants `likely_unready` (0.20).
 * 4. On user confirmation (`applyDiagnosticPlacement`), initializes BKT priors in `featureStore`,
 *    optionally marks approved lessons `tested_out`/`done`, and re-ranks remaining roadmap lessons.
 */

import { randomUUID } from 'node:crypto';
import { createConceptMasteryRecord } from './mastery_engine.js';
import { getOrBuildQuestionBank, isHeadingOnlyText } from '../review/question_bank.js';
import { gradeReviewSetWithAI } from '../review/review_generator.js';
import { sanitizeQuestionForClient } from '../review/adaptive_quiz_engine.js';
import { conceptNodeId } from '../knowledge_graph/node_edge_manager.js';
import { detectLanguage } from '../i18n/index.js';

function norm(s) {
  return String(s || '').trim().toLowerCase();
}

/**
 * Computes transitive ancestor and descendant sets for every lesson in the roadmap DAG.
 * Falls back to sequential lesson ordering when explicit `prerequisite_ids` are missing.
 */
export function buildLessonDagMaps(lessons = []) {
  const ordered = [...(Array.isArray(lessons) ? lessons : [])].sort(
    (a, b) => Number(a.order_index ?? 0) - Number(b.order_index ?? 0)
  );
  const ids = ordered.map((l) => String(l.lesson_id || l.id));
  const idSet = new Set(ids);

  const directParents = new Map();
  const directChildren = new Map();
  for (const id of ids) {
    directParents.set(id, new Set());
    directChildren.set(id, new Set());
  }

  let hasExplicitEdges = false;
  for (const l of ordered) {
    const id = String(l.lesson_id || l.id);
    const prereqs = Array.isArray(l.prerequisite_ids) ? l.prerequisite_ids.map(String).filter((p) => idSet.has(p) && p !== id) : [];
    if (prereqs.length) hasExplicitEdges = true;
    for (const p of prereqs) {
      directParents.get(id).add(p);
      directChildren.get(p).add(id);
    }
  }

  // If roadmap has no explicit prerequisite links, infer linear progression chain
  if (!hasExplicitEdges && ids.length > 1) {
    for (let i = 1; i < ids.length; i += 1) {
      directParents.get(ids[i]).add(ids[i - 1]);
      directChildren.get(ids[i - 1]).add(ids[i]);
    }
  }

  const collectReachable = (startId, adj) => {
    const visited = new Set();
    const stack = [...(adj.get(startId) || [])];
    while (stack.length) {
      const cur = stack.pop();
      if (visited.has(cur) || cur === startId) continue;
      visited.add(cur);
      for (const nxt of adj.get(cur) || []) {
        if (!visited.has(nxt)) stack.push(nxt);
      }
    }
    return visited;
  };

  const ancestors = new Map();
  const descendants = new Map();
  for (const id of ids) {
    ancestors.set(id, collectReachable(id, directParents));
    descendants.set(id, collectReachable(id, directChildren));
  }

  return { ordered, ids, ancestors, descendants };
}

/**
 * Selects the next unclassified lesson with highest worst-case information gain
 * (bisects the remaining unknown DAG region).
 */
export function pickNextDiagnosticLesson(ids = [], lessonStates = {}, ancestors = new Map(), descendants = new Map()) {
  const unclassified = ids.filter((id) => !lessonStates[id] || lessonStates[id].classification === 'unknown');
  if (!unclassified.length) return null;
  const unknownSet = new Set(unclassified);

  let bestId = unclassified[0];
  let bestGain = -1;
  let bestBalance = -1;

  for (const id of unclassified) {
    let ancCount = 0;
    for (const a of ancestors.get(id) || []) if (unknownSet.has(a)) ancCount += 1;
    let descCount = 0;
    for (const d of descendants.get(id) || []) if (unknownSet.has(d)) descCount += 1;

    const minGain = Math.min(ancCount + 1, descCount + 1);
    const totalReach = ancCount + descCount;
    if (minGain > bestGain || (minGain === bestGain && totalReach > bestBalance)) {
      bestGain = minGain;
      bestBalance = totalReach;
      bestId = id;
    }
  }

  return bestId;
}

/** Finds or synthesizes a grounded medium-difficulty probe question for a specific roadmap lesson. */
function pickProbeQuestionForLesson({ lesson, course, bankItems = [], language = 'auto' }) {
  const lid = String(lesson.lesson_id || lesson.id);
  const titleNorm = norm(lesson.title);

  // Prefer difficulty-2 bank question linked to this lesson (skipping any heading-only / title-leaking stems)
  const linked = bankItems.filter((it) => {
    const matchesLesson =
      String(it.lesson_id || '') === lid ||
      norm(it.concept) === titleNorm ||
      titleNorm.includes(norm(it.concept));
    if (!matchesLesson) return false;
    const quoted = String(it.question || '').match(/"([^"]+)"/)?.[1];
    if (quoted && it.type === 'mcq' && /tương ứng với mô tả|matches the following/iu.test(String(it.question || ''))) {
      if (isHeadingOnlyText(it.concept || lesson.title, quoted)) return false;
    }
    return true;
  });
  if (linked.length) {
    linked.sort((a, b) => Math.abs((a.difficulty || 2) - 2) - Math.abs((b.difficulty || 2) - 2));
    return { ...linked[0], lesson_id: lid };
  }

  // Fallback grounded short-answer probe from lesson description / evidence quote
  const desc = String(lesson.description || lesson.evidence?.quote || lesson.title).trim();
  const langCode = detectLanguage(`${lesson.title} ${desc}`, language);
  const isVi = langCode === 'vi';
  return {
    id: `diag_q_${lid}`,
    concept: lesson.title,
    concept_id: conceptNodeId(course, lesson.title),
    lesson_id: lid,
    type: 'short',
    difficulty: 2,
    bloom_level: 'understand',
    question: isVi
      ? `Giải thích ngắn gọn ý chính hoặc cách áp dụng của bài "${lesson.title}".`
      : `Briefly explain the core concept or application of "${lesson.title}".`,
    expected_answer: desc,
    hints: [],
    explanation: desc,
    source_origin: 'algorithmic',
  };
}

function buildDiagnosticRecommendations(orderedLessons, lessonStates) {
  const testedOutCandidates = [];
  const needsFocus = [];
  const remainingToLearn = [];

  for (const l of orderedLessons) {
    const lid = String(l.lesson_id || l.id);
    const st = lessonStates[lid] || { classification: 'unknown', p_known: 0.35 };
    const entry = {
      lesson_id: lid,
      title: l.title,
      classification: st.classification,
      estimated_mastery: st.p_known,
      probed: Boolean(st.probed),
    };
    if (st.classification === 'probed_pass' || st.classification === 'inferred_known') {
      testedOutCandidates.push(entry);
    } else if (st.classification === 'probed_fail') {
      needsFocus.push(entry);
      remainingToLearn.push(entry);
    } else {
      remainingToLearn.push(entry);
    }
  }

  const recommendedStart = remainingToLearn[0] || null;
  return {
    tested_out_candidates: testedOutCandidates,
    needs_focus: needsFocus,
    recommended_start_lesson: recommendedStart,
    summary_text: testedOutCandidates.length > 0
      ? `You showed strong mastery on ${testedOutCandidates.length} lesson(s) that can be skipped or condensed. Start at "${recommendedStart?.title || 'review'}".`
      : `Diagnostic complete — start from "${recommendedStart?.title || orderedLessons[0]?.title || 'Lesson 1'}" to build solid foundations.`,
  };
}

/**
 * Starts an Adaptive DAG Diagnostic Placement session for a course roadmap.
 */
export async function startDiagnosticPlacement({
  userId,
  courseId,
  courseName = 'GENERAL',
  roadmap = null,
  notes = [],
  sourceChunks = [],
  kgSubgraph = null,
  featureStore = null,
  maxQuestions = 8,
  language = 'auto',
  now = new Date(),
} = {}) {
  const lessons = Array.isArray(roadmap?.lessons) ? roadmap.lessons : [];
  if (!lessons.length) {
    return { error: 'NO_ROADMAP', message: 'Build a course roadmap first before running a diagnostic placement.' };
  }

  const { ordered, ids, ancestors, descendants } = buildLessonDagMaps(lessons);
  const { items: bankItems } = await getOrBuildQuestionBank({
    userId,
    course: courseName,
    notes,
    roadmap,
    sourceChunks,
    kgSubgraph,
    featureStore,
    includeHardAI: false,
    language,
  });

  // Pre-mark already-completed roadmap lessons as `already_done`
  const lessonStates = {};
  const probesByLesson = {};
  for (const l of ordered) {
    const lid = String(l.lesson_id || l.id);
    probesByLesson[lid] = pickProbeQuestionForLesson({ lesson: l, course: courseName, bankItems, language });
    if (l.status === 'done') {
      lessonStates[lid] = { classification: 'already_done', p_known: 0.9, probed: false };
    } else {
      lessonStates[lid] = { classification: 'unknown', p_known: 0.35, probed: false };
    }
  }

  const firstLessonId = pickNextDiagnosticLesson(ids, lessonStates, ancestors, descendants);
  const cap = Math.max(3, Math.min(12, Number(maxQuestions) || Math.min(10, Math.max(5, Math.ceil(Math.log2(ids.length + 1)) + 3))));
  const nowIso = now instanceof Date ? now.toISOString() : new Date(now).toISOString();

  const session = {
    id: `diag_${randomUUID().slice(0, 10)}`,
    userId,
    course_id: courseId || roadmap.course_id || courseName,
    course_name: courseName,
    status: firstLessonId ? 'in_progress' : 'completed',
    max_questions: cap,
    lesson_order: ids,
    lesson_titles: Object.fromEntries(ordered.map((l) => [String(l.lesson_id || l.id), l.title])),
    ancestors: Object.fromEntries([...ancestors.entries()].map(([k, v]) => [k, [...v]])),
    descendants: Object.fromEntries([...descendants.entries()].map(([k, v]) => [k, [...v]])),
    lesson_states: lessonStates,
    probes_by_lesson: probesByLesson,
    current_lesson_id: firstLessonId,
    history: [],
    recommendations: firstLessonId ? null : buildDiagnosticRecommendations(ordered, lessonStates),
    applied: false,
    created_at: nowIso,
    updated_at: nowIso,
  };

  if (featureStore && typeof featureStore.saveDiagnosticSession === 'function') {
    await featureStore.saveDiagnosticSession(userId, session);
  }

  return {
    diagnostic_id: session.id,
    course: courseName,
    status: session.status,
    progress: {
      answered: 0,
      max_questions: session.max_questions,
      total_lessons: ids.length,
      classified_lessons: ids.filter((id) => lessonStates[id].classification !== 'unknown').length,
    },
    current_lesson: firstLessonId ? { lesson_id: firstLessonId, title: session.lesson_titles[firstLessonId] } : null,
    current_question: firstLessonId ? sanitizeQuestionForClient(probesByLesson[firstLessonId]) : null,
    recommendations: session.recommendations,
  };
}

/**
 * Evaluates one diagnostic probe answer, propagates mastery across the prerequisite DAG,
 * and returns the next probe question or final diagnostic placement report.
 */
export async function submitDiagnosticAnswer({
  userId,
  diagId,
  answer,
  featureStore,
  aiClient = null,
  now = new Date(),
} = {}) {
  const session = await featureStore.getDiagnosticSession(userId, diagId);
  if (!session) return { error: 'NOT_FOUND', message: 'Diagnostic session not found' };
  if (session.status !== 'in_progress' || !session.current_lesson_id) {
    return {
      diagnostic_id: session.id,
      status: 'completed',
      recommendations: session.recommendations,
      next_question: null,
    };
  }

  const lid = session.current_lesson_id;
  const item = session.probes_by_lesson[lid];
  const gradeRes = await gradeReviewSetWithAI({
    items: [item],
    answers: [answer],
    courseTag: session.course_name,
    aiClient: item?.type === 'short' ? aiClient : null,
  });
  const graded = gradeRes.graded[0] || { id: item?.id, correct: false, detail: '', feedback: '' };

  const inferredChanges = [];
  if (graded.correct) {
    session.lesson_states[lid] = { classification: 'probed_pass', p_known: 0.88, probed: true };
    // Propagate probable mastery to all unclassified ancestors (prerequisites)
    for (const ancId of session.ancestors[lid] || []) {
      if (session.lesson_states[ancId]?.classification === 'unknown') {
        session.lesson_states[ancId] = { classification: 'inferred_known', p_known: 0.78, probed: false };
        inferredChanges.push({ lesson_id: ancId, title: session.lesson_titles[ancId], classification: 'inferred_known' });
      }
    }
  } else {
    session.lesson_states[lid] = { classification: 'probed_fail', p_known: 0.25, probed: true };
    // Propagate likely unready to strict unclassified descendants
    for (const descId of session.descendants[lid] || []) {
      if (session.lesson_states[descId]?.classification === 'unknown') {
        session.lesson_states[descId] = { classification: 'likely_unready', p_known: 0.2, probed: false };
        inferredChanges.push({ lesson_id: descId, title: session.lesson_titles[descId], classification: 'likely_unready' });
      }
    }
  }

  session.history.push({
    lesson_id: lid,
    lesson_title: session.lesson_titles[lid],
    question_id: item?.id || null,
    correct: graded.correct,
    graded_by: graded.graded_by || 'exact',
    inferred_count: inferredChanges.length,
  });

  const ancMap = new Map(Object.entries(session.ancestors).map(([k, v]) => [k, new Set(v)]));
  const descMap = new Map(Object.entries(session.descendants).map(([k, v]) => [k, new Set(v)]));
  const reachedCap = session.history.length >= session.max_questions;
  const nextLid = reachedCap
    ? null
    : pickNextDiagnosticLesson(session.lesson_order, session.lesson_states, ancMap, descMap);

  const nowIso = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  session.updated_at = nowIso;

  const orderedLessons = session.lesson_order.map((id) => ({ lesson_id: id, title: session.lesson_titles[id] }));
  const classifiedCount = session.lesson_order.filter((id) => session.lesson_states[id]?.classification !== 'unknown').length;

  if (nextLid) {
    session.current_lesson_id = nextLid;
    await featureStore.saveDiagnosticSession(userId, session);
    return {
      diagnostic_id: session.id,
      status: 'in_progress',
      graded: { ...graded, explanation: item?.explanation || '' },
      dag_inference: inferredChanges,
      progress: {
        answered: session.history.length,
        max_questions: session.max_questions,
        total_lessons: session.lesson_order.length,
        classified_lessons: classifiedCount,
      },
      next_lesson: { lesson_id: nextLid, title: session.lesson_titles[nextLid] },
      next_question: sanitizeQuestionForClient(session.probes_by_lesson[nextLid]),
      recommendations: null,
    };
  }

  session.status = 'completed';
  session.current_lesson_id = null;
  session.recommendations = buildDiagnosticRecommendations(orderedLessons, session.lesson_states);
  await featureStore.saveDiagnosticSession(userId, session);

  return {
    diagnostic_id: session.id,
    status: 'completed',
    graded: { ...graded, explanation: item?.explanation || '' },
    dag_inference: inferredChanges,
    progress: {
      answered: session.history.length,
      max_questions: session.max_questions,
      total_lessons: session.lesson_order.length,
      classified_lessons: classifiedCount,
    },
    next_lesson: null,
    next_question: null,
    recommendations: session.recommendations,
  };
}

/**
 * Applies a completed diagnostic placement on user confirmation:
 * - Seeds BKT mastery priors in `featureStore.masteryState`
 * - Marks approved lessons as `done` + `tested_out: true` on the roadmap
 * - Re-ranks remaining roadmap lessons & syncs Knowledge Graph nodes.
 */
export async function applyDiagnosticPlacement({
  userId,
  diagId,
  approveTestOutLessonIds = null,
  featureStore,
  knowledgeGraphEngine = null,
  applyMasteryCallback = null,
  now = new Date(),
} = {}) {
  const session = await featureStore.getDiagnosticSession(userId, diagId);
  if (!session) return { error: 'NOT_FOUND', message: 'Diagnostic session not found' };

  const nowIso = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const masteryMap = await featureStore.getCourseMasteryMap(userId, session.course_name);

  // Determine which lessons the user approved to mark as tested-out
  const defaultApproved = session.lesson_order.filter(
    (id) => session.lesson_states[id]?.classification === 'probed_pass'
  );
  const approvedSet = new Set(
    Array.isArray(approveTestOutLessonIds)
      ? approveTestOutLessonIds.map(String)
      : defaultApproved
  );

  const topicOutcomes = [];
  for (const lid of session.lesson_order) {
    const st = session.lesson_states[lid];
    if (!st || st.classification === 'already_done') continue;
    const title = session.lesson_titles[lid] || lid;
    const cid = conceptNodeId(session.course_name, title);
    const rec = createConceptMasteryRecord({
      conceptId: cid,
      title,
      lessonId: lid,
      initialPrior: st.p_known,
      now,
    });
    rec.last_reviewed_at = st.probed ? nowIso : null;
    rec.attempts = st.probed ? 1 : 0;
    rec.correct_count = st.classification === 'probed_pass' ? 1 : 0;
    rec.tested_out = approvedSet.has(lid);
    rec.stability_days = st.classification === 'probed_pass' ? 7.0 : st.classification === 'inferred_known' ? 4.0 : 2.0;

    masteryMap[cid] = rec;
    topicOutcomes.push({ id: cid, title, score: st.p_known });
  }

  await featureStore.saveCourseMasteryMap(userId, session.course_name, masteryMap);

  // Update roadmap: mark approved lessons as `done` + `tested_out: true`
  let updatedRoadmap = null;
  const roadmap = await featureStore.getNotebookRoadmap(userId, session.course_id);
  if (roadmap && Array.isArray(roadmap.lessons)) {
    const nextLessons = roadmap.lessons.map((l) => {
      const lid = String(l.lesson_id || l.id);
      const st = session.lesson_states[lid];
      if (l.status === 'done') return l;
      if (approvedSet.has(lid)) {
        return {
          ...l,
          status: 'done',
          tested_out: true,
          completed_at: nowIso,
          mastery_score: st?.p_known ?? 0.85,
        };
      }
      return st
        ? { ...l, mastery_score: st.p_known }
        : l;
    });
    updatedRoadmap = await featureStore.saveNotebookRoadmap(userId, roadmap.course_id, {
      ...roadmap,
      lessons: nextLessons,
      diagnostic_applied_at: nowIso,
    });
  }

  // Re-rank remaining lessons & update Knowledge Graph
  let adaptiveUpdate = null;
  if (typeof applyMasteryCallback === 'function' && topicOutcomes.length > 0) {
    adaptiveUpdate = await applyMasteryCallback({
      userId,
      courseTag: session.course_name,
      topicOutcomes,
      featureStore,
      knowledgeGraphEngine,
    }).catch(() => null);
  }

  session.applied = true;
  session.applied_test_out_ids = [...approvedSet];
  session.updated_at = nowIso;
  await featureStore.saveDiagnosticSession(userId, session);

  return {
    ok: true,
    diagnostic_id: session.id,
    course: session.course_name,
    tested_out_lesson_ids: [...approvedSet],
    seeded_concepts_count: topicOutcomes.length,
    roadmap: updatedRoadmap,
    adaptive_update: adaptiveUpdate,
  };
}
