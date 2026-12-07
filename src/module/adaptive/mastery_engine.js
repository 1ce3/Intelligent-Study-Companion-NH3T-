/**
 * Difficulty-Aware Bayesian Knowledge Tracing (BKT), Ebbinghaus Forgetting Curve & Misconception Engine
 * Path: src/module/adaptive/mastery_engine.js
 *
 * Pure deterministic algorithms (0 LLM tokens, zero external dependencies).
 * See docs/adaptive_learning_and_quizzes_spec.md for formulas, parameters, and academic references:
 * - Corbett & Anderson (1994) BKT + Pardos & Heffernan (2011) KT-IDEM difficulty tiers
 * - Ebbinghaus (1885) / Settles & Meeder (2016) Half-Life memory decay
 * - Cognitive Diagnosis misconception tagging
 */

export const MASTERY_FLOOR = 0.15;
export const MASTERY_MIN = 0.05;
export const MASTERY_MAX = 0.99;
export const WEAK_THRESHOLD = 0.6;
export const THRIVING_THRESHOLD = 0.85;
export const DEFAULT_STABILITY_DAYS = 2.0;
export const MAX_STABILITY_DAYS = 180.0;
export const TARGET_RETENTION = 0.75;

/**
 * Difficulty-modulated BKT parameters:
 * - difficulty 1 ('easy'): Recall (higher guess, lower slip)
 * - difficulty 2 ('medium'): Understand (balanced)
 * - difficulty 3 ('hard'): Apply / Analyze (very low guess, higher slip forgiveness)
 */
export const BKT_PARAMS = Object.freeze({
  1: Object.freeze({ label: 'easy', p_guess: 0.25, p_slip: 0.08, p_transit: 0.12, stability_mult: 1.0 }),
  2: Object.freeze({ label: 'medium', p_guess: 0.15, p_slip: 0.12, p_transit: 0.18, stability_mult: 1.35 }),
  3: Object.freeze({ label: 'hard', p_guess: 0.05, p_slip: 0.22, p_transit: 0.22, stability_mult: 1.7 }),
});

/** Maps numeric or string difficulty to canonical 1 | 2 | 3. */
export function normalizeDifficulty(difficulty = 2) {
  if (typeof difficulty === 'number') {
    if (difficulty <= 1) return 1;
    if (difficulty >= 3) return 3;
    return 2;
  }
  const s = String(difficulty || '').trim().toLowerCase();
  if (s === 'easy' || s === 'recall' || s === '1') return 1;
  if (s === 'hard' || s === 'apply' || s === 'analyze' || s === '3') return 3;
  return 2;
}

export function difficultyLabel(difficulty = 2) {
  return BKT_PARAMS[normalizeDifficulty(difficulty)].label;
}

/** Maps self-reported course confidence (1..5) to cold-start BKT prior P(L0). */
export function confidenceToInitialPrior(confidence = 3) {
  const c = Math.max(1, Math.min(5, Math.round(Number(confidence) || 3)));
  const map = { 1: 0.15, 2: 0.25, 3: 0.35, 4: 0.5, 5: 0.65 };
  return map[c] ?? 0.35;
}

/** Recommends question difficulty tier (1=easy, 2=medium, 3=hard) for a given effective mastery. */
export function recommendedDifficultyForMastery(effectiveMastery = 0.35) {
  const m = Number(effectiveMastery ?? 0.35);
  if (m < 0.45) return 1;
  if (m <= 0.75) return 2;
  return 3;
}

/** Creates a default concept mastery state record. */
export function createConceptMasteryRecord({
  conceptId,
  title = '',
  lessonId = null,
  initialPrior = 0.35,
  now = new Date(),
} = {}) {
  const iso = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const p = Number(Math.max(MASTERY_MIN, Math.min(MASTERY_MAX, Number(initialPrior) || 0.35)).toFixed(4));
  return {
    concept_id: String(conceptId || title || 'concept'),
    title: String(title || conceptId || 'Concept').trim(),
    lesson_id: lessonId || null,
    p_known: p,
    stability_days: DEFAULT_STABILITY_DAYS,
    last_reviewed_at: null,
    created_at: iso,
    attempts: 0,
    correct_count: 0,
    correct_streak: 0,
    unhinted_streak: 0,
    misconceptions: [],
    tested_out: false,
  };
}

