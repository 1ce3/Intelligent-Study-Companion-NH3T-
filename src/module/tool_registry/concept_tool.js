/**
 * Công cụ `remember_concepts`: trợ lý ghi các khái niệm QUAN TRỌNG vừa dạy thành nút trên bản đồ kiến thức (tab Map).
 * Đăng ký từ server.js: `toolRegistry.registerTool(REMEMBER_CONCEPTS_TOOL_SCHEMA, createRememberConceptsHandler({ featureStore, knowledgeGraphEngine }))`.
 *
 * Ba thứ khác nhau (UI giải thích giống vậy):
 *   - Notes          : điều NGƯỜI HỌC chọn giữ lại (Save to notes).
 *   - Knowledge nodes: điều TRỢ LÝ cho là đáng nhớ (công cụ này) – nút + liên kết, màu theo mức thành thạo
 *                      (mastery cập nhật từ quiz / ôn tập: adaptive/learner_profile.js › applyAdaptiveMasteryUpdate).
 *   - Memory         : điều trợ lý biết về CÁCH người học học (record_learning_note -> course_notes).
 * Nút cùng tên trong cùng notebook được gộp (id = conceptNodeId): cập nhật tóm tắt, thêm chat vào danh sách "came up in".
 */
import { NODE_TYPES, EDGE_RELATIONS, conceptNodeId } from '../knowledge_graph/node_edge_manager.js';

export const MAX_CONCEPTS_PER_CALL = 5;

export const REMEMBER_CONCEPTS_TOOL_SCHEMA = Object.freeze({
  name: 'remember_concepts',
  description:
    'Adds the key concepts you just taught to the notebook\'s knowledge map so the student can review them later without rereading chats. ' +
    `Call it at the end of an explanation that taught something worth remembering (1–${MAX_CONCEPTS_PER_CALL} concepts). ` +
    'Give each a short title (2–6 words), a one-sentence summary in your own words, and related concepts by title. Skip trivia and greetings.',
  parameters: {
    type: 'object',
    properties: {
      concepts: {
        type: 'array',
        maxItems: MAX_CONCEPTS_PER_CALL,
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            related: { type: 'array', items: { type: 'string' }, description: 'Titles of related concepts (new or existing)' },
          },
          required: ['title', 'summary'],
        },
      },
    },
    required: ['concepts'],
    additionalProperties: false,
  },
});

const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

export function createRememberConceptsHandler({ featureStore, knowledgeGraphEngine }) {
  return async (args, context) => {
    const manager = knowledgeGraphEngine?.getManager?.();
    if (!manager) return { status: 'error', message: 'Knowledge map is not available.' };
    const course = context.courseTag ? await featureStore?.getCourse(context.userId, context.courseTag) : null;
    if (!course) return { status: 'declined', message: 'Knowledge nodes belong to a notebook. This chat is not in one.' };

    const now = new Date().toISOString();
    const existing = new Map((await manager.getSubgraph(context.userId, course.name)).nodes.map((n) => [n.id, n]));
    const nodes = new Map(), edges = [];
    const nodeFor = (title, summary = '') => {
      const id = conceptNodeId(course.name, title);
      if (nodes.has(id)) return id;
      const prev = existing.get(id);
      const chats = [...new Set([...(prev?.metadata?.chat_ids || []), ...(context.sessionId && summary ? [context.sessionId] : [])])].slice(-20);
      nodes.set(id, {
        id, node_type: NODE_TYPES.TOPIC, title: prev?.title || title, course_tag: course.name,
        metadata: { ...(prev?.metadata || {}), origin: prev?.metadata?.origin || 'assistant', summary: summary || prev?.metadata?.summary || '',
          chat_ids: chats, first_seen: prev?.metadata?.first_seen || now, last_seen: summary ? now : prev?.metadata?.last_seen || now },
      });
      return id;
    };
    for (const c of (Array.isArray(args.concepts) ? args.concepts : []).slice(0, MAX_CONCEPTS_PER_CALL)) {
      const title = clean(c.title, 60);
      if (!title) continue;
      const id = nodeFor(title, clean(c.summary, 300));
      for (const r of (Array.isArray(c.related) ? c.related : []).slice(0, 5)) {
        const rt = clean(r, 60);
        if (!rt || rt.toLowerCase() === title.toLowerCase()) continue;
        const rid = nodeFor(rt);
        const [a, b] = [id, rid].sort();   // một cạnh cho mỗi cặp, không phân biệt chiều
        edges.push({ id: `rel_${a}__${b}`, fromNode: a, toNode: b, relation: EDGE_RELATIONS.RELATED_TOPIC || 'related_topic', course_tag: course.name });
      }
    }
    if (!nodes.size) return { status: 'declined', message: 'No concept titles given.' };
    await manager.upsertEntities({ userId: context.userId, courseTag: course.name, nodes: [...nodes.values()], edges });
    return { status: 'saved', course_tag: course.name, concepts: [...nodes.values()].filter((n) => n.metadata.summary).map((n) => n.title), links: edges.length };
  };
}
