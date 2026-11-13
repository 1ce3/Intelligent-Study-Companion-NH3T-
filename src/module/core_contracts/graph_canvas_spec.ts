/**
 * FILE: graph_canvas_spec.ts
 * PURPOSE: Defines the Obsidian-compatible JSON Canvas schemas (Nodes & Edges)
 * and the Study Roadmap structures for tracking prerequisites and mastery.
 */

import { z } from "zod";

// 1. Re-export the core GraphNode, GraphEdge, and JSONCanvasExport shapes
// that we defined in Step 2 (1_port_types.ts) so Module 6 can import all
// graph contracts cleanly from this single file.
export {
    GraphNodeSchema,
    type GraphNode,
    GraphEdgeSchema,
    type GraphEdge,
    JSONCanvasExportSchema,
    type JSONCanvasExport,
} from "./department_ports/index.js";

// ============================================================================
// 2. ROADMAP NODE (Prerequisite Tree & Study Priority Tracker)
// Purpose: Used by Module 6.3 (roadmap_ranker) to organize course topics into
// a step-by-step learning path (e.g., you must master "Limits" before "Derivatives").
// ============================================================================
export const RoadmapNodeSchema = z.object({
    topic_id: z.string().min(1),   // Unique topic slug (e.g., "calc-chain-rule")
    title: z.string().min(1),      // Display title (e.g., "The Chain Rule")
    course_tag: z.string().min(1), // Subject filter (e.g., "MATH12")

    // List of topic_ids the student should learn BEFORE tackling this topic
    prerequisites: z.array(z.string()).default([]),

    // Student's current mastery from quiz scores (0.0 = brand new, 1.0 = mastered)
    mastery_score: z.number().min(0).max(1).default(0.0),

    // Calculated priority rank (1 = highest priority to study next)
    priority_rank: z.number().int().min(1).default(1),

    // Optional exam or homework deadline in ISO8601 format
    deadline: z.string().datetime().nullable().default(null),
});
export type RoadmapNode = z.infer<typeof RoadmapNodeSchema>;

// ============================================================================
// 3. STUDY ROADMAP PAYLOAD (Sent to Frontend as a "study_roadmap" UI Widget)
// Purpose: Bundles the ordered list of RoadmapNodes so the UI can draw a
// progression tree showing what the student has mastered vs. what is up next.
// ============================================================================
export const StudyRoadmapPayloadSchema = z.object({
    course_tag: z.string().min(1),
    nodes: z.array(RoadmapNodeSchema).default([]),
});
export type StudyRoadmapPayload = z.infer<typeof StudyRoadmapPayloadSchema>;