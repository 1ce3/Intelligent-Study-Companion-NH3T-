/**
 * FILE: tool_and_api_dtos.ts
 * PURPOSE: Defines REST API request shapes and enforces Rule 4 (Credential Isolation
 * and Graceful Tool Failures) by separating what the AI sees from what the Backend injects.
 */

import { z } from "zod";
import { randomUUID } from "node:crypto";

// Re-export the shared DTOs we already created in 1_port_types.ts
// so other modules can import all DTOs from this file as expected by the blueprint!
export {
  PublicToolSchemaValidator,
  type PublicToolSchema,
  FlashcardInputDTOSchema,
  type FlashcardInputDTO,
} from "./department_ports/index.js";

// ============================================================================
// 1. INTERNAL TOOL CONTEXT (Rule 4: Credential Isolation & 5s Timeout)
// Purpose: The AI NEVER sees or controls this object. When the AI asks to run a tool,
// Module 5 (sandbox_executor) creates this object using the verified JWT token
// and passes it privately to the tool handler.
// ============================================================================
export const InternalToolContextSchema = z.object({
  user_id: z.string().uuid(),    // Verified user ID from JWT (Module 3.1)
  session_id: z.string().uuid(), // Current chat session ID
  request_id: z.string().uuid().default(() => randomUUID()), // Unique ID for audit logging
  timeout_ms: z.number().int().positive().default(5000),     // Rule 4: Hard 5-second timeout
});
export type InternalToolContext = z.infer<typeof InternalToolContextSchema>;

// ============================================================================
// 2. TOOL EXECUTION RESULT (Rule 4: Graceful Tool Failures)
// Purpose: Tools must never crash the server with HTTP 500. If a database search
// fails or takes longer than 5 seconds, the sandbox catches the error and returns
// this structured JSON back to the AI so the AI can apologize gracefully.
// ============================================================================
export const ToolExecutionResultSchema = z.object({
  status: z.enum(["success", "error"]),
  message: z.string(), // e.g., "Found 3 matching chunks" or "Tool timed out after 5000ms"
  data: z.record(z.string(), z.unknown()).nullable().default(null), // Actual tool output
});
export type ToolExecutionResult = z.infer<typeof ToolExecutionResultSchema>;

// ============================================================================
// 3. FRONTEND REST API REQUEST DTOs
// Purpose: Validates the raw JSON body sent by the Frontend when a student
// submits a chat message or uploads study notes.
// ============================================================================

/**
 * Validated when the student hits "Send" in the chat box (POST /api/chat)
 */
export const ChatPromptRequestDTOSchema = z.object({
  // Null if starting a brand-new conversation; UUID if continuing an existing thread
  session_id: z.string().uuid().nullable().default(null),
  course_tag: z.string().min(1),            // e.g., "MATH12"
  prompt: z.string().min(1).max(8000),      // Student's question (capped at 8000 chars)
});
export type ChatPromptRequestDTO = z.infer<typeof ChatPromptRequestDTOSchema>;

/**
 * Validated when the student uploads a lecture note or PDF text (POST /api/documents)
 */
export const UploadDocumentRequestDTOSchema = z.object({
  course_tag: z.string().min(1),
  file_name: z.string().min(1),
  pages: z.array(
    z.object({
      page_number: z.number().int().min(1),
      content_text: z.string().min(1),
    })
  ).min(1),
});
export type UploadDocumentRequestDTO = z.infer<typeof UploadDocumentRequestDTOSchema>;