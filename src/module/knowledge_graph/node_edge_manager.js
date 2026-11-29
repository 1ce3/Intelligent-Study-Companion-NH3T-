/**
 * Module 6.1: Knowledge Graph Node & Edge Manager
 * Path: ./knowledge_graph/node_edge_manager.js
 *
 * Responsibilities:
 * 1. Create, normalize, and link entities (notes, chat sessions, PDF chunks, flashcard decks,
 *    study topics, and external resources) as GraphNodes and GraphEdges.
 * 2. Enforce strict tenant isolation (`userId`) and course scoping (`courseTag`).
 * 3. Persist and query subgraphs via `storagePort.upsertGraphNodesAndEdges` and
 *    `storagePort.getKnowledgeSubgraph`, with an automatic in-memory graph store fallback
 *    so the backend operates standalone before the Database team finishes their graph tables.
 */

export const NODE_TYPES = Object.freeze({
  NOTE: 'note',
  CHAT_SESSION: 'chat_session',
  PDF_CHUNK: 'pdf_chunk',
  FLASHCARD_DECK: 'flashcard_deck',
  TOPIC: 'topic',
  EXTERNAL_RESOURCE: 'external_resource',
});

export const EDGE_RELATIONS = Object.freeze({
  PREREQUISITE: 'prerequisite',
  CITES: 'cites',
  DERIVED_FROM: 'derived_from',
  RELATED_TOPIC: 'related_topic',
});

/**
 * Obsidian JSON Canvas preset color codes ("1"=red, "2"=orange, "3"=yellow, "4"=green, "5"=cyan, "6"=purple)
 */
export const NODE_TYPE_COLORS = Object.freeze({
  [NODE_TYPES.TOPIC]: '6',             // Purple
  [NODE_TYPES.NOTE]: '4',              // Green
  [NODE_TYPES.PDF_CHUNK]: '5',         // Cyan
  [NODE_TYPES.FLASHCARD_DECK]: '2',    // Orange
  [NODE_TYPES.CHAT_SESSION]: '3',      // Yellow
  [NODE_TYPES.EXTERNAL_RESOURCE]: '1', // Red
});

/**
 * Normalizes and validates a GraphNode object.
 *
 * @param {Object} rawNode
 * @param {string} userId - Verified owner userId
 * @param {string} [defaultCourseTag='GENERAL']
 * @returns {Object} Normalized GraphNode
 */
// id ổn định cho một khái niệm trong một notebook: giữ chữ có dấu (tiếng Việt), khóa chính của graph_nodes là (node_id, user_id)
// nên phải có tên notebook để cùng khái niệm ở 2 notebook không đè nhau. Dùng chung cho remember_concepts và cập nhật mastery.
export const conceptNodeId = (courseTag, title) => {
  const slug = (s) => String(s || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '');
  return `concept_${slug(courseTag)}__${slug(title)}`;
};

