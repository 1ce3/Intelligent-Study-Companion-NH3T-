/**
 * Module 7.1: Spaced-Repetition Flashcard Scheduler (SRS) & Deck Manager
 * Path: ./study_and_gamification/flashcard_srs.js
 *
 * Implements Section 4 Table #5 (`flashcards` table) and Spaced Repetition (SM-2 inspired):
 * 1. Prepares newly generated AI flashcard decks with initial `next_review_at` timestamps
 *    based on card difficulty (`easy`, `medium`, `hard`).
 * 2. Calculates the next review interval, ease factor, and repetition count when a student
 *    reviews a card (`gradeFlashcardReview`).
 * 3. Filters and sorts due flashcards (`next_review_at <= now`) for quick review sessions.
 */

export const CARD_DIFFICULTIES = Object.freeze({
  EASY: 'easy',
  MEDIUM: 'medium',
  HARD: 'hard',
});

/**
 * Initial review intervals (in hours) when a card is first created by the AI.
 */
export const INITIAL_INTERVAL_HOURS = Object.freeze({
  [CARD_DIFFICULTIES.HARD]: 4,    // Review again in 4 hours
  [CARD_DIFFICULTIES.MEDIUM]: 24, // Review tomorrow
  [CARD_DIFFICULTIES.EASY]: 72,   // Review in 3 days
});

/**
 * Computes the next review timestamp (`next_review_at`), updated difficulty, interval days,
 * and ease factor using an SM-2 inspired spaced-repetition schedule.
 *
 * @param {Object} card - Existing flashcard `{ difficulty, interval_days, ease_factor, repetitions }`
 * @param {'again'|'hard'|'good'|'easy'} rating - Learner's self-rating or quiz outcome
 * @param {Date} [now=new Date()] - Reference timestamp
 * @returns {{ difficulty: string, interval_days: number, ease_factor: number, repetitions: number, next_review_at: string }}
 */
export function calculateNextFlashcardReview(card = {}, rating = 'good', now = new Date()) {
  const prevRepetitions = Math.max(0, Number(card.repetitions ?? 0));
  const prevIntervalDays = Math.max(0, Number(card.interval_days ?? 0));
  let easeFactor = Math.max(1.3, Number(card.ease_factor ?? 2.5));

  let nextIntervalDays = 1;
  let nextRepetitions = prevRepetitions + 1;
  let nextDifficulty = CARD_DIFFICULTIES.MEDIUM;

  if (rating === 'again') {
    nextRepetitions = 0;
    nextIntervalDays = 0.1; // ~2.4 hours
    easeFactor = Math.max(1.3, easeFactor - 0.2);
    nextDifficulty = CARD_DIFFICULTIES.HARD;
  } else if (rating === 'hard') {
    nextIntervalDays = prevIntervalDays === 0 ? 0.5 : Math.max(1, prevIntervalDays * 1.2);
    easeFactor = Math.max(1.3, easeFactor - 0.15);
    nextDifficulty = CARD_DIFFICULTIES.HARD;
  } else if (rating === 'easy') {
    nextIntervalDays = prevIntervalDays === 0 ? 3 : Math.max(3, prevIntervalDays * easeFactor * 1.3);
    easeFactor = Math.min(3.0, easeFactor + 0.15);
    nextDifficulty = CARD_DIFFICULTIES.EASY;
  } else {
    // 'good'
    if (prevRepetitions === 0) {
      nextIntervalDays = 1;
    } else if (prevRepetitions === 1) {
      nextIntervalDays = 3;
    } else {
      nextIntervalDays = Math.max(2, prevIntervalDays * easeFactor);
    }
    nextDifficulty = CARD_DIFFICULTIES.MEDIUM;
  }

  const nextReviewMs = now.getTime() + Math.round(nextIntervalDays * 24 * 60 * 60 * 1000);

  return {
    difficulty: nextDifficulty,
    interval_days: Number(nextIntervalDays.toFixed(2)),
    ease_factor: Number(easeFactor.toFixed(2)),
    repetitions: nextRepetitions,
    next_review_at: new Date(nextReviewMs).toISOString(),
  };
}

