# Module 4: Agent Orchestrator (`agent_orchestrator`) — Engine Reference & Integration Guide

> **Phần:** Backend · Module 4 · **Người viết:** 1ce · **Code:** [src/module/agent_orchestrator/](../../src/module/agent_orchestrator/) · **Mục đích:** tham chiếu API của engine chat agent. Mục lục: [docs/README.md](../README.md)
>
> Lưu ý (2026-11-13): mẫu xử lý 429 ở mục 5 không chạy được khi truyền `httpResponse`, vì header SSE được gửi trước bước kiểm tra quota. Xem [INTEGRATION.md](../INTEGRATION.md) mục 5, B6.

## 1. Engine Overview & Supported Capabilities

`agent_orchestrator` is the core runtime engine of the AI Study & Focus Assistant backend. It is written in pure **Node.js ES Modules (`.js`)** with **zero hard dependencies** on any specific UI framework, database driver, or AI SDK. Other departments (Frontend, Database, AI, and Tool Registry) link to this module by passing adapter objects that match the documented Port signatures below.

### Core Capabilities Supported
- **Pre-Flight & Mid-Loop Token Quota Gate**: Verifies `token_limit - tokens_used` before the first AI call and before every subsequent tool-calling turn, throwing an HTTP `429 QuotaExceededError` if the user's token quota is exhausted.
- **Sliding-Window Context Hydration**: Loads the most recent `N` chat messages from Redis (`cachePort`) and falls back automatically to PostgreSQL (`storagePort`) on a cache miss, warming the cache afterward.
- **Untrusted RAG Delimiter Guard**: Wraps all PDF/lecture chunks inside `<untrusted_document_content>...</untrusted_document_content>` tags and neutralizes spoofed closing tags inside PDF excerpts to block prompt injection.
- **Real-Time SSE Wire Protocol Streamer**: Formats and streams `status`, `tool_start`, `tool_end`, `ui_widget`, `client_command`, `text_delta`, and `done` events over HTTP (`Content-Type: text/event-stream`).
- **5-Turn Circuit Breaker (`MAX_ITERATIONS = 5`)**: Runs the multi-step agent loop (`Assemble Context -> Stream AI Step -> Execute Tools -> Emit Widgets/Commands -> Feed Tool Output Back`) and gracefully breaks after 5 iterations if the AI keeps requesting tools.
- **Server-Side `userId` Isolation**: Strips any hallucinated or spoofed `user_id` from AI tool arguments and injects the verified `userId` from the authenticated session before calling the Tool Registry.
- **Atomic Post-Flight Token Accounting**: Tallies cumulative `prompt_tokens + completion_tokens` across all turns and calls `storagePort.incrementUserTokens(userId, totalTokens)` in a `finally` block.

## 2. Sub-Module File Map

| File Name | Sub-Module Role | Key Exports |
| :--- | :--- | :--- |
| `context_hydrator.js` | Quota Gate & Sliding-Window History Manager | `QuotaExceededError`, `checkRemainingTokens`, `hydrateSessionContext`, `appendAndCacheMessage`, `DEFAULT_SLIDING_WINDOW_SIZE`, `DEFAULT_CACHE_TTL_SECONDS`, `DEFAULT_MIN_REQUIRED_TOKENS` |
| `rag_delimiter_guard.js` | Prompt-Injection Sanitizer & RAG Wrapper | `sanitizeChunkText`, `wrapSingleChunk`, `wrapUntrustedRagChunks`, `formatSafeToolMessageContent`, `UNTRUSTED_OPEN_TAG`, `UNTRUSTED_CLOSE_TAG` |
| `sse_stream_emitter.js` | Real-Time SSE Packet Serializer & Writer | `SSE_EVENT_TYPES`, `formatSSEPacket`, `createSSEWriter` |
| `agent_runner_loop.js` | 5-Turn Agent State Machine & Turn Coordinator | `MAX_ITERATIONS`, `FALLBACK_CIRCUIT_BREAKER_MESSAGE`, `runAgentChatTurn` |

## 3. Function Reference (Signatures, Parameters & Behavior)

