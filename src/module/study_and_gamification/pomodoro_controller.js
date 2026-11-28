/**
 * [ARCHIVED / DEFERRED — 2026-11-27 Product Scope]
 * Pomodoro Focus Timer is currently disabled on the live server (`server.js` sets
 * `allowArchivedExecution: false` and `manage_focus_session` is excluded from LLM schemas).
 * Kept archived here for legacy contract test compatibility only.
 *
 * Module 7.4: Live Pomodoro Focus Controller & Unified Study/Gamification Engine
 * Path: ./study_and_gamification/pomodoro_controller.js
 *
 * Implements:
 * 1. Section 4 Table #6 (`focus_sessions` PostgreSQL table):
 *    Tracks `task_label`, `planned_minutes`, `completed_minutes`, `status` ('active' | 'completed' | 'abandoned').
 * 2. Section 5.D Client Command Event (`start_pomodoro` / `stop_pomodoro`):
 *    Triggers the Top-Bar Pomodoro Timer in the frontend via SSE.
 * 3. Section 6 REST Endpoint (`PATCH /api/v1/focus/{timer_id}`):
 *    `updateFocusSessionStatus({ userId, timerId, status, completedMinutes })`.
 * 4. Unified `createStudyAndGamificationEngine` factory that plugs directly into Module 5
 *    (`createToolRegistry({ studyGamificationEngine })`).
 */

import {
  prepareFlashcardDeck,
  calculateNextFlashcardReview,
  getDueFlashcards,
} from './flashcard_srs.js';
import {
  verifyQuizQuestionsWithSubjectChecker,
  gradeQuizAndAdjustStudyPlan,
  checkSubjectAnswerEquivalence,
} from './quiz_and_diagnostic.js';
import {
  createMinigameSession,
  scoreMinigameTurn,
} from './minigame_engine.js';

export const FOCUS_STATUSES = Object.freeze({
  ACTIVE: 'active',
  COMPLETED: 'completed',
  ABANDONED: 'abandoned',
});

/**
 * Creates a Pomodoro Focus Session Controller with in-memory fallback and `storagePort` sync.
 *
 * @param {Object} [storagePort=null] - Database adapter implementing `upsertFocusSession`
 * @returns {Object} PomodoroController instance
 */
export function createPomodoroController(storagePort = null) {
  const activeTimers = new Map();

  return {
    /**
     * Starts or stops a Pomodoro focus session (invoked by `manage_focus_session` tool).
     *
     * @param {Object} params
     * @param {string} params.userId - Verified user UUID
     * @param {'start'|'stop'} [params.action='start']
     * @param {number} [params.durationMinutes=25]
     * @param {string} [params.taskLabel='Focus Study Session']
     * @param {string} [params.timerId=null]
     * @returns {Promise<Object>} Focus session record + SSE `client_command`
     */
    async manageFocusSession({
      userId,
      action = 'start',
      durationMinutes = 25,
      taskLabel = 'Focus Study Session',
      timerId = null,
    }) {
      if (!userId) {
        throw new Error('manageFocusSession requires a verified userId.');
      }

      const normalizedAction = action === 'stop' ? 'stop' : 'start';
      const plannedMins = Math.max(1, Math.min(180, Number(durationMinutes ?? 25)));
      const resolvedTimerId = timerId || `timer_${Date.now()}`;
      const nowIso = new Date().toISOString();

      const status =
        normalizedAction === 'stop' ? FOCUS_STATUSES.COMPLETED : FOCUS_STATUSES.ACTIVE;

      const sessionRecord = {
        id: resolvedTimerId,
        user_id: userId,
        task_label: String(taskLabel || 'Focus Study Session').trim(),
        planned_minutes: plannedMins,
        completed_minutes: normalizedAction === 'stop' ? plannedMins : 0,
        status,
        started_at: nowIso,
        ended_at: normalizedAction === 'stop' ? nowIso : null,
      };

      activeTimers.set(resolvedTimerId, sessionRecord);

      if (storagePort && typeof storagePort.upsertFocusSession === 'function') {
        const saved = await storagePort.upsertFocusSession(sessionRecord);
        if (saved && saved.id) {
          sessionRecord.id = saved.id;
          activeTimers.set(saved.id, sessionRecord);
        }
      }

      const commandName = normalizedAction === 'stop' ? 'stop_pomodoro' : 'start_pomodoro';

      return {
        action: normalizedAction,
        session_timer_id: sessionRecord.id,
        duration_minutes: plannedMins,
        task_label: sessionRecord.task_label,
        status: sessionRecord.status,
        client_command: {
          command: commandName,
          session_timer_id: sessionRecord.id,
          duration_minutes: plannedMins,
          task_label: sessionRecord.task_label,
        },
      };
    },

    /**
     * Handles `PATCH /api/v1/focus/{timer_id}` to mark a timer as `completed` or `abandoned`.
     * Enforces ownership (`existing.user_id === userId`) to block ID spoofing.
     *
     * @param {Object} params
     * @param {string} params.userId - Verified user UUID from JWT
     * @param {string} params.timerId - Target timer ID
     * @param {'completed'|'abandoned'|'active'} params.status
     * @param {number} [params.completedMinutes]
     * @returns {Promise<Object>}
     */
    async updateFocusSessionStatus({ userId, timerId, status, completedMinutes = null }) {
      if (!userId || !timerId) {
        throw new Error('updateFocusSessionStatus requires both userId and timerId.');
      }

      const existing = activeTimers.get(timerId);
      if (existing && existing.user_id !== userId) {
        const forbiddenErr = new Error(
          `Forbidden: User ${userId} does not own focus session ${timerId}.`
        );
        forbiddenErr.statusCode = 403;
        throw forbiddenErr;
      }

      const normalizedStatus = Object.values(FOCUS_STATUSES).includes(status)
        ? status
        : FOCUS_STATUSES.COMPLETED;

      const updatedRecord = {
        ...(existing || {
          id: timerId,
          user_id: userId,
          task_label: 'Focus Study Session',
          planned_minutes: 25,
          started_at: new Date().toISOString(),
        }),
        status: normalizedStatus,
        completed_minutes:
          completedMinutes !== null
            ? Math.max(0, Number(completedMinutes))
            : normalizedStatus === FOCUS_STATUSES.COMPLETED
              ? existing?.planned_minutes ?? 25
              : existing?.completed_minutes ?? 0,
        ended_at:
          normalizedStatus === FOCUS_STATUSES.ACTIVE ? null : new Date().toISOString(),
      };

      activeTimers.set(timerId, updatedRecord);

      if (storagePort && typeof storagePort.upsertFocusSession === 'function') {
        await storagePort.upsertFocusSession(updatedRecord);
      }

      return updatedRecord;
    },

    getTimer(timerId) {
      return activeTimers.get(timerId) || null;
    },
  };
}

