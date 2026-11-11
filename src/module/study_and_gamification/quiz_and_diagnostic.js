/**
 * Module 7.2: Practice Quiz Grader, Subject Checker Wrapper & Diagnostic Plan Adjuster
 * Path: ./study_and_gamification/quiz_and_diagnostic.js
 *
 * Responsibilities:
 * 1. Deterministic Subject Checker Wrapper (Math, Symbolic Algebra & Physics SI Units):
 *    - Pre-validates AI-generated quiz questions (`verifyQuizQuestionsWithSubjectChecker`)
 *      so hallucinated math/physics answer keys are caught or auto-corrected before saving.
 *    - Grades student answers (`checkSubjectAnswerEquivalence`) supporting:
 *        a) Numeric relative tolerance (e.g. `9.8` vs `9.81` within ±1%).
 *        b) Physics SI Unit conversions (e.g. `0.5 kN === 500 N`, `2 km === 2000 m`, `1.5 kJ === 1500 J`).
 *        c) Single-variable algebraic equivalence (e.g. `2*x + 4 === 2*(x + 2)`).
 * 2. Diagnostic Test Grader & Study Plan Adjuster (`gradeQuizAndAdjustStudyPlan`):
 *    - Identifies `weak_topics` (`score < 0.6`) and `thriving_topics` (`score >= 0.85`).
 *    - Recommends deeper/friendlier examples & visualizations for weak areas (Blue Sticky).
 *    - Triggers dynamic roadmap re-ranking via Module 6 (`roadmap_ranker.js`) if connected.
 */

/**
 * Conversion table to base SI units for Physics / Engineering unit equivalence checking.
 */
export const SI_UNIT_CONVERSIONS = Object.freeze({
  // Force (Base: N)
  n: { dimension: 'force', factor: 1 },
  kn: { dimension: 'force', factor: 1000 },
  mn: { dimension: 'force', factor: 1e6 },
  // Length / Distance (Base: m)
  mm: { dimension: 'length', factor: 0.001 },
  cm: { dimension: 'length', factor: 0.01 },
  m: { dimension: 'length', factor: 1 },
  km: { dimension: 'length', factor: 1000 },
  // Mass (Base: kg)
  mg: { dimension: 'mass', factor: 1e-6 },
  g: { dimension: 'mass', factor: 0.001 },
  kg: { dimension: 'mass', factor: 1 },
  // Energy / Work (Base: J)
  j: { dimension: 'energy', factor: 1 },
  kj: { dimension: 'energy', factor: 1000 },
  mj: { dimension: 'energy', factor: 1e6 },
  // Power (Base: W)
  w: { dimension: 'power', factor: 1 },
  kw: { dimension: 'power', factor: 1000 },
  // Time (Base: s)
  ms: { dimension: 'time', factor: 0.001 },
  s: { dimension: 'time', factor: 1 },
  min: { dimension: 'time', factor: 60 },
  hr: { dimension: 'time', factor: 3600 },
  // Speed (Base: m/s)
  'm/s': { dimension: 'speed', factor: 1 },
  'km/h': { dimension: 'speed', factor: 1 / 3.6 },
});

/**
 * Parses a numeric value with an optional physical unit (e.g. `"0.5 kN"`, `"500 N"`, `"36 km/h"`).
 *
 * @param {string|number} rawInput
 * @returns {{ value: number, unit: string|null, baseValue: number, dimension: string|null }|null}
 */
