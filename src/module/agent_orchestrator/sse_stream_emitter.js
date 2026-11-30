/**
 * Module 4.3: Server-Sent Events (SSE) Stream Emitter
 * Path: src/modules/agent_orchestrator/sse_stream_emitter.js
 *
 * Implements Section 5 of the Master System Blueprint:
 * Formats and streams real-time JSON packets over HTTP `Content-Type: text/event-stream`
 * using the wire format: `data: <JSON_STRING>\n\n`.
 *
 * Supported Event Types:
 * - A. `status`         : { state, message }
 * - B. `tool_start`     : { tool_call_id, tool_name, arguments }
 * - B. `tool_end`       : { tool_call_id, tool_name, status, result, execution_time_ms }
 * - C. `ui_widget`      : { widget_type, ...payload } (flashcard_deck, practice_quiz, dot_map_canvas, study_roadmap, minigame_card)
 * - D. `client_command` : { command, ...payload } (start_pomodoro, stop_pomodoro, refresh_dot_map)
 * - E. `text_delta`     : { delta }
 * - F. `done`           : { finish_reason, usage, quota }
 */

export const SSE_EVENT_TYPES = Object.freeze({
  STATUS: 'status',
  TOOL_START: 'tool_start',
  TOOL_END: 'tool_end',
  UI_WIDGET: 'ui_widget',
  CLIENT_COMMAND: 'client_command',
  TEXT_DELTA: 'text_delta',
  DONE: 'done',
});

/**
 * Formats a single SSE packet string according to the Section 5 wire protocol:
 * `data: <JSON_STRING>\n\n`
 *
 * @param {string} type - One of SSE_EVENT_TYPES
 * @param {Object} data - Event payload object
 * @returns {string}
 */
export function formatSSEPacket(type, data) {
  const payload = {
    type,
    data: data ?? {},
  };
  return `data: ${JSON.stringify(payload)}\n\n`;
}

/**
 * Creates a decoupled SSE stream writer that can wrap an Express/Node HTTP `res` object
 * OR an in-memory callback/collector (for unit tests and mock runs).
 *
 * @param {Object} [httpResponse=null] - Optional Node.js ServerResponse / Express `res`
 * @param {Function} [onPacketCallback=null] - Optional listener `(packetObj, rawWireString) => void`
 * @returns {Object} SSEWriter instance
 */
