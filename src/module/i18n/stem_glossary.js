/**
 * 0-Token Bilingual EN <-> VI STEM Glossary Expander
 * Path: src/module/i18n/stem_glossary.js
 *
 * Enables cross-language pre-hydrated RAG (e.g., asking in English about a Vietnamese
 * Physics/Math/CS slide deck, or vice versa) in <1ms with 0 LLM tokens.
 */

import { foldVietnamese } from './index.js';

/** Bidirectional [English, Vietnamese] STEM concept pairs. */
export const STEM_BILINGUAL_PAIRS = Object.freeze([
  // Physics — Mechanics & Kinematics
  ['kinematics', 'động học'],
  ['dynamics', 'động lực học'],
  ['particle', 'chất điểm'],
  ['trajectory', 'quỹ đạo'],
  ['displacement', 'độ dời'],
  ['distance', 'quãng đường'],
  ['reference frame', 'hệ quy chiếu'],
  ['coordinate system', 'hệ tọa độ'],
  ['speed', 'tốc độ'],
  ['velocity', 'vận tốc'],
  ['instantaneous velocity', 'vận tốc tức thời'],
  ['average velocity', 'vận tốc trung bình'],
  ['acceleration', 'gia tốc'],
  ['tangential acceleration', 'gia tốc tiếp tuyến'],
  ['normal acceleration', 'gia tốc pháp tuyến'],
  ['centripetal acceleration', 'gia tốc hướng tâm'],
  ['angular velocity', 'vận tốc góc'],
  ['angular acceleration', 'gia tốc góc'],
  ['circular motion', 'chuyển động tròn'],
  ['projectile motion', 'chuyển động ném xiên'],
  ['free fall', 'rơi tự do'],
  ['horizontal range', 'tầm bay xa'],
  ['force', 'lực'],
  ['friction', 'ma sát'],
  ['momentum', 'động lượng'],
  ['impulse', 'xung lượng'],
  ['kinetic energy', 'động năng'],
  ['potential energy', 'thế năng'],
  ['work', 'công'],
  ['power', 'công suất'],
  ['torque', 'mômen lực'],
  ['gravity', 'trọng lực'],
  ['thermodynamics', 'nhiệt động lực học'],
  ['entropy', 'entropy'],
  ['electric field', 'điện trường'],
  ['magnetic field', 'từ trường'],
  ['wave', 'sóng'],
  ['frequency', 'tần số'],
  ['wavelength', 'bước sóng'],
  ['optics', 'quang học'],

  // Math — Calculus, Linear Algebra & Probability
  ['derivative', 'đạo hàm'],
  ['integral', 'tích phân'],
  ['limit', 'giới hạn'],
  ['differential equation', 'phương trình vi phân'],
  ['matrix', 'ma trận'],
  ['determinant', 'định thức'],
  ['eigenvalue', 'giá trị riêng'],
  ['eigenvector', 'vectơ riêng'],
  ['vector', 'vectơ'],
  ['probability', 'xác suất'],
  ['variance', 'phương sai'],
  ['standard deviation', 'độ lệch chuẩn'],
  ['random variable', 'biến ngẫu nhiên'],
  ['distribution', 'phân phối'],
  ['induction', 'quy nạp'],
  ['theorem', 'định lý'],
  ['proof', 'chứng minh'],
  ['polynomial', 'đa thức'],

  // Computer Science & Distributed Systems
  ['algorithm', 'thuật toán'],
  ['complexity', 'độ phức tạp'],
  ['recursion', 'đệ quy'],
  ['dynamic programming', 'quy hoạch động'],
  ['data structure', 'cấu trúc dữ liệu'],
  ['linked list', 'danh sách liên kết'],
  ['hash table', 'bảng băm'],
  ['binary tree', 'cây nhị phân'],
  ['graph', 'đồ thị'],
  ['shortest path', 'đường đi ngắn nhất'],
  ['sorting', 'sắp xếp'],
  ['searching', 'tìm kiếm'],
  ['concurrency', 'đồng thời'],
  ['deadlock', 'tắc nghẽn'],
  ['transaction', 'giao dịch'],
  ['consensus', 'đồng thuận'],
  ['replication', 'sao lưu phân tán'],
  ['indexing', 'đánh chỉ mục'],
  ['operating system', 'hệ điều hành'],
  ['memory', 'bộ nhớ'],
  ['cache', 'bộ nhớ đệm'],
  ['network', 'mạng máy tính'],
  ['neural network', 'mạng nơ-ron'],
  ['machine learning', 'học máy'],
]);

const INDEXED_PAIRS = STEM_BILINGUAL_PAIRS.map(([en, vi]) => ({
  en,
  vi,
  enNorm: en.toLowerCase(),
  viNorm: vi.toLowerCase(),
  viFolded: foldVietnamese(vi.toLowerCase()),
}));

function hasPhrase(haystack, needle) {
  if (!needle || !haystack.includes(needle)) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i').test(haystack);
}

/**
 * Deterministically appends up to `maxAdded` bilingual STEM counterpart terms to a search query.
 * 0 LLM tokens, <1ms.
 *
 * @param {string} query
 * @param {{ maxAdded?: number }} [opts]
 * @returns {{ expandedQuery: string, addedTerms: string[] }}
 */
export function expandCrossLanguageQuery(query, { maxAdded = 4 } = {}) {
  const raw = String(query || '').normalize('NFC').trim();
  if (!raw) return { expandedQuery: '', addedTerms: [] };

  const lower = raw.toLowerCase();
  const folded = foldVietnamese(lower);
  const added = [];
  const seen = new Set();

  // Check longer multi-word phrases first so "tangential acceleration" matches before generic "acceleration"
  const sorted = [...INDEXED_PAIRS].sort((a, b) => Math.max(b.enNorm.length, b.viFolded.length) - Math.max(a.enNorm.length, a.viFolded.length));

  for (const pair of sorted) {
    if (added.length >= maxAdded) break;
    if (hasPhrase(folded, pair.enNorm) && !folded.includes(pair.viFolded) && !seen.has(pair.vi)) {
      seen.add(pair.vi);
      added.push(pair.vi);
    } else if ((lower.includes(pair.viNorm) || hasPhrase(folded, pair.viFolded)) && !hasPhrase(folded, pair.enNorm) && !seen.has(pair.en)) {
      seen.add(pair.en);
      added.push(pair.en);
    }
  }

  return {
    expandedQuery: added.length ? `${raw} ${added.join(' ')}` : raw,
    addedTerms: added,
  };
}