### 3.1 `context_hydrator.js`

#### `new QuotaExceededError(userId, tokenLimit, tokensUsed, requiredTokens = 1)`
Custom Error class thrown when a user has insufficient tokens remaining.
- **Properties attached to error instance**:
  - `statusCode` (`number`): Always `429` (HTTP Too Many Requests).
  - `errorCode` (`string`): `'TOKEN_QUOTA_EXCEEDED'`.
  - `details` (`Object`): `{ user_id, token_limit, tokens_used, remaining_tokens, required_tokens }`.

#### `async checkRemainingTokens(storagePort, userId, minRequiredTokens = 250, uncommittedTurnTokens = 0)`
Checks whether the user has enough remaining tokens to start or continue an AI turn.
- **Parameters**:
  - `storagePort` (`Object`, required): Database team adapter implementing `getUserQuota(userId)`.
  - `userId` (`string`, required): Verified user UUID from JWT middleware.
  - `minRequiredTokens` (`number`, optional, default `250`): Minimum token buffer required to allow the LLM call.
  - `uncommittedTurnTokens` (`number`, optional, default `0`): Tokens already consumed in earlier iterations of the current turn before post-flight commit.
- **Returns**: `Promise<{ userId, tokenLimit, tokensUsed, effectiveTokensUsed, remainingTokens }>`.
- **Throws**: `QuotaExceededError` (`statusCode = 429`) if `effectiveTokensUsed >= tokenLimit` or `remainingTokens < minRequiredTokens`.

#### `async hydrateSessionContext({ cachePort, storagePort, sessionId, userId, courseTag = null, systemPrompt = null, windowSize = 20 })`
Builds the ordered message array (`[systemMessage, ...recentHistory]`) for the AI model.
- **Parameters**:
  - `cachePort` (`Object | null`, optional): Redis adapter implementing `getRecentMessages(sessionId)` and `setRecentMessages(sessionId, messages, ttlSeconds)`. If omitted or down, the function falls back to `storagePort` without throwing.
  - `storagePort` (`Object`, required): Database adapter implementing `getSessionMessages(sessionId, userId, limit)`.
  - `sessionId` (`string`, required): Active chat session UUID.
  - `userId` (`string`, required): Verified user UUID.
  - `courseTag` (`string | null`, optional): Active course tag (e.g. `'CS301'`) injected into the system prompt.
  - `systemPrompt` (`string | null`, optional): Custom system prompt override.
  - `windowSize` (`number`, optional, default `20`): Maximum number of historical messages to load.
- **Returns**: `Promise<{ messages: Array<Object>, cacheHit: boolean }>`.

#### `async appendAndCacheMessage({ storagePort, cachePort = null, sessionId, message, windowSize = 20 })`
Saves a single message (`user`, `assistant`, or `tool`) to PostgreSQL and updates the Redis sliding window.
- **Parameters**:
  - `storagePort` (`Object`, required): Database adapter implementing `appendMessage(messageRecord)`.
  - `cachePort` (`Object | null`, optional): Redis adapter implementing `getRecentMessages` and `setRecentMessages`.
  - `sessionId` (`string`, required): Chat session UUID.
  - `message` (`Object`, required): `{ role, content, tool_calls, tool_call_id, tokens_used, created_at }`.
  - `windowSize` (`number`, optional, default `20`): Sliding window cap for Redis cache.
- **Returns**: `Promise<Object>` (the persisted message record).

### 3.2 `rag_delimiter_guard.js`

#### `sanitizeChunkText(rawText)`
Strips non-printable ASCII control characters and neutralizes any embedded `<untrusted_document_content>` or `</untrusted_document_content>` strings inside raw PDF text.
- **Parameters**:
  - `rawText` (`string`, required): Raw text excerpt from a study PDF chunk.
- **Returns**: `string` (sanitized text with spoofed tags replaced by `[escaped_delimiter_tag]`).

#### `wrapSingleChunk(chunk)`
Wraps one chunk object in `<untrusted_document_content>` tags with source metadata (`[Source: <file> | Page: <page>]`).
- **Parameters**:
  - `chunk` (`Object`, required): `{ file | file_name, page | page_number, excerpt | content_text }`.