/**
 * Normalizes and schedules a newly generated deck of flashcards from the AI (`create_flashcards`).
 *
 * @param {Object} params
 * @param {string} params.userId - Verified user UUID
 * @param {string} params.courseTag - Course identifier (e.g. "CS301")
 * @param {string} params.topic - Deck topic title
 * @param {Array<Object>} params.cards - Raw cards `[{ front, back, difficulty }]`
 * @param {Date} [params.now=new Date()]
 * @returns {Array<Object>} Normalized flashcard records ready for PostgreSQL & UI widget
 */
export function prepareFlashcardDeck({
  userId,
  courseTag = 'GENERAL',
  topic = 'General Study',
  cards = [],
  now = new Date(),
}) {
  if (!userId) {
    throw new Error('prepareFlashcardDeck requires a verified userId.');
  }

  return (Array.isArray(cards) ? cards : []).map((rawCard, idx) => {
    const difficulty = Object.values(CARD_DIFFICULTIES).includes(rawCard.difficulty)
      ? rawCard.difficulty
      : CARD_DIFFICULTIES.MEDIUM;

    const initialHours = INITIAL_INTERVAL_HOURS[difficulty] ?? 24;
    const nextReviewAt =
      rawCard.next_review_at ||
      new Date(now.getTime() + initialHours * 60 * 60 * 1000).toISOString();

    return {
      id: rawCard.id || rawCard.card_id || `fc_${now.getTime()}_${idx + 1}`,
      user_id: userId,
      course_tag: courseTag,
      topic,
      front: String(rawCard.front || rawCard.front_text || '').trim(),
      back: String(rawCard.back || rawCard.back_text || '').trim(),
      front_text: String(rawCard.front || rawCard.front_text || '').trim(),
      back_text: String(rawCard.back || rawCard.back_text || '').trim(),
      difficulty,
      interval_days: Number((initialHours / 24).toFixed(2)),
      ease_factor: 2.5,
      repetitions: 0,
      next_review_at: nextReviewAt,
      created_at: now.toISOString(),
      ...(rawCard.source_citation ? { source_citation: String(rawCard.source_citation) } : {}),
      ...(rawCard.source_file ? { source_file: String(rawCard.source_file) } : {}),
      ...(rawCard.page != null ? { page: Number(rawCard.page) || rawCard.page } : {}),
      ...(rawCard.source_id ? { source_id: String(rawCard.source_id) } : {}),
      ...(rawCard.concept_id ? { concept_id: String(rawCard.concept_id) } : {}),
      ...(rawCard.lesson_id ? { lesson_id: String(rawCard.lesson_id) } : {}),
    };
  });
}

/**
 * Filters a user's flashcards for cards due for review (`next_review_at <= referenceDate`),
 * ordered with `hard` cards and most overdue cards first.
 *
 * @param {Array<Object>} cards
 * @param {Date} [referenceDate=new Date()]
 * @returns {Array<Object>}
 */
export function getDueFlashcards(cards = [], referenceDate = new Date()) {
  const refMs = referenceDate.getTime();
  const difficultyPriority = { hard: 1, medium: 2, easy: 3 };

  return (Array.isArray(cards) ? cards : [])
    .filter((card) => {
      if (!card.next_review_at) return true;
      const dueMs = Date.parse(card.next_review_at);
      return Number.isNaN(dueMs) || dueMs <= refMs;
    })
    .sort((a, b) => {
      const prioA = difficultyPriority[a.difficulty] || 2;
      const prioB = difficultyPriority[b.difficulty] || 2;
      if (prioA !== prioB) return prioA - prioB;
      return Date.parse(a.next_review_at || 0) - Date.parse(b.next_review_at || 0);
    });
}