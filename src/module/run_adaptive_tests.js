/**
 * Adaptive Learning Closed-Loop Backend Test Suite
 * Path: src/module/run_adaptive_tests.js
 * Run: node --test run_adaptive_tests.js
 *
 * Verifies:
 * 1. Unit tests for `selectAdaptiveStrategy` and `formatAdaptivePromptBlock`
 * 2. Closed-loop adaptation:
 *    Poor review grade -> Knowledge Graph mastery drops (< 0.6) -> Roadmap priority re-ranks
 *    -> Next chat turn hydrates `STRATEGY=SCAFFOLD` + weak topic into LLM system prompt
 *    -> `GET /api/courses/:id/progress` & `/adaptive-profile` surface the weak topic as `next`
 *    -> `POST /api/plan/drafts` applies adaptive boost to weak/re-ranked lessons
 *    -> Passing quick-check & high confidence transitions agent to `STRATEGY=ACCELERATE`
 * 3. SM-2 persistent flashcards (`GET /api/flashcards`, `POST /api/flashcards/review`) feeding `due_flashcards_count`
 * 4. R7 Security: Guest `401` and Cross-User IDOR `404` on adaptive endpoints
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

import {
  selectAdaptiveStrategy,
  formatAdaptivePromptBlock,
  buildAdaptiveLearnerProfile,
} from './adaptive/learner_profile.js';
import { createAppServer } from './server.js';
import { createMemoryStorage } from './dev_adapters/memory_storage.js';
import { createFeatureStore } from './storage/feature_store.js';
import { createOpenAICompatibleClient } from './dev_adapters/openai_compatible_client.js';
import { createFakeOpenAIServer } from './dev_adapters/fake_openai_server.js';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

async function withStack(fn, { storage = createMemoryStorage(), featureStore = createFeatureStore() } = {}) {
  const fake = createFakeOpenAIServer();
  const llmUrl = await listen(fake.server);
  const app = createAppServer({
    storage,
    featureStore,
    aiClient: createOpenAICompatibleClient({ baseUrl: `${llmUrl}/v1`, apiKey: 'test-key', model: 'fake' }),
    userId: '00000000-0000-4000-8000-000000000001',
    sessionSecret: 'adaptive-test-secret-0123456789abcdef',
    // format-only check: the real email_policy does DNS/MX lookups (no network in tests)
    signupEmailCheck: async (e) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? null : 'Enter a valid email'),
  });
  const appUrl = await listen(app);
  try {
    await fn({ appUrl, fake, storage, featureStore });
  } finally {
    app.close();
    fake.server.close();
  }
}

async function api(appUrl, method, path, body = null, cookie = '') {
  const res = await fetch(`${appUrl}${path}`, {
    method,
    headers: {
      ...(body !== null ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { res, json, text, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}

// Notebook + roadmap: roadmap không còn tự dựng khi tạo notebook -> dựng từ danh sách bài dán vào (đề mục có thật)
async function createNotebookWithRoadmap(appUrl, body, cookie, lessons = 12) {
  const nb = await api(appUrl, 'POST', '/api/courses', body, cookie);
  const lesson_list = Array.from({ length: lessons }, (_, i) => `Week ${Math.floor(i / 3) + 1}: ${body.name} topic ${i + 1}`).join('\n');
  const rm = await api(appUrl, 'POST', `/api/courses/${nb.json.id}/roadmap/generate`, { lesson_list, use_llm: false }, cookie);
  assert.equal(rm.res.status, 201, rm.text);
  return { res: nb.res, json: { ...nb.json, roadmap: rm.json } };
}

async function signUp(appUrl, name, email) {
  const r = await api(appUrl, 'POST', '/api/auth/signup', {
    display_name: name,
    email,
    password: 'strongpassword123',
  });
  assert.equal(r.res.status, 201);
  return { cookie: r.cookie, user: r.json.user };
}

test('Adaptive 1 (Unit): selectAdaptiveStrategy & formatAdaptivePromptBlock choose scaffold / balanced / accelerate accurately', () => {
  // Low confidence -> scaffold
  assert.equal(selectAdaptiveStrategy({ confidence: 2, weakTopics: [], thrivingTopics: [] }), 'scaffold');
  // Weak topics -> scaffold even if confidence is high
  assert.equal(
    selectAdaptiveStrategy({ confidence: 5, weakTopics: [{ name: 'Shaders', mastery_score: 0.35 }], thrivingTopics: [] }),
    'scaffold'
  );
  // Thriving with high confidence and no weak topics -> accelerate
  assert.equal(
    selectAdaptiveStrategy({ confidence: 4, weakTopics: [], thrivingTopics: [{ name: 'Buffers', mastery_score: 0.92 }] }),
    'accelerate'
  );
  // Neutral -> balanced
  assert.equal(selectAdaptiveStrategy({ confidence: 3, weakTopics: [], thrivingTopics: [] }), 'balanced');

  // Prompt formatting
  const scaffoldPrompt = formatAdaptivePromptBlock({
    course: 'OpenGL',
    confidence: 2,
    adaptive_strategy: 'scaffold',
    weak_topics: [{ name: 'Vertex Shaders', mastery_score: 0.35 }],
    thriving_topics: [],
    recent_review_avg: 45,
    due_flashcards_count: 3,
    next_recommended_lesson: { title: 'Vertex Shaders', priority_rank: 1 },
  });
  assert.match(scaffoldPrompt, /ADAPTIVE LEARNER PROFILE \(OpenGL, confidence=2\/5\)/);
  assert.match(scaffoldPrompt, /STRATEGY=SCAFFOLD/);
  assert.match(scaffoldPrompt, /Vertex Shaders \(35%\)/);
  assert.match(scaffoldPrompt, /3 flashcard\(s\) are currently due/);

  const accelPrompt = formatAdaptivePromptBlock({
    course: 'OpenGL',
    confidence: 5,
    adaptive_strategy: 'accelerate',
    weak_topics: [],
    thriving_topics: [{ name: 'Vertex Shaders', mastery_score: 0.95 }],
    recent_review_avg: 95,
    due_flashcards_count: 0,
    next_recommended_lesson: { title: 'Lighting & Phong', priority_rank: 1 },
  });
  assert.match(accelPrompt, /STRATEGY=ACCELERATE/);
  assert.match(accelPrompt, /Thriving topics/);
});

test('Adaptive 2 (Closed-Loop E2E): Weak review -> mastery drop -> roadmap re-rank -> chat SCAFFOLD -> planner boost -> recovery ACCELERATE', async () => {
  await withStack(async ({ appUrl, fake, featureStore }) => {
    const { cookie, user } = await signUp(appUrl, 'Linh', 'linh@adaptive.test');

    // 1. Create OpenGL notebook, then build its roadmap from a pasted lesson list
    const nb = await createNotebookWithRoadmap(appUrl, {
      name: 'OpenGL',
      goal: 'Learn OpenGL in 4 weeks',
      use_llm: false,
    }, cookie);
    assert.equal(nb.res.status, 201);
    const courseId = nb.json.id;
    const lessons = nb.json.roadmap.lessons;
    assert.ok(lessons.length >= 3);
    const targetLesson = lessons[1]; // Pick 2nd lesson to test priority boost when weak!

    // 2. Grade a review where student FAILS targetLesson -> mastery drops to 0.0 -> weak topic & roadmap re-rank!
    const gradeFail = await api(appUrl, 'POST', '/api/review/grade', {
      course: 'OpenGL',
      trigger: 'user_choice',
      items: [
        {
          id: 'q1',
          type: 'short',
          topic_id: targetLesson.lesson_id,
          concept: targetLesson.title,
          expected_answer: '500 N',
        },
      ],
      answers: ['10 N'], // wrong answer!
    }, cookie);
    assert.equal(gradeFail.res.status, 200);
    assert.equal(gradeFail.json.score, 0);
    assert.ok(gradeFail.json.adaptive_update.weak_topics.length >= 1);
    assert.ok(Array.isArray(gradeFail.json.adaptive_update.reranked_lessons));

    // Verify roadmap lesson now carries low mastery_score & needs_focus tag
    const rmAfterFail = (await api(appUrl, 'GET', `/api/courses/${courseId}/roadmap`, null, cookie)).json;
    const updatedTarget = rmAfterFail.lessons.find((l) => l.lesson_id === targetLesson.lesson_id);
    assert.equal(updatedTarget.status_tag, 'needs_focus');

    // 3. Next chat turn in OpenGL automatically hydrates ADAPTIVE LEARNER PROFILE with STRATEGY=SCAFFOLD!
    const chatRes = await fetch(`${appUrl}/api/v1/sessions/sess_adapt_scaffold/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ message: 'Help me understand this topic', course_tag: 'OpenGL' }),
    });
    assert.equal(chatRes.status, 200);
    await chatRes.text();
    const sysPromptScaffold = fake.requests.at(-1).body.messages[0].content;
    assert.match(sysPromptScaffold, /ADAPTIVE LEARNER PROFILE \(OpenGL/);
    assert.match(sysPromptScaffold, /STRATEGY=SCAFFOLD/);
    assert.ok(sysPromptScaffold.includes(targetLesson.title), 'System prompt must reference the weak topic');

    // 4. GET /api/courses/:id/progress & /adaptive-profile reflect scaffold state & next weak concept
    const progRes = await api(appUrl, 'GET', `/api/courses/${courseId}/progress`, null, cookie);
    assert.equal(progRes.res.status, 200);
    assert.equal(progRes.json.adaptive_strategy, 'scaffold');
    assert.ok(progRes.json.weak_topics.some((t) => t.id === targetLesson.lesson_id));
    assert.equal(progRes.json.next.concept, targetLesson.title);

    const profRes = await api(appUrl, 'GET', `/api/courses/${courseId}/adaptive-profile`, null, cookie);
    assert.equal(profRes.res.status, 200);
    assert.equal(profRes.json.adaptive_strategy, 'scaffold');

    // 5. Weekly planner draft gives an adaptive priority boost to the weak lesson!
    const draftRes = await api(appUrl, 'POST', '/api/plan/drafts', {
      notebook_ids: [courseId],
      today: '2026-11-28',
    }, cookie);
    assert.equal(draftRes.res.status, 201);
    assert.ok(
      draftRes.json.items.some((it) => it.lesson_id === targetLesson.lesson_id && /Adaptive boost/i.test(it.reason)),
      'Weak lesson should get an Adaptive boost in weekly planner draft'
    );

    // 6. Add a due flashcard -> shows up in adaptive profile -> review with SM-2 'easy' -> no longer due!
    const savedCards = await featureStore.saveFlashcards(user.id, 'OpenGL', targetLesson.title, [
      { front: 'What is a VBO?', back: 'Vertex Buffer Object', next_review_at: '2020-01-01T00:00:00.000Z' },
    ]);
    const dueBefore = (await api(appUrl, 'GET', '/api/flashcards?course=OpenGL&due=true', null, cookie)).json;
    assert.equal(dueBefore.length, 1);

    const revCard = await api(appUrl, 'POST', '/api/flashcards/review', {
      card_id: savedCards[0].card_id,
      rating: 'easy',
    }, cookie);
    assert.equal(revCard.res.status, 200);
    assert.equal(revCard.json.difficulty, 'easy');
    assert.equal(revCard.json.repetitions, 1);

    const dueAfter = (await api(appUrl, 'GET', '/api/flashcards?course=OpenGL&due=true', null, cookie)).json;
    assert.equal(dueAfter.length, 0);

    // 7. Recovery: student raises confidence to 5 and masters the topic via quick-check + review!
    await api(appUrl, 'PUT', '/api/me/preferences', {
      confidence: { OpenGL: 5 },
      instructions: '',
    }, cookie);

    const qcPass = await api(appUrl, 'POST', '/api/recall/quick-check', {
      course: 'OpenGL',
      node_id: targetLesson.lesson_id,
      concept: targetLesson.title,
      student_answer: '0.5 kN',
      expected_answer: '500 N',
    }, cookie);
    assert.equal(qcPass.res.status, 200);
    assert.equal(qcPass.json.correct, true);

    // Master all remaining weak nodes via a 100% review grade
    const profMid = await buildAdaptiveLearnerProfile({
      userId: user.id,
      courseTag: 'OpenGL',
      featureStore,
    });
    const gradePass = await api(appUrl, 'POST', '/api/review/grade', {
      course: 'OpenGL',
      items: [
        { id: 'q1', type: 'short', topic_id: targetLesson.lesson_id, concept: targetLesson.title, expected_answer: '500 N' },
        ...(profMid.weak_topics || []).map((w, i) => ({
          id: `w_${i}`,
          type: 'short',
          topic_id: w.id,
          concept: w.name,
          expected_answer: 'ok',
        })),
      ],
      answers: ['0.5 kN', ...(profMid.weak_topics || []).map(() => 'ok')],
    }, cookie);
    assert.equal(gradePass.res.status, 200);

    // Next chat turn now transitions cleanly from SCAFFOLD -> ACCELERATE!
    const chatAccel = await fetch(`${appUrl}/api/v1/sessions/sess_adapt_accel/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ message: 'Ready for the next challenge', course_tag: 'OpenGL' }),
    });
    assert.equal(chatAccel.status, 200);
    await chatAccel.text();
    const sysPromptAccel = fake.requests.at(-1).body.messages[0].content;
    assert.match(sysPromptAccel, /STRATEGY=ACCELERATE/);
  });
});

test('Adaptive 3 (Security R7): Guest 401 & Cross-User IDOR 404 on adaptive endpoints and flashcards', async () => {
  await withStack(async ({ appUrl, featureStore }) => {
    // 1. Guests blocked with 401
    assert.equal((await api(appUrl, 'GET', '/api/courses/any/progress')).res.status, 401);
    assert.equal((await api(appUrl, 'GET', '/api/courses/any/adaptive-profile')).res.status, 401);
    assert.equal((await api(appUrl, 'GET', '/api/flashcards')).res.status, 401);

    // 2. Cross-tenant IDOR isolation
    const alice = await signUp(appUrl, 'Alice', 'alice_adapt@example.test');
    const bob = await signUp(appUrl, 'Bob', 'bob_adapt@example.test');

    const aliceCourse = (await api(appUrl, 'POST', '/api/courses', { name: 'PrivateAI', goal: 'Learn RL in 4 weeks', use_llm: false }, alice.cookie)).json;
    const aliceCards = await featureStore.saveFlashcards(alice.user.id, 'PrivateAI', 'MDP', [
      { front: 'Bellman equation?', back: 'V(s) = max_a ...' },
    ]);

    assert.equal((await api(appUrl, 'GET', `/api/courses/${aliceCourse.id}/progress`, null, bob.cookie)).res.status, 404);
    assert.equal((await api(appUrl, 'GET', `/api/courses/${aliceCourse.id}/adaptive-profile`, null, bob.cookie)).res.status, 404);
    assert.equal(
      (await api(appUrl, 'POST', '/api/flashcards/review', { card_id: aliceCards[0].card_id, rating: 'good' }, bob.cookie)).res.status,
      404
    );
  });
});