- **Returns**: `Object` (shallow copy of `chunk` with `file`, `page`, and delimited `excerpt`).

#### `wrapUntrustedRagChunks(chunksOrPayload)`
Wraps an entire array of chunks or a `{ chunks: [...] }` tool response inside `<untrusted_document_content>` tags.
- **Parameters**:
  - `chunksOrPayload` (`Array<Object> | Object`, required): Raw output from `search_study_materials`.
- **Returns**: `Object` (`{ ...payload, chunks: wrappedChunks, security_delimiter_applied: true }`).

#### `formatSafeToolMessageContent(toolName, toolResult)`
Serializes a tool's output into a JSON string for the `role: 'tool'` LLM message, automatically applying `wrapUntrustedRagChunks` when `toolName === 'search_study_materials'` or `toolResult.chunks` is an array.
- **Parameters**:
  - `toolName` (`string`, required): Name of the executed tool.
  - `toolResult` (`Object`, required): Result object returned by the tool handler.
- **Returns**: `string` (JSON string safe to pass back to the LLM).

### 3.3 `sse_stream_emitter.js`

#### `formatSSEPacket(type, data)`
Serializes an event type and data object into the exact Section 5 wire string: `data: {"type":"...","data":{...}}\n\n`.
- **Parameters**:
  - `type` (`string`, required): Event type (`status`, `tool_start`, `tool_end`, `ui_widget`, `client_command`, `text_delta`, `done`).
  - `data` (`Object`, required): Event payload object.
- **Returns**: `string`.

