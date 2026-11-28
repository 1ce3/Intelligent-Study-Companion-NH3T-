/**
 * [ARCHIVED / DEFERRED — 2026-11-27 Product Scope]
 * Study Minigames & XP leveling are currently disabled on the live server (`server.js` sets
 * `allowArchivedExecution: false` and `start_study_minigame` is excluded from LLM schemas).
 * Kept archived here for reference/legacy compatibility only.
 *
 * Module 7.3: Gamified Study Minigame Engine & Motivation Tracker
 * Path: ./study_and_gamification/minigame_engine.js
 *
 * Implements the Green & Blue Brainstorm Sticky Requirements:
 * - "Triển khai việc học thành dạng minigame để tăng động lực"
 *   (Turn studying into minigames to boost motivation).
 * - "When the learners have a little amount of time to learn: create fast quizzes, flashcards...
 *    monitor learner progress and motivate them."
 *
 * Supported Game Modes:
 * - `speed_match`      : 60-second rapid concept-to-definition matching with combo multipliers.
 * - `boss_quiz`        : High-stakes topic boss battle where each correct answer depletes Boss HP.
 * - `streak_challenge` : Survival streak mode where consecutive correct answers multiply XP.
 */

import { checkSubjectAnswerEquivalence } from './quiz_and_diagnostic.js';

export const MINIGAME_TYPES = Object.freeze({
  SPEED_MATCH: 'speed_match',
  BOSS_QUIZ: 'boss_quiz',
  STREAK_CHALLENGE: 'streak_challenge',
});

export const BASE_XP_PER_CORRECT = 25;
export const XP_PER_LEVEL = 250;

/**
 * Creates a new minigame session state and SSE `minigame_card` UI widget payload.
 *
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} [params.courseTag='GENERAL']
 * @param {string} params.topic
 * @param {'speed_match'|'boss_quiz'|'streak_challenge'} [params.gameType='speed_match']
 * @param {Array<Object>} [params.prompts=[]] - Optional `{ prompt, answer }` pairs
 * @returns {Object} Minigame session state + `ui_widget`
 */
export function createMinigameSession({
  userId,
  courseTag = 'GENERAL',
  topic = 'Quick Study Challenge',
  gameType = MINIGAME_TYPES.SPEED_MATCH,
  prompts = [],
}) {
  if (!userId) {
    throw new Error('createMinigameSession requires a verified userId.');
  }

  const normalizedType = Object.values(MINIGAME_TYPES).includes(gameType)
    ? gameType
    : MINIGAME_TYPES.SPEED_MATCH;

  const defaultPrompts =
    Array.isArray(prompts) && prompts.length > 0
      ? prompts
      : [
          { id: 'ch_1', prompt: `Core principle of ${topic}`, answer: 'Foundational concept' },
          { id: 'ch_2', prompt: `Key condition in ${topic}`, answer: 'Primary constraint' },
        ];

  const state = {
    game_id: `game_${Date.now()}`,
    user_id: userId,
    course_tag: courseTag,
    topic,
    game_type: normalizedType,
    status: 'active',
    time_limit_seconds: normalizedType === MINIGAME_TYPES.SPEED_MATCH ? 60 : 120,
    boss_hp: normalizedType === MINIGAME_TYPES.BOSS_QUIZ ? 100 : null,
    current_streak: 0,
    max_streak: 0,
    streak_multiplier: 1.0,
    xp_earned: 0,
    challenges: defaultPrompts,
    started_at: new Date().toISOString(),
  };

  return {
    ...state,
    ui_widget: {
      widget_type: 'minigame_card',
      game_type: state.game_type,
      state,
    },
  };
}

/**
 * Scores a player's turn/submission in an active minigame (using the Subject Checker
 * so equivalent math/unit answers count as hits!), updating combo streaks, Boss HP, and XP.
 *
 * @param {Object} gameState - Current minigame state object
 * @param {Object} turnInput - `{ challenge_id, submitted_answer, expected_answer, elapsed_ms }`
 * @returns {Object} Updated minigame state + motivational badge feedback
 */
export function scoreMinigameTurn(gameState, turnInput = {}) {
  if (!gameState || typeof gameState !== 'object') {
    throw new Error('scoreMinigameTurn requires a valid gameState object.');
  }

  const challenge =
    (gameState.challenges || []).find((c) => c.id === turnInput.challenge_id) || {};
  const expected = turnInput.expected_answer ?? challenge.answer ?? '';
  const submitted = turnInput.submitted_answer ?? '';

  const check = checkSubjectAnswerEquivalence(submitted, expected);
  const isHit = check.isCorrect;

  const nextStreak = isHit ? (gameState.current_streak || 0) + 1 : 0;
  const maxStreak = Math.max(gameState.max_streak || 0, nextStreak);
  const multiplier = Number(Math.min(3.0, 1.0 + Math.floor(nextStreak / 2) * 0.5).toFixed(1));

  // Speed bonus if answered under 5 seconds
  const speedBonus =
    isHit && Number(turnInput.elapsed_ms || 9999) < 5000 ? 10 : 0;
  const xpDelta = isHit ? Math.round(BASE_XP_PER_CORRECT * multiplier + speedBonus) : 0;
  const totalXp = (gameState.xp_earned || 0) + xpDelta;

  let nextBossHp = gameState.boss_hp;
  if (gameState.game_type === MINIGAME_TYPES.BOSS_QUIZ && nextBossHp !== null) {
    const damage = isHit ? Math.round(35 * multiplier) : 0;
    nextBossHp = Math.max(0, nextBossHp - damage);
  }

  const isVictory =
    gameState.game_type === MINIGAME_TYPES.BOSS_QUIZ && nextBossHp === 0;

  return {
    ...gameState,
    status: isVictory ? 'completed' : gameState.status,
    current_streak: nextStreak,
    max_streak: maxStreak,
    streak_multiplier: multiplier,
    xp_earned: totalXp,
    level_progress: Number(((totalXp % XP_PER_LEVEL) / XP_PER_LEVEL).toFixed(2)),
    boss_hp: nextBossHp,
    last_turn: {
      is_correct: isHit,
      match_type: check.matchType,
      xp_gained: xpDelta,
      motivational_message: isVictory
        ? 'Boss defeated! Outstanding mastery!'
        : isHit
          ? `Combo x${multiplier}! +${xpDelta} XP`
          : `Streak reset — review "${expected}" and keep going!`,
    },
  };
}