/**
 * Computes Ebbinghaus exponential retention and current effective mastery at `now`.
 * R(dt) = exp(-dt / S)
 * M_eff = floor + (p_known - floor) * R(dt)
 */
export function computeMemoryRetention(record, now = new Date()) {
  const pKnown = Math.max(MASTERY_MIN, Math.min(MASTERY_MAX, Number(record?.p_known ?? 0.35)));
  const stability = Math.max(1.0, Math.min(MAX_STABILITY_DAYS, Number(record?.stability_days ?? DEFAULT_STABILITY_DAYS)));

  if (!record?.last_reviewed_at) {
    return {
      p_known: Number(pKnown.toFixed(4)),
      retention: 1,
      effective_mastery: Number(pKnown.toFixed(4)),
      days_elapsed: 0,
      stability_days: Number(stability.toFixed(2)),
      retention_risk: pKnown < WEAK_THRESHOLD ? 'high' : 'low',
      next_review_at: null,
    };
  }

  const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now));
  const lastMs = Date.parse(String(record.last_reviewed_at));
  const daysElapsed = Number.isFinite(nowMs) && Number.isFinite(lastMs)
    ? Math.max(0, (nowMs - lastMs) / 86_400_000)
    : 0;

  const retention = Math.exp(-daysElapsed / stability);
  const effective = pKnown > MASTERY_FLOOR
    ? MASTERY_FLOOR + (pKnown - MASTERY_FLOOR) * retention
    : pKnown;

  let retentionRisk = 'low';
  if (retention < 0.65 || effective < WEAK_THRESHOLD) retentionRisk = 'high';
  else if (retention < 0.82) retentionRisk = 'medium';

  const optimalDays = Math.max(0.5, -stability * Math.log(TARGET_RETENTION));
  const nextReviewMs = Number.isFinite(lastMs) ? lastMs + optimalDays * 86_400_000 : nowMs;

  return {
    p_known: Number(pKnown.toFixed(4)),
    retention: Number(retention.toFixed(4)),
    effective_mastery: Number(Math.max(MASTERY_MIN, Math.min(MASTERY_MAX, effective)).toFixed(4)),
    days_elapsed: Number(daysElapsed.toFixed(2)),
    stability_days: Number(stability.toFixed(2)),
    retention_risk: retentionRisk,
    next_review_at: new Date(nextReviewMs).toISOString(),
  };
}

/**
 * Classifies a wrong answer into a structured misconception tag (deterministic + AI snippet).
 */
export function classifyMisconception({ item = {}, graded = {}, studentAnswer = '' } = {}) {
  const type = String(item.type || '');
  const concept = String(item.concept || item.title || '').trim();
  const feedback = String(graded.feedback || graded.detail || '').trim();

  if (type === 'mcq' && Array.isArray(item.option_concepts)) {
    const idx = Number(studentAnswer);
    const confusedWith = Number.isInteger(idx) ? item.option_concepts[idx] : null;
    if (confusedWith && confusedWith.toLowerCase() !== concept.toLowerCase()) {
      return {
        type: 'concept_confusion',
        detail: `Confused "${concept}" with "${confusedWith}".`,
        confused_with: confusedWith,
      };
    }
  }
  if (type === 'truefalse') {
    return {
      type: 'definition_inversion',
      detail: feedback.slice(0, 180) || `Misidentified true/false property of "${concept}".`,
    };
  }
  if (graded.match_type === 'unit_mismatch' || /dimension mismatch|unit/i.test(feedback)) {
    return {
      type: 'unit_error',
      detail: feedback.slice(0, 180) || `Physical unit/dimension error on "${concept}".`,
    };
  }
  if (type === 'short' && /expected\s+"?\d/i.test(feedback)) {
    return {
      type: 'calculation_slip',
      detail: feedback.slice(0, 180),
    };
  }
  return {
    type: 'conceptual_gap',
    detail: (feedback || `Needs stronger grasp of "${concept}".`).slice(0, 180),
  };
}

