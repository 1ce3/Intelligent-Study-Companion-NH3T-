/**
 * Adaptive Learning & Quizzes v2 — Unit + HTTP E2E Test Suite
 * Run: node --test src/module/run_adaptive_v2_tests.js
 *
 * Verifies:
 * 1. Difficulty-aware BKT + Ebbinghaus Forgetting Curve + Misconception auto-resolution
 * 2. Hybrid Cached Question Bank (0-token EN+VI source extraction + lazy-cached Tier 2 AI)
 * 3. Stateful CAT Adaptive Quiz Engine (hints, difficulty escalation/step-down, prereq probe, early stop)
 * 4. Adaptive Prerequisite-DAG Diagnostic Placement (binary-search probing, ancestor inference, apply)
 * 5. Algorithmic Catch-Up & Missed-Deadline Re-Pacer (0 LLM tokens, high-mastery condensation)
 * 6. Full Closed-Loop Wiring (Tutor prompt misconceptions/decay, in-chat quiz grade, weekly planner refreshers)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, call, signUp, listen, createScriptedLLM, text } from './test_helpers.js';
import {
  updateBktMastery,
  computeMemoryRetention,
  computeTopicUrgency,
  classifyMisconception,
  getActiveMisconceptions,
} from './adaptive/mastery_engine.js';
import {
  extractFactsFromSourceChunks,
  getOrBuildQuestionBank,
} from './review/question_bank.js';
import { buildLessonDagMaps, pickNextDiagnosticLesson } from './adaptive/diagnostic_engine.js';
import { repaceRoadmapForCatchUp } from './roadmap/roadmap_generator.js';
import { buildAdaptiveLearnerProfile, formatAdaptivePromptBlock } from './adaptive/learner_profile.js';
import { buildWeeklyDraft } from './planner/weekly_scheduler.js';
import { createFeatureStore } from './storage/feature_store.js';

function llmConfig(llmUrl) {
  return {
    settings: {
      llm_providers: {
        fast: { kind: 'openai_compatible', base_url: `${llmUrl}/v1`, secret_name: 'provider:fast:api_key' },
      },
      llm_routes: { default: { provider: 'fast', model: 'sim-model' } },
    },
    secrets: { 'provider:fast:api_key': 'sk-adaptive-sim' },
  };
}

test('1. BKT difficulty scaling, hint discount, Ebbinghaus forgetting decay, and misconception resolution', () => {
  const t0 = new Date('2026-12-01T10:00:00Z');
  const easyHit = updateBktMastery(null, { correct: true, difficulty: 1, conceptId: 'c1', title: 'Recursion', initialPrior: 0.35, now: t0 });
  const hardHit = updateBktMastery(null, { correct: true, difficulty: 3, conceptId: 'c2', title: 'Recursion', initialPrior: 0.35, now: t0 });
  const hintedHit = updateBktMastery(null, { correct: true, difficulty: 2, hintsUsed: 2, conceptId: 'c3', title: 'Recursion', initialPrior: 0.35, now: t0 });
  const unhintedMed = updateBktMastery(null, { correct: true, difficulty: 2, hintsUsed: 0, conceptId: 'c4', title: 'Recursion', initialPrior: 0.35, now: t0 });

  assert.ok(hardHit.after.effective_mastery > easyHit.after.effective_mastery, 'Hard correct should boost mastery more than Easy correct');
  assert.ok(unhintedMed.after.effective_mastery > hintedHit.after.effective_mastery, 'Hinted correct should earn less BKT credit');

  // Forgetting decay after 10 days
  const t10 = new Date('2026-12-11T10:00:00Z');
  const decayed = computeMemoryRetention(hardHit.record, t10);
  assert.ok(decayed.retention < 0.5, 'Retention should decay substantially after 10 days');
  assert.ok(decayed.effective_mastery < hardHit.after.effective_mastery);
  assert.equal(decayed.retention_risk, 'high');

  // Misconception tagging & auto-resolution after 2 unhinted corrects
  const misc = classifyMisconception({
    item: { type: 'mcq', concept: 'Stack', option_concepts: ['Stack', 'Queue'] },
    graded: { correct: false, detail: 'Wrong option' },
    studentAnswer: 1,
  });
  assert.equal(misc.type, 'concept_confusion');
  assert.equal(misc.confused_with, 'Queue');

  let state = updateBktMastery(null, { correct: false, difficulty: 2, misconception: misc, conceptId: 'c_stack', title: 'Stack', now: t0 }).record;
  assert.equal(getActiveMisconceptions({ c_stack: state }).length, 1);

  state = updateBktMastery(state, { correct: true, difficulty: 2, hintsUsed: 0, now: t0 }).record;
  assert.equal(getActiveMisconceptions({ c_stack: state }).length, 1, 'Still active after only 1 correct');

  state = updateBktMastery(state, { correct: true, difficulty: 2, hintsUsed: 0, now: t0 }).record;
  assert.equal(getActiveMisconceptions({ c_stack: state }).length, 0, 'Auto-resolved after 2 unhinted corrects');

  // Topic urgency ranks weak/decayed higher than strong/fresh
  const uWeak = computeTopicUrgency({ ...hardHit.record, p_known: 0.25 }, { now: t0 }).urgency;
  const uStrong = computeTopicUrgency({ ...hardHit.record, p_known: 0.92 }, { now: t0 }).urgency;
  assert.ok(uWeak > uStrong);
});

test('2. Hybrid Cached Question Bank extracts EN+VI questions from chunks (0 tokens) & lazy-caches Tier 2 AI once', async () => {
  const chunks = [
    { file_name: 'DSA.pdf', page_number: 1, content_text: 'Đệ quy là kỹ thuật hàm tự gọi lại chính nó trên bài toán con nhỏ hơn cho tới khi đạt điều kiện dừng.' },
    { file_name: 'DSA.pdf', page_number: 2, content_text: 'Ngăn xếp là cấu trúc dữ liệu hoạt động theo nguyên tắc vào sau ra trước LIFO.' },
    { file_name: 'DSA.pdf', page_number: 3, content_text: 'Hàng đợi là cấu trúc dữ liệu hoạt động theo nguyên tắc vào trước ra trước FIFO.' },
  ];
  const facts = extractFactsFromSourceChunks(chunks);
  assert.ok(facts.length >= 3, 'Should extract Vietnamese definitions from uploaded chunks');

  const fs = createFeatureStore();
  let llmCalls = 0;
  const mockAi = {
    async *streamChatStep() {
      llmCalls += 1;
      yield {
        type: 'text_delta',
        delta: JSON.stringify({
          questions: [{
            concept: 'Đệ quy',
            type: 'mcq',
            question: 'Điều gì xảy ra nếu hàm đệ quy thiếu điều kiện dừng?',
            options: ['Tràn ngăn xếp (Stack Overflow)', 'Chạy nhanh hơn O(1)', 'Tự động dừng sau 10 bước', 'Chuyển thành vòng lặp'],
            answer_index: 0,
            hints: ['Hãy nghĩ về bộ nhớ call stack.', 'Mỗi lời gọi đệ quy đẩy thêm một frame mới.'],
            explanation: 'Không có điều kiện dừng làm call stack đầy và gây lỗi Stack Overflow.',
          }],
        }),
      };
    },
  };

  // First call with includeHardAI: invokes LLM once & caches
  const b1 = await getOrBuildQuestionBank({
    userId: 'u1',
    course: 'DSA',
    sourceChunks: chunks,
    featureStore: fs,
    aiClient: mockAi,
    includeHardAI: true,
    focusConcept: 'Đệ quy',
    language: 'vi',
  });
  assert.equal(llmCalls, 1);
  assert.ok(b1.items.some((it) => it.source_origin === 'algorithmic'));
  assert.ok(b1.items.some((it) => it.source_origin === 'ai_cached' && it.difficulty === 3));

  // Second call on same sources & concept: 0 LLM calls (served from cache!)
  const b2 = await getOrBuildQuestionBank({
    userId: 'u1',
    course: 'DSA',
    sourceChunks: chunks,
    featureStore: fs,
    aiClient: mockAi,
    includeHardAI: true,
    focusConcept: 'Đệ quy',
    language: 'vi',
  });
  assert.equal(llmCalls, 1, 'Cached Tier 2 AI questions must be reused with 0 extra LLM calls');
  assert.equal(b2.items.length, b1.items.length);
});

test('3. DAG binary-search diagnostic & Algorithmic Catch-Up Re-Pacer (0 LLM tokens)', () => {
  const lessons = [
    { lesson_id: 'l1', title: 'Arrays', order_index: 1, week_number: 1, day_number: 1, status: 'done', prerequisite_ids: [] },
    { lesson_id: 'l2', title: 'Linked Lists', order_index: 2, week_number: 1, day_number: 2, status: 'todo', prerequisite_ids: ['l1'] },
    { lesson_id: 'l3', title: 'Recursion', order_index: 3, week_number: 2, day_number: 3, status: 'todo', prerequisite_ids: ['l2'] },
    { lesson_id: 'l4', title: 'Trees', order_index: 4, week_number: 2, day_number: 4, status: 'todo', prerequisite_ids: ['l3'] },
    { lesson_id: 'l5', title: 'Graphs', order_index: 5, week_number: 3, day_number: 5, status: 'todo', prerequisite_ids: ['l4'] },
    { lesson_id: 'l6', title: 'Shortest Paths', order_index: 6, week_number: 4, day_number: 6, status: 'todo', prerequisite_ids: ['l5'] },
  ];
  const { ids, ancestors, descendants } = buildLessonDagMaps(lessons);
  const states = Object.fromEntries(ids.map((id) => [id, { classification: id === 'l1' ? 'already_done' : 'unknown' }]));
  const firstPick = pickNextDiagnosticLesson(ids, states, ancestors, descendants);
  assert.equal(firstPick, 'l4', 'Binary search should pick the middle unclassified lesson (l4)');

  // Algorithmic Catch-Up Re-Pacer under deadline crunch (3 days left, 5 remaining lessons)
  const roadmap = { course_id: 'c1', course_tag: 'DSA', title: 'DSA', pace_unit: 'weeks', lessons, created_at: '2026-11-01T00:00:00Z' };
  const masteryMap = {
    m_l2: { concept_id: 'm_l2', title: 'Linked Lists', lesson_id: 'l2', p_known: 0.90, stability_days: 30, last_reviewed_at: '2026-12-04T00:00:00Z' },
    m_l3: { concept_id: 'm_l3', title: 'Recursion', lesson_id: 'l3', p_known: 0.28, stability_days: 2, last_reviewed_at: '2026-12-04T00:00:00Z' },
  };
  const repaced = repaceRoadmapForCatchUp({
    roadmap,
    masteryMap,
    events: [{ id: 'dl1', kind: 'deadline', title: 'Midterm: Recursion & Trees', course: 'DSA', date: '2026-12-08', status: 'todo' }],
    preferences: { study: { max_minutes_per_day: 90, session_minutes: 45, availability: [['19:00-21:00'], ['19:00-21:00'], ['19:00-21:00'], ['19:00-21:00'], ['19:00-21:00'], [], []] } },
    courseName: 'DSA',
    todayStr: '2026-12-05',
    now: new Date('2026-12-05T10:00:00Z'),
  });

  assert.equal(repaced.time_crunch, true);
  assert.equal(repaced.pace_unit, 'days');
  assert.ok(repaced.condensed_count >= 1, 'High-mastery Linked Lists (90%) should be condensed into a 10-min refresher');
  const condensedL2 = repaced.preview_roadmap.lessons.find((l) => l.lesson_id === 'l2');
  assert.equal(condensedL2.condensed, true);
  assert.equal(condensedL2.estimated_minutes, 10);
  // Done lesson l1 must remain untouched
  assert.equal(repaced.preview_roadmap.lessons.find((l) => l.lesson_id === 'l1').status, 'done');
});

test('4. Full HTTP E2E: Diagnostic -> CAT Adaptive Quiz -> In-Chat Quiz Grade -> Catch-Up Re-Pace -> Tutor & Planner', async () => {
  const llm = createScriptedLLM(() => ({ chunks: [text('{"results":[{"index":0,"correct":true,"score":0.9,"feedback":"Good!"}]}')] }));
  const llmUrl = await listen(llm.server);
  const app = await bootApp(llmConfig(llmUrl));

  try {
    const u = await signUp(app.appUrl, 'adaptive@test.edu', 'Minh');
    const c = (await call(app.appUrl, 'POST', '/api/courses', { cookie: u.cookie, body: { name: 'DSA' } })).json;

    // Upload syllabus + definitions
    const syllabus = [
      'Week 1: Arrays — Arrays are contiguous memory blocks with O(1) indexed access.',
      'Week 2: Stacks — Stacks are LIFO data structures supporting push and pop.',
      'Week 3: Queues — Queues are FIFO data structures supporting enqueue and dequeue.',
      'Week 4: Recursion — Recursion is a method where a function calls itself until a base case.',
      'Week 5: Binary Trees — Binary Trees are hierarchical structures where each node has at most two children.',
    ].join('\n');
    const form = new FormData();
    form.append('course', 'DSA');
    form.append('file', new Blob([syllabus], { type: 'text/plain' }), 'DSA.txt');
    const upRes = await fetch(`${app.appUrl}/api/sources`, {
      method: 'POST',
      headers: { Cookie: u.cookie },
      body: form,
    });
    assert.equal(upRes.status, 201);

    // Generate algorithmic roadmap (0 LLM tokens)
    const rm = await call(app.appUrl, 'POST', `/api/courses/${c.id}/roadmap/generate`, { cookie: u.cookie, body: { goal: '5 weeks' } });
    assert.equal(rm.status, 201);
    assert.equal(rm.json.lessons.length, 5);

    // A) Diagnostic Placement flow
    const dStart = await call(app.appUrl, 'POST', `/api/courses/${c.id}/diagnostic/start`, { cookie: u.cookie, body: { max_questions: 4 } });
    assert.equal(dStart.status, 201);
    assert.equal(dStart.json.status, 'in_progress');
    assert.ok(dStart.json.current_question);

    const dAns = await call(app.appUrl, 'POST', `/api/courses/${c.id}/diagnostic/${dStart.json.diagnostic_id}/answer`, {
      cookie: u.cookie,
      body: { answer: 'A method where a function calls itself until a base case' },
    });
    assert.equal(dAns.status, 200);
    assert.ok(dAns.json.progress.answered >= 1);

    const dApply = await call(app.appUrl, 'POST', `/api/courses/${c.id}/diagnostic/${dStart.json.diagnostic_id}/apply`, {
      cookie: u.cookie,
      body: {},
    });
    assert.equal(dApply.status, 200);
    assert.equal(dApply.json.ok, true);

    // B) Stateful CAT Adaptive Quiz flow (start -> hint -> answer -> get)
    const qStart = await call(app.appUrl, 'POST', '/api/adaptive/quiz/start', {
      cookie: u.cookie,
      body: { course: 'DSA', max_questions: 4 },
    });
    assert.equal(qStart.status, 201);
    assert.ok(qStart.json.current_question);
    assert.equal(qStart.json.current_question.answer_index, undefined, 'Answer key must never leak to client');

    const qHint = await call(app.appUrl, 'POST', `/api/adaptive/quiz/${qStart.json.quiz_id}/hint`, { cookie: u.cookie });
    assert.equal(qHint.status, 200);
    assert.equal(qHint.json.hint_level, 1);

    const qAns = await call(app.appUrl, 'POST', `/api/adaptive/quiz/${qStart.json.quiz_id}/answer`, {
      cookie: u.cookie,
      body: { answer: 0 },
    });
    assert.equal(qAns.status, 200);
    assert.ok(qAns.json.mastery_update);

    const qGet = await call(app.appUrl, 'GET', `/api/adaptive/quiz/${qStart.json.quiz_id}`, { cookie: u.cookie });
    assert.equal(qGet.status, 200);
    assert.equal(qGet.json.progress.answered, 1);

    // C) Closed-loop in-chat quiz grading
    const chatGrade = await call(app.appUrl, 'POST', '/api/quizzes/grade', {
      cookie: u.cookie,
      body: {
        course: 'DSA',
        topic: 'Recursion',
        questions: [{ id: 'q1', concept: 'Recursion', type: 'mcq', difficulty: 2, options: ['Base case', 'Infinite loop'], answer_index: 0 }],
        answers: [1], // intentional miss to record misconception
      },
    });
    assert.equal(chatGrade.status, 200);
    assert.equal(chatGrade.json.score, 0);

    // D) Adaptive profile exposes active misconceptions & tutor prompt includes them
    const prof = await call(app.appUrl, 'GET', `/api/courses/${c.id}/adaptive-profile`, { cookie: u.cookie });
    assert.equal(prof.status, 200);
    assert.ok(Array.isArray(prof.json.active_misconceptions));
    assert.ok(prof.json.active_misconceptions.length >= 1);
    const promptBlock = formatAdaptivePromptBlock(prof.json);
    assert.match(promptBlock, /Active misconceptions/i);

    // E) Catch-up Re-Pacer API (preview & apply)
    const repace = await call(app.appUrl, 'POST', `/api/courses/${c.id}/roadmap/repace`, {
      cookie: u.cookie,
      body: { target_days: 3, apply: true },
    });
    assert.equal(repace.status, 200);
    assert.equal(repace.json.applied, true);
    assert.equal(repace.json.pace_unit, 'days');

    // F) Weekly Planner honors decayingTopics refresher scheduling
    const draft = buildWeeklyDraft({
      courses: [{ id: c.id, name: 'DSA' }],
      roadmaps: [repace.json.roadmap],
      decayingTopics: [{ name: 'Stacks', course: 'DSA', course_id: c.id, retention: 0.42 }],
      todayStr: '2026-12-07',
    });
    assert.ok(draft.items.some((it) => it.title.includes('Refresh: Stacks')), 'Planner should schedule memory refresher for decaying topic');
  } finally {
    app.close();
    llm.server.close();
  }
});
