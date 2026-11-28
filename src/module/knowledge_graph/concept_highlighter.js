/**
 * Deterministic CS Algorithm #6: Aho-Corasick Multi-Pattern Concept Highlighter (v2)
 * + Precision-First New-Concept Extractor + Coursera-Style In-Lesson Quick Check
 * Path: src/module/knowledge_graph/concept_highlighter.js
 *
 * Pipeline:
 * 1. Markdown-Safe Masking: blanks out fenced code blocks, inline code, URLs, and LaTeX math
 *    with equal-length spaces so (start, end) character offsets always land on safe prose.
 * 2. Aho-Corasick Automaton (Trie + BFS failure links, O(L + z)):
 *    - Indexes ALL saved Notes across ALL notebooks (cross-course recall prevents duplicate Little Facts)
 *      + Knowledge Graph nodes + note tags + morphological singular/plural variants.
 *    - Resolves overlaps with longest-match-wins + word-boundary checks.
 * 3. Precision-First New-Concept Extractor:
 *    - Combines structural signals (bold terms, definition patterns, technical noun phrases, acronyms)
 *      with corpus TF-IDF + an expanded English stoplist so generic prose words are never underlined.
 *    - Excludes known concepts (including cross-notebook & plural variants) and session duplicates.
 * 4. Smart Coursera-Style Quick Check Gate:
 *    - Fires ONLY in `tutor` mode (never interrupts Fast Answer mode).
 *    - Enforces session cooldown (default: max 1 every 3 assistant turns) and never repeats a concept
 *      in the same session.
 *    - Ranks matched known concepts by lowest Knowledge Graph mastery (spaced recall).
 *    - Supports formula short-answer (Module 7 Subject Checker), 1-click MCQ (when >= 4 notes exist),
 *      and 1-sentence concept recall.
 */

import { randomUUID, createHash } from 'node:crypto';
import { checkSubjectAnswerEquivalence } from '../study_and_gamification/quiz_and_diagnostic.js';

const GENERIC_NOTE_TAGS = new Set([
  'concept', 'concepts', 'general', 'summary', 'note', 'notes', 'lesson',
  'study', 'review', 'little facts', 'little_facts', 'misc', 'other',
]);

const STOP_WORDS = new Set([
  // Function words, pronouns, auxiliaries, prepositions, conjunctions
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'have', 'are', 'was', 'were',
  'will', 'would', 'could', 'should', 'into', 'onto', 'about', 'there', 'their', 'they',
  'them', 'then', 'than', 'when', 'where', 'what', 'which', 'while', 'also', 'more', 'most',
  'some', 'such', 'only', 'very', 'just', 'like', 'make', 'made', 'does', 'done', 'each',
  'used', 'using', 'over', 'after', 'before', 'between', 'under', 'above', 'here', 'note',
  'notes', 'study', 'example', 'examples', 'question', 'questions', 'answer', 'answers',
  'step', 'steps', 'help', 'lesson', 'lessons', 'these', 'those', 'being', 'been', 'having',
  'other', 'others', 'another', 'every', 'either', 'neither', 'both', 'many', 'much', 'less',
  'least', 'still', 'even', 'since', 'until', 'unless', 'because', 'though', 'although',
  'however', 'therefore', 'thus', 'hence', 'instead', 'otherwise', 'moreover', 'furthermore',
  'meanwhile', 'actually', 'basically', 'simply', 'really', 'quite', 'rather', 'almost',
  'always', 'never', 'often', 'sometimes', 'usually', 'generally', 'especially', 'mainly',
  'mostly', 'typically', 'normally', 'directly', 'quickly', 'easily', 'clearly', 'exactly',
  'simply', 'already', 'again', 'first', 'second', 'third', 'next', 'last', 'final', 'finally',
  // Common prose verbs / adjectives / nouns that are NOT domain concepts
  'different', 'similar', 'important', 'useful', 'common', 'simple', 'complex', 'basic',
  'large', 'small', 'short', 'long', 'great', 'good', 'better', 'best', 'right', 'wrong',
  'same', 'whole', 'entire', 'certain', 'specific', 'general', 'possible', 'necessary',
  'available', 'current', 'previous', 'following', 'given', 'known', 'called', 'named',
  'shows', 'shown', 'showing', 'means', 'meaning', 'meant', 'allows', 'allowing', 'allowed',
  'helps', 'helping', 'helped', 'works', 'working', 'worked', 'takes', 'taking', 'taken',
  'gives', 'giving', 'given', 'needs', 'needed', 'needing', 'wants', 'wanted', 'using',
  'creates', 'creating', 'created', 'builds', 'building', 'built', 'keeps', 'keeping',
  'finds', 'finding', 'found', 'looks', 'looking', 'seems', 'seeming', 'becomes', 'becoming',
  'became', 'starts', 'starting', 'started', 'begins', 'beginning', 'comes', 'coming',
  'goes', 'going', 'gets', 'getting', 'puts', 'putting', 'sets', 'setting', 'runs', 'running',
  'moves', 'moving', 'changes', 'changing', 'changed', 'turns', 'turning', 'holds', 'holding',
  'checks', 'checking', 'stores', 'storing', 'reads', 'reading', 'writes', 'writing',
  'think', 'thinking', 'know', 'knowing', 'learn', 'learning', 'learned', 'understand',
  'understanding', 'remember', 'recall', 'explain', 'explaining', 'explained', 'describe',
  'describing', 'described', 'define', 'defining', 'defined', 'consider', 'considering',
  'notice', 'suppose', 'assume', 'imagine', 'practice', 'review', 'focus', 'check',
  'thing', 'things', 'stuff', 'place', 'point', 'points', 'part', 'parts', 'piece', 'pieces',
  'case', 'cases', 'kind', 'kinds', 'type', 'types', 'form', 'forms', 'way', 'ways', 'idea',
  'ideas', 'fact', 'facts', 'detail', 'details', 'problem', 'problems', 'result', 'results',
  'value', 'values', 'number', 'numbers', 'order', 'level', 'stage', 'phase', 'reason',
  'reasons', 'effect', 'effects', 'purpose', 'sense', 'world', 'today', 'tomorrow', 'yesterday',
  'minute', 'minutes', 'hour', 'hours', 'week', 'weeks', 'month', 'months', 'year', 'years',
  'please', 'thanks', 'thank', 'great', 'awesome', 'ready', 'welcome', 'hello', 'below',
  'above', 'inside', 'outside', 'within', 'without', 'through', 'throughout', 'across',
  'along', 'around', 'toward', 'towards', 'against', 'during', 'among', 'behind', 'beyond',
]);

