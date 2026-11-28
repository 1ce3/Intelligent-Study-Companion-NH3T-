/**
 * Module 4.4: Agent Runtime Loop & Orchestrator
 * Path: src/modules/agent_orchestrator/agent_runner_loop.js
 *
 * Implements Track 3 & Section 7 of the Master System Blueprint:
 * 1. Pre-flight & mid-loop Remaining Token Quota Gate (`checkRemainingTokens` -> HTTP 429 if exceeded).
 * 2. Sliding-window context hydration via `hydrateSessionContext`.
 * 3. Hardcoded `MAX_ITERATIONS = 5` circuit breaker for tool-calling turns.
 * 4. Server-side `userId` injection into tool execution (never trusting LLM tool arguments for `user_id`).
 * 5. Automatic `<untrusted_document_content>` wrapping for RAG chunks via `formatSafeToolMessageContent`.
 * 6. Real-time SSE emission for `status`, `tool_start`, `tool_end`, `ui_widget`, `client_command`, `text_delta`, and `done`.
 * 7. Atomic post-flight token increment via `storagePort.incrementUserTokens(userId, totalTokens)`.
 */

import {
  checkRemainingTokens,
  hydrateSessionContext,
  appendAndCacheMessage,
  QuotaExceededError,
} from './context_hydrator.js';
import {
  wrapUntrustedRagChunks,
  formatSafeToolMessageContent,
} from './rag_delimiter_guard.js';
import { createSSEWriter } from './sse_stream_emitter.js';
import { verifyAssistantReply } from '../security/hallucination_checker.js';

export const MAX_ITERATIONS = 5;
export const FALLBACK_CIRCUIT_BREAKER_MESSAGE =
  "I've gathered several study resources and updates for you, but reached the maximum number of tool steps for a single turn. Let me know which part you'd like to dive into next!";

/**
 * Inspects a tool execution output and emits corresponding SSE `ui_widget` or `client_command` events.
 * Supports both the 4 core blueprint tools and the extended brainstorm tools (Obsidian dot-map, roadmap, minigames).
 *
 * @param {string} toolName
 * @param {Object} toolOutput
 * @param {Object} sseWriter
 */
function dispatchFrontendSideEffects(toolName, toolOutput, sseWriter) {
  if (!toolOutput || typeof toolOutput !== 'object') {
    return;
  }

  // 1. Explicit widget payload(s) returned by tool handler
  if (toolOutput.ui_widget && typeof toolOutput.ui_widget === 'object') {
    const { widget_type, ...restWidget } = toolOutput.ui_widget;
    if (widget_type) {
      sseWriter.emitUIWidget(widget_type, restWidget);
    }
  } else if (toolName === 'create_flashcards' && Array.isArray(toolOutput.cards)) {
    sseWriter.emitUIWidget('flashcard_deck', {
      topic: toolOutput.topic || 'Study Flashcards',
      course_tag: toolOutput.course_tag || null,
      cards: toolOutput.cards,
    });
  } else if (toolName === 'generate_practice_quiz' && Array.isArray(toolOutput.questions)) {
    sseWriter.emitUIWidget('practice_quiz', {
      quiz_id: toolOutput.quiz_id || null,
      topic: toolOutput.topic || 'Practice Quiz',
      questions: toolOutput.questions,
    });
  } else if (toolName === 'export_dot_map' || toolOutput.widget_type === 'dot_map_canvas') {
    sseWriter.emitUIWidget('dot_map_canvas', {
      course_tag: toolOutput.course_tag || null,
      nodes: toolOutput.nodes || [],
      edges: toolOutput.edges || [],
    });
  } else if (toolName === 'generate_study_roadmap' || toolOutput.widget_type === 'study_roadmap') {
    sseWriter.emitUIWidget('study_roadmap', {
      topic: toolOutput.topic || 'Study Roadmap',
      nodes: toolOutput.nodes || [],
      edges: toolOutput.edges || [],
    });
  } else if (toolName === 'start_study_minigame' || toolOutput.widget_type === 'minigame_card') {
    sseWriter.emitUIWidget('minigame_card', {
      game_type: toolOutput.game_type || 'speed_match',
      state: toolOutput.state || {},
    });
  }

  // 1b. Optional secondary widgets (e.g. `session_goal_reached` confirmation banner after final checklist step)
  if (Array.isArray(toolOutput.extra_ui_widgets)) {
    for (const w of toolOutput.extra_ui_widgets) {
      if (w && typeof w === 'object' && w.widget_type) {
        const { widget_type, ...rest } = w;
        sseWriter.emitUIWidget(widget_type, rest);
      }
    }
  }

  // 2. Explicit client command (e.g. Pomodoro timer control or dot-map refresh)
  if (toolOutput.client_command && typeof toolOutput.client_command === 'object') {
    const { command, ...restCommand } = toolOutput.client_command;
    if (command) {
      sseWriter.emitClientCommand(command, restCommand);
    }
  } else if (toolName === 'manage_focus_session') {
    const action = toolOutput.action || 'start';
    const commandName = action === 'stop' ? 'stop_pomodoro' : 'start_pomodoro';
    sseWriter.emitClientCommand(commandName, {
      session_timer_id: toolOutput.session_timer_id || toolOutput.id || 'timer_01',
      duration_minutes: Number(toolOutput.duration_minutes ?? toolOutput.planned_minutes ?? 25),
      task_label: toolOutput.task_label || 'Focus Study Session',
    });
  }
}

