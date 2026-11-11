/**
 * FILE: 1_user_and_chat.ts
 * PURPOSE: Defines the user's token quota (for Rule 4 Guardrails) and the
 * chat history structures (Sessions and individual Messages).
 */

import { z } from "zod";
import { randomUUID } from "node:crypto";

// Helper function to generate current UTC time in ISO8601 format npm fund
// (e.g., "2026-10-24T01:30:00.000Z")
export const utcNowIso = () => new Date().toISOString();

/**
 * Helper Schema: ToolCallRequest
 * Used inside MessageRecord when the AI decides to call a tool (e.g., "create_flashcards")
 * instead of replying with plain text.
 */
export const ToolCallRequestSchema = z.object({
  tool_call_id: z.string(), // Unique ID from the AI provider to track this specific tool call
  tool_name: z.string(),        // Name of the tool being called (e.g., "search_study_materials")
  arguments: z.record(z.string(), z.unknown()).default({}), // JSON parameters sent by the AI
});
export type ToolCallRequest = z.infer<typeof ToolCallRequestSchema>;

// ============================================================================
// OBJECT 1: UserQuotaProfile
// Purpose: Tracks how many AI tokens a student has used so Module 3 (Token Quota Gate)
// can block requests with HTTP 429 if tokens_used >= token_limit.
// ============================================================================
export const UserQuotaProfileSchema = z.object({
  user_id: z.string().uuid(), // Verified UUID extracted from JWT token
  email: z.string().email(),  // Student's email address
  token_limit: z.number().int().nonnegative().default(100_000), // Max allowed tokens (default 100k)
  tokens_used: z.number().int().nonnegative().default(0),       // Current tokens consumed
  created_at: z.string().datetime().default(utcNowIso),
});
export type UserQuotaProfile = z.infer<typeof UserQuotaProfileSchema>;

// ============================================================================
// OBJECT 2: SessionRecord
// Purpose: Represents a single chat thread/folder in the sidebar (e.g., "Grade 12 Calculus").
// ============================================================================
export const SessionRecordSchema = z.object({
  session_id: z.string().uuid().default(() => randomUUID()), // Auto-generates ID if not provided
  user_id: z.string().uuid(),                                // Owner of this study session
  title: z.string().min(1),                                  // Display title in the UI sidebar
  created_at: z.string().datetime().default(utcNowIso),
  updated_at: z.string().datetime().default(utcNowIso),      // Updated whenever a new message arrives
});
export type SessionRecord = z.infer<typeof SessionRecordSchema>;

// ============================================================================
// OBJECT 3: MessageRecord
// Purpose: A single turn in a conversation. Can be from the "user", "assistant" (AI),
// "system" (instructions), or "tool" (results returned from a tool call).
// ============================================================================
export const MessageRecordSchema = z.object({
  message_id: z.string().uuid().default(() => randomUUID()),
  session_id: z.string().uuid(), // Links this message to a SessionRecord
  role: z.enum(["system", "user", "assistant", "tool"]),

  // Text content of the message. Can be null if the AI is only triggering a tool call.
  content: z.string().nullable().default(null),

  // Populated ONLY when role === "assistant" and the AI wants to run tools.
  tool_calls: z.array(ToolCallRequestSchema).nullable().default(null),

  // Populated ONLY when role === "tool" to link the tool's output back to the AI's request.
  tool_call_id: z.string().nullable().default(null),
  tokens_used: z.number().int().nonnegative().default(0), // Tokens consumed by this specific turn
  created_at: z.string().datetime().default(utcNowIso),
});
export type MessageRecord = z.infer<typeof MessageRecordSchema>;