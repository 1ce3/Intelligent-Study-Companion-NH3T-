/**
 * 10-Journey End-to-End User Simulation (EN + VI + Optimization Regressions)
 * Run: node --test src/module/run_user_simulation.js
 *
 * Exercises realistic student flows against the live HTTP server (`server.js`),
 * `memory_storage`, `feature_store`, `i18n`, `text_compressor`, `llm_router`,
 * `roadmap_generator`, `weekly_scheduler`, `review_generator`, and `hallucination_checker`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, call, chat, signUp, listen, createScriptedLLM, text, toolCall } from './test_helpers.js';
import { ruleRole } from './config/llm_router.js';
import { detectLanguage, foldVietnamese, slugifyConceptId, extractLocalDefinition } from './i18n/index.js';
import { chunkDocumentPages, compressChunkForQuery, compressMaterialForRoadmap } from './rag/text_compressor.js';
import { verifyAssistantReply } from './security/hallucination_checker.js';
import { buildWeeklyDraft } from './planner/weekly_scheduler.js';
import { buildReviewSet } from './review/review_generator.js';
import { createFeatureStore } from './storage/feature_store.js';
import { createMemoryStorage } from './dev_adapters/memory_storage.js';

function llmSettings(llmUrl) {
  return {
    settings: {
      llm_providers: {
        fast: { kind: 'openai_compatible', base_url: `${llmUrl}/v1`, secret_name: 'provider:fast:api_key' },
      },
      llm_routes: {
        default: { provider: 'fast', model: 'fast-sim' },
        quiz: { provider: 'fast', model: 'quiz-sim' },
        planning: { provider: 'fast', model: 'plan-sim' },
        code: { provider: 'fast', model: 'code-sim' },
        reasoning: { provider: 'fast', model: 'math-sim' },
        research: { provider: 'fast', model: 'research-sim' },
      },
    },
    secrets: { 'provider:fast:api_key': 'sk-sim-key-0000' },
  };
}

async function withSimulatedApp(llmHandler, fn) {
  const llm = createScriptedLLM(llmHandler);
  const llmUrl = await listen(llm.server);
  const app = await bootApp(llmSettings(llmUrl));
  try {
    await fn({ app, llm });
  } finally {
    app.close();
    llm.server.close();
  }
}

test('Journey 1 & 2: Bilingual i18n, router rules (EN+VI), chunking & accentless Vietnamese search', async () => {
  // Verify EN & VI Unicode router rules all work (regression for missing /u flag in en.js)
  assert.equal(ruleRole('Quiz me on recursion'), 'quiz');
  assert.equal(ruleRole('Tạo bài trắc nghiệm chương 2'), 'quiz');
  assert.equal(ruleRole('Build a study plan for finals'), 'planning');
  assert.equal(ruleRole('Lập lộ trình học môn Giải tích'), 'planning');
  assert.equal(ruleRole('Debug my python algorithm'), 'code');
  assert.equal(ruleRole('Sửa lỗi thuật toán đệ quy'), 'code');
  assert.equal(ruleRole('Prove the theorem using an integral'), 'reasoning');
  assert.equal(ruleRole('Chứng minh định lý tích phân'), 'reasoning');
  assert.equal(ruleRole('Find papers on transformers'), 'research');
  assert.equal(ruleRole('Tìm tài liệu nghiên cứu về mạng nơ-ron'), 'research');

  // Verify Vietnamese slug & folding
  assert.equal(detectLanguage('Giải thuật đệ quy là phương pháp gọi lại chính nó'), 'vi');
  assert.equal(detectLanguage('Recursion solves a problem by reducing it to smaller subproblems'), 'en');
  assert.equal(foldVietnamese('Giải thuật đệ quy'), 'giai thuat de quy');
  assert.match(slugifyConceptId('Giải thuật đệ quy'), /^concept_giai_thuat_de_quy_[a-z0-9]+$/);

  // Verify accentless Vietnamese search in memory_storage
  const storage = createMemoryStorage();
  const u = await storage.createUser({ email: 'vi@test.edu', displayName: 'Minh', passwordHash: 'hash' });
  const c = await storage.createCourse(u.user_id, 'DSA');
  const fullCourse = await storage.getCourse(u.user_id, c.id);
  await storage.createSource(u.user_id, {
    course: fullCourse,
    fileName: 'DeQuy.txt',
    fileType: 'txt',
    mimeType: 'text/plain',
    bytes: Buffer.from('Giải thuật đệ quy chia bài toán lớn thành các bài toán con nhỏ hơn.', 'utf8'),
    pages: ['Giải thuật đệ quy chia bài toán lớn thành các bài toán con nhỏ hơn.'],
  });

  const hits = await storage.searchDocumentChunks({
    userId: u.user_id,
    courseTag: 'DSA',
    queryText: 'giai thuat de quy',
    topK: 4,
  });
  assert.equal(hits.length, 1);
  assert.match(hits[0].excerpt, /Giải thuật đệ quy/);
});

test('Journey 3 & 4: Algorithm-first roadmap (0 LLM tokens) + Vietnamese busy-day weekly planner', async () => {
  await withSimulatedApp(() => ({}), async ({ app, llm }) => {
    const u = await signUp(app.appUrl, 'plan@test.edu', 'Lan');
    const c = (await call(app.appUrl, 'POST', '/api/courses', { cookie: u.cookie, body: { name: 'DSA' } })).json;

    const syllabus = [
      'Đề cương môn Cấu trúc dữ liệu',
      'Chương 1: Giới thiệu độ phức tạp thuật toán',
      'Chương 2: Giải thuật đệ quy và quay lui',
      'Chương 3: Danh sách liên kết và ngăn xếp',
      'Chương 4: Cây nhị phân tìm kiếm',
    ].join('\n');

    const form = new FormData();
    form.append('course', 'DSA');
    form.append('file', new Blob([syllabus], { type: 'text/plain' }), 'DeCuong.txt');
    const upRes = await fetch(`${app.appUrl}/api/sources`, {
      method: 'POST',
      headers: { Cookie: u.cookie },
      body: form,
    });
    assert.equal(upRes.status, 201);

    const rm = await call(app.appUrl, 'POST', `/api/courses/${c.id}/roadmap/generate`, {
      cookie: u.cookie,
      body: { goal: 'Hoàn thành trong 4 tuần' },
    });
    assert.equal(rm.status, 201);
    assert.equal(rm.json.origin, 'headings');
    assert.equal(rm.json.lessons.length, 4);
    assert.equal(llm.requests.length, 0, 'Structured syllabus should cost 0 LLM calls');

    // Weekly planner with Vietnamese busy-day note: "bận thứ 5, nghỉ chủ nhật"
    const draft = buildWeeklyDraft({
      courses: [{ id: c.id, name: 'DSA' }],
      roadmaps: [rm.json],
      sources: [],
      events: [],
      preferences: {},
      note: 'Tuần này bận thứ 5, nghỉ chủ nhật',
      todayStr: '2026-12-07', // Monday
    });
    const scheduledWeekdays = new Set(draft.items.map((it) => new Date(`${it.date}T00:00:00`).getDay()));
    assert.ok(!scheduledWeekdays.has(4), 'Thursday (thứ 5) should be blocked');
    assert.ok(!scheduledWeekdays.has(0), 'Sunday (chủ nhật) should be blocked');
  });
});

test('Journey 5 & 6: Intent-gated tools ("show map", "tạo thẻ ghi nhớ") + RAG compression + cross-language grounding', async () => {
  await withSimulatedApp(() => ({ chunks: [text('Đệ quy gọi lại chính nó đến điều kiện dừng (trang 1).')] }), async ({ app, llm }) => {
    const u = await signUp(app.appUrl, 'chat@test.edu', 'Huy');
    await call(app.appUrl, 'POST', '/api/courses', { cookie: u.cookie, body: { name: 'CS101' } });

    // Normal chat: heavy optional tools stripped
    await chat(app.appUrl, 'sim_normal', { message: 'Explain recursion simply', course_tag: 'CS101' }, u.cookie);
    const normalToolNames = (llm.requests.at(-1).body.tools || []).map((t) => t.function.name);
    assert.ok(!normalToolNames.includes('create_flashcards'));
    assert.ok(!normalToolNames.includes('generate_practice_quiz'));
    assert.ok(!normalToolNames.includes('export_dot_map'));
    assert.ok(!normalToolNames.includes('cite_sources'));
    assert.ok(!normalToolNames.includes('remember_concepts'));

    // "show map" must include export_dot_map (regression test)
    await chat(app.appUrl, 'sim_map', { message: 'show map', course_tag: 'CS101' }, u.cookie);
    const mapToolNames = (llm.requests.at(-1).body.tools || []).map((t) => t.function.name);
    assert.ok(mapToolNames.includes('export_dot_map'));

    // Vietnamese flashcard intent must include create_flashcards
    await chat(app.appUrl, 'sim_vi_fc', { message: 'tạo thẻ ghi nhớ về đệ quy', course_tag: 'CS101' }, u.cookie);
    const viToolNames = (llm.requests.at(-1).body.tools || []).map((t) => t.function.name);
    assert.ok(viToolNames.includes('create_flashcards'));
  });

  // Extractive compression shrinks large chunks while preserving relevant sentence
  const bigPage = `${'Filler background paragraph about history and administration. '.repeat(25)}\n\nBase case terminates recursion when n equals zero so the stack unwinds cleanly.\n\n${'Additional administrative syllabus notes for grading policy. '.repeat(25)}`;
  const chunks = chunkDocumentPages([bigPage]);
  assert.ok(chunks.length >= 2);
  const compressed = compressChunkForQuery(bigPage, 'base case terminates recursion', 480);
  assert.ok(compressed.length <= 500);
  assert.match(compressed, /Base case terminates recursion/i);

  // Roadmap material compressor keeps headings within budget
  const compactMat = compressMaterialForRoadmap([{ name: 'Syllabus.pdf', page: 1, text: `Week 1: Arrays\n${'filler '.repeat(1200)}\nWeek 2: Trees` }], { maxChars: 400 });
  const compactJoined = compactMat.map((m) => m.text).join('\n');
  assert.ok(compactJoined.length <= 450);
  assert.match(compactJoined, /Week 1: Arrays/);
  assert.match(compactJoined, /Week 2: Trees/);

  // Cross-language grounding: English PDF + Vietnamese reply -> `partial` cross-language note, no false "Low overlap" warning
  const grounding = verifyAssistantReply({
    text: 'Theo tài liệu trang 1, hàm đệ quy sẽ tự gọi lại chính nó cho đến khi gặp điều kiện dừng.',
    retrievedChunks: [{ file: 'Lecture1.pdf', page: 1, excerpt: 'A recursive function calls itself on a smaller subproblem until it hits the base case.' }],
    ragCalled: true,
    resourceNames: ['Lecture1.pdf'],
  });
  assert.equal(grounding.status, 'partial');
  assert.ok(!grounding.flags.some((f) => f.code === 'LOW_RAG_GROUNDING'));
  assert.match(grounding.summary, /Cross-language/i);
});

test('Journey 7 & 8: Local-first concept explain (0 LLM calls), VI save slug, unique Review IDs (no fake distractors)', async () => {
  await withSimulatedApp(() => ({}), async ({ app, llm }) => {
    const u = await signUp(app.appUrl, 'rev@test.edu', 'An');
    await call(app.appUrl, 'POST', '/api/courses', { cookie: u.cookie, body: { name: 'CS101' } });

    // Local definition extraction (0 LLM calls)
    const exp = await call(app.appUrl, 'POST', '/api/concepts/explain', {
      cookie: u.cookie,
      body: {
        term: 'Backtracking',
        course: 'CS101',
        context: 'Backtracking is an algorithmic technique that explores candidate solutions incrementally and abandons invalid paths.',
      },
    });
    assert.equal(exp.status, 200);
    assert.equal(exp.json.source, 'local_context');
    assert.equal(llm.requests.length, 0);

    // Local Vietnamese extraction
    const localVi = extractLocalDefinition('Đệ quy', 'Đệ quy là kỹ thuật hàm tự gọi lại chính nó trên bài toán con nhỏ hơn.');
    assert.ok(localVi && localVi.includes('tự gọi lại'));

    // Save Vietnamese concept -> clean slug ID
    const saved = await call(app.appUrl, 'POST', '/api/concepts/save', {
      cookie: u.cookie,
      body: { term: 'Cây nhị phân', course: 'CS101', explanation: 'Cấu trúc dữ liệu dạng cây mỗi nút có tối đa 2 con.' },
    });
    assert.equal(saved.status, 201);
    assert.match(saved.json.graph_node.id, /^concept_cay_nhi_phan_[a-z0-9]+$/);
  });

  // Review set with 1 note: NO fake "Unrelated concept definition" & ALL item IDs unique!
  const smallSet = buildReviewSet({
    course: 'CS101',
    notes: [{ title: 'Recursion', main_theory: 'A function calling itself until reaching a base case.' }],
    form: 'mix',
    count: 6,
  });
  assert.ok(!JSON.stringify(smallSet).includes('Unrelated concept definition'));
  const smallIds = smallSet.items.map((it) => it.id);
  assert.equal(new Set(smallIds).size, smallIds.length, 'Every review item must have a unique id even on fallback');

  // Review set with 4 Vietnamese notes: localized stems + rotated Connect pairs
  const viSet = buildReviewSet({
    course: 'DSA',
    notes: [
      { title: 'Đệ quy', main_theory: 'Kỹ thuật hàm tự gọi lại chính nó trên bài toán con nhỏ hơn.' },
      { title: 'Ngăn xếp', main_theory: 'Cấu trúc dữ liệu vào sau ra trước LIFO.' },
      { title: 'Hàng đợi', main_theory: 'Cấu trúc dữ liệu vào trước ra trước FIFO.' },
      { title: 'Bảng băm', main_theory: 'Cấu trúc ánh xạ khóa sang chỉ số mảng qua hàm băm.' },
    ],
    form: 'mix',
    count: 6,
    language: 'vi',
  });
  assert.ok(viSet.items.some((it) => /Phát biểu nào mô tả đúng|Nối mỗi khái niệm|Giải thích ngắn gọn/.test(it.question)));
  const viIds = viSet.items.map((it) => it.id);
  assert.equal(new Set(viIds).size, viIds.length);
});

test('Journey 9 & 10: Metered background LLM (0 charge on error, fallback at 0 quota) & feature_store cross-bucket retry', async () => {
  // 9a: Failed provider call in background concept explain charges 0 tokens
  await withSimulatedApp(() => ({ status: 503, error: 'upstream down' }), async ({ app }) => {
    const u = await signUp(app.appUrl, 'quota@test.edu', 'Binh');
    const before = (await app.storage.getUserQuota(u.user.id)).tokens_used;
    const exp = await call(app.appUrl, 'POST', '/api/concepts/explain', {
      cookie: u.cookie,
      body: { term: 'Eigenvalue', course: 'Math', context: '' },
    });
    assert.equal(exp.status, 200);
    assert.equal(exp.json.source, 'fallback');
    const after = (await app.storage.getUserQuota(u.user.id)).tokens_used;
    assert.equal(after, before, 'Failed provider call must not bill user quota');
  });

  // 10: feature_store dirty-key flush retries failed bucket even when next write hits a DIFFERENT bucket
  const storage = createMemoryStorage();
  const fs = createFeatureStore();
  fs.useStorage(storage);
  await fs.load(storage);
  const uid = '22222222-2222-4222-8222-222222222222';

  const realSave = storage.saveFeatureRows.bind(storage);
  storage.saveFeatureRows = async () => { throw new Error('transient pg error'); };
  await assert.rejects(fs.createEvent(uid, { title: 'MissedWrite', date: '2026-12-10' }), /transient pg error/);

  storage.saveFeatureRows = realSave;
  // Next write touches a DIFFERENT bucket (`userStreaks`), must still flush the failed `events` bucket!
  await fs.upsertUserStreak(uid, { current_streak: 2, longest_streak: 2, last_completed_date: '2026-12-10' });

  const reloaded = createFeatureStore();
  reloaded.useStorage(storage);
  await reloaded.load(storage);
  assert.deepEqual((await reloaded.listEvents(uid)).map((e) => e.title), ['MissedWrite']);
  assert.equal((await reloaded.getUserStreak(uid)).current_streak, 2);
});
