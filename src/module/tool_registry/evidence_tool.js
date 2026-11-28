/**
 * Công cụ `cite_sources`: trợ lý ghi lại câu trả lời dựa vào đâu – tệp nào, trang nào, trích dẫn nào.
 * Đăng ký từ server.js: `toolRegistry.registerTool(CITE_SOURCES_TOOL_SCHEMA, createCiteSourcesHandler(storage))`.
 *
 * Server tự dò từng trích dẫn trong chữ của tệp (chỉ tệp của chính người dùng):
 *   - match "exact"   : tìm thấy nguyên văn (bỏ qua hoa/thường, khoảng trắng) -> khung xem tô vàng đúng đoạn đó;
 *   - match "passage" : tệp + trang có thật nhưng trích dẫn không khớp -> chỉ đánh dấu cả trang, không tô câu nào;
 *   - tệp không có -> bỏ hẳn. Ô tô vàng không bao giờ trỏ vào chữ không có trong tệp.
 */

export const CITE_SOURCES_TOOL_SCHEMA = Object.freeze({
  name: 'cite_sources',
  description:
    'Records the evidence behind your answer so the student can open each file at the right page with the passage highlighted. ' +
    'Call it once, right before your final answer, whenever the answer uses the student\'s files (after search_study_materials). ' +
    'For each claim give the source_id (or file name) and page from the search results and a quote of 5–30 words copied exactly from that passage. ' +
    'Never quote text you did not see in the search results.',
  parameters: {
    type: 'object',
    properties: {
      citations: {
        type: 'array',
        maxItems: 8,
        items: {
          type: 'object',
          properties: {
            claim: { type: 'string', description: 'The statement in your answer this quote supports (short)' },
            source_id: { type: 'string' },
            file: { type: 'string', description: 'File name, when the source_id is not known' },
            page: { type: 'integer' },
            quote: { type: 'string', description: 'Exact words from the file' },
          },
          required: ['claim', 'quote'],
        },
      },
    },
    required: ['citations'],
    additionalProperties: false,
  },
});

// so khớp không phân biệt hoa/thường, khoảng trắng, nháy cong, gạch dài; chuẩn hóa Unicode (tiếng Việt)
export const normalizeForMatch = (s) => String(s || '').normalize('NFC').toLowerCase()
  .replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑‒–—]/g, '-')
  .replace(/\s+/g, ' ').trim();

/** Trang (ưu tiên trang được nêu) chứa trích dẫn → số trang | null */
export function locateQuote(pages = [], quote = '', preferredPage = null) {
  const q = normalizeForMatch(quote);
  if (q.length < 8) return null;
  const ordered = [...pages].sort((a, b) => Number(b.page === preferredPage) - Number(a.page === preferredPage));
  return ordered.find((p) => normalizeForMatch(p.text).includes(q))?.page ?? null;
}

export function createCiteSourcesHandler(storage) {
  return async (args, context) => {
    const mine = await storage.listSources(context.userId);
    const byId = new Map(mine.map((s) => [String(s.id), s]));
    const byName = new Map(mine.map((s) => [String(s.name).toLowerCase(), s]));
    const pagesCache = new Map();
    const pagesOf = async (id) => {
      if (!pagesCache.has(id)) pagesCache.set(id, (await storage.getSourceContent(context.userId, id))?.pages || []);
      return pagesCache.get(id);
    };

    const citations = [];
    for (const c of (Array.isArray(args.citations) ? args.citations : []).slice(0, 8)) {
      const src = byId.get(String(c.source_id || '')) || byName.get(String(c.file || '').toLowerCase());
      if (!src) continue;   // tệp không thuộc người dùng / không tồn tại -> bỏ
      const pages = await pagesOf(src.id);
      const page = locateQuote(pages, c.quote, Number(c.page) || null);
      const claim = String(c.claim || '').slice(0, 300);
      if (page) citations.push({ claim, source_id: src.id, source: src.name, page, quote: String(c.quote).trim().slice(0, 400), match: 'exact' });
      else {
        const p = pages.some((x) => x.page === Number(c.page)) ? Number(c.page) : null;
        citations.push({ claim, source_id: src.id, source: src.name, page: p, quote: null, match: 'passage' });
      }
    }
    return { citations, verified: citations.filter((c) => c.match === 'exact').length };
  };
}
