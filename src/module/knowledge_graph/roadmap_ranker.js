/**
 * Module 6.3: Study Roadmap DAG Builder & Dynamic Priority Ranker
 * Path: ./knowledge_graph/roadmap_ranker.js
 *
 * Implements the Pink & Blue Brainstorm Sticky Requirements:
 * - "Vẽ sơ đồ roadmap các kiến thức, xếp hạng các mục tiêu ưu tiên hiện tại với HSSV"
 *   (Draw knowledge roadmap diagrams and rank current priority goals for students).
 * - Dynamically recalculates topic priority ranks after diagnostic test periods based on:
 *   1. Topological Prerequisite Depth (foundational prerequisites must be mastered first).
 *   2. Learner Mastery Gap (`1 - mastery_score`, so weak topics bubble up in priority).
 *   3. Exam / Deadline Urgency (`days_until_exam`).
 */

import { EDGE_RELATIONS, NODE_TYPES } from './node_edge_manager.js';
import { computeCanvasLayout } from './json_canvas_exporter.js';

/**
 * Performs Kahn's topological sort on roadmap topic nodes to compute each topic's
 * prerequisite depth (`depth = 0` means foundational topic with no prerequisites)
 * and safely breaks any accidental cycle in LLM-generated prerequisite lists.
 *
 * @param {Array<Object>} rawNodes - Array of `{ id, title, prerequisite_ids, mastery_score, priority_rank }`
 * @returns {{ sortedNodes: Array<Object>, validEdges: Array<Object>, cyclesRemoved: number }}
 */
export function buildPrerequisiteDAG(rawNodes = []) {
  const nodeMap = new Map();
  for (const n of rawNodes) {
    if (!n || !n.id) continue;
    nodeMap.set(String(n.id), {
      ...n,
      id: String(n.id),
      title: String(n.title || n.id),
      prerequisite_ids: Array.isArray(n.prerequisite_ids)
        ? [...new Set(n.prerequisite_ids.map(String).filter((pid) => pid !== String(n.id)))]
        : [],
      mastery_score:
        n.mastery_score !== undefined && n.mastery_score !== null
          ? Math.max(0, Math.min(1, Number(n.mastery_score)))
          : 0.0,
    });
  }

  // Filter prerequisite_ids to only nodes that exist in this roadmap
  const inDegree = new Map();
  const dependents = new Map();
  for (const id of nodeMap.keys()) {
    inDegree.set(id, 0);
    dependents.set(id, []);
  }

  const candidateEdges = [];
  for (const node of nodeMap.values()) {
    const validPrereqs = node.prerequisite_ids.filter((pid) => nodeMap.has(pid));
    node.prerequisite_ids = validPrereqs;
    for (const pid of validPrereqs) {
      inDegree.set(node.id, (inDegree.get(node.id) || 0) + 1);
      dependents.get(pid).push(node.id);
      candidateEdges.push({
        id: `edge_${pid}_prereq_${node.id}`,
        fromNode: pid,
        toNode: node.id,
        relation: EDGE_RELATIONS.PREREQUISITE,
        label: 'prerequisite',
      });
    }
  }

  // Kahn's algorithm with depth tracking
  const depthMap = new Map();
  const queue = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      queue.push(id);
      depthMap.set(id, 0);
    }
  }

  const topologicalOrder = [];
  while (queue.length > 0) {
    const currentId = queue.shift();
    topologicalOrder.push(currentId);
    const currentDepth = depthMap.get(currentId) || 0;

    for (const nextId of dependents.get(currentId) || []) {
      depthMap.set(nextId, Math.max(depthMap.get(nextId) || 0, currentDepth + 1));
      const newDeg = (inDegree.get(nextId) || 1) - 1;
      inDegree.set(nextId, newDeg);
      if (newDeg === 0) {
        queue.push(nextId);
      }
    }
  }

  // If any nodes were trapped in a cycle, append them cleanly and strip back-edges
  let cyclesRemoved = 0;
  const visitedSet = new Set(topologicalOrder);
  for (const id of nodeMap.keys()) {
    if (!visitedSet.has(id)) {
      cyclesRemoved += 1;
      topologicalOrder.push(id);
      depthMap.set(id, 1);
      visitedSet.add(id);
    }
  }

  const orderIndexMap = new Map(topologicalOrder.map((id, idx) => [id, idx]));
  const validEdges = candidateEdges.filter(
    (edge) => orderIndexMap.get(edge.fromNode) < orderIndexMap.get(edge.toNode)
  );

  const sortedNodes = topologicalOrder.map((id) => {
    const n = nodeMap.get(id);
    return {
      ...n,
      node_type: NODE_TYPES.TOPIC,
      dag_depth: depthMap.get(id) ?? 0,
    };
  });

  return {
    sortedNodes,
    validEdges,
    cyclesRemoved,
  };
}

