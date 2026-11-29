/**
 * DEV/TEST ONLY – a scripted fake of an OpenAI-compatible `/chat/completions` streaming endpoint.
 * Lets the team exercise the whole pipeline (frontend -> server.js -> Module 4/5 -> "LLM") without an API key.
 *
 * Script (looks at the last message):
 *   - tool result just came back     -> streams a short text answer
 *   - user text contains "flashcard" -> calls create_flashcards (arguments split across 2 chunks)
 *   - user text contains "quiz"      -> calls generate_practice_quiz
 *   - "roadmap" / "map" / "game" / "focus" -> generate_study_roadmap / export_dot_map / start_study_minigame / manage_focus_session
 *   - anything else                  -> streams "Echo: <text>"
 *
 * Run standalone:  node dev_adapters/fake_openai_server.js   (listens on 127.0.0.1:8001)
 * then start server.js with LLM_BASE_URL=http://127.0.0.1:8001/v1 LLM_API_KEY=fake LLM_MODEL=fake
 */

import http from 'node:http';
import { pathToFileURL } from 'node:url';

const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const textChunk = (t) => ({ choices: [{ index: 0, delta: { content: t } }] });
const toolChunk = (id, name, args) => ({
  // extra_content mimics Gemini's thought_signature, which must be echoed back on the next step.
  choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: args },
    extra_content: { google: { thought_signature: `sig_${id}` } } }] } }],
});

const FLASHCARD_ARGS = JSON.stringify({
  course_tag: 'CSC10014',
  topic: 'Decomposition',
  cards: [
    { front: 'What is decomposition?', back: 'Splitting a problem into smaller parts.' },
    { front: 'Why decompose?', back: 'Each part can be solved and tested on its own.' },
  ],
});
const QUIZ_ARGS = JSON.stringify({
  topic: 'Decomposition',
  questions: [
    { question: 'Decomposition means…', options: ['Merging parts', 'Splitting a problem'], answer_index: 1, explanation: 'It splits a problem.' },
    { question: 'Parts should be…', options: ['Independent', 'Tightly coupled'], answer_index: 0, explanation: 'Independent parts are easier.' },
  ],
});

// [keyword in user text, tool name, arguments] – one per remaining Module 5 tool
const FAKE_TOOLS = [
  // bài nào không có trích dẫn trong tệp của notebook bị server loại (thiếu tài liệu -> từ chối)
  ['roadmap', 'generate_study_roadmap', { course_tag: 'CSC10014', topic: 'Programming basics', lessons: [
    { title: 'Variables', evidence: 'Week 1: Variables and data types' },
    { title: 'Loops', evidence: 'Week 2: Loops and iteration', prerequisite_titles: ['Variables'] },
    { title: 'Functions', evidence: 'Week 3: Functions and scope', prerequisite_titles: ['Variables', 'Loops'] },
  ] }],
  ['map', 'export_dot_map', { course_tag: 'CSC10014' }],
  ['remember', 'remember_concepts', { concepts: [
    { title: 'Recursion', summary: 'A function solves a problem by calling itself on a smaller input.', related: ['Base case', 'Call stack'] },
    { title: 'Base case', summary: 'The input small enough to answer directly, which stops the recursion.', related: ['Recursion'] },
    { title: 'Call stack', summary: 'Each recursive call waits on the stack until the calls below it return.', related: ['Recursion', 'Stack'] },
  ] }],
  ['chart', 'create_visual', { kind: 'bar', title: 'Comparisons to sort 1,000 items', caption: 'Quadratic sorts grow much faster.', labels: ['Bubble', 'Insertion', 'Merge', 'Quick'], series: [{ name: 'Worst case', values: [499500, 499500, 9976, 499500] }, { name: 'Average', values: [499500, 249750, 8700, 11000] }] }],
  ['diagram', 'create_visual', { kind: 'flow', title: 'fact(3) call stack', nodes: [{ id: 'a', label: 'fact(3)' }, { id: 'b', label: 'fact(2)' }, { id: 'c', label: 'fact(1)' }, { id: 'd', label: 'return 1' }], edges: [{ from: 'a', to: 'b', label: '3 * …' }, { from: 'b', to: 'c', label: '2 * …' }, { from: 'c', to: 'd' }] }],
  ['drawing', 'create_visual', { kind: 'svg', title: 'Stack of plates', svg: '<svg viewBox="0 0 120 80" onload="alert(1)"><script>alert(2)</script><rect x="20" y="50" width="80" height="12" rx="6" fill="#9cc7f0"/><rect x="24" y="36" width="72" height="12" rx="6" fill="#b5e3c4"/><rect x="28" y="22" width="64" height="12" rx="6" fill="#ffe08a"/><text x="60" y="76" text-anchor="middle" font-size="8">push / pop at the top</text><image href="https://evil.example/x.png"/></svg>' }],
  ['steps', 'create_visual', { kind: 'timeline', title: 'Merge sort', items: [{ label: 'Split', detail: 'Halve the array until single items remain' }, { label: 'Sort halves', detail: 'Recursively sort each half' }, { label: 'Merge', detail: 'Merge two sorted halves in O(n)' }] }],
  // trích dẫn theo tên tệp; server dò lại trong chữ của tệp (sai -> chỉ đánh dấu trang, không tô)
  ['cite', 'cite_sources', { citations: [
    { claim: "Newton's second law", file: 'newton.txt', page: 1, quote: 'Second law: F = m a.' },
    { claim: 'Invented claim', file: 'newton.txt', page: 1, quote: 'Fourth law: everything is relative to the observer.' },
  ] }],
  ['game', 'start_study_minigame', { course_tag: 'CSC10014', topic: 'Decomposition', game_type: 'boss_quiz' }],
  ['focus', 'manage_focus_session', { action: 'start', duration_mins: 1, task_label: 'Read chapter 2' }],
];

