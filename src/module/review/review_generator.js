/**
 * 3-Trigger Review & Testing Engine (Pre-Lesson Check-in, Planned Test, User-Choice / Defined-Ratio Mix)
 * Path: src/module/review/review_generator.js
 *
 * - Trigger 1: Pre-lesson roadmap check-in (< 10 mins, tests completed prerequisite lessons before a new lesson).
 * - Trigger 2: Planned tests scheduled in the roadmap / weekly plan.
 * - Trigger 3: User-initiated review — pick a specific form (`mcq`, `truefalse`, `short`, `connect`, `flashcards`)
 *              OR `mix` with a defined ratio (default: 50% MCQ/TF, 25% Matching/Connect, 25% Short Answer).
 * - Uses Module 7 `checkSubjectAnswerEquivalence` for deterministic STEM grading & `calculateNextFlashcardReview` (SM-2).
 */

import { randomUUID, createHash } from 'node:crypto';
import { checkSubjectAnswerEquivalence } from '../study_and_gamification/quiz_and_diagnostic.js';
import { prepareFlashcardDeck } from '../study_and_gamification/flashcard_srs.js';

function deterministicShuffle(arr, seedStr) {
  const out = [...arr];
  const hash = createHash('sha256').update(String(seedStr)).digest();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = hash[i % hash.length] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const DEFAULT_MIX_RATIO = Object.freeze({
  mcq: 0.5,
  connect: 0.25,
  short: 0.25,
});

/**
 * Computes exact question counts per form given total `count` and a defined `ratio`.
 */
export function allocateMixCounts(count = 8, ratio = DEFAULT_MIX_RATIO) {
  const total = Math.max(1, Math.min(30, Number(count) || 8));
  const rMcq = Math.max(0, Number(ratio?.mcq ?? DEFAULT_MIX_RATIO.mcq));
  const rConn = Math.max(0, Number(ratio?.connect ?? DEFAULT_MIX_RATIO.connect));
  const rShort = Math.max(0, Number(ratio?.short ?? DEFAULT_MIX_RATIO.short));
  const sum = rMcq + rConn + rShort || 1;

  const mcq = Math.max(0, Math.round((total * rMcq) / sum));
  const connect = Math.max(0, Math.round((total * rConn) / sum));
  const short = Math.max(0, total - mcq - connect);
  return { mcq, connect, short };
}

function buildItemsFromFacts(facts, form, count, ratio) {
  const pool = facts.length
    ? facts
    : [{ title: 'Core Concept', theory: 'Key foundational principle of the course.', formula: null }];

  if (form === 'flashcards') {
    const cards = Array.from({ length: count }, (_, i) => {
      const f = pool[i % pool.length];
      return {
        front: `Explain: ${f.title}`,
        back: f.formula ? `${f.theory} (Formula: ${f.formula})` : f.theory,
        difficulty: 'medium',
      };
    });
    return prepareFlashcardDeck({ userId: 'review', courseTag: 'GENERAL', topic: 'Review', cards });
  }

  const makeMcq = (f, idx) => {
    const distractors = pool
      .filter((x) => x.title !== f.title)
      .slice(0, 3)
      .map((x) => x.theory.slice(0, 120));
    while (distractors.length < 3) {
      distractors.push(`Unrelated concept definition #${distractors.length + 1}`);
    }
    const tagged = [
      { text: f.theory.slice(0, 120), isCorrect: true },
      ...distractors.map((d) => ({ text: d, isCorrect: false })),
    ];
    const shuffled = deterministicShuffle(tagged, `mcq:${f.title}:${idx}`);
    const answerIndex = shuffled.findIndex((o) => o.isCorrect);
    return {
      id: `q_mcq_${idx + 1}`,
      type: 'mcq',
      concept: f.title,
      question: `Which statement best describes "${f.title}"?`,
      options: shuffled.map((o) => o.text),
      answer_index: answerIndex,
      explanation: f.theory,
    };
  };

  const makeTrueFalse = (f, idx) => {
    const alt = pool.find((x) => x.title !== f.title && x.theory !== f.theory);
    const makeFalse = Boolean(alt) && idx % 2 === 1;
    const shownTheory = makeFalse ? alt.theory.slice(0, 140) : f.theory.slice(0, 140);
    return {
      id: `q_tf_${idx + 1}`,
      type: 'truefalse',
      concept: f.title,
      question: `True or False: ${f.title} — ${shownTheory}`,
      answer: !makeFalse,
      explanation: makeFalse
        ? `False — that statement describes "${alt.title}". "${f.title}" actually means: ${f.theory}`
        : f.theory,
    };
  };

  const makeShort = (f, idx) => ({
    id: `q_short_${idx + 1}`,
    type: 'short',
    concept: f.title,
    question: f.formula
      ? `Write the formula or value for "${f.title}".`
      : `Briefly explain "${f.title}" in your own words.`,
    expected_answer: f.formula || f.theory,
    explanation: f.formula ? `Expected: ${f.formula}` : f.theory,
  });

  const makeConnect = (idx) => {
    const slice = pool.slice(0, Math.min(4, Math.max(2, pool.length)));
    const terms = slice.map((f) => f.title);
    const taggedMeanings = slice.map((f, origIdx) => ({
      origIdx,
      text: f.theory.slice(0, 100),
    }));
    let shuffled = deterministicShuffle(taggedMeanings, `conn:${terms.join('|')}:${idx}`);
    // Avoid identity permutation when there are >= 2 pairs
    if (shuffled.length >= 2 && shuffled.every((m, pos) => m.origIdx === pos)) {
      shuffled = [...shuffled.slice(1), shuffled[0]];
    }
    const meanings = shuffled.map((m) => m.text);
    const answer = terms.map((_, termIdx) => shuffled.findIndex((m) => m.origIdx === termIdx));
    return {
      id: `q_conn_${idx + 1}`,
      type: 'connect',
      concept: terms[0],
      question: 'Match each concept to its correct definition.',
      terms,
      meanings,
      answer,
    };
  };

  const items = [];
  if (form === 'mcq' || form === 'quiz') {
    for (let i = 0; i < count; i += 1) items.push(makeMcq(pool[i % pool.length], i));
  } else if (form === 'truefalse') {
    for (let i = 0; i < count; i += 1) items.push(makeTrueFalse(pool[i % pool.length], i));
  } else if (form === 'short') {
    for (let i = 0; i < count; i += 1) items.push(makeShort(pool[i % pool.length], i));
  } else if (form === 'connect') {
    for (let i = 0; i < Math.max(1, Math.min(count, 3)); i += 1) items.push(makeConnect(i));
  } else {
    // Defined-ratio mixed test
    const alloc = allocateMixCounts(count, ratio);
    let pIdx = 0;
    for (let i = 0; i < alloc.mcq; i += 1) items.push(makeMcq(pool[pIdx++ % pool.length], i));
    for (let i = 0; i < alloc.connect; i += 1) items.push(makeConnect(i));
    for (let i = 0; i < alloc.short; i += 1) items.push(makeShort(pool[pIdx++ % pool.length], i));
  }
  return items;
}

/**
 * Generates a Pre-Lesson Roadmap Check-in (< 10 minutes) covering completed prerequisite lessons.
 */
export function buildPreLessonCheckIn({ roadmap, nextLessonId = null, notes = [] }) {
  const lessons = roadmap?.lessons || [];
  const nextLesson =
    (nextLessonId && lessons.find((l) => l.lesson_id === nextLessonId)) ||
    lessons.find((l) => l.status !== 'done') ||
    null;

  const prereqIds = new Set(nextLesson?.prerequisite_ids || []);
  const completedPrereqs = lessons.filter(
    (l) => l.status === 'done' && (prereqIds.size === 0 || prereqIds.has(l.lesson_id))
  );

  const facts = [];
  for (const lesson of completedPrereqs.slice(-3)) {
    const note = notes.find((n) => n.id === lesson.summary_note_id || n.lesson_id === lesson.lesson_id);
    facts.push({
      title: note?.title || lesson.title,
      theory: note?.main_theory || note?.text || lesson.description || lesson.title,
      formula: note?.formulas?.[0] || null,
    });
  }

  if (facts.length === 0) {
    return {
      review_id: `pre_${randomUUID().slice(0, 8)}`,
      trigger: 'pre_lesson_checkin',
      required: false,
      estimated_minutes: 0,
      next_lesson: nextLesson ? { lesson_id: nextLesson.lesson_id, title: nextLesson.title } : null,
      items: [],
      message: 'No completed prerequisite lessons yet — you can jump straight into this lesson!',
    };
  }

  const items = buildItemsFromFacts(facts, 'mix', Math.min(4, facts.length + 1), { mcq: 0.5, connect: 0.25, short: 0.25 });
  return {
    review_id: `pre_${randomUUID().slice(0, 8)}`,
    trigger: 'pre_lesson_checkin',
    required: false,
    estimated_minutes: Math.min(8, items.length * 2),
    next_lesson: nextLesson ? { lesson_id: nextLesson.lesson_id, title: nextLesson.title } : null,
    prerequisites_tested: completedPrereqs.map((l) => l.title),
    items,
  };
}

/**
 * Generates a User-Initiated or Planned Review Set (single form OR defined-ratio mix).
 */
export function buildReviewSet({
  course = 'GENERAL',
  notes = [],
  roadmap = null,
  form = 'mix',
  count = 8,
  ratio = DEFAULT_MIX_RATIO,
  trigger = 'user_choice',
}) {
  const facts = [];
  for (const n of notes) {
    facts.push({
      title: n.title || n.text.slice(0, 48),
      theory: n.main_theory || n.text,
      formula: n.formulas?.[0] || null,
    });
  }
  for (const l of (roadmap?.lessons || []).filter((x) => x.status === 'done')) {
    if (!facts.some((f) => f.title === l.title)) {
      facts.push({ title: l.title, theory: l.description || l.title, formula: null });
    }
  }

  const safeCount = Math.max(1, Math.min(25, Number(count) || 8));
  const items = buildItemsFromFacts(facts, form, safeCount, ratio);
  const allocation = form === 'mix' ? allocateMixCounts(safeCount, ratio) : null;

  return {
    review_id: `rev_${randomUUID().slice(0, 8)}`,
    trigger,
    course,
    form,
    ratio: form === 'mix' ? ratio : null,
    allocation,
    items,
    created_at: new Date().toISOString(),
  };
}

/**
 * Deterministically grades a submitted review set (MCQ, True/False, Connect, and Subject-Checker Short Answer).
 */
export function gradeReviewSet({ items = [], answers = [] }) {
  let score = 0;
  const graded = [];

  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    const sub = answers[i];
    let correct = false;
    let detail = '';

    if (it.type === 'mcq') {
      correct = Number(sub) === Number(it.answer_index);
      detail = correct ? 'Correct option.' : `Expected option index ${it.answer_index}.`;
    } else if (it.type === 'truefalse') {
      correct = Boolean(sub) === Boolean(it.answer);
      detail = correct ? 'Correct.' : `Expected ${Boolean(it.answer)}.`;
    } else if (it.type === 'connect') {
      const expected = Array.isArray(it.answer) ? it.answer : [];
      const given = Array.isArray(sub) ? sub : [];
      const matches = expected.filter((val, idx) => Number(given[idx]) === Number(val)).length;
      correct = expected.length > 0 && matches === expected.length;
      detail = `Matched ${matches}/${expected.length} pairs.`;
    } else if (it.type === 'short') {
      const subj = checkSubjectAnswerEquivalence(sub, it.expected_answer);
      correct = subj.isCorrect;
      detail = subj.details;
    }

    if (correct) score += 1;
    graded.push({
      id: it.id,
      type: it.type,
      concept: it.concept,
      correct,
      detail,
      explanation: it.explanation || '',
    });
  }

  const total = items.length;
  const percent = total ? Math.round((score / total) * 100) : 0;
  return { score, total, percent, graded };
}
