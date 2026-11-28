// Roadmap chỉ dựng từ tài liệu thật: trích dẫn phải có trong tệp, thiếu tài liệu thì từ chối.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateNotebookRoadmap, groundLessons, headingLessons, RoadmapDeclined } from './roadmap_generator.js';

const SYLLABUS = [
  { source_id: 's1', name: 'DS-00-Syllabus.pdf', page: 1, text: 'Course outline\nWeek 1: Introduction to data structures\nWeek 2: Recursion and the call stack\nWeek 3: Advanced recursion — backtracking\nWeek 4: Linked lists' },
];
const fakeLLM = (reply) => ({ async *streamChatStep() { yield { type: 'text_delta', delta: JSON.stringify(reply) }; } });

test('groundLessons keeps lessons whose quote is in the files and drops invented ones', () => {
  const { kept, dropped } = groundLessons([
    { title: 'Recursion', evidence: 'Week 2: Recursion  and the CALL stack' },        // khác hoa/thường + khoảng trắng vẫn khớp
    { title: 'Graph theory', evidence: 'Week 9: Dijkstra shortest paths' },          // không có trong tệp
    { title: 'Recursion', evidence: 'Week 2: Recursion and the call stack' },        // trùng tên
  ], SYLLABUS);
  assert.deepEqual(kept.map((l) => l.title), ['Recursion']);
  assert.equal(kept[0].evidence.source_id, 's1');
  assert.equal(kept[0].evidence.page, 1);
  assert.equal(dropped.length, 2);
});

test('headingLessons reads real headings only (English and Vietnamese)', () => {
  const titles = headingLessons([{ text: 'Chương 1: Giới thiệu\nSome paragraph text that is not a heading.\nChương 2: Đệ quy\nChương 3: Sắp xếp' }]).map((l) => l.title);
  assert.deepEqual(titles, ['Chương 1: Giới thiệu', 'Chương 2: Đệ quy', 'Chương 3: Sắp xếp']);
});

test('headingLessons picks the course plan, not the syllabus\'s own contents list, and joins wrapped titles', () => {
  const text = [
    '1.   General Information', '2.   Course Description', '3.   Course Grades',
    'Course Plan   (11 weeks)', 'Week   Content   Notes',
    '1. Introduction and', 'Review', '- Introduction: data structures, algorithms.',
    '2. Recursion (cont)', '- Techniques: divide-conquered, back-tracking.', 'TA',
    '3. Linked List, Stack,', 'Queue Review', '- Linked list: operations.',
    '4. Sorting', '- Quadratic group: bubble, selection, insertion.',
    '5. Sorting (cont)   - Heap sort.',
  ].join('\n');
  const got = headingLessons([{ text }]);
  assert.deepEqual(got.map((l) => l.title), ['Introduction and Review', 'Recursion (cont)', 'Linked List, Stack, Queue Review', 'Sorting', 'Sorting (cont)']);
  assert.equal(got[0].evidence, '1. Introduction and');   // trích dẫn = dòng thật trong tệp
});

test('no material, or too few traceable lessons -> declined with what to upload', async () => {
  await assert.rejects(generateNotebookRoadmap({ courseId: 'c', courseName: 'DSA', material: [] }), RoadmapDeclined);
  await assert.rejects(
    generateNotebookRoadmap({ courseId: 'c', courseName: 'DSA', material: [{ source_id: 'x', name: 'notes.txt', page: 1, text: 'Week 1: Arrays. '.padEnd(200, 'x') }] }),
    (err) => err instanceof RoadmapDeclined && /syllabus/i.test(err.message),
  );
});

test('AI proposal: invented lessons are removed; "enough": false is respected', async () => {
  const rm = await generateNotebookRoadmap({
    courseId: 'c', courseName: 'DSA', material: SYLLABUS,
    aiClient: fakeLLM({ enough: true, lessons: [
      { title: 'Intro', evidence: 'Week 1: Introduction to data structures' },
      { title: 'Recursion', evidence: 'Week 2: Recursion and the call stack' },
      { title: 'Backtracking', evidence: 'Week 3: Advanced recursion — backtracking' },
      { title: 'Red-black trees', evidence: 'Week 7: Balanced trees' },
    ] }),
  });
  assert.deepEqual(rm.lessons.map((l) => l.title), ['Intro', 'Recursion', 'Backtracking']);
  assert.equal(rm.grounded, true);
  assert.equal(rm.origin, 'ai_from_files');
  assert.deepEqual(rm.lessons[1].prerequisite_ids, [rm.lessons[0].id]);

  await assert.rejects(
    generateNotebookRoadmap({ courseId: 'c', courseName: 'DSA', material: SYLLABUS, aiClient: fakeLLM({ enough: false, reason: 'Only lecture slides, no lesson list.' }) }),
    /Only lecture slides/,
  );
});

test('without AI, headings in the syllabus become the lessons', async () => {
  const rm = await generateNotebookRoadmap({ courseId: 'c', courseName: 'DSA', material: SYLLABUS });
  assert.equal(rm.origin, 'headings');
  assert.equal(rm.lessons.length, 4);
  assert.match(rm.lessons[3].title, /Linked lists/);
});

test('weeks written in the material are kept (not regrouped three per week)', async () => {
  const rm = await generateNotebookRoadmap({ courseId: 'c', courseName: 'DSA', material: [{ source_id: null, name: 'Your lesson list', page: null, text: 'Week 1: Recursion\nWeek 2: Sorting\nWeek 2: Sorting (cont)\nWeek 3: Trees' }] });
  assert.deepEqual(rm.lessons.map((l) => [l.week_number, l.day_number]), [[1, 1], [2, 1], [2, 2], [3, 1]]);
});