export function createFakeOpenAIServer() {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      requests.push({ headers: req.headers, body });
      const last = body.messages?.[body.messages.length - 1] || {};
      const userText = String(last.content || '').toLowerCase();
      const packets = [];

      if (last.role === 'tool') {
        packets.push(textChunk('Here you go – '), textChunk('open it below.'));
      } else if (userText.includes('suggest up to 6 items')) {
        // Recommended material: 1 link thật + 1 link bịa -> server phải giữ cái thật, loại cái bịa (cần mạng)
        packets.push(textChunk(JSON.stringify([
          { type: 'article', title: 'Recursion (computer science)', url: 'https://en.wikipedia.org/wiki/Recursion_(computer_science)', source: 'Wikipedia', why: 'Definitions and classic examples' },
          { type: 'article', title: 'The Ultimate Recursion Guide', url: 'https://en.wikipedia.org/wiki/The_Ultimate_Recursion_Guide_That_Does_Not_Exist', source: 'Wikipedia', why: 'Made up' },
        ])));
      } else if (FAKE_TOOLS.some(([kw]) => userText.includes(kw))) {
        const [kw, name, args] = FAKE_TOOLS.find(([k]) => userText.includes(k));
        packets.push(toolChunk(`call_${kw}_1`, name, JSON.stringify(args)));
      } else if (userText.includes('flashcard')) {
        packets.push(toolChunk('call_fc_1', 'create_flashcards', FLASHCARD_ARGS.slice(0, 20)));
        packets.push({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: FLASHCARD_ARGS.slice(20) } }] } }] });
      } else if (userText.includes('quiz')) {
        packets.push(toolChunk('call_qz_1', 'generate_practice_quiz', QUIZ_ARGS));
      } else {
        packets.push(textChunk('Echo: '), textChunk(String(last.content || '')));
      }
      packets.push({ choices: [], usage: { prompt_tokens: 40, completion_tokens: 10, total_tokens: 50 } });

      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end(packets.map(sse).join('') + 'data: [DONE]\n\n');
    });
  });
  return { server, requests };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.FAKE_LLM_PORT || 8001);
  createFakeOpenAIServer().server.listen(port, '127.0.0.1', () => {
    console.log(`[fake-llm] OpenAI-compatible fake on http://127.0.0.1:${port}/v1`);
  });
}
