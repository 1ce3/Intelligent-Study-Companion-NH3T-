/**
 * Algorithmic Document Processing, Keyword Extraction, Extractive Compression & Deterministic Citation Alignment
 * Path: src/module/rag/text_compressor.js
 *
 * Replaces expensive raw-document LLM dumps and extra `cite_sources` round-trips with fast (< 5 ms),
 * zero-token Unicode (EN + VI) algorithms:
 *  1. `chunkDocumentPages()`          — splits long pages / TXT / MD / DOCX into ~600-char overlapping chunks.
 *  2. `extractKeywords()`             — TF-IDF / RAKE-style keyword extraction for indexing & query scoring.
 *  3. `compressChunkForQuery()`       — extractive top-sentence compressor (~450 chars instead of 1,500 chars/page).
 *  4. `extractDeterministicCitations()` — aligns assistant reply sentences to retrieved chunks (0 extra LLM calls).
 *  5. `compressMaterialForRoadmap()`  — distills 24k chars of raw docs down to ~5k chars of headings/TOC/key lines.
 */

import { tokenizeUnicode, foldVietnamese, combinedStopWords } from '../i18n/index.js';

/**
 * Splits extracted pages (`string[]`) into overlapping paragraph-aware chunks preserving `page_number`.
 * Prevents `.txt`/`.md`/`.docx` or dense PDF pages from being stored as 1 giant truncated chunk.
 */
export function chunkDocumentPages(pages = [], { maxChunkChars = 650, overlapChars = 100 } = {}) {
  const out = [];
  for (let pIdx = 0; pIdx < pages.length; pIdx += 1) {
    const pageNumber = pIdx + 1;
    const raw = String(pages[pIdx] || '').normalize('NFC').replace(/\r\n/g, '\n').trim();
    if (!raw) continue;

    if (raw.length <= maxChunkChars) {
      out.push({ page_number: pageNumber, content_text: raw });
      continue;
    }

    // Split on paragraph breaks first, then pack greedily into <= maxChunkChars windows with overlap
    const paragraphs = raw.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let buf = '';

    const pushBuf = (text) => {
      const clean = text.trim();
      if (clean) out.push({ page_number: pageNumber, content_text: clean });
    };

    for (const para of paragraphs) {
      if (para.length > maxChunkChars) {
        // Long single paragraph (e.g. continuous text or dense PDF page): split by sentences/lines
        if (buf) {
          pushBuf(buf);
          buf = '';
        }
        const parts = para.split(/(?<=[.!?])\s+|\n/).filter(Boolean);
        let cur = '';
        for (const part of parts) {
          if (part.length > maxChunkChars) {
            if (cur) { pushBuf(cur); cur = ''; }
            for (let off = 0; off < part.length; off += Math.max(120, maxChunkChars - overlapChars)) {
              pushBuf(part.slice(off, off + maxChunkChars));
            }
            continue;
          }
          if (cur && cur.length + 1 + part.length > maxChunkChars) {
            pushBuf(cur);
            cur = cur.slice(Math.max(0, cur.length - overlapChars)).trim();
          }
          cur = cur ? `${cur} ${part}` : part;
        }
        if (cur) pushBuf(cur);
        continue;
      }

      if (buf && buf.length + 2 + para.length > maxChunkChars) {
        pushBuf(buf);
        const tail = buf.slice(Math.max(0, buf.length - overlapChars)).trim();
        buf = tail ? `${tail}\n\n${para}` : para;
      } else {
        buf = buf ? `${buf}\n\n${para}` : para;
      }
    }
    if (buf) pushBuf(buf);
  }
  return out;
}

/**
 * Extracts top keywords/keyphrases from a text using frequency + phrase-cooccurrence scoring (RAKE/TF hybrid).
 * Supports both English and Vietnamese (Unicode NFC).
 */
