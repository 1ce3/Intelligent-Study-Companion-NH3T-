/**
 * Deterministic CS Algorithm #6: TF-IDF + Trie Multi-Pattern Concept Highlighter
 * + Coursera-Style In-Lesson Quick Check (based on saved Notes)
 * Path: src/module/knowledge_graph/concept_highlighter.js
 *
 * 1. Builds an O(L) character-level Trie from the student's saved Notes & Knowledge Graph nodes.
 * 2. Extracts candidate new concepts from the AI reply via sentence-level TF-IDF + emphasis signals.
 * 3. Classifies matches:
 *    - NEW concepts -> `concept_highlights` (explanation + Discover More + Save to Little Facts / chosen notebook).
 *    - LEARNED concepts (from Notes / Graph) -> Coursera-style `in_lesson_quick_check` box
 *      (quick short-answer or MCQ pulled directly from the student's saved note, graded with Subject Checker!).
 */

import { randomUUID } from 'node:crypto';
import { checkSubjectAnswerEquivalence } from '../study_and_gamification/quiz_and_diagnostic.js';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'have', 'are', 'was', 'were',
  'will', 'would', 'could', 'should', 'into', 'onto', 'about', 'there', 'their', 'they',
  'them', 'then', 'than', 'when', 'where', 'what', 'which', 'while', 'also', 'more', 'most',
  'some', 'such', 'only', 'very', 'just', 'like', 'make', 'made', 'does', 'done', 'each',
  'used', 'using', 'over', 'after', 'before', 'between', 'under', 'above', 'here', 'note',
  'notes', 'study', 'example', 'question', 'answer', 'step', 'steps', 'help', 'lesson',
]);

export class ConceptTrie {
  constructor() {
    this.root = { children: Object.create(null), payload: null };
  }

  insert(term, payload) {
    const key = String(term || '').trim().toLowerCase();
    if (key.length < 3) return;
    let node = this.root;
    for (let i = 0; i < key.length; i += 1) {
      const ch = key[i];
      if (!node.children[ch]) {
        node.children[ch] = { children: Object.create(null), payload: null };
      }
      node = node.children[ch];
    }
    node.payload = payload;
  }

  findMatches(text) {
    const lower = String(text || '').toLowerCase();
    const len = lower.length;
    const isWordChar = (c) => /[a-z0-9_]/i.test(c);
    const seen = new Set();
    const matches = [];

    for (let i = 0; i < len; i += 1) {
      if (i > 0 && isWordChar(lower[i - 1])) continue;
      let node = this.root;
      let j = i;
      let best = null;

      while (j < len && node.children[lower[j]]) {
        node = node.children[lower[j]];
        j += 1;
        if (node.payload && (j === len || !isWordChar(lower[j]))) {
          best = { start: i, end: j, term: text.slice(i, j), payload: node.payload };
        }
      }

      if (best) {
        const norm = best.term.toLowerCase();
        if (!seen.has(norm)) {
          seen.add(norm);
          matches.push(best);
        }
        i = best.end - 1;
      }
    }
    return matches;
  }
}