/**
 * Masks fenced code blocks, inline code, LaTeX math, markdown link URLs, and raw URLs
 * with equal-length spaces so character offsets (start, end) remain 1:1 with `text`.
 */
export function computeProseMask(text = '') {
  const src = String(text || '');
  if (!src) return '';
  const chars = src.split('');

  const blankRange = (start, end) => {
    for (let i = start; i < end && i < chars.length; i += 1) {
      if (chars[i] !== '\n') chars[i] = ' ';
    }
  };

  const patterns = [
    /```[\s\S]*?```/g,               // fenced code blocks
    /`[^`\n]+`/g,                    // inline code
    /\$\$[\s\S]*?\$\$/g,             // display LaTeX
    /(?<![\\$])\$(?!\d)[^$\n]+\$/g,  // inline LaTeX (ignoring currency like $5)
    /https?:\/\/[^\s)\]]+/g,         // raw URLs
  ];

  for (const re of patterns) {
    for (const m of src.matchAll(re)) {
      blankRange(m.index, m.index + m[0].length);
    }
  }

  // Mask URL portion of markdown links `[label](url)` while keeping `label` scannable
  for (const m of src.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
    const urlPartStart = m.index + m[1].length + 2; // starts at '('
    blankRange(urlPartStart, m.index + m[0].length);
  }

  return chars.join('');
}

/**
 * Generates simple morphological singular/plural variants for English study terms
 * (e.g. "Vertex Shader" <-> "Vertex Shaders", "Matrix" <-> "Matrices", "Velocity" <-> "Velocities").
 */
export function expandMorphologicalVariants(term = '') {
  const clean = String(term || '').trim().toLowerCase();
  if (clean.length < 3) return [];
  const variants = new Set([clean]);

  const parts = clean.split(/\s+/);
  const last = parts[parts.length - 1];
  const prefix = parts.length > 1 ? `${parts.slice(0, -1).join(' ')} ` : '';

  const addLast = (w) => {
    if (w && w.length >= 3) variants.add(`${prefix}${w}`);
  };

  if (last.endsWith('matrices')) {
    addLast(`${last.slice(0, -8)}matrix`);
  } else if (last.endsWith('matrix')) {
    addLast(`${last.slice(0, -6)}matrices`);
  } else if (last.endsWith('vertices')) {
    addLast(`${last.slice(0, -8)}vertex`);
  } else if (last.endsWith('vertex')) {
    addLast(`${last.slice(0, -6)}vertices`);
  } else if (last.endsWith('indices')) {
    addLast(`${last.slice(0, -7)}index`);
  } else if (last.endsWith('index')) {
    addLast(`${last.slice(0, -5)}indices`);
  } else if (last.endsWith('ies') && last.length > 4) {
    addLast(`${last.slice(0, -3)}y`);
  } else if (last.endsWith('y') && last.length > 3 && !/[aeiou]y$/.test(last)) {
    addLast(`${last.slice(0, -1)}ies`);
  } else if (/(?:s|x|z|ch|sh)es$/.test(last) && last.length > 4) {
    addLast(last.slice(0, -2));
  } else if (/(?:s|x|z|ch|sh)$/.test(last) && !last.endsWith('ss')) {
    addLast(`${last}es`);
    if (last.endsWith('s') && last.length > 4) addLast(last.slice(0, -1));
  } else if (last.endsWith('s') && !last.endsWith('ss') && !last.endsWith('us') && !last.endsWith('is') && last.length > 3) {
    addLast(last.slice(0, -1));
  } else {
    addLast(`${last}s`);
  }

  return [...variants];
}

/**
 * True O(L + z) Aho-Corasick Multi-Pattern Automaton with BFS failure links,
 * word-boundary validation, and longest-match-wins overlap resolution.
 * Exported as both `AhoCorasickMatcher` and `ConceptTrie` (backwards-compatible alias).
 */
export class AhoCorasickMatcher {
  constructor() {
    this.root = { children: Object.create(null), fail: null, outputs: [] };
    this._built = false;
  }

  insert(term, payload, { priority = 0 } = {}) {
    const key = String(term || '').trim().toLowerCase();
    if (key.length < 3) return;
    let node = this.root;
    for (let i = 0; i < key.length; i += 1) {
      const ch = key[i];
      if (!node.children[ch]) {
        node.children[ch] = { children: Object.create(null), fail: null, outputs: [] };
      }
      node = node.children[ch];
    }
    const existingIdx = node.outputs.findIndex((o) => o.key === key);
    if (existingIdx === -1) {
      node.outputs.push({ key, length: key.length, payload, priority });
    } else if (priority > node.outputs[existingIdx].priority) {
      node.outputs[existingIdx] = { key, length: key.length, payload, priority };
    }
    this._built = false;
  }

  build() {
    const queue = [];
    this.root.fail = this.root;
    for (const ch of Object.keys(this.root.children)) {
      const child = this.root.children[ch];
      child.fail = this.root;
      queue.push(child);
    }

    while (queue.length > 0) {
      const current = queue.shift();
      for (const ch of Object.keys(current.children)) {
        const next = current.children[ch];
        let failNode = current.fail;
        while (failNode !== this.root && !failNode.children[ch]) {
          failNode = failNode.fail;
        }
        next.fail = failNode.children[ch] && failNode.children[ch] !== next
          ? failNode.children[ch]
          : this.root;

        if (next.fail.outputs.length > 0) {
          // Inherit failure-link outputs without mutating parent array
          next._mergedOutputs = [...next.outputs, ...(next.fail._mergedOutputs || next.fail.outputs)];
        } else {
          next._mergedOutputs = next.outputs;
        }
        queue.push(next);
      }
    }
    this._built = true;
  }

  findMatches(originalText, maskedText = null) {
    if (!this._built) this.build();
    const orig = String(originalText || '');
    const scanSrc = maskedText !== null ? String(maskedText) : orig;
    const lower = scanSrc.toLowerCase();
    const len = lower.length;
    const isWordChar = (c) => /[a-z0-9_]/i.test(c);

    const rawHits = [];
    let node = this.root;

    for (let i = 0; i < len; i += 1) {
      const ch = lower[i];
      while (node !== this.root && !node.children[ch]) {
        node = node.fail;
      }
      if (node.children[ch]) {
        node = node.children[ch];
      }

      const outs = node._mergedOutputs || node.outputs;
      if (outs && outs.length > 0) {
        for (const out of outs) {
          const start = i - out.length + 1;
          const end = i + 1;
          if (start < 0) continue;
          const leftOk = start === 0 || !isWordChar(lower[start - 1]);
          const rightOk = end === len || !isWordChar(lower[end]);
          if (leftOk && rightOk) {
            rawHits.push({
              start,
              end,
              length: out.length,
              priority: out.priority,
              term: orig.slice(start, end),
              payload: out.payload,
            });
          }
        }
      }
    }

    // Longest-match-wins overlap resolution (higher priority breaks ties)
    rawHits.sort((a, b) => a.start - b.start || b.length - a.length || b.priority - a.priority);

    const resolved = [];
    const seenCanonical = new Set();
    let lastEnd = -1;

    for (const hit of rawHits) {
      if (hit.start < lastEnd) continue;
      const canonical = String(hit.payload?.concept || hit.payload?.term || hit.term).toLowerCase();
      if (seenCanonical.has(canonical)) continue;
      seenCanonical.add(canonical);
      resolved.push({
        start: hit.start,
        end: hit.end,
        term: hit.term,
        payload: hit.payload,
      });
      lastEnd = hit.end;
    }

    return resolved;
  }
}

export { AhoCorasickMatcher as ConceptTrie };

function cleanCandidateTerm(raw) {
  return String(raw || '')
    .trim()
    .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
    .replace(/\s+/g, ' ');
}

function isNoiseTerm(term) {
  const lower = term.toLowerCase();
  if (term.length < 3 || term.length > 48) return true;
  if (/^\d+(?:\.\d+)?$/.test(term)) return true;
  if (STOP_WORDS.has(lower)) return true;
  const words = lower.split(/\s+/);
  if (words.length > 5) return true;
  if (words.every((w) => STOP_WORDS.has(w) || w.length < 3)) return true;
  if (words.length > 1 && (STOP_WORDS.has(words[0]) || STOP_WORDS.has(words[words.length - 1]))) {
    return true;
  }
  return false;
}

/**
 * Precision-First New-Concept Extractor combining structural signals (bold, definitions,
 * technical multi-word phrases, uppercase acronyms) + corpus TF-IDF + expanded stoplist.
 */
export function extractTfIdfConcepts(
  text = '',
  { maskedText = null, corpusTexts = [], maxTerms = 6 } = {}
) {
  const orig = String(text || '');
  if (!orig.trim()) return [];
  const prose = maskedText !== null ? String(maskedText) : computeProseMask(orig);

  const candidateScores = new Map();
  const addCandidate = (raw, signalWeight = 1.0, structural = false) => {
    const term = cleanCandidateTerm(raw);
    if (!term || isNoiseTerm(term)) return;
    const lower = term.toLowerCase();
    const prev = candidateScores.get(lower);
    if (!prev) {
      candidateScores.set(lower, { term, count: 1, weight: signalWeight, structural });
    } else {
      prev.count += 1;
      prev.weight = Math.max(prev.weight, signalWeight);
      prev.structural = prev.structural || structural;
      // Prefer capitalized form over all-lowercase
      if (/[A-Z]/.test(term) && !/[A-Z]/.test(prev.term)) prev.term = term;
    }
  };

  // Signal 1: Explicit bold emphasis `**Term**` inside prose
  for (const m of prose.matchAll(/\*\*([A-Za-z][A-Za-z0-9\s-]{2,42})\*\*/g)) {
    addCandidate(m[1], 2.6, true);
  }

  // Signal 2: Definition patterns ("called X", "known as X", "X is defined as", "refers to X")
  const defPatterns = [
    /\b(?:called|known as|termed|named)\s+(?:the\s+|an?\s+)?([A-Z][A-Za-z0-9-]+(?:\s+[A-Z][A-Za-z0-9-]+){0,3})/g,
    /\b([A-Z][A-Za-z0-9-]+(?:\s+[A-Za-z0-9-]+){0,3})\s+(?:is defined as|refers to|is a technique|is an algorithm|is a theorem|is a law)\b/g,
  ];
  for (const re of defPatterns) {
    for (const m of prose.matchAll(re)) addCandidate(m[1], 2.3, true);
  }

  // Signal 3: Technical multi-word Title Case phrases & uppercase acronyms (VBO, GLSL, BFS)
  for (const m of prose.matchAll(/\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){1,2})\b/g)) {
    addCandidate(m[1], 1.9, true);
  }
  for (const m of prose.matchAll(/\b([A-Z]{3,6})\b/g)) {
    if (!['THE', 'AND', 'FOR', 'NOT', 'BUT', 'YOU', 'ARE', 'ALL', 'ONE', 'TWO'].includes(m[1])) {
      addCandidate(m[1], 1.85, true);
    }
  }

  // Signal 4: Corpus + Sentence TF-IDF (strictly gated against generic single prose words)
  const cleanProse = prose.replace(/\*\*/g, '');
  const sentences = cleanProse.split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);
  const corpusDocs = [
    ...sentences,
    ...(Array.isArray(corpusTexts) ? corpusTexts.map((t) => String(t || '')).filter(Boolean) : []),
  ];
  const totalDocs = Math.max(1, corpusDocs.length);
  const docFreq = new Map();
  const termFreq = new Map();

  for (const sent of sentences) {
    const words = sent.toLowerCase().match(/[a-z][a-z0-9-]{5,}/g) || [];
    for (const w of words) {
      if (STOP_WORDS.has(w)) continue;
      termFreq.set(w, (termFreq.get(w) || 0) + 1);
    }
  }
  for (const doc of corpusDocs) {
    const words = new Set((doc.toLowerCase().match(/[a-z][a-z0-9-]{5,}/g) || []).filter((w) => !STOP_WORDS.has(w)));
    for (const w of words) docFreq.set(w, (docFreq.get(w) || 0) + 1);
  }

  // Only admit non-structural single words when repeated in the reply (>= 2) OR corroborated by course corpus
  const corpusSet = new Set();
  if (Array.isArray(corpusTexts) && corpusTexts.length > 0) {
    for (const t of corpusTexts) {
      for (const w of String(t || '').toLowerCase().match(/[a-z][a-z0-9-]{5,}/g) || []) {
        if (!STOP_WORDS.has(w)) corpusSet.add(w);
      }
    }
  }

  for (const [word, tf] of termFreq.entries()) {
    if (candidateScores.has(word)) continue;
    const inCorpus = corpusSet.has(word);
    if (tf < 2 && !inCorpus) continue;
    const df = docFreq.get(word) || 1;
    const idf = Math.log((totalDocs + 1) / (df + 0.5)) + 1;
    const tfidf = tf * idf * (inCorpus ? 1.35 : 1.0);
    if (tfidf >= 2.2) {
      candidateScores.set(word, { term: word, count: tf, weight: tfidf / 2, structural: false });
    }
  }

  return [...candidateScores.values()]
    .map((c) => {
      const lower = c.term.toLowerCase();
      const df = docFreq.get(lower) || 1;
      const idf = Math.log((totalDocs + 1) / (df + 0.5)) + 1;
      const inCorpusBoost = corpusSet.has(lower) ? 1.25 : 1.0;
      return {
        term: c.term,
        structural: c.structural,
        score: Number((c.count * idf * c.weight * inCorpusBoost).toFixed(3)),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, maxTerms);
}

function snippetForTerm(text, term) {
  const cleanText = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1');
  const sentences = cleanText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
  const lower = term.toLowerCase();

  // Prefer a definitional sentence containing the term
  const defHit = sentences.find(
    (s) => s.toLowerCase().includes(lower) && /\b(?:is|are|refers to|means|defined as|represents|computes)\b/i.test(s)
  );
  if (defHit) return defHit.slice(0, 220);

  const hit = sentences.find((s) => s.toLowerCase().includes(lower));
  return hit ? hit.slice(0, 220) : `Key concept introduced in this lesson: ${term}.`;
}

function deterministicShuffle(arr, seedStr) {
  const out = [...arr];
  const hash = createHash('sha256').update(String(seedStr)).digest();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = hash[i % hash.length] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Builds a Coursera-style inline Quick Question Box from a matched saved Note or Knowledge Graph node.
 * - Formula note -> short-answer formula recall (Module 7 Subject Checker).
 * - Concept note with >= 3 distinct distractor notes -> fast 1-click MCQ with shuffled options.
 * - Otherwise -> 1-sentence short concept recall.
 */
function buildCourseraQuickCheck(matchedEntry, allNotes = []) {
  const { concept, note, nodeId, sourceCourse, crossCourse } = matchedEntry;
  const formula = Array.isArray(note?.formulas) && note.formulas.length ? note.formulas[0] : null;
  const theory = (note?.main_theory || note?.text || '').replace(/^#+\s*/gm, '').trim();
  const originLabel = crossCourse && sourceCourse
    ? `from your ${sourceCourse} notes`
    : 'from your notes';

  if (formula) {
    return {
      check_id: `qc_${randomUUID().slice(0, 8)}`,
      style: 'coursera_inline_check',
      concept,
      source_course: sourceCourse || null,
      cross_course: Boolean(crossCourse),
      note_id: note?.id || null,
      node_id: nodeId || null,
      question_type: 'short',
      question: `Quick Check (${originLabel} on "${concept}"): Recall the key formula or value for ${concept}.`,
      expected_answer: String(formula),
      hint: theory ? theory.slice(0, 140) : `Check your saved note on ${concept}.`,
      explanation: `Formula: ${formula}${theory ? ` — ${theory.slice(0, 180)}` : ''}`,
    };
  }

  // If the student has >= 3 other distinct saved notes with theory text, build a fast 1-click MCQ
  const distractors = [];
  const seenTheories = new Set([theory.slice(0, 110).toLowerCase()]);
  if (theory.length >= 10) {
    for (const other of allNotes) {
      if (other.id === note?.id) continue;
      const otherTheory = (other.main_theory || other.text || '').replace(/^#+\s*/gm, '').trim();
      const shortOther = otherTheory.slice(0, 130);
      if (shortOther.length >= 10 && !seenTheories.has(shortOther.slice(0, 110).toLowerCase())) {
        seenTheories.add(shortOther.slice(0, 110).toLowerCase());
        distractors.push(shortOther);
      }
      if (distractors.length >= 3) break;
    }
  }

  if (theory.length >= 10 && distractors.length >= 3) {
    const correctText = theory.slice(0, 130);
    const tagged = [
      { text: correctText, isCorrect: true },
      ...distractors.slice(0, 3).map((d) => ({ text: d, isCorrect: false })),
    ];
    const shuffled = deterministicShuffle(tagged, `${concept}:${note?.id || 'node'}`);
    const answerIndex = shuffled.findIndex((o) => o.isCorrect);

    return {
      check_id: `qc_${randomUUID().slice(0, 8)}`,
      style: 'coursera_inline_check',
      concept,
      source_course: sourceCourse || null,
      cross_course: Boolean(crossCourse),
      note_id: note?.id || null,
      node_id: nodeId || null,
      question_type: 'mcq',
      question: `Quick Check (${originLabel}): Which best describes "${concept}"?`,
      options: shuffled.map((o) => o.text),
      answer_index: answerIndex,
      expected_answer: correctText,
      hint: `Think back to your saved note on "${concept}"${sourceCourse ? ` (${sourceCourse})` : ''}.`,
      explanation: theory.slice(0, 220),
    };
  }

  return {
    check_id: `qc_${randomUUID().slice(0, 8)}`,
    style: 'coursera_inline_check',
    concept,
    source_course: sourceCourse || null,
    cross_course: Boolean(crossCourse),
    note_id: note?.id || null,
    node_id: nodeId || null,
    question_type: 'short',
    question: `Quick Check (${originLabel}): In one sentence, what is the core idea of "${concept}"?`,
    expected_answer: theory || concept,
    hint: theory ? `Starts with: "${theory.slice(0, 48)}..."` : `Think back to your saved note on ${concept}.`,
    explanation: theory || `Review your saved note for "${concept}".`,
  };
}

/**
 * Deterministically grades a Coursera-style In-Lesson Quick Check answer:
 * 0. MCQ index check when `selectedIndex` & `answerIndex` are supplied.
 * 1. Module 7 Subject Checker (exact, SI units, numeric tolerance, algebraic equivalence).
 * 2. Normalized keyword overlap against the student's saved note theory (>= 40% key-term recall).
 */
export function gradeQuickCheckAnswer({
  studentAnswer,
  expectedAnswer,
  selectedIndex = undefined,
  answerIndex = undefined,
  note = null,
}) {
  const reference = String(expectedAnswer || note?.formulas?.[0] || note?.main_theory || note?.text || '').trim();

  // 0. 1-click MCQ grading
  if (selectedIndex !== undefined && selectedIndex !== null && answerIndex !== undefined && answerIndex !== null) {
    const correct = Number(selectedIndex) === Number(answerIndex);
    return {
      correct,
      match_type: 'mcq_index',
      feedback: correct
        ? 'Spot on! Great recall from your saved notes.'
        : 'Not quite — review your saved note summary below.',
      reference_answer: reference,
    };
  }

  const cleanStudent = String(studentAnswer || '').trim();
  if (!cleanStudent) {
    return {
      correct: false,
      match_type: 'empty',
      feedback: 'Please enter an answer to check your recall.',
      reference_answer: reference,
    };
  }

  // 1. Deterministic Math/Physics SI-unit/Algebraic Subject Checker
  if (reference) {
    const subj = checkSubjectAnswerEquivalence(cleanStudent, reference);
    if (subj.isCorrect) {
      return {
        correct: true,
        match_type: subj.matchType,
        feedback: `Correct! (${subj.details})`,
        reference_answer: reference,
      };
    }
  }

  // 2. Deterministic key-concept token overlap against the saved note's theory
  const tokenize = (s) =>
    [...new Set(
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
    )];

  const expectedTokens = tokenize(reference);
  const studentSet = new Set(tokenize(cleanStudent));
  if (expectedTokens.length > 0) {
    const matched = expectedTokens.filter((t) => studentSet.has(t));
    const ratio = matched.length / Math.min(expectedTokens.length, 6);
    if (ratio >= 0.4) {
      return {
        correct: true,
        match_type: 'note_concept_recall',
        feedback: `Nice recall! You captured key ideas (${matched.slice(0, 4).join(', ')}).`,
        reference_answer: reference,
      };
    }
  }

  return {
    correct: false,
    match_type: 'mismatch',
    feedback: 'Not quite yet — compare with your saved note below and try again.',
    reference_answer: reference,
  };
}

/**
 * Creates the unified Concept Highlighter v2 + Coursera-Style Quick Check engine.
 */
export function createConceptHighlighter({
  featureStore = null,
  storagePort = null,
  quickCheckCooldownTurns = 3,
} = {}) {
  // Per-session pacing state: `${userId}:${sessionId}` -> { turns, lastQuickCheckTurn, quizzedConcepts, highlightedTerms }
  const sessionStates = new Map();

  function getSessionState(userId, sessionId) {
    if (!sessionId) return null;
    const key = `${userId || 'anon'}:${sessionId}`;
    let st = sessionStates.get(key);
    if (!st) {
      if (sessionStates.size >= 500) {
        const oldestKey = sessionStates.keys().next().value;
        sessionStates.delete(oldestKey);
      }
      st = {
        turns: 0,
        lastQuickCheckTurn: -Infinity,
        quizzedConcepts: new Set(),
        highlightedTerms: new Set(),
      };
      sessionStates.set(key, st);
    }
    return st;
  }

  return {
    async analyzeReply({
      userId,
      sessionId = null,
      courseTag = 'GENERAL',
      mode = 'tutor',
      text = '',
    }) {
      const origText = String(text || '');
      if (!origText.trim()) {
        return { concept_highlights: [], in_lesson_quick_check: null, known_matches: [] };
      }

      const maskedText = computeProseMask(origText);
      const knownMatcher = new AhoCorasickMatcher();
      const knownVariantSet = new Set();
      const activeCourseLower = String(courseTag || '').trim().toLowerCase();

      // 1. Load Knowledge Graph nodes across ALL notebooks to look up mastery scores & cross-course nodes
      const graphSource =
        storagePort && typeof storagePort.getKnowledgeSubgraph === 'function'
          ? storagePort
          : (featureStore && typeof featureStore.getKnowledgeSubgraph === 'function' ? featureStore : null);

      const masteryByNodeId = new Map();
      const masteryByTitle = new Map();
      let graphNodes = [];
      if (graphSource && userId) {
        try {
          const allGraph = await graphSource.getKnowledgeSubgraph(userId, null);
          graphNodes = Array.isArray(allGraph?.nodes) ? allGraph.nodes : [];
          for (const node of graphNodes) {
            const score = Number(node.mastery_score ?? 0.5);
            if (node.id) masteryByNodeId.set(node.id, score);
            if (node.title) masteryByTitle.set(String(node.title).trim().toLowerCase(), score);
          }
        } catch {
          graphNodes = [];
        }
      }

      // Helper to register a known term + singular/plural variants into the Aho-Corasick automaton
      const registerKnown = (rawTerm, payload, priority) => {
        const clean = cleanCandidateTerm(rawTerm);
        if (!clean || clean.length < 3 || STOP_WORDS.has(clean.toLowerCase())) return;
        for (const variant of expandMorphologicalVariants(clean)) {
          if (STOP_WORDS.has(variant)) continue;
          knownMatcher.insert(variant, payload, { priority });
          knownVariantSet.add(variant);
        }
      };

      // 2. Index ALL saved Notes across ALL notebooks (cross-notebook recall prevents duplicate Little Facts!)
      const notes =
        featureStore && typeof featureStore.listNotes === 'function' && userId
          ? await featureStore.listNotes(userId, {})
          : [];

      for (const note of notes) {
        const sourceCourse = String(note.course || note.notebook_id || '').trim();
        const isSameCourse = Boolean(activeCourseLower && sourceCourse.toLowerCase() === activeCourseLower);
        const crossCourse = Boolean(activeCourseLower && activeCourseLower !== 'general' && sourceCourse && !isSameCourse);
        const nodeId = `note_${note.id}`;
        const title = String(note.title || '').trim();
        const mastery =
          masteryByNodeId.get(nodeId) ??
          masteryByTitle.get(title.toLowerCase()) ??
          0.5;

        const basePriority = isSameCourse ? 30 : 20;

        // Index concise note titles (<= 6 words, <= 55 chars)
        if (title.length >= 3 && title.length <= 55 && title.split(/\s+/).length <= 6) {
          registerKnown(
            title,
            { concept: title, note, nodeId, sourceCourse, crossCourse, mastery },
            basePriority
          );
        }

        // Also index meaningful note tags so long lesson-summary titles still match their core concepts!
        for (const rawTag of Array.isArray(note.tags) ? note.tags : []) {
          const tag = String(rawTag || '').trim();
          const tagLower = tag.toLowerCase();
          if (
            tag.length >= 3 &&
            !GENERIC_NOTE_TAGS.has(tagLower) &&
            tagLower !== sourceCourse.toLowerCase() &&
            !STOP_WORDS.has(tagLower)
          ) {
            registerKnown(
              tag,
              { concept: title || tag, matchedTag: tag, note, nodeId, sourceCourse, crossCourse, mastery },
              basePriority - 5
            );
          }
        }
      }

      // 3. Also index Knowledge Graph nodes not already covered by Notes
      for (const node of graphNodes) {
        const title = String(node.title || '').trim();
        if (title.length < 3 || title.length > 55 || title.split(/\s+/).length > 6) continue;
        const lower = title.toLowerCase();
        if (knownVariantSet.has(lower)) continue;
        const sourceCourse = String(node.course_tag || '').trim();
        const isSameCourse = Boolean(activeCourseLower && sourceCourse.toLowerCase() === activeCourseLower);
        const crossCourse = Boolean(activeCourseLower && activeCourseLower !== 'general' && sourceCourse && !isSameCourse);
        registerKnown(
          title,
          {
            concept: title,
            note: null,
            nodeId: node.id,
            sourceCourse,
            crossCourse,
            mastery: Number(node.mastery_score ?? 0.5),
          },
          isSameCourse ? 12 : 8
        );
      }

      // 4. Single-pass O(L + z) Aho-Corasick scan over prose-masked text for learned concepts
      const knownMatches = knownMatcher.findMatches(origText, maskedText);

      // 5. Gather optional course corpus (roadmap lesson titles) to boost domain TF-IDF
      const corpusTexts = [];
      if (featureStore && typeof featureStore.getNotebookRoadmap === 'function' && userId && courseTag) {
        try {
          const rm = await featureStore.getNotebookRoadmap(userId, courseTag);
          for (const l of rm?.lessons || []) {
            if (l.title) corpusTexts.push(l.title);
            if (l.description) corpusTexts.push(l.description);
          }
        } catch {
          // Optional corpus hint
        }
      }

      // 6. Extract NEW concepts not already in notes/graph (nor previously highlighted in this session)
      const sessState = getSessionState(userId, sessionId);
      if (sessState) sessState.turns += 1;

      const tfidfCandidates = extractTfIdfConcepts(origText, {
        maskedText,
        corpusTexts,
        maxTerms: 10,
      });

      const newMatcher = new AhoCorasickMatcher();
      for (const cand of tfidfCandidates) {
        const lower = cand.term.toLowerCase();
        const variants = expandMorphologicalVariants(cand.term);
        const alreadyKnown = variants.some((v) => knownVariantSet.has(v));
        const alreadyHighlighted = sessState && sessState.highlightedTerms.has(lower);
        if (!alreadyKnown && !alreadyHighlighted) {
          newMatcher.insert(cand.term, cand, { priority: Math.round(cand.score * 10) });
        }
      }

      const newMatches = newMatcher.findMatches(origText, maskedText).slice(0, 5);
      const concept_highlights = newMatches.map((m) => {
        if (sessState) sessState.highlightedTerms.add(m.payload.term.toLowerCase());
        return {
          term: m.payload.term,
          score: m.payload.score,
          start: m.start,
          end: m.end,
          short_explanation: snippetForTerm(origText, m.payload.term),
          default_notebook: 'Little Facts',
        };
      });

      // 7. Smart Coursera-Style Quick Check Gate:
      //    - Tutor mode only (never interrupts Fast Answer mode)
      //    - Respects per-session cooldown (default 3 assistant turns)
      //    - Never quizzes the same concept twice in the same session
      //    - Prioritizes saved notes with lowest mastery_score (spaced recall)
      let in_lesson_quick_check = null;
      const isTutorMode = mode === 'tutor';
      const cooldownOk = !sessState || (sessState.turns - sessState.lastQuickCheckTurn >= quickCheckCooldownTurns);

      if (isTutorMode && cooldownOk && knownMatches.length > 0) {
        const eligible = knownMatches.filter((m) => {
          const canon = String(m.payload.concept || m.term).toLowerCase();
          return !sessState || !sessState.quizzedConcepts.has(canon);
        });

        if (eligible.length > 0) {
          eligible.sort((a, b) => {
            const noteDiff = Number(Boolean(b.payload.note)) - Number(Boolean(a.payload.note));
            if (noteDiff !== 0) return noteDiff;
            const masteryDiff = Number(a.payload.mastery ?? 0.5) - Number(b.payload.mastery ?? 0.5);
            if (Math.abs(masteryDiff) > 0.01) return masteryDiff;
            return Number(Boolean(a.payload.crossCourse)) - Number(Boolean(b.payload.crossCourse));
          });

          const chosen = eligible[0];
          in_lesson_quick_check = buildCourseraQuickCheck(chosen.payload, notes);
          if (sessState) {
            sessState.lastQuickCheckTurn = sessState.turns;
            sessState.quizzedConcepts.add(String(chosen.payload.concept || chosen.term).toLowerCase());
          }
        }
      }

      return {
        concept_highlights,
        in_lesson_quick_check,
        known_matches: knownMatches.map((m) => ({
          term: m.term,
          concept: m.payload.concept,
          note_id: m.payload.note?.id || null,
          node_id: m.payload.nodeId || null,
          source_course: m.payload.sourceCourse || null,
          cross_course: Boolean(m.payload.crossCourse),
          mastery_score: m.payload.mastery ?? 0.5,
          start: m.start,
          end: m.end,
        })),
      };
    },
  };
}
