/**
 * Stateful CAT-Style Step-by-Step Adaptive Quiz Engine
 * Path: src/module/review/adaptive_quiz_engine.js
 *
 * Implements Computerized Adaptive Testing (Lord 1980 / SPRT stopping):
 * 1. Serves 1 question at a time selected by highest BKT+Forgetting Urgency & matched difficulty.
 * 2. Supports graduated 2-level hints (`requestAdaptiveQuizHint`) that discount BKT credit.
 * 3. After each answer (`submitAdaptiveQuizAnswer`):
 *    - Grades deterministically (exact/STEM) + AI semantic grading for paraphrased written answers.
 *    - Updates BKT p_known, Ebbinghaus stability, and misconception tags immediately.
 *    - Escalates difficulty (+1) on 2 unhinted consecutive corrects; drops (-1) and probes
 *      a weak/untested prerequisite lesson in the roadmap DAG on misses.
 *    - Stops early once targeted concepts converge (mastered >= 0.88 or confirmed gap <= 0.25).
 */

import { randomUUID } from 'node:crypto';
import {
  computeTopicUrgency,
  updateBktMastery,
  classifyMisconception,
  recommendedDifficultyForMastery,
  confidenceToInitialPrior,
  difficultyLabel,
  WEAK_THRESHOLD,
} from '../adaptive/mastery_engine.js';
import { getOrBuildQuestionBank } from './question_bank.js';
import { gradeReviewSetWithAI } from './review_generator.js';
import { conceptNodeId } from '../knowledge_graph/node_edge_manager.js';

function normTitle(s) {
  return String(s || '').trim().toLowerCase();
}

/** Strips answer keys before returning an active question to the client. */
export function sanitizeQuestionForClient(item) {
  if (!item) return null;
  const out = {
    id: item.id,
    concept: item.concept,
    concept_id: item.concept_id || null,
    lesson_id: item.lesson_id || null,
    type: item.type,
    difficulty: item.difficulty ?? 2,
    difficulty_label: difficultyLabel(item.difficulty ?? 2),
    bloom_level: item.bloom_level || 'understand',
    question: item.question,
    hints_available: Array.isArray(item.hints) ? item.hints.length : 0,
    source_origin: item.source_origin || 'algorithmic',
  };
  if (Array.isArray(item.options)) out.options = [...item.options];
  if (Array.isArray(item.terms)) out.terms = [...item.terms];
  if (Array.isArray(item.meanings)) out.meanings = [...item.meanings];
  return out;
}

/** Finds concept IDs related to upcoming course deadlines within 7 days. */
function deadlineNearTerms(events = [], course = '', now = new Date()) {
  const courseLow = normTitle(course);
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now));
  const sevenDays = 7 * 86_400_000;
  return (Array.isArray(events) ? events : [])
    .filter((e) => {
      if (!e || e.status === 'done' || !['deadline', 'test'].includes(e.kind)) return false;
      if (courseLow && normTitle(e.course) !== courseLow) return false;
      const ms = Date.parse(`${e.date}T00:00:00`);
      return Number.isFinite(ms) && ms >= nowMs - 86_400_000 && ms <= nowMs + sevenDays;
    })
    .map((e) => normTitle(e.title));
}

/** Picks the next best unused question given urgency, target difficulty, and optional forced concept/lesson. */
function selectNextQuestion({
  bankItems = [],
  askedIds = new Set(),
  masteryMap = {},
  targetDifficulty = 2,
  preferredConceptId = null,
  preferredLessonId = null,
  focusConcepts = [],
  nearDeadlines = [],
  now = new Date(),
}) {
  const unused = bankItems.filter((it) => it && !askedIds.has(it.id));
  if (!unused.length) return null;

  const focusSet = new Set((focusConcepts || []).map(normTitle).filter(Boolean));

  // If a prerequisite probe was queued, prioritize unused questions for that lesson/concept first
  if (preferredLessonId || preferredConceptId) {
    const prereqMatches = unused.filter((it) =>
      (preferredLessonId && String(it.lesson_id || '') === String(preferredLessonId)) ||
      (preferredConceptId && String(it.concept_id || '') === String(preferredConceptId))
    );
    if (prereqMatches.length) {
      prereqMatches.sort((a, b) => Math.abs((a.difficulty || 2) - targetDifficulty) - Math.abs((b.difficulty || 2) - targetDifficulty));
      return prereqMatches[0];
    }
  }

  let best = null;
  let bestScore = -Infinity;

  for (const it of unused) {
    const cid = it.concept_id || normTitle(it.concept);
    const rec = masteryMap[cid] || Object.values(masteryMap).find((r) => normTitle(r?.title) === normTitle(it.concept)) || null;
    const isNear = nearDeadlines.some((d) => d && (d.includes(normTitle(it.concept)) || normTitle(it.concept).includes(d)));
    const { urgency } = computeTopicUrgency(rec, { nearDeadline: isNear, now });

    const diffGap = Math.abs((it.difficulty || 2) - targetDifficulty);
    const diffMatchBonus = diffGap === 0 ? 0.35 : diffGap === 1 ? 0.15 : 0;
    const focusBonus = focusSet.size > 0 && focusSet.has(normTitle(it.concept)) ? 0.3 : 0;
    const score = urgency + diffMatchBonus + focusBonus;

    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }

  return best || unused[0];
}

