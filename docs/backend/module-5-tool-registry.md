# Module 5: Isolated Tool Registry (`tool_registry`) — Engine Reference & Integration Guide

> **Phần:** Backend · Module 5 · **Người viết:** 1ce · **Code:** [src/module/tool_registry/](../../src/module/tool_registry/) · **Mục đích:** tham chiếu API của 7 tool AI và sandbox chạy tool. Mục lục: [docs/README.md](../README.md)

## 1. Engine Overview & Supported Capabilities

`tool_registry` is the isolated execution sandbox and tool catalog for the AI Study & Focus Assistant backend. Built in pure **Node.js ES Modules (`.js`)**, it bridges **Module 4 (`agent_orchestrator`)**, the **Database Team**, the **AI Team**, and your domain engines (**Modules 6 & 7**) without coupling to any specific database driver or LLM SDK.

### Core Capabilities Supported
- **Credential & User Isolation (Mandatory Rule #1)**: Automatically strips `user_id` and `userId` from both public AI tool schemas and runtime LLM arguments. Injects a frozen, server-verified `InternalToolContext` (`{ userId, sessionId, courseTag, toolCallId, timeoutMs }`) into every handler.
- **5-Second Timeout Sandbox & Graceful Fallback (Mandatory Rule #5)**: Wraps every tool execution inside `Promise.race` with a hardcoded `5000ms` default cutoff (`clearTimeout` safe). If a database query hangs or throws, it returns `{ status: 'error', result: { status: 'error', message: 'Timeout' } }` so the AI can apologize gracefully instead of crashing the server with HTTP 500.
- **Automated Audit Telemetry (`tool_executions` Table)**: Measures execution latency (`latency_ms`), redacts sensitive fields, and logs every call (`session_id`, `tool_name`, `input_params`, `output_payload`, `status`) via `storagePort.logToolExecution()`, backed by an in-memory ring buffer if the DB is temporarily unreachable.
- **7 Built-In Study & Brainstorm Tools + Plug-and-Play Registration**: Ships with the 4 blueprint tools (`search_study_materials`, `create_flashcards`, `generate_practice_quiz`, `manage_focus_session`) plus 3 brainstorm tools (`export_dot_map`, `generate_study_roadmap`, `start_study_minigame`), and allows any teammate to add new tools via `registerTool(schema, handler)`.

## 2. Sub-Module File Map

| File Name | Sub-Module Role | Key Exports |
| :--- | :--- | :--- |
| `schema_catalog.js` | Public LLM JSON Schemas & Argument Validator | `CORE_TOOL_NAMES`, `DEFAULT_PUBLIC_TOOL_SCHEMAS`, `sanitizePublicToolSchema`, `validateAndSanitizeToolArgs` |
| `sandbox_executor.js` | 5-Second Timeout Runner & `userId` Context Injector | `DEFAULT_TOOL_TIMEOUT_MS`, `ToolTimeoutError`, `buildInternalToolContext`, `runWithTimeout`, `executeInSandbox` |
| `tool_audit_logger.js` | `tool_executions` Telemetry Logger & Redactor | `MAX_FALLBACK_AUDIT_BUFFER`, `redactAuditPayload`, `createToolAuditLogger` |
| `core_tool_handlers.js` | Core Tool Implementations & Registry Factory | `createCoreToolHandlers`, `createToolRegistry` |

## 3. Function Reference (Signatures, Parameters & Behavior)

### 3.1 `schema_catalog.js`

#### `sanitizePublicToolSchema(schemaDef)`
Strips `user_id` and `userId` from any tool schema's `properties` and `required` arrays before exposing it to the AI department.
- **Parameters**:
  - `schemaDef` (`Object`, required): `{ name, description, parameters: { type: 'object', properties, required } }`.
- **Returns**: `Object` (sanitized JSON Schema safe for LLM tool-calling).

#### `validateAndSanitizeToolArgs(schemaDef, rawArgs = {})`
Deletes any spoofed `user_id`/`userId` keys from `rawArgs`, fills schema default values (such as `top_k = 4` or `duration_mins = 25`), and validates required parameters and enum values.
- **Parameters**:
  - `schemaDef` (`Object`, required): Tool schema object.
  - `rawArgs` (`Object`, optional): Raw arguments parsed from the AI model's `tool_call`.
- **Returns**: `{ valid: boolean, sanitizedArgs: Object, errors: Array<string> }`.

### 3.2 `sandbox_executor.js`

#### `buildInternalToolContext(rawContext = {})`
Builds a frozen (`Object.freeze`) server-side execution context containing the verified `userId`.
- **Parameters**:
  - `rawContext` (`Object`, required): `{ userId, sessionId, courseTag, toolCallId, timeoutMs }`.
- **Returns**: `Readonly<{ userId, sessionId, courseTag, toolCallId, timeoutMs }>`.
- **Throws**: `Error` if `userId` is missing.

#### `async runWithTimeout(asyncFn, timeoutMs = 5000, toolName = 'unknown_tool')`
Executes `asyncFn()` against a strict timer and clears the timer in `finally`.
- **Parameters**:
  - `asyncFn` (`Function`, required): Zero-argument async function `() => Promise<any>`.
  - `timeoutMs` (`number`, optional, default `5000`): Maximum execution window in milliseconds.
  - `toolName` (`string`, optional): Tool name attached to `ToolTimeoutError`.
- **Returns**: `Promise<any>`.
- **Throws**: `ToolTimeoutError` (`message === 'Timeout'`) if `asyncFn` does not resolve within `timeoutMs`.

#### `async executeInSandbox({ toolName, handlerFn, sanitizedArgs = {}, context = {}, timeoutMs = 5000 })`
Executes a tool handler inside a `try/catch` and 5-second timeout boundary, returning a structured status envelope instead of throwing.
- **Parameters**:
  - `toolName` (`string`, required): Name of the tool being executed.
  - `handlerFn` (`Function`, required): `async (cleanArgs, internalContext) => Object`.
  - `sanitizedArgs` (`Object`, required): Validated tool arguments.
  - `context` (`Object`, required): `{ userId, sessionId, courseTag, toolCallId }`.
  - `timeoutMs` (`number`, optional, default `5000`): Timeout cutoff in ms.
- **Returns**: `Promise<{ status: 'success' | 'error', result: Object, latencyMs: number }>`.

### 3.3 `tool_audit_logger.js`

#### `redactAuditPayload(payload)`
Recursively replaces sensitive keys (`password`, `secret`, `access_token`, `api_key`, `authorization`) with `'[REDACTED]'`.
- **Parameters**:
  - `payload` (`Object | Array`, required): Input or output payload object.
- **Returns**: Deep-copied redacted payload.

#### `createToolAuditLogger(storagePort = null)`
Creates an audit logger that writes to `storagePort.logToolExecution(record)` and retains the last 200 records in memory.
- **Parameters**:
  - `storagePort` (`Object | null`, optional): Database adapter implementing `logToolExecution(auditRecord)`.
- **Returned Logger Methods**:
  - `async recordExecution({ sessionId, toolName, inputParams, outputPayload, status, latencyMs })` -> `Promise<AuditRecord>`.
  - `getRecentAuditLogs()` -> `Array<AuditRecord>`.
  - `clearBuffer()` -> `void`.

### 3.4 `core_tool_handlers.js`

#### `createCoreToolHandlers({ storagePort, aiClientPort = null, knowledgeGraphEngine = null, studyGamificationEngine = null })`
Creates the map of default tool handler functions for all 7 tools (`search_study_materials`, `create_flashcards`, `generate_practice_quiz`, `manage_focus_session`, `export_dot_map`, `generate_study_roadmap`, `start_study_minigame`).

#### `createToolRegistry({ storagePort, aiClientPort = null, knowledgeGraphEngine = null, studyGamificationEngine = null, timeoutMs = 5000 })`
Creates the main `toolRegistry` engine instance that plugs directly into Module 4's `runAgentChatTurn()`.
- **Returned Registry Methods**:
  - `getPublicToolSchemas()` -> `Array<ToolSchema>` (sent to the AI Team).
  - `registerTool(schemaDef, handlerFn)` -> `void` (registers custom tools from any module).
  - `async executeToolSafely(toolName, rawArgs, context)` -> `Promise<{ status: 'success' | 'error', result: Object, latencyMs: number }>`.
  - `getAuditLogs()` -> `Array<AuditRecord>`.

## 4. Department Plug-In Contracts (How Other Teams Link to Module 5)

| Department / Module | Object Passed to `createToolRegistry` | Methods Called by Module 5 |
| :--- | :--- | :--- |
| **Database Team (PostgreSQL + pgvector)** | `storagePort` | `async searchDocumentChunks({ userId, courseTag, queryText, queryEmbedding, topK })` -> `Array<{ file, page, excerpt }>`<br>`async saveFlashcards({ userId, courseTag, topic, cards })` -> `Array<FlashcardRecord>`<br>`async saveQuiz({ userId, sessionId, quiz })` -> `QuizPayload`<br>`async upsertFocusSession(sessionRecord)` -> `FocusSessionRecord`<br>`async getKnowledgeSubgraph(userId, courseTag)` -> `{ nodes, edges }`<br>`async logToolExecution(auditRecord)` -> `void` |
| **AI Team (Embeddings)** | `aiClientPort` *(optional)* | `async generateEmbeddings(textsArray)` -> `Array<Array<number>>` (used by `search_study_materials` before vector search) |
| **Backend Module 6 (`knowledge_graph`)** | `knowledgeGraphEngine` *(optional; falls back to built-in handler if omitted)* | `async exportDotMap({ userId, courseTag, includeExternalResources })`<br>`async buildStudyRoadmap({ userId, courseTag, topic, nodes })` |
| **Backend Module 7 (`study_and_gamification`)** | `studyGamificationEngine` *(optional; falls back to built-in handler if omitted)* | `async prepareFlashcardDeck({ userId, courseTag, topic, cards })`<br>`async manageFocusSession({ userId, action, durationMinutes, taskLabel })`<br>`async startStudyMinigame({ userId, courseTag, topic, gameType })` |

## 5. Quick-Start Wiring Example (Connecting Module 5 to Module 4)

```javascript
import { createToolRegistry } from './core_tool_handlers.js';
import { runAgentChatTurn } from './agent_runner_loop.js';

// 1. Initialize Module 5 Tool Registry once with department adapters
const toolRegistry = createToolRegistry({
  storagePort: dbTeamPostgresAdapter,
  aiClientPort: aiTeamEmbeddingAdapter,
  knowledgeGraphEngine: module6KnowledgeGraph,
  studyGamificationEngine: module7StudyEngine,
  timeoutMs: 5000,
});

// 2. Pass toolRegistry directly into Module 4's runAgentChatTurn
const turnOutcome = await runAgentChatTurn({
  sessionId: 'sess_101',
  userId: req.user.id,
  userMessage: 'Quiz me on OS deadlocks and start a 25-minute Pomodoro timer',
  courseTag: 'CS301',
  ports: {
    storage: dbTeamPostgresAdapter,
    cache: dbTeamRedisAdapter,
    aiClient: aiTeamStreamingAdapter,
  },
  toolRegistry,
  httpResponse: res,
});
```
