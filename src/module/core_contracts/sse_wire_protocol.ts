/**
 * FILE: sse_wire_protocol.ts
 * PURPOSE: Defines the strict Server-Sent Events (SSE) wire protocol between
 * our Backend Agent Loop (Module 4) and the Frontend UI.
 */

import { z } from "zod";

// ============================================================================
// 1. ALLOWED EVENT TYPES (What kind of packet is this?)
// ============================================================================
export const SSEEventTypeSchema = z.enum([
  "status",         // e.g., "Searching your Calculus notes..."
  "tool_start",     // Tells UI a tool is running (shows a loading spinner)
  "tool_end",       // Tells UI the tool finished
  "ui_widget",      // Sends an interactive card (Flashcards, Quiz, Dot Map)
  "client_command", // Triggers a browser action (Start/Stop Pomodoro timer)
  "text_delta",     // Streams a few words of the AI's text response
  "done",           // Signals the end of the AI's turn
]);
export type SSEEventType = z.infer<typeof SSEEventTypeSchema>;

// ============================================================================
// 2. ALLOWED UI WIDGETS (Interactive components rendered in the chat)
// ============================================================================
export const WidgetTypeSchema = z.enum([
    "flashcard_deck", // Interactive flip-cards
    "practice_quiz",  // Multiple-choice test widget
    "dot_map_canvas", // Obsidian-style knowledge graph view
    "study_roadmap",  // Prerequisite topic tree
    "minigame_card",  // Speed-match or boss-quiz game UI
"study_feed_card",// Academic paper or YouTube recommendation card
]);
export type WidgetType = z.infer<typeof WidgetTypeSchema>;

// ============================================================================
// 3. ALLOWED CLIENT COMMANDS (Live browser actions)
// ============================================================================
export const ClientCommandTypeSchema = z.enum([
    "start_pomodoro",         // Starts the live countdown timer in the UI
    "stop_pomodoro",          // Stops/resets the countdown timer
    "trigger_reminder_toast", // Pops up a study notification banner
    "refresh_dot_map",        // Tells UI to re-fetch the knowledge graph
]);
export type ClientCommandType = z.infer<typeof ClientCommandTypeSchema>;

// ============================================================================
// 4. THE MASTER ENVELOPE (Every SSE packet must match this shape)
// ============================================================================
export const SSEEventEnvelopeSchema = z.object({
    type: SSEEventTypeSchema,
    data: z.record(z.string(), z.unknown()), // Flexible JSON payload inside the envelope
});
export type SSEEventEnvelope = z.infer<typeof SSEEventEnvelopeSchema>;

// ============================================================================
// 5. WIRE SERIALIZER (Helper class to format packets into "data: <JSON>\n\n")
// ============================================================================
export class SSEWireSerializer {
    /**
     * Validates an envelope and formats it into the exact SSE wire format:
     * "data: {"type":"...","data":{...}}\n\n"
     */
    static toPacket(envelope: SSEEventEnvelope): string {
        const validated = SSEEventEnvelopeSchema.parse(envelope);
        return `data: ${JSON.stringify(validated)}\n\n`;
    }

    /** Shortcut for streaming a chunk of AI text */
    static textDelta(text: string): string {
        return this.toPacket({
            type: "text_delta",
            data: { text },
        });
    }

    /** Shortcut for sending an interactive UI Widget (like a Quiz or Flashcard Deck) */
    static uiWidget(widgetType: WidgetType, payload: Record<string, unknown>): string {
        // Validate widgetType at runtime
        WidgetTypeSchema.parse(widgetType);
        return this.toPacket({
            type: "ui_widget",
            data: { widget_type: widgetType, payload },
        });
    }

    /** Shortcut for controlling the Frontend (like starting a Pomodoro session) */
    static clientCommand(command: ClientCommandType, params: Record<string, unknown> = {}): string {
        // Validate command name at runtime
        ClientCommandTypeSchema.parse(command);
        return this.toPacket({
            type: "client_command",
            data: { command, params },
        });
    }

    /** Shortcut for ending the stream */
    static done(totalTokensUsed: number): string {
        return this.toPacket({
            type: "done",
            data: { tokens_used: totalTokensUsed },
        });
    }
}