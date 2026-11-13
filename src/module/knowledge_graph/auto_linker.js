/**
 * Module 6.4: Auto-Linker & Unified Knowledge Graph Engine
 * Path: ./knowledge_graph/auto_linker.js
 *
 * Responsibilities:
 * 1. Parse notes, chat turns, flashcards, and RAG excerpts for:
 *    - Obsidian-style `[[WikiLinks]]`
 *    - `#hashtags`
 *    - PDF page citations (e.g. `[Lecture07.pdf p.14]` or `Lecture07.pdf`)
 *    - Shared concept keywords
 * 2. Automatically generate `GraphEdge` connections (`cites`, `derived_from`, `related_topic`)
 *    between nodes in the same course so the student's dot-map builds itself organically.
 * 3. Expose `createKnowledgeGraphEngine({ storagePort })` which plugs directly into
 *    Module 5 (`createToolRegistry({ knowledgeGraphEngine })`).
 */

import {
  NODE_TYPES,
  EDGE_RELATIONS,
  createNodeEdgeManager,
} from './node_edge_manager.js';
import { buildDotMapExportResponse } from './json_canvas_exporter.js';
import { buildRankedStudyRoadmap } from './roadmap_ranker.js';

const WIKILINK_REGEX = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
const HASHTAG_REGEX = /(?:^|\s)#([a-zA-Z0-9_-]{2,40})/g;
const PDF_CITATION_REGEX = /\b([A-Za-z0-9_-]+\.pdf)\b/gi;

/**
 * Extracts `[[WikiLinks]]`, `#hashtags`, and `.pdf` filenames from any note or chat text.
 *
 * @param {string} text
 * @returns {{ wikiLinks: Array<string>, tags: Array<string>, pdfCitations: Array<string> }}
 */
export function extractReferencesFromText(text = '') {
  if (typeof text !== 'string' || text.length === 0) {
    return { wikiLinks: [], tags: [], pdfCitations: [] };
  }

  const wikiLinks = new Set();
  const tags = new Set();
  const pdfCitations = new Set();

  let match;
  while ((match = WIKILINK_REGEX.exec(text)) !== null) {
    wikiLinks.add(match[1].trim());
  }
  while ((match = HASHTAG_REGEX.exec(text)) !== null) {
    tags.add(match[1].toLowerCase().trim());
  }
  while ((match = PDF_CITATION_REGEX.exec(text)) !== null) {
    pdfCitations.add(match[1].trim());
  }

  return {
    wikiLinks: [...wikiLinks],
    tags: [...tags],
    pdfCitations: [...pdfCitations],
  };
}

/**
 * Scans a candidate node against existing course nodes and generates automatic edges
 * based on `[[WikiLinks]]`, PDF citations, and shared `#tags` or title keywords.
 *
 * @param {Object} sourceNode - Normalized GraphNode
 * @param {Array<Object>} existingNodes - Existing course nodes
 * @returns {Array<Object>} List of raw edge specifications `{ fromNode, toNode, relation, weight }`
 */
export function discoverAutoLinksForNode(sourceNode, existingNodes = []) {
  if (!sourceNode || !sourceNode.id) {
    return [];
  }

  const combinedText = `${sourceNode.title || ''} ${sourceNode.content || ''}`;
  const { wikiLinks, tags, pdfCitations } = extractReferencesFromText(combinedText);
  const allSourceTags = new Set([
    ...(Array.isArray(sourceNode.tags) ? sourceNode.tags.map((t) => t.toLowerCase()) : []),
    ...tags,
  ]);

  const discoveredEdges = [];

  for (const target of existingNodes) {
    if (!target || !target.id || target.id === sourceNode.id) continue;

    const targetTitleLower = String(target.title || '').toLowerCase();
    const targetFileLower = String(target.file_path || target.title || '').toLowerCase();

    // 1. Explicit [[WikiLink]] match -> high-confidence RELATED_TOPIC edge
    const hasWikiMatch = wikiLinks.some((w) => w.toLowerCase() === targetTitleLower);
    if (hasWikiMatch) {
      discoveredEdges.push({
        fromNode: sourceNode.id,
        toNode: target.id,
        relation: EDGE_RELATIONS.RELATED_TOPIC,
        label: 'links to',
        weight: 1.0,
      });
      continue;
    }

    // 2. Explicit PDF citation match -> CITES edge
    const hasPdfMatch = pdfCitations.some((pdf) => targetFileLower.includes(pdf.toLowerCase()));
    if (hasPdfMatch) {
      discoveredEdges.push({
        fromNode: sourceNode.id,
        toNode: target.id,
        relation: EDGE_RELATIONS.CITES,
        label: 'cites',
        weight: 0.95,
      });
      continue;
    }

    // 3. Shared tags match -> RELATED_TOPIC edge weighted by tag overlap
    const targetTags = Array.isArray(target.tags)
      ? target.tags.map((t) => String(t).toLowerCase())
      : [];
    const sharedTags = targetTags.filter((t) => allSourceTags.has(t));
    if (sharedTags.length > 0) {
      discoveredEdges.push({
        fromNode: sourceNode.id,
        toNode: target.id,
        relation: EDGE_RELATIONS.RELATED_TOPIC,
        label: `#${sharedTags[0]}`,
        weight: Math.min(0.9, 0.5 + sharedTags.length * 0.2),
      });
    }
  }

  return discoveredEdges;
}

