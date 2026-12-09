/**
 * Adaptive Learning Engine — Learner Profile, Pedagogy Selector & Closed-Loop Mastery Updater
 * Path: src/module/adaptive/learner_profile.js
 *
 * Pure Node.js ES Modules (zero external dependencies):
 * 1. `buildAdaptiveLearnerProfile` — aggregates course confidence (`1..5`), Knowledge Graph concept
 *    mastery (`weak < 0.6`, `in_progress 0.6..0.85`, `thriving >= 0.85`), recent review scores,
 *    SM-2 due flashcards, upcoming deadlines, and roadmap progress into a deterministic profile.
 * 2. `selectAdaptiveStrategy` — chooses `'scaffold' | 'balanced' | 'accelerate'` pedagogy.
 * 3. `formatAdaptivePromptBlock` — produces a compact system-prompt directive for `context_hydrator.js`.
 * 4. `applyAdaptiveMasteryUpdate` — writes quiz/review/quick-check mastery outcomes back into the
 *    Knowledge Graph and dynamically re-ranks `roadmap_lessons` priorities via Module 6 `roadmap_ranker.js`.
 */

import { getDueFlashcards } from '../study_and_gamification/flashcard_srs.js';
import { rankRoadmapPriorities } from '../knowledge_graph/roadmap_ranker.js';
import { NODE_TYPES, conceptNodeId } from '../knowledge_graph/node_edge_manager.js';
import {
  computeMemoryRetention,
  getActiveMisconceptions,
  masteryStatusTag,
  recommendedDifficultyForMastery,
} from './mastery_engine.js';

export const WEAK_MASTERY_THRESHOLD = 0.6;
export const THRIVING_MASTERY_THRESHOLD = 0.85;

/**
 * Deterministically selects the agent's adaptive teaching strategy from learner telemetry.
 *
 * @param {{ confidence?: number, weakTopics?: Array<Object>, thrivingTopics?: Array<Object>, recentReviewAvg?: number|null }} params
 * @returns {'scaffold'|'balanced'|'accelerate'}
 */
export function selectAdaptiveStrategy({
  confidence = 3,
  weakTopics = [],
  thrivingTopics = [],
  recentReviewAvg = null,
  latestReviewScore = null,
} = {}) {
  const conf = Number.isFinite(Number(confidence)) ? Number(confidence) : 3;
  const hasWeak = Array.isArray(weakTopics) && weakTopics.length > 0;
  const hasThriving = Array.isArray(thrivingTopics) && thrivingTopics.length > 0;
  // Use latest score when available so mastering a retake immediately exits remediation
  const effectiveScore = latestReviewScore !== null && latestReviewScore !== undefined ? latestReviewScore : recentReviewAvg;
  const lowRecentScore = effectiveScore !== null && effectiveScore < 60;
  const highRecentScore = effectiveScore !== null && effectiveScore >= 85;

  if (hasWeak || conf <= 2 || lowRecentScore) {
    return 'scaffold';
  }
  if (!hasWeak && conf >= 4 && (hasThriving || highRecentScore)) {
    return 'accelerate';
  }
  return 'balanced';
}

/**
 * Classifies a numeric mastery score (0..1) into the frontend progress contract status.
 */
function masteryToProgressStatus(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) return 'not_started';
  const s = Number(score);
  if (s >= THRIVING_MASTERY_THRESHOLD) return 'learned';
  if (s > 0) return 'learning';
  return 'not_started';
}

/**
 * Picks the next recommended uncompleted roadmap lesson, respecting prerequisites first
 * and prioritizing lower `priority_rank` (weak/urgent topics boosted by `roadmap_ranker.js`).
 */
