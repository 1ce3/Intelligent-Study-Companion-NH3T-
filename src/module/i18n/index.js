/**
 * Modular Language Pack Registry & Unicode NLP Utilities (EN default + VI built-in, extensible)
 * Path: src/module/i18n/index.js
 *
 * - Language packs live in static code modules (0 ms, 0 DB round-trips per turn).
 * - User preference (`"auto" | "en" | "vi"`) is stored in `user_preferences.profile.language` (JSONB).
 */

import { EN_PACK } from './en.js';
import { VI_PACK } from './vi.js';

export const SUPPORTED_LANGUAGES = Object.freeze(['en', 'vi']);
export const DEFAULT_LANGUAGE = 'en';

const PACKS = Object.freeze({
  en: EN_PACK,
  vi: VI_PACK,
});

// Vietnamese-specific diacritics & letters (ă, â, đ, ê, ô, ơ, ư + tone-marked vowels)
export const VI_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/iu;
const VI_WORD_HINT_RE = /(?:^|[^\p{L}\p{N}])(?:của|những|trong|được|không|người|thuật toán|chứng minh|giải thích|ôn tập|bài học|khái niệm|định nghĩa|là gì)(?=$|[^\p{L}\p{N}])/iu;

/** Returns the language pack for `code` (falls back to default English pack). */
export function getLangPack(code = DEFAULT_LANGUAGE) {
  const key = String(code || '').trim().toLowerCase().slice(0, 2);
  return PACKS[key] || PACKS[DEFAULT_LANGUAGE];
}

/** Returns all registered language packs. */
export function getAllLangPacks() {
  return Object.values(PACKS);
}

/** Combined stop-word set across all installed language packs (cached once at startup). */
let _combinedStopWords = null;
export function combinedStopWords() {
  if (!_combinedStopWords) {
    _combinedStopWords = new Set();
    for (const p of getAllLangPacks()) {
      for (const w of p.stopWords) _combinedStopWords.add(w);
    }
  }
  return _combinedStopWords;
}

/** Combined leading verbs across all installed language packs. */
let _combinedLeadingVerbs = null;
export function combinedLeadingVerbs() {
  if (!_combinedLeadingVerbs) {
    _combinedLeadingVerbs = getAllLangPacks().flatMap((p) => p.leadingVerbs || []);
  }
  return _combinedLeadingVerbs;
}

/**
 * Detects whether `text` is primarily Vietnamese (`"vi"`) or English (`"en"`).
 * If `preferred` is explicitly `"en"` or `"vi"`, honors it; `"auto"` inspects `text`.
 */
export function detectLanguage(text = '', preferred = 'auto') {
  const pref = String(preferred || 'auto').trim().toLowerCase();
  if (pref === 'en' || pref === 'vi') return pref;
  const s = String(text || '').normalize('NFC');
  if (!s.trim()) return DEFAULT_LANGUAGE;
  const viMatches = s.match(/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/giu);
  if ((viMatches && viMatches.length >= 2) || VI_WORD_HINT_RE.test(s)) return 'vi';
  return 'en';
}

/**
 * Accent-folds Vietnamese & Latin diacritics into plain ASCII lowercase:
 *   "Đồ thị có hướng" -> "do thi co huong"
 *   "Đệ quy" -> "de quy"
 */
