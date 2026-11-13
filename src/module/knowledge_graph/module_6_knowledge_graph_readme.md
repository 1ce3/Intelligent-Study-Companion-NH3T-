# Module 6: Knowledge Graph & Obsidian Dot-Map Engine (`./knowledge_graph/`) — Engine Reference & Integration Guide

## 1. Engine Overview & Supported Capabilities

`knowledge_graph` powers the **Obsidian-style Dot Map** (notes, chats, PDFs, flashcards, and external links) and the **Dynamic Study Roadmap DAG** (from your pink and blue brainstorm stickies). All 4 files live inside `./knowledge_graph/` in pure **Node.js ES Modules (`.js`)** with zero external package dependencies.

### Folder Layout
```text
project-root/
├── package.json
├── run_mock_tests.js
├── agent_orchestrator/
│   └── ... (Module 4 files)
├── tool_registry/
│   └── ... (Module 5 files)
└── knowledge_graph/
    ├── node_edge_manager.js
    ├── json_canvas_exporter.js
    ├── roadmap_ranker.js
    ├── auto_linker.js
    └── MODULE_6_KNOWLEDGE_GRAPH_README.md
```

### Core Capabilities Supported
- **Multi-Entity Dot-Map Graph (`node_edge_manager.js`)**: Stores and links 6 node types (`note`, `chat_session`, `pdf_chunk`, `flashcard_deck`, `topic`, `external_resource`) across 4 relationship types (`prerequisite`, `cites`, `derived_from`, `related_topic`) with strict `userId` and `courseTag` isolation.
- **100% Compliant Obsidian JSON Canvas 1.0 Exporter (`json_canvas_exporter.js`)**: Automatically computes non-overlapping 2D coordinates (`x`, `y`, `width`, `height`) and edge anchor sides (`top`, `right`, `bottom`, `left`), exporting both a standard `.canvas` payload (`json_canvas`) and a live `dot_map_canvas` SSE UI widget.
- **Prerequisite DAG & Dynamic Priority Ranker (`roadmap_ranker.js`)**: Uses Kahn's topological sort to compute prerequisite depth, automatically removes accidental cycles, and ranks student study priorities (`priority_rank = 1..N`) using learner mastery scores (`mastery_score`) and exam countdown urgency (`daysUntilExam`).
- **Automatic Note/Chat/PDF Link Discovery (`auto_linker.js`)**: Parses `[[WikiLinks]]`, `#hashtags`, and PDF citations (like `Lecture07.pdf`) from notes and chats to automatically wire graph edges without manual user linking.

## 2. Sub-Module File Map (`./knowledge_graph/`)

| File Path | Sub-Module Role | Key Exports |
| :--- | :--- | :--- |
| `./knowledge_graph/node_edge_manager.js` | Graph Node/Edge Validator & Storage Bridge | `NODE_TYPES`, `EDGE_RELATIONS`, `NODE_TYPE_COLORS`, `createGraphNode`, `createGraphEdge`, `createNodeEdgeManager` |
| `./knowledge_graph/json_canvas_exporter.js` | Obsidian `.canvas` Serializer & 2D Layout Engine | `DEFAULT_NODE_WIDTH`, `DEFAULT_NODE_HEIGHT`, `computeCanvasLayout`, `computeEdgeAnchorSides`, `toJSONCanvasPayload`, `buildDotMapExportResponse` |
| `./knowledge_graph/roadmap_ranker.js` | Topological DAG Builder & Mastery Priority Ranker | `buildPrerequisiteDAG`, `rankRoadmapPriorities`, `buildRankedStudyRoadmap` |
| `./knowledge_graph/auto_linker.js` | `[[WikiLink]]` / `#tag` / PDF Auto-Linker & Engine Factory | `extractReferencesFromText`, `discoverAutoLinksForNode`, `createKnowledgeGraphEngine` |

## 3. Function Reference (Signatures, Parameters & Behavior)