/**
 * Executes a single user chat turn through the 5-iteration Agent Runtime Loop.
 *
 * @param {Object} params
 * @param {string} params.sessionId - Active chat session UUID
 * @param {string} params.userId - Verified user UUID from JWT (never from LLM!)
 * @param {string} params.userMessage - Sanitized user prompt text
 * @param {string} [params.courseTag=null] - Optional course identifier (e.g. "CS301")
 * @param {Object} params.ports - { storage, cache, aiClient } department adapters
 * @param {Object} params.toolRegistry - Module 5 Tool Registry (`getPublicToolSchemas()`, `executeToolSafely()`)
 * @param {Object} [params.httpResponse=null] - Optional Express/Node HTTP response for SSE streaming
 * @param {Function} [params.onSSEPacket=null] - Optional callback for inspecting SSE packets in tests
 * @param {number} [params.minRequiredTokens=250] - Minimum remaining token buffer required to start a turn
 * @returns {Promise<{ finishReason: string, iterations: number, usage: Object, quota: Object, packets: Array<Object> }>}
 */
export async function runAgentChatTurn({
  sessionId,
  userId,
  userMessage,
  courseTag = null,
  mode = 'answer',
  sourceIds = [],
  model = null,
  roadmapContext = null,
  sessionChecklistContext = null,
  resourceNames = [],
  customInstructions = null,
  conceptHighlighter = null,
  ports,
  toolRegistry,
  httpResponse = null,
  onSSEPacket = null,
  minRequiredTokens = 250,
}) {
  if (!ports || !ports.storage || !ports.aiClient) {
    throw new Error('runAgentChatTurn requires ports.storage and ports.aiClient adapters.');
  }

  const cumulativeUsage = {
    prompt_tokens: 0,
    completion_tokens: 0,
    total_tokens: 0,
  };

  // 1. Pre-flight Remaining Token Check (throws HTTP 429 QuotaExceededError before touching AI or streaming)
  const initialQuota = await checkRemainingTokens(ports.storage, userId, minRequiredTokens, 0);

  // Created only after the quota gate: createSSEWriter flushes `200 text/event-stream` headers,
  // which would make the caller's HTTP 429 response impossible.
  const sseWriter = createSSEWriter(httpResponse, onSSEPacket);

  // 2. Emit initial status event
  sseWriter.emitStatus('thinking', 'Analyzing query...');

  // 3. Hydrate sliding-window context and persist the incoming user message
  const { messages } = await hydrateSessionContext({
    cachePort: ports.cache,
    storagePort: ports.storage,
    sessionId,
    userId,
    courseTag,
    mode,
    roadmapContext,
    sessionChecklistContext,
    resourceNames,
    customInstructions,
  });

  const userMsgRecord = await appendAndCacheMessage({
    storagePort: ports.storage,
    cachePort: ports.cache,
    sessionId,
    userId,
    message: {
      role: 'user',
      content: userMessage,
      tokens_used: 0,
    },
  });
  messages.push(userMsgRecord);

  const publicTools =
    toolRegistry && typeof toolRegistry.getPublicToolSchemas === 'function'
      ? toolRegistry.getPublicToolSchemas()
      : [];

  let iterations = 0;
  let finishReason = 'stop';
  let finalAnswerProduced = false;
  let ragCalled = false;
  const retrievedChunks = [];
  let hallucinationReport = null;

  try {
    // 4. Agent Runtime Loop (Hardcoded Circuit Breaker: MAX_ITERATIONS = 5)
    while (iterations < MAX_ITERATIONS) {
      iterations += 1;

      // Mid-loop Remaining Token Check (ensures multi-step tool loops cannot overrun user's token_limit)
      if (iterations > 1) {
        await checkRemainingTokens(
          ports.storage,
          userId,
          Math.min(minRequiredTokens, 100),
          cumulativeUsage.total_tokens
        );
      }

      let assistantTextBuffer = '';
      const requestedToolCalls = [];
      let stepUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

      // Stream step from AI Department Port
      const streamIterator = ports.aiClient.streamChatStep({
        messages,
        tools: publicTools,
        model: model && model !== 'auto' ? model : undefined,
        remainingTokens: Math.max(1, initialQuota.remainingTokens - cumulativeUsage.total_tokens),
      });

      for await (const chunk of streamIterator) {
        if (!chunk || typeof chunk !== 'object') continue;

        if (chunk.type === 'text_delta' && typeof chunk.delta === 'string') {
          assistantTextBuffer += chunk.delta;
          sseWriter.emitTextDelta(chunk.delta);
        } else if (chunk.type === 'tool_call' && chunk.tool_call) {
          requestedToolCalls.push(chunk.tool_call);
        } else if (chunk.type === 'usage' && chunk.usage) {
          stepUsage = {
            prompt_tokens: Number(chunk.usage.prompt_tokens ?? 0),
            completion_tokens: Number(chunk.usage.completion_tokens ?? 0),
            total_tokens: Number(
              chunk.usage.total_tokens ??
                Number(chunk.usage.prompt_tokens ?? 0) + Number(chunk.usage.completion_tokens ?? 0)
            ),
          };
        }
      }

      // Accumulate token usage from this step
      cumulativeUsage.prompt_tokens += stepUsage.prompt_tokens;
      cumulativeUsage.completion_tokens += stepUsage.completion_tokens;
      cumulativeUsage.total_tokens += stepUsage.total_tokens;

      // Case A: LLM did not request any tool calls -> Final answer reached!
      if (requestedToolCalls.length === 0) {
        await appendAndCacheMessage({
          storagePort: ports.storage,
          cachePort: ports.cache,
          sessionId,
          userId,
          message: {
            role: 'assistant',
            content: assistantTextBuffer,
            tool_calls: null,
            tokens_used: stepUsage.total_tokens,
          },
        });
        finalAnswerProduced = true;
        finishReason = 'stop';

        // Layers 2–4 Deterministic Hallucination Check (citations, RAG grounding, inline arithmetic, URL whitelist)
        if (assistantTextBuffer.trim()) {
          try {
            hallucinationReport = verifyAssistantReply({
              text: assistantTextBuffer,
              retrievedChunks,
              ragCalled,
              resourceNames,
            });
            if (hallucinationReport?.should_emit) {
              sseWriter.emitUIWidget('hallucination_check', {
                course_tag: courseTag || 'GENERAL',
                status: hallucinationReport.status,
                rag_used: hallucinationReport.rag_used,
                grounding_score: hallucinationReport.grounding_score,
                flags: hallucinationReport.flags,
                summary: hallucinationReport.summary,
              });
            }
          } catch {
            // Verification errors must never fail the chat stream
          }
        }

        // TF-IDF + Trie Concept Highlighter & Coursera-style In-Lesson Quick Check
        if (
          conceptHighlighter &&
          typeof conceptHighlighter.analyzeReply === 'function' &&
          assistantTextBuffer.trim()
        ) {
          try {
            const analysis = await conceptHighlighter.analyzeReply({
              userId,
              sessionId,
              courseTag: courseTag || 'GENERAL',
              mode,
              text: assistantTextBuffer,
            });
            if (analysis?.concept_highlights?.length) {
              sseWriter.emitUIWidget('concept_highlights', {
                course_tag: courseTag || 'GENERAL',
                concepts: analysis.concept_highlights,
                known_matches: analysis.known_matches || [],
              });
            }
            if (analysis?.in_lesson_quick_check) {
              sseWriter.emitUIWidget('in_lesson_quick_check', {
                course_tag: courseTag || 'GENERAL',
                ...analysis.in_lesson_quick_check,
              });
            }
          } catch {
            // Highlighter errors must never fail the chat stream
          }
        }
        break;
      }

      // Case B: LLM requested one or more tool calls
      await appendAndCacheMessage({
        storagePort: ports.storage,
        cachePort: ports.cache,
        sessionId,
        userId,
        message: {
          role: 'assistant',
          content: assistantTextBuffer || null,
          tool_calls: requestedToolCalls,
          tokens_used: stepUsage.total_tokens,
        },
      });
      messages.push({
        role: 'assistant',
        content: assistantTextBuffer || null,
        tool_calls: requestedToolCalls,
      });

      for (const toolCall of requestedToolCalls) {
        const toolCallId = toolCall.id || `call_${iterations}_${Date.now()}`;
        const toolName = toolCall.name || toolCall.function?.name;
        const rawArgs =
          typeof toolCall.arguments === 'string'
            ? JSON.parse(toolCall.arguments || '{}')
            : toolCall.arguments || toolCall.function?.arguments || {};

        // Strip any hallucinated user_id from LLM arguments (Mandatory Rule #1)
        const sanitizedArgs = { ...rawArgs };
        delete sanitizedArgs.user_id;
        delete sanitizedArgs.userId;

        sseWriter.emitToolStart(toolCallId, toolName, sanitizedArgs);

        const startTimeMs = Date.now();
        let toolStatus = 'success';
        let toolResultPayload = {};

        try {
          if (!toolRegistry || typeof toolRegistry.executeToolSafely !== 'function') {
            throw new Error(`Tool registry unavailable for tool: ${toolName}`);
          }

          // Execute via Module 5 Sandbox (which injects verified userId and enforces 5s timeout)
          const execResponse = await toolRegistry.executeToolSafely(toolName, sanitizedArgs, {
            userId,
            sessionId,
            courseTag,
            sourceIds: Array.isArray(sourceIds) && sourceIds.length ? sourceIds : null,
            toolCallId,
          });

          if (execResponse && execResponse.status === 'error') {
            toolStatus = 'failed';
          }
          toolResultPayload = execResponse?.result ?? execResponse ?? { status: 'ok' };
        } catch (toolErr) {
          toolStatus = 'failed';
          toolResultPayload = {
            status: 'error',
            message: toolErr?.message || 'Tool execution failed',
          };
        }

        const executionTimeMs = Date.now() - startTimeMs;

        // Track retrieved RAG chunks for Layers 2 & 3 Hallucination Check
        if (toolName === 'search_study_materials' && toolStatus === 'success') {
          ragCalled = true;
          if (Array.isArray(toolResultPayload?.chunks)) {
            retrievedChunks.push(...toolResultPayload.chunks);
          }
        }

        // If tool is search_study_materials, wrap chunks in <untrusted_document_content> before feeding to LLM
        const llmSafeResult =
          toolName === 'search_study_materials'
            ? wrapUntrustedRagChunks(toolResultPayload)
            : toolResultPayload;

        // Emit tool_end SSE packet
        sseWriter.emitToolEnd(toolCallId, toolName, toolStatus, toolResultPayload, executionTimeMs);

        // Emit UI widgets or Pomodoro client commands if the tool succeeded
        if (toolStatus === 'success') {
          dispatchFrontendSideEffects(toolName, toolResultPayload, sseWriter);
        }

        // Persist and append `role: 'tool'` message for the next iteration
        const serializedToolContent = formatSafeToolMessageContent(toolName, llmSafeResult);
        const toolMsgRecord = await appendAndCacheMessage({
          storagePort: ports.storage,
          cachePort: ports.cache,
          sessionId,
          userId,
          message: {
            role: 'tool',
            content: serializedToolContent,
            tool_call_id: toolCallId,
            tokens_used: 0,
          },
        });
        messages.push(toolMsgRecord);
      }

      // Check circuit breaker if we just hit iteration 5 and still haven't produced a final answer
      if (iterations >= MAX_ITERATIONS && !finalAnswerProduced) {
        finishReason = 'max_iterations_exceeded';
        sseWriter.emitTextDelta(FALLBACK_CIRCUIT_BREAKER_MESSAGE);
        await appendAndCacheMessage({
          storagePort: ports.storage,
          cachePort: ports.cache,
          sessionId,
          userId,
          message: {
            role: 'assistant',
            content: FALLBACK_CIRCUIT_BREAKER_MESSAGE,
            tokens_used: 0,
          },
        });
        break;
      }
    }
  } catch (err) {
    if (err instanceof QuotaExceededError) {
      finishReason = 'quota_exceeded';
      sseWriter.emitStatus('error', err.message);
    } else {
      finishReason = 'error';
      sseWriter.emitStatus('error', err?.message || 'Unexpected orchestrator error');
    }
    throw err;
  } finally {
    // 5. Post-Flight Atomic Token Quota Update (Mandatory Rule #3)
    let updatedQuotaSnapshot = {
      token_limit: initialQuota.tokenLimit,
      tokens_used: initialQuota.tokensUsed + cumulativeUsage.total_tokens,
      remaining_tokens: Math.max(
        0,
        initialQuota.tokenLimit - (initialQuota.tokensUsed + cumulativeUsage.total_tokens)
      ),
    };

    if (
      cumulativeUsage.total_tokens > 0 &&
      ports.storage &&
      typeof ports.storage.incrementUserTokens === 'function'
    ) {
      try {
        const updatedProfile = await ports.storage.incrementUserTokens(
          userId,
          cumulativeUsage.total_tokens
        );
        if (updatedProfile) {
          const limit = Number(updatedProfile.token_limit ?? initialQuota.tokenLimit);
          const used = Number(updatedProfile.tokens_used ?? updatedQuotaSnapshot.tokens_used);
          updatedQuotaSnapshot = {
            token_limit: limit,
            tokens_used: used,
            remaining_tokens: Math.max(0, limit - used),
          };
        }
      } catch {
        // Keep calculated snapshot if post-flight DB update fails
      }
    }

    if (!sseWriter.isClosed()) {
      sseWriter.emitDone(finishReason, cumulativeUsage, updatedQuotaSnapshot, hallucinationReport);
    }
  }

  const finalTokensUsed = initialQuota.tokensUsed + cumulativeUsage.total_tokens;
  return {
    finishReason,
    iterations,
    usage: cumulativeUsage,
    quota: {
      token_limit: initialQuota.tokenLimit,
      tokens_used: finalTokensUsed,
      remaining_tokens: Math.max(0, initialQuota.tokenLimit - finalTokensUsed),
    },
    packets: sseWriter.getEmittedPackets(),
  };
}