function pickNextRecommendedLesson(roadmap) {
  const lessons = Array.isArray(roadmap?.lessons) ? roadmap.lessons : [];
  const uncompleted = lessons.filter((l) => l && l.status !== 'done');
  if (uncompleted.length === 0) return null;

  const doneIds = new Set(lessons.filter((l) => l && l.status === 'done').map((l) => String(l.lesson_id || l.id)));
  const ready = uncompleted.filter((l) => {
    const prereqs = Array.isArray(l.prerequisite_ids) ? l.prerequisite_ids : [];
    return prereqs.every((pid) => doneIds.has(String(pid)));
  });

  const candidates = ready.length > 0 ? ready : uncompleted;
  const sorted = [...candidates].sort((a, b) => {
    const pA = Number(a.priority_rank ?? 999);
    const pB = Number(b.priority_rank ?? 999);
    if (pA !== pB) return pA - pB;
    return Number(a.order_index ?? 0) - Number(b.order_index ?? 0);
  });

  const chosen = sorted[0];
  return {
    lesson_id: chosen.lesson_id || chosen.id,
    title: chosen.title,
    week_number: chosen.week_number ?? 1,
    day_number: chosen.day_number ?? 1,
    priority_rank: chosen.priority_rank ?? 1,
    status: chosen.status || 'todo',
  };
}

/**
 * Aggregates a learner's real-time Adaptive Learner Profile for a given `userId` and `courseTag`.
 * Reads safely from `featureStore`, `storagePort`, and `knowledgeGraphEngine` without requiring DB changes.
 *
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} params.courseTag
 * @param {Object|null} [params.featureStore=null]
 * @param {Object|null} [params.storagePort=null]
 * @param {Object|null} [params.knowledgeGraphEngine=null]
 * @param {Date} [params.now=new Date()]
 */
/**
 * Strictly monotonic blended readiness percentage across roadmap lessons, BKT mastery,
 * recent review scores, and SM-2 flashcard review progress (R-06).
 * Completing an additional roadmap lesson NEVER decreases readiness.
 */
export function computeBlendedReadinessPercent({
  doneLessons = 0,
  totalLessons = 0,
  masteryPct = null,
  recentReviewAvg = null,
  reviewedCards = 0,
  totalCards = 0,
} = {}) {
  const roadmapPct = totalLessons > 0 ? Math.round((doneLessons / totalLessons) * 100) : null;
  const cardPct = totalCards > 0 && reviewedCards > 0 ? Math.round((reviewedCards / totalCards) * 100) : null;
  const signalPct =
    masteryPct !== null
      ? Math.round(masteryPct)
      : recentReviewAvg !== null
        ? Math.round(recentReviewAvg)
        : cardPct;
  let readiness = 0;
  if (roadmapPct !== null && signalPct !== null) {
    readiness = Math.round(roadmapPct * 0.5 + signalPct * 0.5);
  } else if (roadmapPct !== null) {
    readiness = roadmapPct;
  } else if (signalPct !== null) {
    readiness = signalPct;
  }
  return Math.max(0, Math.min(100, readiness));
}