export function extractKeywords(text = '', { maxKeywords = 12 } = {}) {
  const stops = combinedStopWords();
  const clean = String(text || '').normalize('NFC').replace(/```[\s\S]*?```/g, ' ');
  const tokens = tokenizeUnicode(clean, { minAsciiLen: 3, dropStopWords: true });
  if (!tokens.length) return [];

  const freq = new Map();
  for (const t of tokens) freq.set(t, (freq.get(t) || 0) + 1);

  // Also collect 2-word adjacent non-stop phrases (great for Vietnamese compound words like "đệ quy", "đồ thị", "tư duy")
  const phraseFreq = new Map();
  const rawWords = clean
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  for (let i = 0; i < rawWords.length - 1; i += 1) {
    const a = rawWords[i].replace(/^-+|-+$/g, '');
    const b = rawWords[i + 1].replace(/^-+|-+$/g, '');
    if (!a || !b || stops.has(a) || stops.has(b) || /^\d+$/.test(a) || /^\d+$/.test(b)) continue;
    if (a.length < 2 || b.length < 2) continue;
    const bi = `${a} ${b}`;
    phraseFreq.set(bi, (phraseFreq.get(bi) || 0) + 1);
  }

  const scored = [];
  for (const [term, count] of phraseFreq.entries()) {
    if (count >= 2 || phraseFreq.size <= maxKeywords) {
      scored.push({ term, score: count * 2.2 });
    }
  }
  for (const [term, count] of freq.entries()) {
    scored.push({ term, score: count * (term.length >= 6 ? 1.2 : 1.0) });
  }
  scored.sort((a, b) => b.score - a.score || b.term.length - a.term.length);

  const out = [];
  const seen = new Set();
  for (const { term } of scored) {
    if (seen.has(term)) continue;
    seen.add(term);
    out.push(term);
    if (out.length >= maxKeywords) break;
  }
  return out;
}

/**
 * Query-time extractive snippet compression (0 LLM tokens):
 * Given a chunk (up to 1,500+ chars) and a student's query, picks the highest-scoring 2–3 sentences
 * (matching both exact NFC Unicode tokens and accent-folded Vietnamese tokens) up to `maxChars` (~480).
 */