export function extractTfIdfConcepts(text = '', { maxTerms = 6 } = {}) {
  const clean = String(text || '');
  if (!clean.trim()) return [];

  const candidateScores = new Map();
  const addCandidate = (raw, boost = 1.0) => {
    const term = String(raw || '').trim().replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
    const lower = term.toLowerCase();
    if (term.length < 3 || term.length > 48) return;
    if (STOP_WORDS.has(lower) || /^\d+$/.test(term)) return;
    const prev = candidateScores.get(lower);
    if (!prev) {
      candidateScores.set(lower, { term, count: 1, boost });
    } else {
      prev.count += 1;
      prev.boost = Math.max(prev.boost, boost);
    }
  };

  for (const m of clean.matchAll(/\*\*([A-Za-z][A-Za-z0-9\s-]{2,40})\*\*/g)) addCandidate(m[1], 2.2);
  for (const m of clean.matchAll(/`([A-Za-z][A-Za-z0-9_\s-]{2,32})`/g)) addCandidate(m[1], 1.8);
  for (const m of clean.matchAll(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\b/g)) addCandidate(m[1], 1.6);

  const sentences = clean.split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);
  const totalDocs = Math.max(1, sentences.length);
  const docFreq = new Map();
  const termFreq = new Map();

  for (const sent of sentences) {
    const words = sent.toLowerCase().match(/[a-z][a-z0-9-]{4,}/g) || [];
    const uniqueInSent = new Set();
    for (const w of words) {
      if (STOP_WORDS.has(w)) continue;
      termFreq.set(w, (termFreq.get(w) || 0) + 1);
      uniqueInSent.add(w);
    }
    for (const w of uniqueInSent) docFreq.set(w, (docFreq.get(w) || 0) + 1);
  }

  for (const [word, tf] of termFreq.entries()) {
    const df = docFreq.get(word) || 1;
    const idf = Math.log((totalDocs + 1) / (df + 0.5)) + 1;
    const tfidf = tf * idf;
    if (tfidf >= 1.5 && !candidateScores.has(word)) {
      candidateScores.set(word, { term: word, count: tf, boost: tfidf / 2 });
    }
  }

  return [...candidateScores.values()]
    .map((c) => {
      const df = docFreq.get(c.term.toLowerCase()) || 1;
      const idf = Math.log((totalDocs + 1) / (df + 0.5)) + 1;
      return { term: c.term, score: Number((c.count * idf * c.boost).toFixed(3)) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, maxTerms);
}

function snippetForTerm(text, term) {
  const sentences = String(text || '').split(/(?<=[.!?])\s+/);
  const lower = term.toLowerCase();
  const hit = sentences.find((s) => s.toLowerCase().includes(lower));
  return hit ? hit.trim().slice(0, 220) : `Key concept mentioned in this reply: ${term}.`;
}

/**
 * Builds a Coursera-style inline Quick Question Box from a matched saved Note or Knowledge Graph node.
 */
function buildCourseraQuickCheck(matchedEntry) {
  const { concept, note, nodeId } = matchedEntry;
  const formula = Array.isArray(note?.formulas) && note.formulas.length ? note.formulas[0] : null;
  const theory = (note?.main_theory || note?.text || '').trim();

  if (formula) {
    return {
      check_id: `qc_${randomUUID().slice(0, 8)}`,
      style: 'coursera_inline_check',
      concept,
      note_id: note?.id || null,
      node_id: nodeId || null,
      question_type: 'short',
      question: `Quick Check (from your notes on "${concept}"): Recall the key formula or relation for ${concept}.`,
      expected_answer: String(formula),
      hint: theory ? theory.slice(0, 140) : `Check your saved note on ${concept}.`,
      explanation: `Formula: ${formula}${theory ? ` — ${theory.slice(0, 180)}` : ''}`,
    };
  }

  return {
    check_id: `qc_${randomUUID().slice(0, 8)}`,
    style: 'coursera_inline_check',
    concept,
    note_id: note?.id || null,
    node_id: nodeId || null,
    question_type: 'short',
    question: `Quick Check (from your notes): In one sentence, what is the core idea of "${concept}"?`,
    expected_answer: theory || concept,
    hint: theory ? `Starts with: "${theory.slice(0, 48)}..."` : `Think back to your saved note on ${concept}.`,
    explanation: theory || `Review your saved note for "${concept}".`,
  };
}

/**
 * Deterministically grades a Coursera-style In-Lesson Quick Check answer:
 * 1. Runs Module 7 Subject Checker (exact, SI units, numeric tolerance, algebraic equivalence).
 * 2. Falls back to normalized keyword overlap against the student's saved note theory (>= 40% key-term recall).
 */
export function gradeQuickCheckAnswer({ studentAnswer, expectedAnswer, note = null }) {
  const cleanStudent = String(studentAnswer || '').trim();
  const reference = String(expectedAnswer || note?.formulas?.[0] || note?.main_theory || note?.text || '').trim();

  if (!cleanStudent) {
    return {
      correct: false,
      match_type: 'empty',
      feedback: 'Please enter an answer to check your recall.',
      reference_answer: reference,
    };
  }

  // 1. Try deterministic Math/Physics SI-unit/Algebraic Subject Checker first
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
 * Creates the unified Concept Highlighter + Coursera-Style Quick Check engine.
 */
export function createConceptHighlighter({ featureStore = null, storagePort = null } = {}) {
  return {
    async analyzeReply({ userId, courseTag = 'GENERAL', text = '' }) {
      const knownTrie = new ConceptTrie();
      const knownSet = new Set();

      // 1. Index saved Notes first (so Quick Checks pull directly from the student's notes!)
      const notes =
        featureStore && typeof featureStore.listNotes === 'function' && userId
          ? await featureStore.listNotes(userId, {})
          : [];

      for (const note of notes) {
        const title = String(note.title || '').trim();
        if (title.length >= 3) {
          knownTrie.insert(title, { concept: title, note, nodeId: `note_${note.id}` });
          knownSet.add(title.toLowerCase());
        }
      }

      // 2. Also index Knowledge Graph nodes
      const graphSource =
        featureStore && typeof featureStore.getKnowledgeSubgraph === 'function'
          ? featureStore
          : storagePort;
      if (graphSource && typeof graphSource.getKnowledgeSubgraph === 'function' && userId) {
        const subgraph = await graphSource.getKnowledgeSubgraph(userId, courseTag);
        for (const node of subgraph?.nodes || []) {
          const title = String(node.title || '').trim();
          if (title.length >= 3 && !knownSet.has(title.toLowerCase())) {
            knownTrie.insert(title, { concept: title, note: null, nodeId: node.id });
            knownSet.add(title.toLowerCase());
          }
        }
      }

      // 3. Scan reply in O(L) for previously learned concepts
      const knownMatches = knownTrie.findMatches(text);

      // 4. Extract TF-IDF candidates for NEW concepts not yet in notes/graph
      const tfidfCandidates = extractTfIdfConcepts(text, { maxTerms: 8 });
      const newTrie = new ConceptTrie();
      for (const cand of tfidfCandidates) {
        if (!knownSet.has(cand.term.toLowerCase())) {
          newTrie.insert(cand.term, cand);
        }
      }

      const newMatches = newTrie.findMatches(text).slice(0, 5);
      const concept_highlights = newMatches.map((m) => ({
        term: m.payload.term,
        score: m.payload.score,
        start: m.start,
        end: m.end,
        short_explanation: snippetForTerm(text, m.payload.term),
        default_notebook: 'Little Facts',
      }));

      // 5. Build Coursera-style inline Quick Check for the top matched learned concept (preferring ones with saved notes)
      let in_lesson_quick_check = null;
      if (knownMatches.length > 0) {
        const preferred = knownMatches.find((m) => m.payload.note) || knownMatches[0];
        in_lesson_quick_check = buildCourseraQuickCheck(preferred.payload);
      }

      return {
        concept_highlights,
        in_lesson_quick_check,
        known_matches: knownMatches.map((m) => ({
          term: m.term,
          note_id: m.payload.note?.id || null,
          node_id: m.payload.nodeId || null,
          start: m.start,
          end: m.end,
        })),
      };
    },
  };
}