/**
 * Applies one difficulty-aware BKT observation + forgetting-curve stability update + misconception update.
 *
 * @param {Object|null} existingRecord
 * @param {Object} obs
 * @param {boolean} obs.correct
 * @param {number|string} [obs.difficulty=2] - 1|2|3 or 'easy'|'medium'|'hard'
 * @param {string} [obs.questionType='mcq'] - 'mcq'|'truefalse'|'cloze'|'short'|'connect'
 * @param {number} [obs.hintsUsed=0] - 0, 1, or 2
 * @param {Object|null} [obs.misconception=null] - { type, detail, confused_with? }
 * @param {string} [obs.conceptId]
 * @param {string} [obs.title]
 * @param {string|null} [obs.lessonId]
 * @param {number} [obs.initialPrior=0.35]
 * @param {Date} [obs.now=new Date()]
 */
export function updateBktMastery(existingRecord, {
  correct,
  difficulty = 2,
  questionType = 'mcq',
  hintsUsed = 0,
  misconception = null,
  conceptId = null,
  title = '',
  lessonId = null,
  initialPrior = 0.35,
  now = new Date(),
} = {}) {
  const base = existingRecord
    ? { ...existingRecord, misconceptions: Array.isArray(existingRecord.misconceptions) ? [...existingRecord.misconceptions] : [] }
    : createConceptMasteryRecord({ conceptId, title, lessonId, initialPrior, now });

  if (title && !base.title) base.title = title;
  if (lessonId && !base.lesson_id) base.lesson_id = lessonId;

  // Start from current decayed effective mastery so forgetting is reflected before the new evidence
  const beforeMem = computeMemoryRetention(base, now);
  const prior = beforeMem.effective_mastery;

  const diffTier = normalizeDifficulty(difficulty);
  const cfg = BKT_PARAMS[diffTier];
  const hints = Math.max(0, Math.min(2, Number(hintsUsed) || 0));

  let pGuess = cfg.p_guess;
  if (questionType === 'truefalse') pGuess = Math.max(pGuess, 0.45);
  if (questionType === 'short') pGuess = Math.min(pGuess, 0.08);
  // Hint usage raises effective guess probability so passing after hints gives partial credit
  pGuess = Math.min(0.65, pGuess + hints * 0.15);

  const pSlip = cfg.p_slip;
  const pTransit = cfg.p_transit;

  let posterior;
  if (correct) {
    const num = prior * (1 - pSlip);
    const den = num + (1 - prior) * pGuess;
    posterior = den > 0 ? num / den : prior;
  } else {
    const num = prior * pSlip;
    const den = num + (1 - prior) * (1 - pGuess);
    posterior = den > 0 ? num / den : prior;
  }

  // Learning transition (feedback & retrieval practice move learner forward slightly)
  const pNew = Math.max(
    MASTERY_MIN,
    Math.min(MASTERY_MAX, posterior + (1 - posterior) * (correct ? pTransit : pTransit * 0.35))
  );

  // Stability update (Ebbinghaus / HLR)
  const oldStability = Math.max(1.0, Number(base.stability_days || DEFAULT_STABILITY_DAYS));
  let newStability;
  if (correct) {
    newStability = hints > 0
      ? Math.min(MAX_STABILITY_DAYS, oldStability * 1.25)
      : Math.min(MAX_STABILITY_DAYS, oldStability * (1.8 + 0.4 * cfg.stability_mult));
  } else {
    newStability = Math.max(1.0, oldStability * 0.45);
  }

  const nowIso = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  base.p_known = Number(pNew.toFixed(4));
  base.stability_days = Number(newStability.toFixed(2));
  base.last_reviewed_at = nowIso;
  base.attempts = Number(base.attempts || 0) + 1;

  if (correct) {
    base.correct_count = Number(base.correct_count || 0) + 1;
    base.correct_streak = Number(base.correct_streak || 0) + 1;
    base.unhinted_streak = hints === 0 ? Number(base.unhinted_streak || 0) + 1 : 0;
    // Clear active misconceptions after 2 consecutive unhinted correct answers
    if (base.unhinted_streak >= 2 && base.misconceptions.length > 0) {
      base.misconceptions = base.misconceptions.map((m) => ({ ...m, resolved: true, resolved_at: nowIso }));
    }
  } else {
    base.correct_streak = 0;
    base.unhinted_streak = 0;
    if (misconception && misconception.detail) {
      const mType = String(misconception.type || 'conceptual_gap');
      const mDetail = String(misconception.detail).trim().slice(0, 180);
      const existingIdx = base.misconceptions.findIndex(
        (m) => !m.resolved && m.type === mType && m.detail.toLowerCase() === mDetail.toLowerCase()
      );
      if (existingIdx >= 0) {
        base.misconceptions[existingIdx] = {
          ...base.misconceptions[existingIdx],
          count: Number(base.misconceptions[existingIdx].count || 1) + 1,
          last_seen_at: nowIso,
        };
      } else {
        base.misconceptions.unshift({
          type: mType,
          detail: mDetail,
          ...(misconception.confused_with ? { confused_with: misconception.confused_with } : {}),
          count: 1,
          resolved: false,
          last_seen_at: nowIso,
        });
        base.misconceptions = base.misconceptions.slice(0, 5);
      }
    }
  }

  const afterMem = computeMemoryRetention(base, now);
  return {
    record: base,
    before: beforeMem,
    after: afterMem,
    delta: Number((afterMem.effective_mastery - beforeMem.effective_mastery).toFixed(4)),
    difficulty_tier: diffTier,
  };
}