/**
 * Unified Module 7 Engine Factory (`studyGamificationEngine`).
 * Plugs directly into Module 5 (`createToolRegistry({ studyGamificationEngine })`)
 * and coordinates with Module 6 (`knowledgeGraphEngine`) when quiz diagnostics adjust roadmaps.
 *
 * @param {Object} [options={}]
 * @param {Object} [options.storagePort=null]
 * @param {Object} [options.knowledgeGraphEngine=null]
 * @returns {Object} StudyAndGamificationEngine instance
 */
export function createStudyAndGamificationEngine({
  storagePort = null,
  knowledgeGraphEngine = null,
} = {}) {
  const pomodoro = createPomodoroController(storagePort);

  return {
    // 7.1 Flashcard SRS methods
    async prepareFlashcardDeck(params) {
      return prepareFlashcardDeck(params);
    },
    calculateNextFlashcardReview,
    getDueFlashcards,

    // 7.2 Quiz, Subject Checker & Diagnostic Plan Adjuster methods
    verifyQuizQuestionsWithSubjectChecker,
    checkSubjectAnswerEquivalence,

    async gradeDiagnosticAndSyncRoadmap({
      userId,
      courseTag = 'GENERAL',
      quiz,
      submissions = [],
      roadmapNodes = [],
      daysUntilExam = 14,
    }) {
      const diagnostic = gradeQuizAndAdjustStudyPlan({ quiz, submissions });

      let updatedRoadmap = null;
      if (
        knowledgeGraphEngine &&
        typeof knowledgeGraphEngine.buildStudyRoadmap === 'function' &&
        roadmapNodes.length > 0
      ) {
        updatedRoadmap = await knowledgeGraphEngine.buildStudyRoadmap({
          userId,
          courseTag,
          topic: quiz?.topic || 'Updated Study Plan',
          nodes: roadmapNodes,
          masteryByTopicId: diagnostic.mastery_by_topic_id,
          daysUntilExam,
        });
      }

      return {
        ...diagnostic,
        updated_roadmap: updatedRoadmap,
      };
    },

    // 7.3 Minigame methods
    async startStudyMinigame(params) {
      return createMinigameSession(params);
    },
    scoreMinigameTurn,

    // 7.4 Pomodoro Focus Session methods
    async manageFocusSession(params) {
      return await pomodoro.manageFocusSession(params);
    },
    async updateFocusSessionStatus(params) {
      return await pomodoro.updateFocusSessionStatus(params);
    },
  };
}