/** Finds an untested or weak prerequisite lesson in the roadmap DAG when the student misses a concept. */
function findWeakPrerequisiteLesson(roadmap, lessonId, masteryMap = {}, probedLessonIds = new Set(), now = new Date()) {
  if (!roadmap || !Array.isArray(roadmap.lessons) || !lessonId) return null;
  const lesson = roadmap.lessons.find((l) => String(l.lesson_id || l.id) === String(lessonId));
  if (!lesson || !Array.isArray(lesson.prerequisite_ids) || !lesson.prerequisite_ids.length) return null;

  for (const pid of lesson.prerequisite_ids) {
    const prereq = roadmap.lessons.find((l) => String(l.lesson_id || l.id) === String(pid));
    if (!prereq || probedLessonIds.has(String(pid))) continue;
    const rec = Object.values(masteryMap).find(
      (r) => String(r?.lesson_id || '') === String(pid) || normTitle(r?.title) === normTitle(prereq.title)
    );
    const eff = rec ? computeTopicUrgency(rec, { now }).effective_mastery : 0.35;
    if (eff < WEAK_THRESHOLD) {
      return { lesson_id: String(pid), title: prereq.title };
    }
  }
  return null;
}

/** Evaluates SPRT-style early convergence stopping rule. */
function shouldStopEarly(session, masteryMap = {}) {
  const answeredCount = session.history.length;
  if (answeredCount >= session.max_questions) return { stop: true, reason: 'max_questions_reached' };
  if (answeredCount < 3) return { stop: false, reason: null };

  // Check if every concept touched in this session has reached confident classification
  const obsByConcept = new Map();
  for (const h of session.history) {
    const cid = h.concept_id || normTitle(h.concept);
    if (!obsByConcept.has(cid)) obsByConcept.set(cid, { total: 0, misses: 0, unhintedMedHard: 0 });
    const stat = obsByConcept.get(cid);
    stat.total += 1;
    if (!h.correct) stat.misses += 1;
    if (h.correct && h.hints_used === 0 && (h.difficulty || 2) >= 2) stat.unhintedMedHard += 1;
  }

  const allConverged = [...obsByConcept.entries()].every(([cid, stat]) => {
    const rec = masteryMap[cid];
    if (!rec || stat.total < 2) return false;
    const mastered = rec.p_known >= 0.88 && stat.unhintedMedHard >= 1;
    const confirmedGap = rec.p_known <= 0.25 && stat.misses >= 2;
    return mastered || confirmedGap;
  });

  if (allConverged) return { stop: true, reason: 'mastery_converged' };
  return { stop: false, reason: null };
}

