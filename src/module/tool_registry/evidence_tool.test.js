// cite_sources: trích dẫn được dò lại trong chữ của tệp; tô vàng chỉ khi khớp nguyên văn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCiteSourcesHandler, locateQuote } from './evidence_tool.js';

const SOURCES = [
  { id: 'src-1', name: 'DS-02-Recursion.pdf', pages: [
    { page: 1, text: 'Chapter 2 — Recursion' },
    { page: 4, text: 'A recursive function calls itself\non a smaller input until it reaches   the base case.' },
  ] },
];
const storage = {
  listSources: async (uid) => (uid === 'me' ? SOURCES.map(({ id, name }) => ({ id, name })) : []),
  getSourceContent: async (uid, id) => (uid === 'me' ? SOURCES.find((s) => s.id === id) : null),
};

test('locateQuote ignores case, line breaks and spacing, prefers the cited page', () => {
  assert.equal(locateQuote(SOURCES[0].pages, 'calls itself on a smaller input', 1), 4);
  assert.equal(locateQuote(SOURCES[0].pages, 'UNTIL IT REACHES THE BASE CASE'), 4);
  assert.equal(locateQuote(SOURCES[0].pages, 'loops forever'), null);
});

test('cite_sources: exact quotes are highlighted, wrong quotes fall back to the page, unknown files are dropped', async () => {
  const run = createCiteSourcesHandler(storage);
  const r = await run({ citations: [
    { claim: 'Recursion shrinks the input', source_id: 'src-1', page: 1, quote: 'calls itself on a smaller input' },   // trang sai -> sửa thành 4
    { claim: 'Made up', file: 'ds-02-recursion.pdf', page: 4, quote: 'recursion is always faster than loops' },
    { claim: 'Someone else\'s file', source_id: 'src-999', quote: 'anything at all here' },
  ] }, { userId: 'me' });
  assert.equal(r.citations.length, 2);
  assert.deepEqual(r.citations[0], { claim: 'Recursion shrinks the input', source_id: 'src-1', source: 'DS-02-Recursion.pdf', page: 4, quote: 'calls itself on a smaller input', match: 'exact' });
  assert.equal(r.citations[1].match, 'passage');
  assert.equal(r.citations[1].quote, null);
  assert.equal(r.citations[1].page, 4);
  assert.equal(r.verified, 1);

  // tệp của người khác không bao giờ được trích
  assert.equal((await run({ citations: [{ claim: 'x', source_id: 'src-1', quote: 'calls itself on a smaller input' }] }, { userId: 'other' })).citations.length, 0);
});