/**
 * Computes topic urgency score in [0, 1] for prioritizing quizzes, CAT selection, and weekly planner slots.
 * Urgency(c) = 0.45*(1 - M_eff) + 0.30*(1 - R) + 0.15*I[active_misconception] + 0.10*I[near_deadline]
 */
export function computeTopicUrgency(record, { nearDeadline = false, now = new Date() } = {}) {
  const mem = computeMemoryRetention(record, now);
  const hasActiveMisconception = Array.isArray(record?.misconceptions)
    && record.misconceptions.some((m) => m && !m.resolved);
  const urgency =
    0.45 * (1 - mem.effective_mastery) +
    0.30 * (1 - mem.retention) +
    0.15 * (hasActiveMisconception ? 1 : 0) +
    0.10 * (nearDeadline ? 1 : 0);
  return {
    urgency: Number(Math.max(0, Math.min(1, urgency)).toFixed(4)),
    ...mem,
    has_misconception: hasActiveMisconception,
  };
}

/** Returns active (unresolved) misconceptions across a course's mastery map, sorted by recency & frequency. */
export function getActiveMisconceptions(courseMasteryMap = {}, limit = 5) {
  const out = [];
  for (const rec of Object.values(courseMasteryMap || {})) {
    if (!rec || !Array.isArray(rec.misconceptions)) continue;
    for (const m of rec.misconceptions) {
      if (!m || m.resolved) continue;
      out.push({
        concept_id: rec.concept_id,
        concept: rec.title,
        type: m.type,
        detail: m.detail,
        confused_with: m.confused_with || null,
        count: Number(m.count || 1),
        last_seen_at: m.last_seen_at || rec.last_reviewed_at || null,
      });
    }
  }
  out.sort((a, b) => (b.count - a.count) || String(b.last_seen_at || '').localeCompare(String(a.last_seen_at || '')));
  return out.slice(0, limit);
}

/** Classifies a concept mastery record into UI/graph status tags. */
export function masteryStatusTag(record, now = new Date()) {
  const mem = computeMemoryRetention(record, now);
  if (!record || (record.attempts === 0 && !record.tested_out && !record.last_reviewed_at)) {
    return mem.effective_mastery >= THRIVING_THRESHOLD ? 'thriving' : 'not_started';
  }
  if (mem.effective_mastery < WEAK_THRESHOLD) return 'needs_focus';
  if (mem.retention_risk === 'high' && mem.p_known >= WEAK_THRESHOLD) return 'decaying';
  if (mem.effective_mastery >= THRIVING_THRESHOLD) return 'thriving';
  return 'in_progress';
}
