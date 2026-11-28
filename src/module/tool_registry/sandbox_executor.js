/**
 * Module 5.2: Isolated Tool Sandbox Executor
 * Path: src/modules/tool_registry/sandbox_executor.js
 *
 * Enforces Mandatory Security Rules #1 & #5:
 * 1. Credential & User Isolation: Never trusts `user_id` from LLM arguments; constructs an
 *    immutable `InternalToolContext` using the verified `userId` from the backend JWT session.
 * 2. Graceful Tool Failures & 5-Second Timeout: Wraps every tool execution in a `try/catch`
 *    with a configurable 5,000ms timeout (`DEFAULT_TOOL_TIMEOUT_MS = 5000`). If a DB query
 *    hangs or throws, returns `{ status: "error", result: { status: "error", message: "Timeout" } }`
 *    so the LLM can apologize gracefully instead of crashing the server with HTTP 500.
 */

export const DEFAULT_TOOL_TIMEOUT_MS = 5000;

/**
 * Custom error thrown internally when a tool handler exceeds the 5-second execution budget.
 */
export class ToolTimeoutError extends Error {
  constructor(toolName, timeoutMs = DEFAULT_TOOL_TIMEOUT_MS) {
    super('Timeout');
    this.name = 'ToolTimeoutError';
    this.toolName = toolName;
    this.timeoutMs = timeoutMs;
  }
}

/**
 * Builds an immutable server-side execution context injected into tool handlers.
 *
 * @param {Object} rawContext
 * @param {string} rawContext.userId - Verified user UUID from JWT middleware
 * @param {string} [rawContext.sessionId] - Active chat session UUID
 * @param {string} [rawContext.courseTag] - Optional active course tag
 * @param {string} [rawContext.toolCallId] - LLM tool_call_id for tracing
 * @param {number} [rawContext.timeoutMs=DEFAULT_TOOL_TIMEOUT_MS]
 * @returns {Readonly<{ userId: string, sessionId: string|null, courseTag: string|null, toolCallId: string|null, timeoutMs: number }>}
 */
export function buildInternalToolContext(rawContext = {}) {
  const userId = rawContext.userId || rawContext.user_id;
  if (!userId || typeof userId !== 'string') {
    throw new Error('Security violation: Tool execution requires a verified server-side userId.');
  }

  return Object.freeze({
    userId,
    sessionId: rawContext.sessionId || rawContext.session_id || null,
    courseTag: rawContext.courseTag || rawContext.course_tag || null,
    sourceIds: Array.isArray(rawContext.sourceIds) ? [...rawContext.sourceIds] : null,
    toolCallId: rawContext.toolCallId || rawContext.tool_call_id || null,
    timeoutMs: Number(rawContext.timeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS),
  });
}

/**
 * Runs an async function with a strict timer cutoff and cleans up the timer handle.
 *
 * @param {Function} asyncFn - `() => Promise<any>`
 * @param {number} timeoutMs - Timeout in milliseconds
 * @param {string} toolName - Tool identifier for timeout diagnostics
 * @returns {Promise<any>}
 */
export async function runWithTimeout(asyncFn, timeoutMs = DEFAULT_TOOL_TIMEOUT_MS, toolName = 'unknown_tool') {
  let timerHandle = null;

  const timeoutPromise = new Promise((_, reject) => {
    timerHandle = setTimeout(() => {
      reject(new ToolTimeoutError(toolName, timeoutMs));
    }, timeoutMs);
  });

  try {
    return await Promise.race([Promise.resolve().then(() => asyncFn()), timeoutPromise]);
  } finally {
    if (timerHandle !== null) {
      clearTimeout(timerHandle);
    }
  }
}

/**
 * Executes a registered tool handler inside an isolated try/catch + 5s timeout sandbox.
 * Never throws unhandled runtime or database exceptions into the HTTP layer.
 *
 * @param {Object} params
 * @param {string} params.toolName - Registered tool name
 * @param {Function} params.handlerFn - `async (sanitizedArgs, internalContext) => Object`
 * @param {Object} params.sanitizedArgs - Validated arguments with `user_id` stripped
 * @param {Object} params.context - Server-side context `{ userId, sessionId, courseTag, toolCallId }`
 * @param {number} [params.timeoutMs=DEFAULT_TOOL_TIMEOUT_MS]
 * @returns {Promise<{ status: 'success'|'error', result: Object, latencyMs: number }>}
 */
export async function executeInSandbox({
  toolName,
  handlerFn,
  sanitizedArgs = {},
  context = {},
  timeoutMs = DEFAULT_TOOL_TIMEOUT_MS,
}) {
  const startTime = Date.now();

  try {
    if (typeof handlerFn !== 'function') {
      return {
        status: 'error',
        result: {
          status: 'error',
          message: `Tool "${toolName}" is not registered or has no executable handler.`,
        },
        latencyMs: Date.now() - startTime,
      };
    }

    // Build frozen server-side context (guarantees verified userId is present)
    const internalContext = buildInternalToolContext({ ...context, timeoutMs });

    // Double-check that sanitizedArgs cannot carry a spoofed user_id
    const cleanArgs = { ...sanitizedArgs };
    delete cleanArgs.user_id;
    delete cleanArgs.userId;

    const rawOutput = await runWithTimeout(
      () => handlerFn(cleanArgs, internalContext),
      internalContext.timeoutMs,
      toolName
    );

    const latencyMs = Date.now() - startTime;

    if (rawOutput && rawOutput.status === 'error') {
      return {
        status: 'error',
        result: rawOutput,
        latencyMs,
      };
    }

    return {
      status: 'success',
      result: rawOutput ?? { status: 'ok' },
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - startTime;
    const isTimeout = err instanceof ToolTimeoutError || err?.message === 'Timeout';

    return {
      status: 'error',
      result: {
        status: 'error',
        message: isTimeout ? 'Timeout' : err?.message || 'Tool execution error',
      },
      latencyMs,
    };
  }
}