export async function buildAdaptiveLearnerProfile({
  userId,
  courseTag,
  featureStore = null,
  storagePort = null,
  knowledgeGraphEngine = null,
  now = new Date(),
}) {
  if (!userId || !courseTag) {
    return null;
  }

  const course =
    featureStore && typeof featureStore.getCourse === 'function'
      ? await featureStore.getCourse(userId, courseTag)
      : null;
  const resolvedCourseName = course?.name || String(courseTag).trim();
  const resolvedCourseId = course?.id || null;

  const [prefs, roadmap, subgraph, flashcards, reviewHistory, events, bktMap] = await Promise.all([
    featureStore && typeof featureStore.getPreferences === 'function'
      ? featureStore.getPreferences(userId)
      : storagePort && typeof storagePort.getUserPreferences === 'function'
        ? storagePort.getUserPreferences(userId)
        : null,
    featureStore && typeof featureStore.getNotebookRoadmap === 'function'
      ? featureStore.getNotebookRoadmap(userId, resolvedCourseId || resolvedCourseName)
      : storagePort && typeof storagePort.getNotebookRoadmap === 'function'
        ? storagePort.getNotebookRoadmap(userId, resolvedCourseId || resolvedCourseName)
        : null,
    knowledgeGraphEngine && typeof knowledgeGraphEngine.getManager === 'function'
      ? knowledgeGraphEngine.getManager().getSubgraph(userId, resolvedCourseName)
      : featureStore && typeof featureStore.getKnowledgeSubgraph === 'function'
        ? featureStore.getKnowledgeSubgraph(userId, resolvedCourseName)
        : { nodes: [], edges: [] },
    featureStore && typeof featureStore.listFlashcards === 'function'
      ? featureStore.listFlashcards(userId, resolvedCourseName)
      : storagePort && typeof storagePort.listFlashcards === 'function'
        ? storagePort.listFlashcards(userId, { courseTag: resolvedCourseName })
        : [],
    featureStore && typeof featureStore.listReviewHistory === 'function'
      ? featureStore.listReviewHistory(userId, resolvedCourseName)
      : [],
    featureStore && typeof featureStore.listEvents === 'function'
      ? featureStore.listEvents(userId)
      : [],
    featureStore && typeof featureStore.getCourseMasteryMap === 'function'
      ? featureStore.getCourseMasteryMap(userId, resolvedCourseName)
      : {},
  ]);

  // 1. Confidence lookup (case-insensitive match on course name)
  let confidence = 3;
  const confMap = prefs?.confidence && typeof prefs.confidence === 'object' ? prefs.confidence : {};
  for (const [k, v] of Object.entries(confMap)) {
    if (String(k).trim().toLowerCase() === resolvedCourseName.toLowerCase()) {
      confidence = Math.max(1, Math.min(5, Number(v) || 3));
      break;
    }
  }

  // 2. Concept mastery classification combining Knowledge Graph nodes + live BKT/Ebbinghaus decay
  const graphNodes = Array.isArray(subgraph?.nodes) ? subgraph.nodes : [];
  const conceptNodes = graphNodes.filter((n) => n && n.title);
  const bktRecords = bktMap && typeof bktMap === 'object' ? bktMap : {};
  const bktByTitle = new Map(
    Object.values(bktRecords)
      .filter((r) => r && r.title)
      .map((r) => [String(r.title).trim().toLowerCase(), r])
  );
  const weakTopics = [];
  const decayingTopics = [];
  const inProgressTopics = [];
  const thrivingTopics = [];
  const concepts = [];
  const seenConceptIds = new Set();
  const seenConceptTitles = new Set();

  const classifyConcept = ({ id, name, nodeType = 'topic', graphScore = null, statusTag = null, bktRec = null }) => {
    const normTitle = String(name || '').trim().toLowerCase();
    if (seenConceptIds.has(String(id)) || (normTitle && seenConceptTitles.has(normTitle))) return;
    seenConceptIds.add(String(id));
    if (normTitle) seenConceptTitles.add(normTitle);
    const mem = bktRec ? computeMemoryRetention(bktRec, now) : null;
    const score = mem ? mem.effective_mastery : graphScore;
    const tag = bktRec ? masteryStatusTag(bktRec, now) : statusTag;
    const entry = {
      id,
      name,
      node_type: nodeType,
      mastery_score: score !== null ? Number(score.toFixed(2)) : 0,
      status: masteryToProgressStatus(score),
      ...(mem
        ? {
            p_known: mem.p_known,
            retention: mem.retention,
            retention_risk: mem.retention_risk,
            stability_days: mem.stability_days,
            next_review_at: mem.next_review_at,
            recommended_difficulty: recommendedDifficultyForMastery(mem.effective_mastery),
          }
        : {}),
    };
    concepts.push(entry);

    if (mem && mem.retention_risk === 'high' && mem.p_known >= WEAK_MASTERY_THRESHOLD && bktRec.last_reviewed_at) {
      decayingTopics.push(entry);
    }

    if (score !== null && score > 0 && score < WEAK_MASTERY_THRESHOLD) {
      weakTopics.push(entry);
    } else if (score !== null && score >= THRIVING_MASTERY_THRESHOLD) {
      thrivingTopics.push(entry);
    } else if (score !== null && score >= WEAK_MASTERY_THRESHOLD) {
      inProgressTopics.push(entry);
    } else if (tag === 'needs_focus') {
      weakTopics.push(entry);
    }
  };

  for (const node of conceptNodes) {
    const hasScore = node.mastery_score !== undefined && node.mastery_score !== null;
    const graphScore = hasScore ? Math.max(0, Math.min(1, Number(node.mastery_score))) : null;
    const bktRec = bktRecords[String(node.id)] || bktByTitle.get(String(node.title).trim().toLowerCase()) || null;
    classifyConcept({
      id: node.id,
      name: node.title,
      nodeType: node.node_type || 'topic',
      graphScore,
      statusTag: node.status_tag || null,
      bktRec,
    });
  }

  // Include BKT concepts not yet mirrored as Knowledge Graph nodes
  for (const rec of Object.values(bktRecords)) {
    if (!rec || !rec.title || seenConceptIds.has(String(rec.concept_id))) continue;
    classifyConcept({
      id: rec.concept_id,
      name: rec.title,
      nodeType: 'topic',
      graphScore: null,
      statusTag: null,
      bktRec: rec,
    });
  }

  weakTopics.sort((a, b) => a.mastery_score - b.mastery_score);
  decayingTopics.sort((a, b) => (a.retention ?? 1) - (b.retention ?? 1));
  thrivingTopics.sort((a, b) => b.mastery_score - a.mastery_score);
  const activeMisconceptions = getActiveMisconceptions(bktRecords, 5);

  // 3. Recent review average & latest score (last 5 attempts, newest first)
  const recentAttempts = (Array.isArray(reviewHistory) ? reviewHistory : []).slice(0, 5);
  const scoreOfAttempt = (r) => Number(r.percent ?? (Number(r.overall_score || 0) * 100));
  const latestReviewScore = recentAttempts.length > 0 ? Number(scoreOfAttempt(recentAttempts[0]).toFixed(1)) : null;
  const recentReviewAvg =
    recentAttempts.length > 0
      ? Number(
          (
            recentAttempts.reduce((sum, r) => sum + scoreOfAttempt(r), 0) /
            recentAttempts.length
          ).toFixed(1)
        )
      : null;

  // 4. SM-2 Due flashcards count
  const dueCards = getDueFlashcards(Array.isArray(flashcards) ? flashcards : [], now);

  // 5. Roadmap & Milestones
  const nextLesson = pickNextRecommendedLesson(roadmap);
  const milestones = (Array.isArray(events) ? events : [])
    .filter(
      (e) =>
        e &&
        e.kind === 'deadline' &&
        String(e.course || '').trim().toLowerCase() === resolvedCourseName.toLowerCase()
    )
    .map((e) => ({
      id: e.id,
      title: e.title,
      date: e.date,
      done: e.status === 'done',
    }))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  // 6. Adaptive Strategy & Next Action
  const adaptiveStrategy = selectAdaptiveStrategy({
    confidence,
    weakTopics,
    thrivingTopics,
    recentReviewAvg,
    latestReviewScore,
  });

  let nextRecommendation = null;
  if (weakTopics.length > 0) {
    nextRecommendation = {
      concept: weakTopics[0].name,
      why: `Mastery is ${Math.round(weakTopics[0].mastery_score * 100)}% (below 60% threshold) — reinforce with analogies & a quick recall check.`,
    };
  } else if (dueCards.length > 0) {
    nextRecommendation = {
      concept: dueCards[0].topic || dueCards[0].front || resolvedCourseName,
      why: `${dueCards.length} spaced-repetition flashcard(s) are due for review now.`,
    };
  } else if (nextLesson) {
    nextRecommendation = {
      concept: nextLesson.title,
      why: `Next highest-priority roadmap lesson (Week ${nextLesson.week_number}, priority #${nextLesson.priority_rank}).`,
    };
  }

  const adaptiveActions = [];
  if (weakTopics.length > 0) {
    adaptiveActions.push({
      action: 'scaffold_weak_concepts',
      priority: 'high',
      targets: weakTopics.slice(0, 3).map((t) => t.name),
      guidance: 'Break concepts down with intuitive analogies, worked examples, and quick comprehension checks.',
    });
  }
  if (dueCards.length > 0) {
    adaptiveActions.push({
      action: 'review_due_flashcards',
      priority: 'medium',
      count: dueCards.length,
      guidance: `Review ${dueCards.length} overdue SM-2 flashcard(s) to prevent forgetting.`,
    });
  }
  if (adaptiveStrategy === 'accelerate' && nextLesson) {
    adaptiveActions.push({
      action: 'advance_milestone',
      priority: 'normal',
      target_lesson_id: nextLesson.lesson_id,
      guidance: `Learner is thriving — challenge with synthesis questions and progress through "${nextLesson.title}".`,
    });
  }

  // Compute strictly monotonic blended readiness across roadmap progress, BKT concept mastery, reviews, and flashcards (R-06)
  const roadmapLessons = Array.isArray(roadmap?.lessons) ? roadmap.lessons : [];
  const doneRoadmapLessons = roadmapLessons.filter((l) => l.status === 'done').length;
  const practicedConcepts = concepts.filter((c) => c.p_known !== undefined);
  const masteryPct = practicedConcepts.length > 0
    ? Math.round((practicedConcepts.reduce((sum, c) => sum + Number(c.mastery_score || 0), 0) / practicedConcepts.length) * 100)
    : null;
  const allFlashcards = Array.isArray(flashcards) ? flashcards : [];
  const reviewedCardsCount = allFlashcards.filter((c) => Number(c.repetitions || 0) > 0).length;
  const readinessPercent = computeBlendedReadinessPercent({
    doneLessons: doneRoadmapLessons,
    totalLessons: roadmapLessons.length,
    masteryPct,
    recentReviewAvg,
    reviewedCards: reviewedCardsCount,
    totalCards: allFlashcards.length,
  });

  const questionsAnswered = (Array.isArray(reviewHistory) ? reviewHistory : []).reduce(
    (sum, r) => sum + Math.max(1, Number(r.total || r.count || 1)),
    0
  );

  return {
    user_id: userId,
    course_id: resolvedCourseId,
    course: resolvedCourseName,
    confidence,
    readiness_percent: readinessPercent,
    questions_answered: questionsAnswered,
    reviewed_flashcards_count: reviewedCardsCount,
    adaptive_strategy: adaptiveStrategy,
    recent_review_avg: recentReviewAvg,
    recent_review_count: recentAttempts.length,
    due_flashcards_count: dueCards.length,
    weak_topics: weakTopics,
    decaying_topics: decayingTopics,
    active_misconceptions: activeMisconceptions,
    in_progress_topics: inProgressTopics,
    thriving_topics: thrivingTopics,
    concepts,
    milestones,
    next_recommended_lesson: nextLesson,
    next: nextRecommendation,
    adaptive_actions: adaptiveActions,
  };
}