export function createGraphNode(rawNode = {}, userId, defaultCourseTag = 'GENERAL') {
  if (!userId) {
    throw new Error('createGraphNode requires a verified userId.');
  }
  const id = String(rawNode.id || `node_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const nodeType = Object.values(NODE_TYPES).includes(rawNode.node_type || rawNode.type)
    ? rawNode.node_type || rawNode.type
    : NODE_TYPES.NOTE;
  const courseTag = String(rawNode.course_tag || rawNode.courseTag || defaultCourseTag).trim();
  const title = String(rawNode.title || rawNode.label || id).trim();

  return {
    id,
    user_id: userId,
    course_tag: courseTag,
    node_type: nodeType,
    title,
    content: rawNode.content || rawNode.text || '',
    url: rawNode.url || null,
    file_path: rawNode.file_path || rawNode.file || null,
    tags: Array.isArray(rawNode.tags)
      ? [...new Set(rawNode.tags.map((t) => String(t).toLowerCase().trim()).filter(Boolean))]
      : [],
    mastery_score:
      rawNode.mastery_score !== undefined && rawNode.mastery_score !== null
        ? Math.max(0, Math.min(1, Number(rawNode.mastery_score)))
        : null,
    priority_rank:
      rawNode.priority_rank !== undefined && rawNode.priority_rank !== null
        ? Number(rawNode.priority_rank)
        : null,
    x: Number.isFinite(Number(rawNode.x)) ? Number(rawNode.x) : null,
    y: Number.isFinite(Number(rawNode.y)) ? Number(rawNode.y) : null,
    width: Number.isFinite(Number(rawNode.width)) ? Number(rawNode.width) : 280,
    height: Number.isFinite(Number(rawNode.height)) ? Number(rawNode.height) : 140,
    color: rawNode.color || NODE_TYPE_COLORS[nodeType] || '4',
    metadata: rawNode.metadata && typeof rawNode.metadata === 'object' ? { ...rawNode.metadata } : {},
    updated_at: rawNode.updated_at || new Date().toISOString(),
  };
}

/**
 * Normalizes and validates a directed GraphEdge between two nodes.
 *
 * @param {Object} rawEdge
 * @param {string} userId - Verified owner userId
 * @param {string} [defaultCourseTag='GENERAL']
 * @returns {Object} Normalized GraphEdge
 */
export function createGraphEdge(rawEdge = {}, userId, defaultCourseTag = 'GENERAL') {
  if (!userId) {
    throw new Error('createGraphEdge requires a verified userId.');
  }
  const fromNode = String(rawEdge.fromNode || rawEdge.source_id || rawEdge.from || '').trim();
  const toNode = String(rawEdge.toNode || rawEdge.target_id || rawEdge.to || '').trim();

  if (!fromNode || !toNode) {
    throw new Error('createGraphEdge requires both `fromNode` and `toNode` identifiers.');
  }
  if (fromNode === toNode) {
    throw new Error(`Self-loop edges are not allowed (${fromNode} -> ${toNode}).`);
  }

  const relation = Object.values(EDGE_RELATIONS).includes(rawEdge.relation)
    ? rawEdge.relation
    : EDGE_RELATIONS.RELATED_TOPIC;
  const courseTag = String(rawEdge.course_tag || rawEdge.courseTag || defaultCourseTag).trim();
  const id = String(rawEdge.id || `edge_${fromNode}_${relation}_${toNode}`);

  return {
    id,
    user_id: userId,
    course_tag: courseTag,
    fromNode,
    toNode,
    relation,
    label: rawEdge.label !== undefined ? rawEdge.label : relation.replace(/_/g, ' '),
    weight: Number.isFinite(Number(rawEdge.weight))
      ? Math.max(0.1, Math.min(1.0, Number(rawEdge.weight)))
      : 1.0,
    bidirectional: Boolean(rawEdge.bidirectional ?? false),
    updated_at: rawEdge.updated_at || new Date().toISOString(),
  };
}

/**
 * Creates a stateful Node & Edge Manager backed by `storagePort` (with automatic in-memory fallback).
 *
 * @param {Object} [storagePort=null] - Database adapter implementing `upsertGraphNodesAndEdges` & `getKnowledgeSubgraph`
 * @returns {Object} NodeEdgeManager instance
 */
export function createNodeEdgeManager(storagePort = null) {
  // Fallback in-memory graph keyed by `${userId}::${courseTag}`
  const memoryGraph = new Map();

  function getBucketKey(userId, courseTag = 'GENERAL') {
    return `${userId}::${String(courseTag || 'GENERAL').trim()}`;
  }

  function ensureBucket(userId, courseTag = 'GENERAL') {
    const key = getBucketKey(userId, courseTag);
    if (!memoryGraph.has(key)) {
      memoryGraph.set(key, {
        nodes: new Map(),
        edges: new Map(),
      });
    }
    return memoryGraph.get(key);
  }

  return {
    /**
     * Upserts one or more nodes and edges for a verified user and course.
     *
     * @param {Object} params
     * @param {string} params.userId
     * @param {string} [params.courseTag='GENERAL']
     * @param {Array<Object>} [params.nodes=[]]
     * @param {Array<Object>} [params.edges=[]]
     * @returns {Promise<{ nodes: Array<Object>, edges: Array<Object> }>}
     */
    async upsertEntities({ userId, courseTag = 'GENERAL', nodes = [], edges = [] }) {
      if (!userId) {
        throw new Error('upsertEntities requires a verified userId.');
      }

      const bucket = ensureBucket(userId, courseTag);
      const normalizedNodes = nodes.map((n) => createGraphNode(n, userId, courseTag));
      const normalizedEdges = edges.map((e) => createGraphEdge(e, userId, courseTag));

      for (const [i, node] of normalizedNodes.entries()) {
        // gộp với nút cũ: cập nhật mastery không được xóa tóm tắt / chat_ids do remember_concepts ghi (và ngược lại)
        const prev = bucket.nodes.get(node.id);
        if (prev) {
          normalizedNodes[i] = { ...prev, ...node, metadata: { ...prev.metadata, ...node.metadata },
            mastery_score: node.mastery_score ?? prev.mastery_score, content: node.content || prev.content, tags: [...new Set([...(prev.tags || []), ...node.tags])] };
        }
        bucket.nodes.set(node.id, normalizedNodes[i]);
      }
      for (const edge of normalizedEdges) {
        bucket.edges.set(edge.id, edge);
      }

      if (storagePort && typeof storagePort.upsertGraphNodesAndEdges === 'function') {
        await storagePort.upsertGraphNodesAndEdges(userId, normalizedNodes, normalizedEdges);
      }

      return {
        nodes: normalizedNodes,
        edges: normalizedEdges,
      };
    },

    /**
     * Convenience helper to link two existing or new nodes with a typed relationship.
     *
     * @param {Object} params
     * @param {string} params.userId
     * @param {string} [params.courseTag='GENERAL']
     * @param {Object|string} params.source - Source node object or node ID
     * @param {Object|string} params.target - Target node object or node ID
     * @param {string} [params.relation=EDGE_RELATIONS.RELATED_TOPIC]
     * @param {number} [params.weight=1.0]
     * @returns {Promise<{ edge: Object, nodes: Array<Object> }>}
     */
    async linkEntities({
      userId,
      courseTag = 'GENERAL',
      source,
      target,
      relation = EDGE_RELATIONS.RELATED_TOPIC,
      weight = 1.0,
    }) {
      const nodesToUpsert = [];
      const fromId = typeof source === 'object' && source !== null ? source.id : String(source);
      const toId = typeof target === 'object' && target !== null ? target.id : String(target);

      if (typeof source === 'object' && source !== null) {
        nodesToUpsert.push(source);
      }
      if (typeof target === 'object' && target !== null) {
        nodesToUpsert.push(target);
      }

      const edgeObj = createGraphEdge(
        { fromNode: fromId, toNode: toId, relation, weight, course_tag: courseTag },
        userId,
        courseTag
      );

      const res = await this.upsertEntities({
        userId,
        courseTag,
        nodes: nodesToUpsert,
        edges: [edgeObj],
      });

      return {
        edge: res.edges[0],
        nodes: res.nodes,
      };
    },

    /**
     * Retrieves all nodes and edges for a user's course subgraph.
     * Merges data from `storagePort.getKnowledgeSubgraph` (if available) with the local bucket.
     *
     * @param {string} userId
     * @param {string} [courseTag='GENERAL']
     * @param {Object} [options={}]
     * @param {boolean} [options.includeExternalResources=true]
     * @returns {Promise<{ course_tag: string, nodes: Array<Object>, edges: Array<Object> }>}
     */
    async getSubgraph(userId, courseTag = 'GENERAL', { includeExternalResources = true } = {}) {
      if (!userId) {
        throw new Error('getSubgraph requires a verified userId.');
      }

      const bucket = ensureBucket(userId, courseTag);

      if (storagePort && typeof storagePort.getKnowledgeSubgraph === 'function') {
        const dbSubgraph = await storagePort.getKnowledgeSubgraph(userId, courseTag);
        if (dbSubgraph && typeof dbSubgraph === 'object') {
          for (const rawNode of dbSubgraph.nodes || []) {
            const n = createGraphNode(rawNode, userId, courseTag);
            bucket.nodes.set(n.id, n);
          }
          for (const rawEdge of dbSubgraph.edges || []) {
            const e = createGraphEdge(rawEdge, userId, courseTag);
            bucket.edges.set(e.id, e);
          }
        }
      }

      let nodes = Array.from(bucket.nodes.values());
      if (!includeExternalResources) {
        nodes = nodes.filter((n) => n.node_type !== NODE_TYPES.EXTERNAL_RESOURCE);
      }

      const allowedIds = new Set(nodes.map((n) => n.id));
      const edges = Array.from(bucket.edges.values()).filter(
        (e) => allowedIds.has(e.fromNode) && allowedIds.has(e.toNode)
      );

      return {
        course_tag: courseTag,
        nodes,
        edges,
      };
    },
  };
}