export function parseNumberAndUnit(rawInput) {
  if (typeof rawInput === 'number' && Number.isFinite(rawInput)) {
    return { value: rawInput, unit: null, baseValue: rawInput, dimension: null };
  }
  if (typeof rawInput !== 'string') return null;

  const match = rawInput
    .trim()
    .match(/^([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*([a-zA-Z/]+)?$/i);
  if (!match) return null;

  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;

  const rawUnit = match[2] ? match[2].toLowerCase() : null;
  if (!rawUnit) {
    return { value, unit: null, baseValue: value, dimension: null };
  }

  const unitSpec = SI_UNIT_CONVERSIONS[rawUnit];
  if (!unitSpec) {
    return { value, unit: rawUnit, baseValue: value, dimension: `custom:${rawUnit}` };
  }

  return {
    value,
    unit: rawUnit,
    baseValue: value * unitSpec.factor,
    dimension: unitSpec.dimension,
  };
}

/**
 * Safely evaluates a mathematical or single-variable algebraic expression (`x`) without `eval` injection.
 * Supports `+`, `-`, `*`, `/`, `^`, parentheses, `sqrt`, `sin`, `cos`, `tan`, `pi`, and implicit multiplication (`2x` -> `2*x`).
 *
 * @param {string} expr
 * @param {number} [xValue=1]
 * @returns {number|null}
 */
export function evaluateSafeMathExpression(expr, xValue = 1) {
  if (typeof expr !== 'string') return null;
  const cleaned = expr.trim().replace(/\s+/g, '');
  if (!cleaned || /[^0-9xX+\-*/^().a-zA-Z]/.test(cleaned)) {
    return null;
  }

  const normalized = cleaned
    .replace(/(\d)([xX(])/g, '$1*$2')
    .replace(/([xX)])(\d)/g, '$1*$2')
    .replace(/\)\(/g, ')*(')
    .replace(/\^/g, '**')
    .replace(/\bpi\b/gi, String(Math.PI))
    .replace(/\bsqrt\(/gi, 'Math.sqrt(')
    .replace(/\bsin\(/gi, 'Math.sin(')
    .replace(/\bcos\(/gi, 'Math.cos(')
    .replace(/\btan\(/gi, 'Math.tan(')
    .replace(/[xX]/g, `(${Number(xValue)})`);

  // Reject any unknown identifiers after replacing Math.* functions
  const strippedMath = normalized.replace(/Math\.(sqrt|sin|cos|tan)/g, '');
  if (/[a-zA-Z_]/.test(strippedMath)) {
    return null;
  }

  try {
    const result = Function(`"use strict"; return (${normalized});`)();
    return typeof result === 'number' && Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}

/**
 * Deterministic Subject Checker that checks whether `studentAnswer` is mathematically,
 * algebraically, or physically (SI units) equivalent to `expectedAnswer`.
 *
 * @param {string|number} studentAnswer
 * @param {string|number} expectedAnswer
 * @param {Object} [options={}]
 * @param {number} [options.relativeTolerance=0.01] - Default ±1% numeric tolerance for rounding
 * @param {Object} [options.externalCheckerAdapter=null] - Optional external adapter (e.g. Math.js / Wolfram / Judge0)
 * @returns {{ isCorrect: boolean, matchType: string, details: string }}
 */
export function checkSubjectAnswerEquivalence(
  studentAnswer,
  expectedAnswer,
  { relativeTolerance = 0.01, externalCheckerAdapter = null } = {}
) {
  if (externalCheckerAdapter && typeof externalCheckerAdapter.verifyEquivalence === 'function') {
    return externalCheckerAdapter.verifyEquivalence(studentAnswer, expectedAnswer);
  }

  const sRaw = String(studentAnswer ?? '').trim();
  const eRaw = String(expectedAnswer ?? '').trim();

  // 1. Exact case-insensitive text match
  if (sRaw.toLowerCase() === eRaw.toLowerCase()) {
    return { isCorrect: true, matchType: 'exact', details: 'Exact match.' };
  }

  // 2. Physics SI Unit & Numeric Tolerance Check (e.g. "0.5 kN" vs "500 N" or "9.8" vs "9.81")
  const sParsed = parseNumberAndUnit(sRaw);
  const eParsed = parseNumberAndUnit(eRaw);
  if (sParsed && eParsed) {
    if (sParsed.dimension && eParsed.dimension && sParsed.dimension !== eParsed.dimension) {
      return {
        isCorrect: false,
        matchType: 'unit_mismatch',
        details: `Dimension mismatch: ${sParsed.dimension} vs ${eParsed.dimension}.`,
      };
    }
    const diff = Math.abs(sParsed.baseValue - eParsed.baseValue);
    const scale = Math.max(1e-9, Math.abs(eParsed.baseValue));
    if (diff / scale <= relativeTolerance) {
      return {
        isCorrect: true,
        matchType: sParsed.unit || eParsed.unit ? 'si_unit_equivalent' : 'numeric_tolerance',
        details: `Equivalent within tolerance (${sParsed.baseValue} ≈ ${eParsed.baseValue}).`,
      };
    }
  }

  // 3. Symbolic / Algebraic Equivalence across sample points (e.g. "2x + 4" vs "2*(x + 2)")
  const samplePoints = [-3, -1, 0, 2, 5];
  let allSamplesValid = true;
  let allSamplesEqual = true;

  for (const x of samplePoints) {
    const valS = evaluateSafeMathExpression(sRaw, x);
    const valE = evaluateSafeMathExpression(eRaw, x);
    if (valS === null || valE === null) {
      allSamplesValid = false;
      break;
    }
    if (Math.abs(valS - valE) > 1e-6) {
      allSamplesEqual = false;
      break;
    }
  }

  if (allSamplesValid && allSamplesEqual) {
    return {
      isCorrect: true,
      matchType: 'algebraic_equivalent',
      details: `Algebraically equivalent expression (${sRaw} ≡ ${eRaw}).`,
    };
  }

  return {
    isCorrect: false,
    matchType: 'mismatch',
    details: `Expected "${eRaw}", received "${sRaw}".`,
  };
}

/**
 * Pre-Publish Wrapper around AI-generated Quiz Questions:
 * If a question includes a `verification_expression` (e.g. `"2 * (3 + 4)"`) or `expected_value`
 * (e.g. `"500 N"`), checks that `options[answer_index]` actually matches the computed truth.
 * If the AI pointed `answer_index` to the wrong option, auto-corrects `answer_index`!
 *
 * @param {Array<Object>} questions
 * @returns {Array<Object>} Verified and auto-corrected questions
 */
export function verifyQuizQuestionsWithSubjectChecker(questions = []) {
  return (Array.isArray(questions) ? questions : []).map((q, idx) => {
    const options = Array.isArray(q.options) ? q.options : [];
    let answerIndex = Math.max(0, Math.min(options.length - 1, Number(q.answer_index ?? 0)));
    let verifiedByChecker = false;

    const groundTruth =
      q.expected_value !== undefined
        ? String(q.expected_value)
        : q.verification_expression
          ? String(evaluateSafeMathExpression(q.verification_expression) ?? '')
          : null;

    if (groundTruth && options.length > 0) {
      const currentOption = options[answerIndex];
      const currentCheck = checkSubjectAnswerEquivalence(currentOption, groundTruth);

      if (currentCheck.isCorrect) {
        verifiedByChecker = true;
      } else {
        // Search options to see if another option matches the ground truth
        const matchingIdx = options.findIndex(
          (opt) => checkSubjectAnswerEquivalence(opt, groundTruth).isCorrect
        );
        if (matchingIdx !== -1) {
          answerIndex = matchingIdx;
          verifiedByChecker = true;
        }
      }
    }

    return {
      id: q.id || `q_${idx + 1}`,
      topic_id: q.topic_id || null,
      question: q.question,
      options,
      answer_index: answerIndex,
      explanation: q.explanation || '',
      subject_verified: verifiedByChecker,
    };
  });
}

/**
 * Grades a learner's quiz submission (supporting both `selected_index` and free-form `answer_text`
 * via the Subject Checker), identifies weak/thriving topics, and generates adaptive study plan actions.
 *
 * @param {Object} params
 * @param {Object} params.quiz - `{ quiz_id, topic, questions }`
 * @param {Array<Object>} params.submissions - `[{ question_id, selected_index, answer_text }]`
 * @returns {Object} Diagnostic report + adaptive study plan adjustments
 */
export function gradeQuizAndAdjustStudyPlan({ quiz, submissions = [] }) {
  const questions = Array.isArray(quiz?.questions) ? quiz.questions : [];
  const subByIndexOrId = new Map();
  submissions.forEach((s, idx) => {
    subByIndexOrId.set(s.question_id || `q_${idx + 1}`, s);
    subByIndexOrId.set(idx, s);
  });

  const topicStats = new Map();
  const gradedItems = [];
  let correctCount = 0;

  questions.forEach((q, idx) => {
    const qId = q.id || `q_${idx + 1}`;
    const sub = subByIndexOrId.get(qId) || subByIndexOrId.get(idx) || {};
    const expectedOption = q.options?.[q.answer_index];

    let isCorrect = false;
    let matchType = 'index_match';

    if (sub.selected_index !== undefined && sub.selected_index !== null) {
      isCorrect = Number(sub.selected_index) === Number(q.answer_index);
    } else if (sub.answer_text !== undefined && expectedOption !== undefined) {
      const check = checkSubjectAnswerEquivalence(sub.answer_text, expectedOption);
      isCorrect = check.isCorrect;
      matchType = check.matchType;
    }

    if (isCorrect) correctCount += 1;

    const topicKey = q.topic_id || quiz?.topic || 'general_topic';
    if (!topicStats.has(topicKey)) {
      topicStats.set(topicKey, { total: 0, correct: 0 });
    }
    const stat = topicStats.get(topicKey);
    stat.total += 1;
    if (isCorrect) stat.correct += 1;

    gradedItems.push({
      question_id: qId,
      topic_id: topicKey,
      is_correct: isCorrect,
      match_type: matchType,
      correct_option: expectedOption,
      explanation: q.explanation,
    });
  });

  const totalQuestions = Math.max(1, questions.length);
  const overallScore = Number((correctCount / totalQuestions).toFixed(2));

  const masteryByTopicId = {};
  const weakTopics = [];
  const thrivingTopics = [];
  const adaptiveActions = [];

  for (const [topicId, stat] of topicStats.entries()) {
    const score = Number((stat.correct / Math.max(1, stat.total)).toFixed(2));
    masteryByTopicId[topicId] = score;

    if (score < 0.6) {
      weakTopics.push(topicId);
      adaptiveActions.push({
        topic_id: topicId,
        status: 'weak',
        recommended_action: 'explain_deeper_with_visualizations_and_friendly_examples',
        priority_boost: 'high',
      });
    } else if (score >= 0.85) {
      thrivingTopics.push(topicId);
      adaptiveActions.push({
        topic_id: topicId,
        status: 'thriving',
        recommended_action: 'advance_to_next_roadmap_milestone',
        priority_boost: 'low',
      });
    }
  }

  return {
    quiz_id: quiz?.quiz_id || null,
    overall_score: overallScore,
    correct_count: correctCount,
    total_questions: questions.length,
    mastery_by_topic_id: masteryByTopicId,
    weak_topics: weakTopics,
    thriving_topics: thrivingTopics,
    adaptive_study_plan_actions: adaptiveActions,
    graded_items: gradedItems,
  };
}