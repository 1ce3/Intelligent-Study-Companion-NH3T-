// remember_concepts: nút khái niệm gộp theo tên, nhớ chat nào nhắc tới; cập nhật mastery không xóa tóm tắt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRememberConceptsHandler } from './concept_tool.js';
import { createKnowledgeGraphEngine } from '../knowledge_graph/auto_linker.js';
import { createFeatureStore } from '../storage/feature_store.js';
import { applyAdaptiveMasteryUpdate } from '../adaptive/learner_profile.js';
import { conceptNodeId } from '../knowledge_graph/node_edge_manager.js';

test('concepts become linked nodes, merge across chats, keep their summary when mastery changes', async () => {
  const featureStore = createFeatureStore();
  const engine = createKnowledgeGraphEngine({ storagePort: featureStore });
  await featureStore.createCourse('u1', { name: 'DSA' });
  const run = createRememberConceptsHandler({ featureStore, knowledgeGraphEngine: engine });

  const r1 = await run({ concepts: [{ title: 'Đệ quy', summary: 'A function that calls itself on a smaller input.', related: ['Base case', 'Call stack'] }] },
    { userId: 'u1', courseTag: 'DSA', sessionId: 'chat_a' });
  assert.equal(r1.status, 'saved');
  await run({ concepts: [{ title: 'đệ quy', summary: 'Recursion: solve a problem through smaller copies of itself.' }] }, { userId: 'u1', courseTag: 'DSA', sessionId: 'chat_b' });

  let g = await engine.exportDotMap({ userId: 'u1', courseTag: 'DSA' });
  const id = conceptNodeId('DSA', 'Đệ quy');
  const node = g.nodes.find((n) => n.id === id);
  assert.equal(g.nodes.length, 3);                                  // Đệ quy + Base case + Call stack (không trùng)
  assert.deepEqual(node.metadata.chat_ids, ['chat_a', 'chat_b']);    // nhắc tới ở 2 chat
  assert.match(node.metadata.summary, /smaller copies/);
  assert.equal(g.edges.length, 2);

  // quiz cập nhật mastery cho đúng nút đó, tóm tắt vẫn còn
  await applyAdaptiveMasteryUpdate({ userId: 'u1', courseTag: 'DSA', topicOutcomes: [{ title: 'Đệ quy', score: 0.9 }], featureStore, knowledgeGraphEngine: engine });
  g = await engine.exportDotMap({ userId: 'u1', courseTag: 'DSA' });
  const after = g.nodes.find((n) => n.id === id);
  assert.equal(after.mastery_score, 0.9);
  assert.match(after.metadata.summary, /smaller copies/);

  // ngoài notebook -> từ chối; cùng tên ở notebook khác là nút khác
  assert.equal((await run({ concepts: [{ title: 'Đệ quy', summary: 'x' }] }, { userId: 'u1', courseTag: null })).status, 'declined');
  assert.notEqual(conceptNodeId('Algorithms', 'Đệ quy'), id);
});