/**
 * Ranks roadmap topics from `priority_rank = 1` (highest priority) downward using:
 * - Unmastered foundational topics (`dag_depth` low + `mastery_score < 0.75`) first.
 * - Weakest areas (`1 - mastery_score`) weighted by exam urgency (`daysUntilExam`).
 * - Already mastered topics (`mastery_score >= 0.85`) moved to review priority at the end.
 *
 * @param {Array<Object>} nodes - Roadmap topic nodes
 * @param {Object} [options={}]
 * @param {Object<string, number>} [options.masteryByTopicId={}] - Map of `topicId -> masteryScore (0..1)` from quizzes
 * @param {number} [options.daysUntilExam=14] - Days remaining until test/exam
 * @returns {Array<Object>} Nodes enriched with `priority_rank` (1..N), `priority_score`, and `status_tag`
 */
export function rankRoadmapPriorities(
  nodes = [],
  { masteryByTopicId = {}, daysUntilExam = 14 } = {}
) {
  const { sortedNodes } = buildPrerequisiteDAG(
    nodes.map((n) => ({
      ...n,
      mastery_score:
        masteryByTopicId[n.id] !== undefined ? masteryByTopicId[n.id] : n.mastery_score ?? 0.0,
    }))
  );

  const urgencyBoost = daysUntilExam <= 3 ? 1.5 : daysUntilExam <= 7 ? 1.25 : 1.0;

  const scored = sortedNodes.map((node, topoIdx) => {
    const mastery = Math.max(0, Math.min(1, Number(node.mastery_score ?? 0)));
    const weakness = 1 - mastery;
    const depthPenalty = (node.dag_depth || 0) * 0.18;

    // Mastered topics (>= 0.85) get low urgency; weak foundational topics get highest score
    const rawScore =
      mastery >= 0.85
        ? 0.1 * weakness - depthPenalty
        : (weakness * 100 * urgencyBoost) / (1 + depthPenalty) - topoIdx * 0.5;

    const statusTag =
      mastery >= 0.85 ? 'thriving' : mastery < 0.5 ? 'needs_focus' : 'in_progress';

    // Color code for Obsidian Canvas: "1"=Red (needs_focus), "3"=Yellow (in_progress), "4"=Green (thriving)
    const color = statusTag === 'needs_focus' ? '1' : statusTag === 'in_progress' ? '3' : '4';

    return {
      ...node,
      mastery_score: Number(mastery.toFixed(2)),
      priority_score: Number(rawScore.toFixed(2)),
      status_tag: statusTag,
      color,
    };
  });

  // Sort descending by priority_score to assign 1-based `priority_rank`
  const rankedOrder = [...scored].sort((a, b) => b.priority_score - a.priority_score);
  const rankById = new Map(rankedOrder.map((n, idx) => [n.id, idx + 1]));

  return scored
    .map((n) => ({
      ...n,
      priority_rank: rankById.get(n.id),
    }))
    .sort((a, b) => a.priority_rank - b.priority_rank);
}

/**
 * Full roadmap builder & ranker returning positioned nodes, DAG edges, and the `study_roadmap`
 * SSE widget payload.
 *
 * @param {Object} params
 * @param {string} params.courseTag
 * @param {string} params.topic
 * @param {Array<Object>} params.nodes
 * @param {Object<string, number>} [params.masteryByTopicId={}]
 * @param {number} [params.daysUntilExam=14]
 * @returns {Object}
 */
export function buildRankedStudyRoadmap({
  courseTag = 'GENERAL',
  topic = 'Course Roadmap',
  nodes = [],
  masteryByTopicId = {},
  daysUntilExam = 14,
}) {
  const { validEdges, cyclesRemoved } = buildPrerequisiteDAG(nodes);
  const rankedNodes = rankRoadmapPriorities(nodes, { masteryByTopicId, daysUntilExam });
  const positionedNodes = computeCanvasLayout(rankedNodes);

  return {
    course_tag: courseTag,
    topic,
    cycles_removed: cyclesRemoved,
    nodes: positionedNodes,
    edges: validEdges,
    ui_widget: {
      widget_type: 'study_roadmap',
      course_tag: courseTag,
      topic,
      nodes: positionedNodes,
      edges: validEdges,
    },
  };
}