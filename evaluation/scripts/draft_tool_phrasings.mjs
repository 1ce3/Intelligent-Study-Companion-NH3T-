/**
 * Step 1 of the Part 2 test set: a different model drafts chat messages that students might type.
 * It is told what each tool is for, but it never sees the app's code, tool names or trigger words, so the
 * phrasings are not shaped by the implementation. Output: datasets/tool_phrasings_raw.json (kept unedited).
 */
import { writeFileSync } from 'node:fs';
import { gemini } from './gemini.mjs';
const MODEL = process.env.DRAFT_MODEL || 'gemini-3-flash-preview';
const NEEDS = {
  quiz: 'the student wants a set of interactive questions with answer choices to test themselves',
  flashcards: 'the student wants a deck of two-sided cards for memorising',
  roadmap: 'the student wants an ordered list of lessons / a learning path for the whole course, built from the course syllabus',
  visual: 'the student wants a picture: a chart, a flow diagram or a timeline',
  map: 'the student wants to see their personal map of linked concepts for this course',
  none: 'the student asks a normal study question, chats, or MENTIONS quizzes, flashcards, study plans, charts or maps WITHOUT asking for one to be made (for example asks what a quiz covered, or asks how flashcards help memory). No interactive item should be created',
};
const out = [];
for (const lang of ['English', 'Vietnamese']) {
  for (const [need, desc] of Object.entries(NEEDS)) {
    const topic = lang === 'English' ? 'an Operating Systems course (processes, scheduling, synchronisation, deadlock, memory, virtual memory)' : 'môn Cơ sở dữ liệu (mô hình quan hệ, SQL, chuẩn hóa, giao dịch, chỉ mục, sao lưu)';
    const r = await gemini({ model: MODEL, maxTokens: 4000, json: true, messages: [{ role: 'user', content:
      `University students type messages to a study assistant chat for ${topic}. Write 16 different messages in ${lang} for this situation: ${desc}.\nMake them realistic and varied: some polite, some short, some informal, some indirect, a few with typos${lang === 'Vietnamese' ? ' or without accents, some mixing English words the way Vietnamese students do' : ''}. Do not number them. Reply with JSON only: {"messages":["..."]}` }] });
    const list = JSON.parse(r.text).messages;
    out.push({ lang: lang === 'English' ? 'en' : 'vi', need, model: r.model, messages: list });
    console.log(lang, need, list.length);
  }
}
writeFileSync(new URL('../datasets/tool_phrasings_raw.json', import.meta.url), JSON.stringify(out, null, 1));
