/**
 * Module 5.3: Tool Execution Audit Logger
 * Path: src/modules/tool_registry/tool_audit_logger.js
 *
 * Implements Section 4 Table #7 (`tool_executions` table):
 * Records every tool invocation's `session_id`, `tool_name`, `input_params`,
 * `output_payload`, `status` ('success' | 'failed'), and `latency_ms`.
 *
 * Designed with resilience: if the Database adapter's `logToolExecution` method
 * is temporarily unreachable, entries are buffered in an in-memory ring buffer
 * so audit logging never crashes an active study chat stream.
 */

import { randomUUID } from 'node:crypto';

export const MAX_FALLBACK_AUDIT_BUFFER = 200;

const SENSITIVE_PARAM_KEYS = new Set([
  'password',
  'secret',
  'access_token',
  'refresh_token',
  'api_key',
  'authorization',
]);

/**
 * Redacts any accidental secret or credential keys from tool input/output JSONB payloads
 * before writing to the `tool_executions` table.
 *
 * @param {any} payload
 * @returns {any}
 */
export function redactAuditPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return payload ?? {};
  }
  if (Array.isArray(payload)) {
    return payload.map((item) => redactAuditPayload(item));
  }

  const sanitized = {};
  for (const [key, value] of Object.entries(payload)) {
    if (SENSITIVE_PARAM_KEYS.has(String(key).toLowerCase())) {
      sanitized[key] = '[REDACTED]';
    } else if (value && typeof value === 'object') {
      sanitized[key] = redactAuditPayload(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

/**
 * Creates a Tool Audit Logger bound to `storagePort.logToolExecution(entry)`.
 *
 * @param {Object} [storagePort=null] - Database adapter implementing `logToolExecution(entry)`
 * @returns {Object} Audit logger instance
 */
export function createToolAuditLogger(storagePort = null) {
  const memoryBuffer = [];

  function pushToBuffer(entry) {
    memoryBuffer.push(entry);
    if (memoryBuffer.length > MAX_FALLBACK_AUDIT_BUFFER) {
      memoryBuffer.shift();
    }
  }

  return {
    /**
     * Persists a tool execution audit record matching the `tool_executions` PostgreSQL schema.
     *
     * @param {Object} params
     * @param {string|null} params.sessionId - Session UUID
     * @param {string} params.toolName - Tool name (`VARCHAR(100)`)
     * @param {Object} params.inputParams - Sanitized input arguments (`JSONB`)
     * @param {Object} params.outputPayload - Tool output payload (`JSONB`)
     * @param {'success'|'error'|'failed'} params.status - Normalized to ToolExecutionLog status: 'success' | 'error' | 'timeout'
     * @param {number} params.latencyMs - Execution duration in ms (`INT`)
     * @param {string|null} [params.userId] - Verified user UUID (ToolExecutionLog.user_id)
     * @returns {Promise<Object>} The formatted audit record
     */
    async recordExecution({
      sessionId = null,
      userId = null,
      toolName,
      inputParams = {},
      outputPayload = {},
      status = 'success',
      latencyMs = 0,
    }) {
      // tool_executions.status CHECK only allows these three values (core_contracts ToolExecutionLog)
      const normalizedStatus = status === 'success' ? 'success'
        : outputPayload?.message === 'Timeout' ? 'timeout' : 'error';
      const auditRecord = {
        log_id: randomUUID(),
        user_id: userId,
        session_id: sessionId,
        tool_name: String(toolName || 'unknown_tool').slice(0, 100),
        input_params: redactAuditPayload(inputParams),
        output_payload: redactAuditPayload(outputPayload),
        status: normalizedStatus,
        latency_ms: Math.max(0, Math.round(Number(latencyMs) || 0)),
        created_at: new Date().toISOString(),
      };

      pushToBuffer(auditRecord);

      if (storagePort && typeof storagePort.logToolExecution === 'function') {
        try {
          await storagePort.logToolExecution(auditRecord);
        } catch {
          // Swallow DB audit write errors so tool execution itself never crashes
        }
      }

      return auditRecord;
    },

    /**
     * Returns recent audit entries stored in the in-memory ring buffer (useful for tests & diagnostics).
     * @returns {Array<Object>}
     */
    getRecentAuditLogs() {
      return [...memoryBuffer];
    },

    /**
     * Clears the in-memory audit buffer.
     */
    clearBuffer() {
      memoryBuffer.length = 0;
    },
  };
}