### 3.1 `./knowledge_graph/node_edge_manager.js`
- **`createGraphNode(rawNode, userId, defaultCourseTag = 'GENERAL')`**: Validates and normalizes a node (`id`, `user_id`, `course_tag`, `node_type`, `title`, `content`, `tags`, `mastery_score`, `priority_rank`, `x`, `y`, `width`, `height`, `color`).
- **`createGraphEdge(rawEdge, userId, defaultCourseTag = 'GENERAL')`**: Validates a directed or bidirectional edge (`id`, `fromNode`, `toNode`, `relation`, `label`, `weight`), blocking self-loops (`fromNode === toNode`).
- **`createNodeEdgeManager(storagePort = null)`**: Returns `{ upsertEntities, linkEntities, getSubgraph }`, syncing with `storagePort` while maintaining an in-memory fallback map.

### 3.2 `./knowledge_graph/json_canvas_exporter.js`
- **`computeCanvasLayout(nodes = [])`**: Assigns deterministic 2D grid coordinates (`x`, `y`) sorted by `priority_rank` for any node missing coordinates.
- **`computeEdgeAnchorSides(sourceNode, targetNode)`**: Computes `{ fromSide, toSide }` (`'top' | 'right' | 'bottom' | 'left'`) based on relative `dx`/`dy` vector geometry.
- **`toJSONCanvasPayload(subgraph)`**: Converts internal nodes (`text`, `file`, `link`) and edges into the official JSON Canvas 1.0 format.
- **`buildDotMapExportResponse(subgraph)`**: Returns `{ course_tag, node_count, edge_count, nodes, edges, json_canvas, ui_widget }`.

### 3.3 `./knowledge_graph/roadmap_ranker.js`
- **`buildPrerequisiteDAG(rawNodes = [])`**: Runs Kahn's topological sort, assigns `dag_depth`, and strips any circular prerequisite edges (`cyclesRemoved`).
- **`rankRoadmapPriorities(nodes, { masteryByTopicId = {}, daysUntilExam = 14 })`**: Computes `priority_score`, `priority_rank` (`1..N`), and `status_tag` (`'needs_focus' | 'in_progress' | 'thriving'`).
- **`buildRankedStudyRoadmap({ courseTag, topic, nodes, masteryByTopicId, daysUntilExam })`**: Returns the ranked roadmap plus `ui_widget: { widget_type: 'study_roadmap', ... }`.

### 3.4 `./knowledge_graph/auto_linker.js`
- **`extractReferencesFromText(text)`**: Extracts `{ wikiLinks, tags, pdfCitations }` from Markdown/chat strings.
- **`discoverAutoLinksForNode(sourceNode, existingNodes)`**: Returns candidate `cites` and `related_topic` edges when a note references existing nodes via `[[WikiLinks]]`, `.pdf` filenames, or `#tags`.
- **`createKnowledgeGraphEngine({ storagePort = null })`**: Returns `{ ingestNodeWithAutoLinks, linkEntities, exportDotMap, buildStudyRoadmap, getManager }`.

## 4. Department Plug-In Contracts

| Department / Module | Object Key | Methods Used / Consumed |
| :--- | :--- | :--- |
| **Database Team (PostgreSQL)** | `storagePort` *(optional; runs in-memory if `null`)* | `async upsertGraphNodesAndEdges(userId, nodes, edges)` -> `void`<br>`async getKnowledgeSubgraph(userId, courseTag)` -> `{ nodes, edges }` |
| **Backend Module 5 (`./tool_registry/`)** | `knowledgeGraphEngine` passed into `createToolRegistry()` | Automatically delegates `export_dot_map` -> `knowledgeGraphEngine.exportDotMap()` and `generate_study_roadmap` -> `knowledgeGraphEngine.buildStudyRoadmap()` |
| **Frontend Team (Obsidian Dot Map & Roadmap UI)** | SSE `ui_widget` events (`dot_map_canvas` & `study_roadmap`) | Renders `data.nodes`, `data.edges`, or exports `data.json_canvas` directly as a `.canvas` file |

## 5. Quick-Start Wiring Example (Connecting Module 6 to Module 5)

```javascript
import { createKnowledgeGraphEngine } from './knowledge_graph/auto_linker.js';
import { createToolRegistry } from './tool_registry/core_tool_handlers.js';

const knowledgeGraphEngine = createKnowledgeGraphEngine({
  storagePort: dbTeamPostgresAdapter, // or null for in-memory mode
});

const toolRegistry = createToolRegistry({
  storagePort: dbTeamPostgresAdapter,
  knowledgeGraphEngine, // Plugs Module 6 into `export_dot_map` & `generate_study_roadmap` tools!
});
```