/**
 * Creates the unified Module 6 Knowledge Graph Engine that plugs directly into Module 5
 * (`createToolRegistry({ knowledgeGraphEngine })`) and exposes dot-map, auto-linking,
 * and study roadmap APIs.
 *
 * @param {Object} [options={}]
 * @param {Object} [options.storagePort=null] - Database adapter
 * @returns {Object} KnowledgeGraphEngine instance
 */
export function createKnowledgeGraphEngine({ storagePort = null } = {}) {
  const manager = createNodeEdgeManager(storagePort);

  return {
    /**
     * Adds a note, chat turn, PDF chunk, flashcard deck, or external link to the course dot-map
     * and automatically links it to matching existing nodes via `discoverAutoLinksForNode`.
     */
    async ingestNodeWithAutoLinks({ userId, courseTag = 'GENERAL', node }) {
      const currentSubgraph = await manager.getSubgraph(userId, courseTag);
      const { tags } = extractReferencesFromText(`${node.title || ''} ${node.content || ''}`);
      const mergedTags = [...new Set([...(node.tags || []), ...tags])];

      const { nodes: savedNodes } = await manager.upsertEntities({
        userId,
        courseTag,
        nodes: [{ ...node, tags: mergedTags, course_tag: courseTag }],
      });

      const savedNode = savedNodes[0];
      const autoEdgeSpecs = discoverAutoLinksForNode(savedNode, currentSubgraph.nodes);

      let savedEdges = [];
      if (autoEdgeSpecs.length > 0) {
        const edgeRes = await manager.upsertEntities({
          userId,
          courseTag,
          edges: autoEdgeSpecs,
        });
        savedEdges = edgeRes.edges;
      }

      return {
        node: savedNode,
        auto_edges_created: savedEdges,
      };
    },

    /**
     * Links two entities explicitly in the course knowledge graph.
     */
    async linkEntities(params) {
      return await manager.linkEntities(params);
    },

    /**
     * Exports the course subgraph as both an Obsidian JSON Canvas 1.0 payload and
     * a `dot_map_canvas` SSE UI widget (invoked by Module 5's `export_dot_map` tool).
     */
    async exportDotMap({ userId, courseTag = 'GENERAL', includeExternalResources = true }) {
      const subgraph = await manager.getSubgraph(userId, courseTag, {
        includeExternalResources,
      });
      return buildDotMapExportResponse(subgraph);
    },

    /**
     * Builds and ranks a prerequisite DAG study roadmap (invoked by Module 5's `generate_study_roadmap` tool)
     * and saves the roadmap topic nodes and prerequisite edges into the course dot-map.
     */
    async buildStudyRoadmap({
      userId,
      courseTag = 'GENERAL',
      topic = 'Course Roadmap',
      nodes = [],
      masteryByTopicId = {},
      daysUntilExam = 14,
    }) {
      const roadmap = buildRankedStudyRoadmap({
        courseTag,
        topic,
        nodes,
        masteryByTopicId,
        daysUntilExam,
      });

      if (userId) {
        await manager.upsertEntities({
          userId,
          courseTag,
          nodes: roadmap.nodes.map((n) => ({
            ...n,
            node_type: NODE_TYPES.TOPIC,
          })),
          edges: roadmap.edges,
        });
      }

      return roadmap;
    },

    /**
     * Exposes the underlying node/edge manager for direct queries.
     */
    getManager() {
      return manager;
    },
  };
}