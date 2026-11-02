/**
 * FILE: 1_error_taxonomy.ts
 * PURPOSE: Standardizes how backend errors are structured and thrown across
 * all modules (Quota Gate, Pre-Flight Gate, and Tool Sandbox).
 */

import { z } from "zod";

// ============================================================================
// 1. STANDARD ERROR ENVELOPE
// Purpose: Every HTTP error response (429, 503, etc.) returns this exact JSON shape
// so the Frontend UI always knows how to display a clean error banner.
// ============================================================================
export const StandardErrorEnvelopeSchema = z.object({
  error_code: z.string(), // Machine-readable code (e.g., "QUOTA_EXCEEDED")
  message: z.string(),    // Human-readable explanation
  retryable: z.boolean(), // Tells Frontend if clicking "Try Again" makes sense
  details: z.record(z.string(), z.unknown()).nullable().default(null),
});
export type StandardErrorEnvelope = z.infer<typeof StandardErrorEnvelopeSchema>;

// ============================================================================
// 2. BASE BACKEND ERROR CLASS
// Purpose: Parent class that automatically builds a StandardErrorEnvelope
// whenever an error is thrown.
// ============================================================================
export class BackendBaseError extends Error {
  public readonly envelope: StandardErrorEnvelope;

  constructor(
    errorCode: string,
    message: string,
    retryable = false,
    details: Record<string, unknown> | null = null
  ) {
    super(message);
    this.name = this.constructor.name;
    this.envelope = {
      error_code: errorCode,
      message,
      retryable,
      details,
    };
  }
}

// ============================================================================
// 3. SPECIFIC BLUEPRINT ERRORS (Used in Modules 2, 3, and 5)
// ============================================================================

/**
 * Thrown by Module 3.4 (Token Quota Gate) when tokens_used >= token_limit.
 * Maps to HTTP 429 (Too Many Requests).
 */
export class QuotaExceededError extends BackendBaseError {
  constructor(userId: string, limit: number) {
    super(
      "QUOTA_EXCEEDED",
      `Token quota limit (${limit}) exceeded for user ${userId}.`,
      false, // Not retryable until quota resets or upgrades
      { user_id: userId, token_limit: limit }
    );
  }
}

/**
 * Thrown by Module 2.3 (Pre-Flight Gate) if DB, Cache, or AI ping() fails.
 * Maps to HTTP 503 (Service Unavailable).
 */
export class DependencyUnavailableError extends BackendBaseError {
  constructor(dependencyName: string) {
    super(
      "DEPENDENCY_UNAVAILABLE",
      `Critical dependency '${dependencyName}' failed readiness check.`,
      true, // Retryable once the database/AI server comes back online
      { dependency: dependencyName }
    );
  }
}

/**
 * Thrown by Module 5.2 (Sandbox Executor) if a tool takes longer than 5000ms.
 * Caught inside the sandbox and converted into a graceful error JSON for the AI.
 */
export class ToolTimeoutError extends BackendBaseError {
  constructor(toolName: string, timeoutMs = 5000) {
    super(
      "TOOL_TIMEOUT",
      `Tool '${toolName}' timed out after ${timeoutMs}ms.`,
      true,
      { tool_name: toolName, timeout_ms: timeoutMs }
    );
  }
}