export function createSSEWriter(httpResponse = null, onPacketCallback = null) {
  let streamClosed = false;
  const emittedPackets = [];

  // Initialize HTTP SSE headers if a real Node.js/Express response is passed
  if (httpResponse && typeof httpResponse.setHeader === 'function' && !httpResponse.headersSent) {
    httpResponse.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    httpResponse.setHeader('Cache-Control', 'no-cache, no-transform');
    httpResponse.setHeader('Connection', 'keep-alive');
    httpResponse.setHeader('X-Accel-Buffering', 'no');
    if (typeof httpResponse.flushHeaders === 'function') {
      httpResponse.flushHeaders();
    }
  }

  function send(type, data) {
    if (streamClosed) {
      return false;
    }

    const packetObj = { type, data: data ?? {} };
    const wireString = formatSSEPacket(type, data);
    emittedPackets.push(packetObj);

    if (typeof onPacketCallback === 'function') {
      onPacketCallback(packetObj, wireString);
    }

    if (httpResponse && typeof httpResponse.write === 'function') {
      httpResponse.write(wireString);
    }

    return true;
  }

  return {
    /**
     * A. Status Update Event
     * @param {'thinking'|'searching'|'generating'|'ready'|'error'} state
     * @param {string} message
     */
    emitStatus(state, message) {
      return send(SSE_EVENT_TYPES.STATUS, { state, message });
    },

    /**
     * B1. Tool Execution Start Event
     * @param {string} toolCallId
     * @param {string} toolName
     * @param {Object} args
     */
    emitToolStart(toolCallId, toolName, args = {}) {
      return send(SSE_EVENT_TYPES.TOOL_START, {
        tool_call_id: toolCallId,
        tool_name: toolName,
        arguments: args,
      });
    },

    /**
     * B2. Tool Execution End Event
     * @param {string} toolCallId
     * @param {string} toolName
     * @param {'success'|'error'|'failed'} status
     * @param {Object} result
     * @param {number} executionTimeMs
     */
    emitToolEnd(toolCallId, toolName, status, result, executionTimeMs) {
      return send(SSE_EVENT_TYPES.TOOL_END, {
        tool_call_id: toolCallId,
        tool_name: toolName,
        status,
        result: result ?? {},
        execution_time_ms: Math.max(0, Math.round(Number(executionTimeMs) || 0)),
      });
    },

    /**
     * C. Interactive UI Widget Event (Flashcards, Quizzes, Dot-Map Canvas, Roadmaps, Minigames)
     * @param {string} widgetType - e.g. 'flashcard_deck' | 'practice_quiz' | 'dot_map_canvas' | 'study_roadmap' | 'minigame_card'
     * @param {Object} widgetPayload - Widget-specific fields (e.g. { topic, cards } or { nodes, edges })
     */
    emitUIWidget(widgetType, widgetPayload = {}) {
      return send(SSE_EVENT_TYPES.UI_WIDGET, {
        widget_type: widgetType,
        ...widgetPayload,
      });
    },

    /**
     * D. Client Command Event (Pomodoro Timer Control & Live UI Triggers)
     * @param {string} command - e.g. 'start_pomodoro' | 'stop_pomodoro' | 'refresh_dot_map'
     * @param {Object} commandPayload - e.g. { session_timer_id, duration_minutes, task_label }
     */
    emitClientCommand(command, commandPayload = {}) {
      return send(SSE_EVENT_TYPES.CLIENT_COMMAND, {
        command,
        ...commandPayload,
      });
    },

    /**
     * E. Streaming Text Token Event
     * @param {string} delta
     */
    emitTextDelta(delta) {
      if (typeof delta !== 'string' || delta.length === 0) {
        return false;
      }
      return send(SSE_EVENT_TYPES.TEXT_DELTA, { delta });
    },

    /**
     * F. Stream Done & Quota Accounting Event
     * Automatically closes the underlying HTTP stream if attached.
     * @param {string} finishReason - 'stop' | 'max_iterations_exceeded' | 'quota_exceeded' | 'error'
     * @param {Object} usage - { prompt_tokens, completion_tokens, total_tokens }
     * @param {Object} [quotaSnapshot=null] - Optional { token_limit, tokens_used, remaining_tokens }
     */
    emitDone(finishReason = 'stop', usage = {}, quotaSnapshot = null, metaOrVerification = null) {
      const promptTokens = Number(usage.prompt_tokens ?? 0);
      const completionTokens = Number(usage.completion_tokens ?? 0);
      const totalTokens = Number(usage.total_tokens ?? promptTokens + completionTokens);

      const doneData = {
        finish_reason: finishReason,
        usage: {
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          total_tokens: totalTokens,
        },
      };

      if (quotaSnapshot) {
        doneData.quota = quotaSnapshot;
      }

      if (metaOrVerification && typeof metaOrVerification === 'object') {
        if (metaOrVerification.mode) doneData.mode = metaOrVerification.mode;
        if (metaOrVerification.model) doneData.model = metaOrVerification.model;

        const ver =
          metaOrVerification.verification && typeof metaOrVerification.verification === 'object'
            ? metaOrVerification.verification
            : metaOrVerification.should_emit !== undefined
              ? metaOrVerification
              : null;

        if (ver && ver.should_emit) {
          doneData.verification = {
            status: ver.status,
            rag_used: ver.rag_used,
            grounding_score: ver.grounding_score,
            flags: ver.flags,
            summary: ver.summary,
          };
          if (ver.status === 'warning' && ver.summary) {
            doneData.warning = ver.summary;
          }
        }
      }

      send(SSE_EVENT_TYPES.DONE, doneData);
      this.close();
      return true;
    },

    /**
     * Closes the SSE stream cleanly.
     */
    close() {
      if (!streamClosed) {
        streamClosed = true;
        if (httpResponse && typeof httpResponse.end === 'function') {
          httpResponse.end();
        }
      }
    },

    /**
     * Returns a shallow copy of all packets emitted during this session turn (useful for testing/logging).
     */
    getEmittedPackets() {
      return [...emittedPackets];
    },

    isClosed() {
      return streamClosed;
    },
  };
}