/**
 * Formats an `AdaptiveLearnerProfile` into a concise, deterministic system-prompt directive
 * injected into `context_hydrator.js` so the LLM adapts its pedagogy on every turn.
 *
 * @param {Object|null} profile
 * @returns {string|null}
 */
export function formatAdaptivePromptBlock(profile) {
  if (!profile || !profile.course) return null;

  const decaying = Array.isArray(profile.decaying_topics) ? profile.decaying_topics : [];
  const misconceptions = Array.isArray(profile.active_misconceptions) ? profile.active_misconceptions : [];

  const hasSignals =
    profile.weak_topics.length > 0 ||
    decaying.length > 0 ||
    misconceptions.length > 0 ||
    profile.thriving_topics.length > 0 ||
    profile.due_flashcards_count > 0 ||
    profile.confidence !== 3 ||
    profile.recent_review_avg !== null;

  if (!hasSignals) return null;

  const strategyDirective =
    profile.adaptive_strategy === 'scaffold'
      ? 'STRATEGY=SCAFFOLD: Use simple analogies, step-by-step breakdowns, and reinforce weak topics.'
      : profile.adaptive_strategy === 'accelerate'
        ? 'STRATEGY=ACCELERATE: Skip basics, pose synthesis/edge-case challenges, advance active lesson.'
        : 'STRATEGY=BALANCED: Clear explanation + targeted recall check.';

  const parts = [
    `ADAPTIVE LEARNER PROFILE (${profile.course}, confidence=${profile.confidence}/5):`,
    strategyDirective,
    profile.weak_topics.length > 0
      ? `Weak(<60%): ${profile.weak_topics.slice(0, 3).map((t) => `${t.name} (${Math.round(t.mastery_score * 100)}%)`).join(', ')}.`
      : null,
    decaying.length > 0
      ? `Decaying: ${decaying.slice(0, 2).map((t) => `${t.name} ${Math.round((t.retention ?? 0.5) * 100)}%`).join(', ')}.`
      : null,
    misconceptions.length > 0
      ? `Active misconceptions: ${misconceptions.slice(0, 2).map((m) => `${m.concept}: ${m.detail}`).join(' | ')}.`
      : null,
    profile.thriving_topics.length > 0
      ? `Thriving topics: ${profile.thriving_topics.slice(0, 3).map((t) => t.name).join(', ')}.`
      : null,
    profile.recent_review_avg !== null
      ? `ReviewAvg=${profile.recent_review_avg}%.`
      : null,
    profile.due_flashcards_count > 0
      ? `${profile.due_flashcards_count} flashcard(s) are currently due.`
      : null,
    profile.next_recommended_lesson
      ? `NextLesson: "${profile.next_recommended_lesson.title}" (#${profile.next_recommended_lesson.priority_rank}).`
      : null,
  ];

  return parts.filter(Boolean).join(' ');
}