/** Builds the final session summary report. */
function buildSessionSummary(session, masteryMap = {}) {
  const total = session.history.length;
  const correct = session.history.filter((h) => h.correct).length;
  const percent = total ? Math.round((correct / total) * 100) : 0;
  const conceptDeltas = [];
  const seen = new Set();

  for (const h of session.history) {
    const cid = h.concept_id || normTitle(h.concept);
    if (seen.has(cid)) continue;
    seen.add(cid);
    const rec = masteryMap[cid];
    conceptDeltas.push({
      concept_id: cid,
      concept: h.concept,
      p_known: rec?.p_known ?? null,
      stability_days: rec?.stability_days ?? null,
      active_misconceptions: (rec?.misconceptions || []).filter((m) => !m.resolved),
    });
  }

  const weakConcepts = conceptDeltas.filter((c) => c.p_known !== null && c.p_known < WEAK_THRESHOLD);
  const nextAction = weakConcepts.length > 0
    ? {
        action: 'tutor_scaffold',
        concept: weakConcepts[0].concept,
        reason: `Mastery on "${weakConcepts[0].concept}" is ${Math.round(weakConcepts[0].p_known * 100)}% — review with Tutor Mode.`,
      }
    : {
        action: 'advance',
        concept: null,
        reason: 'Great session! You are ready to advance to the next roadmap lesson.',
      };

  return {
    quiz_id: session.id,
    course: session.course,
    score: correct,
    total,
    percent,
    stop_reason: session.stop_reason || 'completed',
    concepts: conceptDeltas,
    next_action: nextAction,
  };
}

/**
 * Starts a new stateful CAT Adaptive Quiz session and returns the first question.
 */
export async function startAdaptiveQuizSession({
  userId,
  course = 'GENERAL',
  notes = [],
  roadmap = null,
  sourceChunks = [],
  kgSubgraph = null,
  events = [],
  confidence = 3,
  featureStore = null,
  aiClient = null,
  maxQuestions = 8,
  focusConcepts = [],
  includeHardAI = false,
  language = 'auto',
  now = new Date(),
} = {}) {
  const masteryMap = featureStore && typeof featureStore.getCourseMasteryMap === 'function'
    ? await featureStore.getCourseMasteryMap(userId, course)
    : {};

  const { items: bankItems } = await getOrBuildQuestionBank({
    userId,
    course,
    notes,
    roadmap,
    sourceChunks,
    kgSubgraph,
    featureStore,
    aiClient,
    includeHardAI,
    focusConcept: Array.isArray(focusConcepts) && focusConcepts[0] ? focusConcepts[0] : '',
    language,
  });

  const nearDeadlines = deadlineNearTerms(events, course, now);
  const initPrior = confidenceToInitialPrior(confidence);
  const openingDifficulty = recommendedDifficultyForMastery(initPrior);

  const firstQ = selectNextQuestion({
    bankItems,
    askedIds: new Set(),
    masteryMap,
    targetDifficulty: openingDifficulty,
    focusConcepts,
    nearDeadlines,
    now,
  });

  const nowIso = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const session = {
    id: `aq_${randomUUID().slice(0, 10)}`,
    userId,
    course,
    status: firstQ ? 'in_progress' : 'completed',
    max_questions: Math.max(2, Math.min(20, Number(maxQuestions) || 8)),
    include_hard_ai: Boolean(includeHardAI),
    language,
    initial_prior: initPrior,
    focus_concepts: Array.isArray(focusConcepts) ? focusConcepts.slice(0, 10) : [],
    current_difficulty: firstQ?.difficulty ?? openingDifficulty,
    unhinted_streak: 0,
    current_question: firstQ || null,
    current_hints_used: 0,
    asked_ids: firstQ ? [firstQ.id] : [],
    probed_prereq_lessons: [],
    history: [],
    stop_reason: firstQ ? null : 'no_questions_available',
    created_at: nowIso,
    updated_at: nowIso,
  };

  if (featureStore && typeof featureStore.saveAdaptiveQuiz === 'function') {
    await featureStore.saveAdaptiveQuiz(userId, session);
  }

  return {
    quiz_id: session.id,
    course: session.course,
    status: session.status,
    progress: { answered: 0, max_questions: session.max_questions, current_difficulty: session.current_difficulty },
    current_question: sanitizeQuestionForClient(firstQ),
  };
}

/**
 * Serves the next graduated hint (Level 1 gentle nudge -> Level 2 structural clue) for the active question.
 */
