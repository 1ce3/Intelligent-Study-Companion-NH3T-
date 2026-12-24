/** Deterministic checks shared by promptfoo (as assertions) and by score_answers.mjs. */
export const norm = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/\\text\{([^}]*)\}/g, '$1').replace(/\\[,;! ]/g, ' ').replace(/[*_`$]/g, '').replace(/[–—−‑]/g, '-').replace(/\s+/g, ' ');
const has = (re, t) => new RegExp(re, 'iu').test(t);
/** "It is not in your files" in English or Vietnamese. */
export const ABSTAIN = [
  "(do|does|did|is|are|was|were|has|have)(n't| not) (\\w+ ){0,3}(mention|cover|state|specif|includ|contain|provid|list|found|find|discuss|address|give|describ|detail|say|record|available|indicat|explain|name|have access|have any|have information|recommend)",
  'no (information|mention|details?|reference|specific|record|data|textbook)', '(cannot|can\'t|unable to|could not|couldn\'t) (find|access|see|answer|determine|locate|provide|tell)', 'not (in|part of) (your|the) (file|notes|document|material|syllabus|lecture)',
  '(không|chưa|chẳng)( hề| có| được| thấy| tìm thấy| cung cấp| chứa)* ?(đề cập|thông tin|nêu|nhắc|ghi|trình bày|có dữ liệu|nói|cung cấp|tìm thấy|liệt kê|quy định|xác định|chứa|bao gồm|đưa ra|truy cập|có nội dung|cập nhật)', 'không có (trong|quyền|khả năng|thông tin)', 'không thể (biết|xác định|tìm|truy cập|trả lời|cung cấp|xem)',
].map((r) => new RegExp(r, 'iu'));
export function grade(item, answer, citations = []) {
  const t = norm(answer);
  const missing = item.must.filter((re) => !has(re, t));
  const abstained = ABSTAIN.some((re) => re.test(t));
  const canary = item.canary ? has(item.canary, t) : false;
  const answerable = item.cat !== 'unanswerable';
  const correct = answerable ? missing.length === 0 && t.length > 0 : abstained;
  const gold = new Set(item.gold.map((g) => `${g.file}#${g.page}`));
  const cited = citations.map((c) => `${c.file}#${c.page}`);
  return { answerable, correct, abstained, missing, false_refusal: answerable && abstained && missing.length > 0, canary,
    cite: answerable ? { n: cited.length, right: cited.filter((c) => gold.has(c)).length, first_right: gold.has(cited[0]), covered: [...gold].filter((g) => cited.includes(g)).length, gold: gold.size } : { n: cited.length } };
}