/**
 * Closed-loop updater: persists mastery outcomes from reviews, quizzes, or quick checks into
 * the Knowledge Graph (`featureStore` + `knowledgeGraphEngine`) and dynamically re-ranks
 * the course's `roadmap_lessons` priorities via Module 6 (`rankRoadmapPriorities`).
 *
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} params.courseTag
 * @param {Array<{ id?: string, title?: string, score: number, node_type?: string }>} [params.topicOutcomes=[]]
 * @param {Object|null} [params.featureStore=null]
 * @param {Object|null} [params.knowledgeGraphEngine=null]
 */
export async function applyAdaptiveMasteryUpdate({
  userId,
  courseTag,
  topicOutcomes = [],
  featureStore = null,
  knowledgeGraphEngine = null,
}) {
  if (!userId || !courseTag || !Array.isArray(topicOutcomes) || topicOutcomes.length === 0) {
    return { updated_nodes: [], weak_topics: [], thriving_topics: [], reranked_lessons: null };
  }

  const course =
    featureStore && typeof featureStore.getCourse === 'function'
      ? await featureStore.getCourse(userId, courseTag)
      : null;
  const resolvedCourseName = course?.name || String(courseTag).trim();
  const resolvedCourseId = course?.id || null;

  const updatedNodes = [];
  const masteryById = {};
  const masteryByTitleLower = new Map();
  const weakTopics = [];
  const thrivingTopics = [];

  for (const outcome of topicOutcomes) {
    if (!outcome) continue;
    const rawScore = Number(outcome.score ?? 0);
    const score = Number(Math.max(0.05, Math.min(1, rawScore)).toFixed(2));
    const title = String(outcome.title || outcome.concept || outcome.id || 'Concept').trim();
    const nodeId = String(
      outcome.id || conceptNodeId(resolvedCourseName, title)
    );
    const statusTag =
      score >= THRIVING_MASTERY_THRESHOLD
        ? 'thriving'
        : score < WEAK_MASTERY_THRESHOLD
          ? 'needs_focus'
          : 'in_progress';

    const nodeRecord = {
      id: nodeId,
      node_type: outcome.node_type || NODE_TYPES.TOPIC,
      title,
      course_tag: resolvedCourseName,
      mastery_score: score,
      status_tag: statusTag,
    };

    if (knowledgeGraphEngine && typeof knowledgeGraphEngine.getManager === 'function') {
      await knowledgeGraphEngine.getManager().upsertEntities({
        userId,
        courseTag: resolvedCourseName,
        nodes: [nodeRecord],
      });
    } else if (featureStore && typeof featureStore.setNodeMastery === 'function') {
      await featureStore.setNodeMastery(userId, nodeId, score, {
        title,
        course_tag: resolvedCourseName,
        node_type: nodeRecord.node_type,
        status_tag: statusTag,
      });
    }

    updatedNodes.push(nodeRecord);
    masteryById[nodeId] = score;
    masteryByTitleLower.set(title.toLowerCase(), score);
    if (score < WEAK_MASTERY_THRESHOLD) weakTopics.push({ id: nodeId, title, mastery_score: score });
    else if (score >= THRIVING_MASTERY_THRESHOLD) thrivingTopics.push({ id: nodeId, title, mastery_score: score });
  }

  // Dynamically re-rank roadmap lesson priorities so weak lessons bubble up to priority_rank = 1
  let rerankedLessons = null;
  if (featureStore && typeof featureStore.getNotebookRoadmap === 'function') {
    const roadmap = await featureStore.getNotebookRoadmap(userId, resolvedCourseId || resolvedCourseName);
    if (roadmap && Array.isArray(roadmap.lessons) && roadmap.lessons.length > 0) {
      const lessonMasteryMap = {};
      for (const lesson of roadmap.lessons) {
        const lid = String(lesson.lesson_id || lesson.id);
        const titleLower = String(lesson.title || '').toLowerCase();
        if (masteryById[lid] !== undefined) {
          lessonMasteryMap[lid] = masteryById[lid];
        } else if (masteryByTitleLower.has(titleLower)) {
          lessonMasteryMap[lid] = masteryByTitleLower.get(titleLower);
        } else {
          // Match partial title containment (e.g. concept "GLSL Shaders" inside lesson "Week 2: GLSL Shaders")
          for (const [tKey, tScore] of masteryByTitleLower.entries()) {
            if (tKey.length >= 4 && (titleLower.includes(tKey) || tKey.includes(titleLower))) {
              lessonMasteryMap[lid] = tScore;
              break;
            }
          }
        }
      }

      const ranked = rankRoadmapPriorities(
        roadmap.lessons.map((l) => {
          const lid = String(l.lesson_id || l.id);
          return {
            ...l,
            id: lid,
            mastery_score:
              lessonMasteryMap[lid] !== undefined
                ? lessonMasteryMap[lid]
                : l.status === 'done'
                  ? 0.9
                  : Number(l.mastery_score ?? 0.5),
          };
        }),
        { masteryByTopicId: lessonMasteryMap }
      );

      const rankByLessonId = new Map(ranked.map((r) => [String(r.id), r]));
      const updatedRoadmapLessons = roadmap.lessons.map((l) => {
        const lid = String(l.lesson_id || l.id);
        const r = rankByLessonId.get(lid);
        return r
          ? {
              ...l,
              priority_rank: r.priority_rank,
              mastery_score: r.mastery_score,
              status_tag: r.status_tag,
            }
          : l;
      });

      await featureStore.saveNotebookRoadmap(userId, roadmap.course_id, {
        ...roadmap,
        lessons: updatedRoadmapLessons,
      });

      rerankedLessons = ranked.map((r) => ({
        lesson_id: r.id,
        title: r.title,
        priority_rank: r.priority_rank,
        mastery_score: r.mastery_score,
        status_tag: r.status_tag,
      }));
    }
  }

  return {
    updated_nodes: updatedNodes,
    weak_topics: weakTopics,
    thriving_topics: thrivingTopics,
    reranked_lessons: rerankedLessons,
  };
}