export async function requestAdaptiveQuizHint({ userId, quizId, featureStore }) {
  const session = await featureStore.getAdaptiveQuiz(userId, quizId);
  if (!session) return { error: 'NOT_FOUND', message: 'Adaptive quiz session not found' };
  if (session.status !== 'in_progress' || !session.current_question) {
    return { error: 'QUIZ_COMPLETED', message: 'This adaptive quiz is already finished' };
  }

  const hints = Array.isArray(session.current_question.hints) ? session.current_question.hints : [];
  if (!hints.length) {
    return { hint: 'Review the core definition and key terms of this concept.', hint_level: 1, hints_remaining: 0 };
  }

  const nextLevel = Math.min(hints.length, Number(session.current_hints_used || 0) + 1);
  session.current_hints_used = nextLevel;
  session.updated_at = new Date().toISOString();
  await featureStore.saveAdaptiveQuiz(userId, session);

  return {
    quiz_id: session.id,
    hint_level: nextLevel,
    hint: hints[nextLevel - 1],
    hints_remaining: Math.max(0, hints.length - nextLevel),
  };
}

/**
 * Grades the current question, updates BKT + forgetting + misconceptions, adapts next difficulty / prereq probe,
 * and returns either the next question or the final diagnostic summary.
 */
export async function submitAdaptiveQuizAnswer({
  userId,
  quizId,
  answer,
  featureStore,
  knowledgeGraphEngine = null,
  applyMasteryCallback = null,
  aiClient = null,
  notes = [],
  roadmap = null,
  sourceChunks = [],
  kgSubgraph = null,
  events = [],
  now = new Date(),
} = {}) {
  const session = await featureStore.getAdaptiveQuiz(userId, quizId);
  if (!session) return { error: 'NOT_FOUND', message: 'Adaptive quiz session not found' };
  if (session.status !== 'in_progress' || !session.current_question) {
    const masteryMap = await featureStore.getCourseMasteryMap(userId, session.course);
    return {
      quiz_id: session.id,
      status: 'completed',
      summary: buildSessionSummary(session, masteryMap),
      next_question: null,
    };
  }

  const item = session.current_question;
  const hintsUsed = Number(session.current_hints_used || 0);

  // 1. Grade the answer (exact/STEM + AI semantic grading for paraphrased short answers)
  const gradeRes = await gradeReviewSetWithAI({
    items: [item],
    answers: [answer],
    courseTag: session.course,
    aiClient: item.type === 'short' ? aiClient : null,
  });
  const graded = gradeRes.graded[0] || { id: item.id, correct: false, detail: 'Unable to grade', feedback: '' };

  // 2. Classify misconception if wrong
  const misconception = graded.correct
    ? null
    : classifyMisconception({ item, graded, studentAnswer: answer });

  // 3. Update BKT mastery + Ebbinghaus stability + misconceptions
  const masteryMap = await featureStore.getCourseMasteryMap(userId, session.course);
  const conceptId = item.concept_id || conceptNodeId(session.course, item.concept);
  const bkt = updateBktMastery(masteryMap[conceptId] || null, {
    correct: graded.correct,
    difficulty: item.difficulty || 2,
    questionType: item.type,
    hintsUsed,
    misconception,
    conceptId,
    title: item.concept,
    lessonId: item.lesson_id || null,
    initialPrior: session.initial_prior || 0.35,
    now,
  });
  masteryMap[conceptId] = bkt.record;
  await featureStore.saveConceptMastery(userId, session.course, conceptId, bkt.record);

  // Sync effective mastery back to Knowledge Graph & Roadmap priorities if callback provided
  if (typeof applyMasteryCallback === 'function') {
    await applyMasteryCallback({
      userId,
      courseTag: session.course,
      topicOutcomes: [{
        id: conceptId,
        title: item.concept,
        score: bkt.after.effective_mastery,
      }],
      featureStore,
      knowledgeGraphEngine,
    }).catch(() => {});
  }

  // Record history entry
  session.history.push({
    question_id: item.id,
    concept_id: conceptId,
    concept: item.concept,
    lesson_id: item.lesson_id || null,
    type: item.type,
    difficulty: item.difficulty || 2,
    hints_used: hintsUsed,
    correct: graded.correct,
    graded_by: graded.graded_by || 'exact',
    mastery_before: bkt.before.effective_mastery,
    mastery_after: bkt.after.effective_mastery,
    misconception,
  });

  // 4. Adapt next difficulty + check for prerequisite probe on miss
  let nextDifficulty = Number(session.current_difficulty || 2);
  let prereqProbe = null;

  if (graded.correct && hintsUsed === 0) {
    session.unhinted_streak = Number(session.unhinted_streak || 0) + 1;
    if (session.unhinted_streak >= 2) {
      nextDifficulty = Math.min(3, nextDifficulty + 1);
      session.unhinted_streak = 0;
    }
  } else if (!graded.correct) {
    session.unhinted_streak = 0;
    nextDifficulty = Math.max(1, nextDifficulty - 1);
    prereqProbe = findWeakPrerequisiteLesson(
      roadmap,
      item.lesson_id,
      masteryMap,
      new Set(session.probed_prereq_lessons || []),
      now
    );
    if (prereqProbe) {
      session.probed_prereq_lessons = [...(session.probed_prereq_lessons || []), prereqProbe.lesson_id];
    }
  } else {
    // Correct with hints: hold current difficulty, reset unhinted streak
    session.unhinted_streak = 0;
  }
  session.current_difficulty = nextDifficulty;

  // 5. Check early convergence stopping rule
  const stopCheck = shouldStopEarly(session, masteryMap);
  let nextQ = null;

  if (!stopCheck.stop) {
    const needHardAI = Boolean(session.include_hard_ai && nextDifficulty >= 3);
    const { items: bankItems } = await getOrBuildQuestionBank({
      userId,
      course: session.course,
      notes,
      roadmap,
      sourceChunks,
      kgSubgraph,
      featureStore,
      aiClient: needHardAI ? aiClient : null,
      includeHardAI: needHardAI,
      focusConcept: prereqProbe ? prereqProbe.title : item.concept,
      focusLessonId: prereqProbe ? prereqProbe.lesson_id : item.lesson_id,
      language: session.language || 'auto',
    });

    nextQ = selectNextQuestion({
      bankItems,
      askedIds: new Set(session.asked_ids || []),
      masteryMap,
      targetDifficulty: nextDifficulty,
      preferredLessonId: prereqProbe?.lesson_id || null,
      focusConcepts: session.focus_concepts || [],
      nearDeadlines: deadlineNearTerms(events, session.course, now),
      now,
    });
  }

  const nowIso = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  session.current_hints_used = 0;
  session.updated_at = nowIso;

  if (nextQ) {
    session.current_question = nextQ;
    session.asked_ids.push(nextQ.id);
    await featureStore.saveAdaptiveQuiz(userId, session);
    return {
      quiz_id: session.id,
      status: 'in_progress',
      graded: {
        ...graded,
        explanation: item.explanation || '',
        misconception,
      },
      mastery_update: {
        concept_id: conceptId,
        concept: item.concept,
        before: bkt.before.effective_mastery,
        after: bkt.after.effective_mastery,
        delta: bkt.delta,
        stability_days: bkt.after.stability_days,
        next_review_at: bkt.after.next_review_at,
      },
      adaptation: {
        next_difficulty: nextDifficulty,
        next_difficulty_label: difficultyLabel(nextDifficulty),
        prerequisite_probe: prereqProbe,
      },
      progress: {
        answered: session.history.length,
        max_questions: session.max_questions,
        current_difficulty: nextDifficulty,
      },
      next_question: sanitizeQuestionForClient(nextQ),
      summary: null,
    };
  }

  // Finalize session & log review attempt
  session.status = 'completed';
  session.current_question = null;
  session.stop_reason = stopCheck.reason || 'question_pool_exhausted';
  await featureStore.saveAdaptiveQuiz(userId, session);

  const summary = buildSessionSummary(session, masteryMap);
  if (typeof featureStore.recordReviewAttempt === 'function') {
    await featureStore.recordReviewAttempt(userId, {
      course: session.course,
      trigger: 'adaptive_cat',
      score: summary.score,
      total: summary.total,
      percent: summary.percent,
    });
  }

  return {
    quiz_id: session.id,
    status: 'completed',
    graded: {
      ...graded,
      explanation: item.explanation || '',
      misconception,
    },
    mastery_update: {
      concept_id: conceptId,
      concept: item.concept,
      before: bkt.before.effective_mastery,
      after: bkt.after.effective_mastery,
      delta: bkt.delta,
      stability_days: bkt.after.stability_days,
      next_review_at: bkt.after.next_review_at,
    },
    adaptation: {
      next_difficulty: nextDifficulty,
      next_difficulty_label: difficultyLabel(nextDifficulty),
      prerequisite_probe: null,
    },
    progress: {
      answered: session.history.length,
      max_questions: session.max_questions,
      current_difficulty: nextDifficulty,
    },
    next_question: null,
    summary,
  };
}