#### `createSSEWriter(httpResponse = null, onPacketCallback = null)`
Creates an SSE stream controller that writes to a live Node.js/Express `res` stream, an in-memory test collector, or both.
- **Parameters**:
  - `httpResponse` (`http.ServerResponse | null`, optional): Express/Node HTTP `res` object. If provided, automatically sets `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, and `Connection: keep-alive`.
  - `onPacketCallback` (`Function | null`, optional): Listener `(packetObj, rawWireString) => void` invoked on every emitted packet.
- **Returned Writer Methods**:
  - `emitStatus(state, message)`: Emits `{ type: 'status', data: { state, message } }`.
  - `emitToolStart(toolCallId, toolName, args)`: Emits `{ type: 'tool_start', data: { tool_call_id, tool_name, arguments } }`.
  - `emitToolEnd(toolCallId, toolName, status, result, executionTimeMs)`: Emits `{ type: 'tool_end', data: { tool_call_id, tool_name, status, result, execution_time_ms } }`.
  - `emitUIWidget(widgetType, widgetPayload)`: Emits `{ type: 'ui_widget', data: { widget_type, ...widgetPayload } }` (supports `flashcard_deck`, `practice_quiz`, `dot_map_canvas`, `study_roadmap`, `minigame_card`).
  - `emitClientCommand(command, commandPayload)`: Emits `{ type: 'client_command', data: { command, ...commandPayload } }` (supports `start_pomodoro`, `stop_pomodoro`, `refresh_dot_map`).
  - `emitTextDelta(delta)`: Emits `{ type: 'text_delta', data: { delta } }`.
  - `emitDone(finishReason, usage, quotaSnapshot)`: Emits `{ type: 'done', data: { finish_reason, usage, quota } }` and closes the HTTP stream.
  - `close()`: Ends the HTTP response stream if open.
  - `getEmittedPackets()`: Returns `Array<{ type, data }>` of all packets emitted during the turn.
  - `isClosed()`: Returns `boolean`.

### 3.4 `agent_runner_loop.js`

#### `async runAgentChatTurn({ sessionId, userId, userMessage, courseTag = null, ports, toolRegistry, httpResponse = null, onSSEPacket = null, minRequiredTokens = 250 })`
Executes a complete user chat turn from pre-flight quota check through up to 5 AI/tool iterations and post-flight token accounting.
- **Parameters**:
  - `sessionId` (`string`, required): Active chat session UUID.
  - `userId` (`string`, required): Verified user UUID from JWT middleware.
  - `userMessage` (`string`, required): Sanitized user prompt text.
  - `courseTag` (`string | null`, optional): Active course tag (e.g. `'CS301'`).
  - `ports` (`Object`, required): `{ storage, cache, aiClient }` adapters provided by the Database and AI departments.
  - `toolRegistry` (`Object`, required): Module 5 Tool Registry implementing `getPublicToolSchemas()` and `executeToolSafely(toolName, args, context)`.
  - `httpResponse` (`http.ServerResponse | null`, optional): Express/Node `res` object for live SSE streaming.
  - `onSSEPacket` (`Function | null`, optional): Callback `(packetObj, rawWireString) => void` for logging or testing.
  - `minRequiredTokens` (`number`, optional, default `250`): Pre-flight token buffer required to start the turn.
- **Returns**: `Promise<{ finishReason, iterations, usage, quota, packets }>`.

## 4. Department Plug-In Contracts (How Other Teams Link to Module 4)

Other departments do **not** need to edit any file inside `agent_orchestrator`. They simply pass an object matching their department's contract into `runAgentChatTurn`:

| Department | Object Key Passed to `runAgentChatTurn` | Required Methods on That Object |
| :--- | :--- | :--- |
| **Database Team (PostgreSQL)** | `ports.storage` | `async getUserQuota(userId)` -> `{ token_limit, tokens_used }`<br>`async incrementUserTokens(userId, deltaTokens)` -> `{ token_limit, tokens_used }`<br>`async getSessionMessages(sessionId, userId, limit)` -> `Array<MessageRecord>`<br>`async appendMessage(messageRecord)` -> `MessageRecord` |
| **Database / Infra Team (Redis)** | `ports.cache` *(optional; pass `null` if Redis is not ready)* | `async getRecentMessages(sessionId)` -> `Array<MessageRecord> \| null`<br>`async setRecentMessages(sessionId, messages, ttlSeconds)` -> `void` |
| **AI Team (LLM Provider)** | `ports.aiClient` | `async *streamChatStep({ messages, tools, remainingTokens })` -> yields `{ type: 'text_delta', delta }` or `{ type: 'tool_call', tool_call: { id, name, arguments } }` or `{ type: 'usage', usage: { prompt_tokens, completion_tokens, total_tokens } }` |
| **Backend Module 5 (Tool Registry)** | `toolRegistry` | `getPublicToolSchemas()` -> `Array<ToolSchema>`<br>`async executeToolSafely(toolName, sanitizedArgs, { userId, sessionId, courseTag, toolCallId })` -> `{ status: 'success' \| 'error', result: Object }` |
| **Frontend Team (Express Route / SSE)** | `httpResponse` | Pass Express `res` from `POST /api/v1/sessions/:id/chat`; Frontend reads `data: <JSON>\n\n` events via `fetch()` + `ReadableStream`. |

## 5. Quick-Start Wiring Example (Express Route)

```javascript
import { runAgentChatTurn } from './agent_runner_loop.js';
import { QuotaExceededError } from './context_hydrator.js';

// POST /api/v1/sessions/:id/chat
app.post('/api/v1/sessions/:id/chat', jwtAuthMiddleware, async (req, res) => {
  try {
    await runAgentChatTurn({
      sessionId: req.params.id,
      userId: req.user.id, // Injected from verified JWT
      userMessage: req.body.message,
      courseTag: req.body.course_tag || null,
      ports: {
        storage: dbTeamPostgresAdapter,
        cache: dbTeamRedisAdapter,
        aiClient: aiTeamStreamingAdapter,
      },
      toolRegistry: module5ToolRegistry,
      httpResponse: res,
    });
  } catch (err) {
    if (err instanceof QuotaExceededError && !res.headersSent) {
      return res.status(429).json({
        error_code: err.errorCode,
        message: err.message,
        details: err.details,
      });
    }
    if (!res.headersSent) {
      return res.status(500).json({ error_code: 'INTERNAL_ERROR', message: err.message });
    }
  }
});
```