export function compressChunkForQuery(chunkText = '', queryText = '', { maxChars = 480 } = {}) {
  const clean = String(chunkText || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;

  const qTokens = tokenizeUnicode(queryText, { minAsciiLen: 3, dropStopWords: true });
  if (!qTokens.length) return clean.slice(0, maxChars).trimEnd();

  const qExact = new Set(qTokens);
  const qFolded = new Set(qTokens.map(foldVietnamese));

  const sentences = clean
    .split(/(?<=[.!?])\s+|(?=\s[-•]\s)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
  if (sentences.length <= 2) return clean.slice(0, maxChars).trimEnd();

  const scored = sentences.map((s, idx) => {
    const sTokens = tokenizeUnicode(s, { minAsciiLen: 2, dropStopWords: true });
    let score = 0;
    const matched = new Set();
    for (const t of sTokens) {
      if (qExact.has(t) && !matched.has(t)) {
        score += 2.0;
        matched.add(t);
      } else {
        const f = foldVietnamese(t);
        if (qFolded.has(f) && !matched.has(f)) {
          score += 1.4;
          matched.add(f);
        }
      }
    }
    // Slight preference for earlier heading/topic sentences on ties
    const lengthNorm = Math.sqrt(Math.max(4, sTokens.length));
    return { idx, s, score: score / lengthNorm + (idx === 0 ? 0.05 : 0) };
  });

  // Always pick the top-scoring sentences, then keep them in original reading order
  const ranked = [...scored].sort((a, b) => b.score - a.score || a.idx - b.idx);
  const chosenIdx = new Set();
  let total = 0;
  for (const item of ranked) {
    if (chosenIdx.size >= 3) break;
    if (chosenIdx.size > 0 && item.score <= 0.06) break;
    const nextLen = total + (total ? 4 : 0) + item.s.length;
    if (chosenIdx.size > 0 && nextLen > maxChars) continue;
    chosenIdx.add(item.idx);
    total = nextLen;
  }
  if (!chosenIdx.size) return clean.slice(0, maxChars).trimEnd();

  // Spend the rest of the budget on the sentences next to the matches: the number, unit or condition the student asks
  // about often stands in the following sentence, which need not share a word with the question.
  for (let distance = 1; distance <= 2; distance += 1) {
    for (const i of ranked.filter((r) => chosenIdx.has(r.idx)).map((r) => r.idx)) {
      for (const near of [i + distance, i - distance]) {
        const s = sentences[near];
        if (!s || chosenIdx.has(near) || total + 4 + s.length > maxChars) continue;
        chosenIdx.add(near);
        total += 4 + s.length;
      }
    }
  }

  const ordered = [...chosenIdx].sort((a, b) => a - b).map((i) => sentences[i]);
  const joined = ordered.join(' … ');
  return joined.length > maxChars ? `${joined.slice(0, maxChars - 1).trimEnd()}…` : joined;
}

/**
 * Deterministic Citation Aligner (replaces the extra `cite_sources` LLM round-trip!):
 * Aligns key sentences of the assistant's final reply against `retrievedChunks` using Unicode +
 * accent-folded token overlap, returning exact quotes copied verbatim from the source chunks
 * so the PDF/text viewer highlights the exact sentence in yellow — in < 5 ms and 0 LLM tokens!
 */
export function extractDeterministicCitations(replyText = '', retrievedChunks = [], { maxCitations = 4 } = {}) {
  const cleanReply = String(replyText || '').normalize('NFC').replace(/```[\s\S]*?```/g, ' ').trim();
  if (!cleanReply || !Array.isArray(retrievedChunks) || retrievedChunks.length === 0) return [];

  const replyTokens = tokenizeUnicode(cleanReply, { minAsciiLen: 3, dropStopWords: true });
  const replyExact = new Set(replyTokens);
  const replyFolded = new Set(replyTokens.map(foldVietnamese));
  if (!replyExact.size) return [];

  const candidates = [];
  for (const ch of retrievedChunks) {
    const rawText = String(ch.raw_excerpt || ch.excerpt || ch.content_text || '').normalize('NFC').trim();
    if (!rawText) continue;
    const sentences = rawText
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter((s) => s.length >= 25);

    let bestSent = null;
    let bestScore = 0;
    for (const sent of sentences) {
      const sTokens = tokenizeUnicode(sent, { minAsciiLen: 3, dropStopWords: true });
      if (sTokens.length < 3) continue;
      let hits = 0;
      const counted = new Set();
      for (const t of sTokens) {
        const f = foldVietnamese(t);
        if (counted.has(f)) continue;
        if (replyExact.has(t)) { hits += 1.0; counted.add(f); }
        else if (replyFolded.has(f)) { hits += 0.8; counted.add(f); }
      }
      const score = hits / Math.sqrt(sTokens.length);
      if (score > bestScore) {
        bestScore = score;
        bestSent = sent;
      }
    }

    // Even if cross-language (EN source + VI reply -> lower lexical score), cite the top retrieved chunk's lead sentence
    const quoteSource = bestSent || sentences[0] || rawText;
    const words = quoteSource.split(/\s+/);
    const quote = words.length > 28 ? words.slice(0, 26).join(' ') : quoteSource;

    candidates.push({
      source_id: ch.source_id || null,
      source: ch.file || ch.file_name || 'Source',
      page: Number(ch.page ?? ch.page_number ?? 1),
      quote: quote.slice(0, 220),
      match: 'exact',
      _score: bestScore,
    });
  }

  candidates.sort((a, b) => b._score - a._score);
  const out = [];
  const seenKey = new Set();
  for (const c of candidates) {
    const key = `${c.source_id || c.source}:${c.page}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    const { _score, ...pub } = c;
    out.push(pub);
    if (out.length >= maxCitations) break;
  }
  return out;
}

/**
 * Pre-compresses raw document pages before sending to an LLM for roadmap extraction (when headings
 * weren't clean enough for 0-token algorithmic parsing). Keeps TOC/outline/heading/numbered/short title
 * lines instead of shipping 24,000 chars of raw prose -> reduces input tokens by ~70–80%!
 */
export function compressMaterialForRoadmap(material = [], { maxChars = 6000 } = {}) {
  const HEADING_HINT = /^\s*(?:chapter|lesson|week|unit|module|topic|lecture|session|part|section|bài|chương|tuần|phần|mục|chủ đề|\d{1,2}[.)]\s+|[IVX]{1,4}[.)]\s+|#{1,4}\s+)/iu;
  const TOC_HINT = /syllabus|outline|contents|curriculum|schedule|overview|objectives|đề cương|mục lục|chương trình|lịch học/i;

  const blocks = [];
  let budget = maxChars;

  for (const m of material) {
    if (budget <= 0) break;
    const raw = String(m.text || '').normalize('NFC');
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const isTocDoc = TOC_HINT.test(m.name || '') || TOC_HINT.test(raw.slice(0, 400));

    let keptLines;
    if ((isTocDoc && raw.length <= budget) || raw.length <= Math.min(1200, budget)) {
      keptLines = lines;
    } else {
      // Keep structural heading lines, short title-like lines (<= 90 chars), and top keyword-dense lines
      const topKws = new Set(extractKeywords(raw, { maxKeywords: 10 }));
      keptLines = lines.filter((ln, idx) => {
        if (HEADING_HINT.test(ln)) return true;
        if (idx < 3 && ln.length <= 140) return true; // page header / slide title
        if (ln.length >= 6 && ln.length <= 85 && !/[.!?]$/.test(ln)) return true;
        const toks = tokenizeUnicode(ln, { minAsciiLen: 3 });
        return toks.some((t) => topKws.has(t)) && ln.length <= 140;
      });
      if (keptLines.length < 2) keptLines = lines.slice(0, 12);
    }

    const compact = keptLines.join('\n').slice(0, budget);
    if (!compact) continue;
    budget -= compact.length;
    blocks.push({ ...m, text: compact });
  }
  return blocks;
}