export function foldVietnamese(str = '') {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

/**
 * Produces a collision-resistant ASCII slug for concept/node IDs, preserving Vietnamese consonants/vowels
 * via accent folding + short deterministic hash when non-ASCII characters were present.
 */
export function slugifyConceptId(term = '', prefix = 'concept_') {
  const raw = String(term || '').normalize('NFC').trim().toLowerCase();
  const folded = foldVietnamese(raw)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  // 32-bit FNV-1a hash distinguishes accents that fold identically (e.g. "đồ thị" vs "đề thi" -> already different,
  // "mã" vs "má" -> distinguished by hash)
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hasNonAscii = /[^\x00-\x7f]/.test(raw);
  const suffix = hasNonAscii ? `_${(h >>> 0).toString(36).slice(0, 5)}` : '';
  return `${prefix}${folded || 'term'}${suffix}`;
}

/**
 * Unicode-safe content tokenizer supporting both English and Vietnamese (NFC normalized).
 * Vietnamese accented syllables (e.g. "đệ", "mã", "số", "độ") can be 2 chars, so accented tokens >= 2 chars are kept.
 */
export function tokenizeUnicode(text = '', { minAsciiLen = 3, dropStopWords = true } = {}) {
  const stops = dropStopWords ? combinedStopWords() : null;
  const clean = String(text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ');
  const out = [];
  for (const raw of clean.split(/\s+/)) {
    const w = raw.replace(/^-+|-+$/g, '');
    if (!w || /^\d+$/.test(w)) continue;
    const isNonAscii = /[^\x00-\x7f]/.test(w);
    if (!isNonAscii && w.length < minAsciiLen) continue;
    if (isNonAscii && w.length < 2) continue;
    if (stops && stops.has(w)) continue;
    out.push(w);
  }
  return out;
}

/**
 * Deterministic local definition extractor (0 LLM tokens):
 * Looks for an explicit inline definition of `term` inside `text` (EN or VI), e.g.:
 *   - "**Term**: short definition."
 *   - "Term (short definition)"
 *   - "Term is/refers to/means ..."
 *   - "Term là / dùng để / được định nghĩa là ..."
 * Returns a crisp 1–2 sentence explanation (<= 240 chars) or `null` if no clear definition exists.
 */
export function extractLocalDefinition(term = '', text = '') {
  const cleanTerm = String(term || '').normalize('NFC').trim();
  const body = String(text || '')
    .normalize('NFC')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1');
  if (!cleanTerm || !body.trim()) return null;

  const escTerm = cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 1. Inline parenthetical definition: "Computational Thinking (tư duy máy tính: phân rã vấn đề...)"
  const parenRe = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escTerm}\\s*\\(([^()]{15,220})\\)`, 'iu');
  const parenHit = body.match(parenRe);
  if (parenHit && parenHit[1]) {
    const inner = parenHit[1].replace(/\s+/g, ' ').trim();
    if (!/^(?:see|e\.g\.|i\.e\.|p\.|page|fig|step)/i.test(inner)) {
      return `${cleanTerm}: ${inner.endsWith('.') ? inner : `${inner}.`}`;
    }
  }

  // 2. Explicit definition sentence containing the term + EN/VI definitional predicate
  const sentences = body
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-*•#\d.),:;—–\s]+/, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 25 && s.length <= 320);

  const termRe = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escTerm}(?=$|[^\\p{L}\\p{N}])`, 'iu');
  const explicitDefRe = new RegExp(
    `(?:^|[^\\p{L}\\p{N}])${escTerm}\\s*(?::|—|–|-|\\bis\\b|\\bare\\b|\\bmeans\\b|\\brefers to\\b|\\bdefined as\\b|là\\s|dùng để\\s|được định nghĩa là\\s|giúp\\s)`,
    'iu'
  );
  const metaNoiseRe = /^(?:hôm nay|today|welcome|chào|let's|chúng ta sẽ|mục tiêu học tập|great question|sure|here is|step \d|week \d|tuần \d)/iu;

  const hit = sentences.find((s) => explicitDefRe.test(s) && !metaNoiseRe.test(s));
  if (hit) {
    return hit.length > 240 ? `${hit.slice(0, 237).trimEnd()}...` : hit;
  }

  // Fallback: term + strong definition verb anywhere in sentence (still skipping greetings/meta)
  const loose = sentences.find(
    (s) =>
      termRe.test(s) &&
      !metaNoiseRe.test(s) &&
      (EN_PACK.definitionSignalRe.test(s) || VI_PACK.definitionSignalRe.test(s))
  );
  if (loose) {
    return loose.length > 240 ? `${loose.slice(0, 237).trimEnd()}...` : loose;
  }
  return null;
}

export { EN_PACK, VI_PACK };
