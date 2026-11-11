/**
 * FILE: 1_port_types.ts
 * PURPOSE: Defines supporting input/output shapes needed by the Department Ports
 * (such as AI stream chunks, tool audit logs, and Obsidian graph nodes).
 */

import { z } from "zod";
import { randomUUID } from "node:crypto";
import { ToolCallRequestSchema, utcNowIso } from "../domain_models/index.js";

// 1. AIStreamChunk: What the AI Team yields piece-by-piece during live streaming
export const AIStreamChunkSchema = z.object({
    chunk_type: z.enum(["text_delta", "tool_call", "usage"]),
    text_delta: z.string().nullable().default(null),        // A few words of text
    tool_call: ToolCallRequestSchema.nullable().default(null), // Or a tool request
    tokens_used: z.number().int().nonnegative().default(0), // Or final token count
});
export type AIStreamChunk = z.infer<typeof AIStreamChunkSchema>;

// 2. PublicToolSchema: The tool definition sent to the AI (Rule 4: NEVER includes user_id)
export const PublicToolSchemaValidator = z.object({
    name: z.string(),
    description: z.string(),
    parameters: z.record(z.string(), z.unknown()), // JSON Schema for tool arguments
});
export type PublicToolSchema = z.infer<typeof PublicToolSchemaValidator>;

// 3. FlashcardInputDTO: Used when saving newly generated flashcards into IStoragePort
export const FlashcardInputDTOSchema = z.object({
    front_text: z.string().min(1),
    back_text: z.string().min(1),
    difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
});
export type FlashcardInputDTO = z.infer<typeof FlashcardInputDTOSchema>;

// 4. ToolExecutionLog: Used by IStoragePort.logToolExecution() for Module 5.3 auditing
export const ToolExecutionLogSchema = z.object({
    log_id: z.string().uuid().default(() => randomUUID()),
    user_id: z.string().uuid(),
    session_id: z.string().uuid(),
    tool_name: z.string(),
    input_params: z.record(z.string(), z.unknown()),
    output_payload: z.record(z.string(), z.unknown()),
    status: z.enum(["success", "error", "timeout"]),
    latency_ms: z.number().int().nonnegative(),
    created_at: z.string().datetime().default(utcNowIso),
});
export type ToolExecutionLog = z.infer<typeof ToolExecutionLogSchema>;

// 5. GraphNode & GraphEdge: Used by IStoragePort to store/fetch Obsidian Dot Maps
export const GraphNodeSchema = z.object({
    id: z.string(),
    node_type: z.enum([
        "note", "chat_session", "pdf_chunk", 
        "flashcard_deck", "topic", "external_resource"
    ]),
    title: z.string(),
    course_tag: z.string(),
    metadata: z.record(z.string(), z.unknown()).default({}),
    x: z.number().int().default(0),
    y: z.number().int().default(0),
    width: z.number().int().default(250),
    height: z.number().int().default(120),
    color: z.string().nullable().default(null),
});
export type GraphNode = z.infer<typeof GraphNodeSchema>;

export const GraphEdgeSchema = z.object({
    id: z.string(),
    fromNode: z.string(),
    toNode: z.string(),
    relation: z.enum(["prerequisite", "cites", "derived_from", "related_topic"]),
    label: z.string().nullable().default(null),
    weight: z.number().default(1.0),
});
export type GraphEdge = z.infer<typeof GraphEdgeSchema>;

export const JSONCanvasExportSchema = z.object({
    nodes: z.array(GraphNodeSchema).default([]),
    edges: z.array(GraphEdgeSchema).default([]),
});
export type JSONCanvasExport = z.infer<typeof JSONCanvasExportSchema>;