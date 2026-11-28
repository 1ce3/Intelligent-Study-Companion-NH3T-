// Recommended material: chỉ hiện mục có link sống, tiêu đề khớp, đúng chủ đề; chặn địa chỉ nội bộ (SSRF).
import test from 'node:test';
import assert from 'node:assert/strict';
import { findMaterial, isPublicHttpsUrl, titleSimilarity } from './material_finder.js';

const lookup = async (host) => [{ address: host === 'intranet.example' ? '10.0.0.5' : '93.184.216.34' }];
const html = (title, body = '') => `<html><head><title>${title}</title><meta name="description" content="${body}"></head><body>${body}</body></html>`;
const PAGES = {
  'https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dgood1': { json: { title: 'Recursion in 100 Seconds', author_name: 'Fireship' } },
  'https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dfake9': { status: 404 },
  'https://cs.example.edu/recursion': { html: html('Recursion and the call stack – CS 61A', 'Base case, recursive case and the call stack explained.') },
  'https://blog.example.com/cooking': { html: html('Ten pasta recipes', 'Boil water and add salt.') },
  'https://moved.example.com/a': { status: 302, location: 'https://intranet.example/secret' },
};
const fetchImpl = async (url) => {
  const p = PAGES[url];
  if (!p) return new Response('nope', { status: 404 });
  if (p.location) return new Response(null, { status: p.status, headers: { location: p.location } });
  if (p.json) return new Response(JSON.stringify(p.json), { status: 200, headers: { 'content-type': 'application/json' } });
  if (p.html) return new Response(p.html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  return new Response('', { status: p.status });
};
const fakeAI = (items) => ({ async *streamChatStep() { yield { type: 'text_delta', delta: JSON.stringify(items) }; } });

test('SSRF guard: https + public addresses only', async () => {
  assert.equal(await isPublicHttpsUrl('https://cs.example.edu/x', lookup), true);
  assert.equal(await isPublicHttpsUrl('http://cs.example.edu/x', lookup), false);
  assert.equal(await isPublicHttpsUrl('https://intranet.example/x', lookup), false);
  assert.equal(await isPublicHttpsUrl('https://127.0.0.1/x', lookup), false);
  assert.equal(await isPublicHttpsUrl('https://[::1]/x', lookup), false);
  assert.equal(await isPublicHttpsUrl('https://localhost:8000/', lookup), false);
});

test('titleSimilarity tolerates extra words but not a different title', () => {
  assert.ok(titleSimilarity('Recursion in 100 Seconds', 'Recursion in 100 Seconds - YouTube') >= 0.5);
  assert.ok(titleSimilarity('Dynamic programming masterclass', 'Recursion in 100 Seconds') < 0.5);
});

test('only live, title-matching, on-topic items survive the background check', async () => {
  const r = await findMaterial({
    course: 'DSA', topics: ['Recursion and the call stack'], env: {}, fetchImpl, lookup,
    aiClient: fakeAI([
      { type: 'video', title: 'Recursion in 100 Seconds', url: 'https://www.youtube.com/watch?v=good1', why: 'Quick intro' },
      { type: 'video', title: 'Recursion masterclass', url: 'https://www.youtube.com/watch?v=fake9' },          // video không tồn tại
      { type: 'article', title: 'Recursion and the call stack', url: 'https://cs.example.edu/recursion' },
      { type: 'article', title: 'Understanding recursion deeply', url: 'https://cs.example.edu/recursion' },  // trùng link -> bỏ
      { type: 'article', title: 'Ten pasta recipes', url: 'https://blog.example.com/cooking' },               // sống, đúng tên nhưng lạc đề
      { type: 'article', title: 'Internal notes', url: 'https://moved.example.com/a' },                       // chuyển hướng vào mạng nội bộ
    ]),
  });
  assert.deepEqual(r.items.map((i) => i.url).sort(), ['https://cs.example.edu/recursion', 'https://www.youtube.com/watch?v=good1']);
  assert.equal(r.rejected, 3);
  const vid = r.items.find((i) => i.type === 'video');
  assert.equal(vid.title, 'Recursion in 100 Seconds');
  assert.equal(vid.verification.ok, true);
  assert.ok(vid.verification.matched.includes('recursion'));
});
