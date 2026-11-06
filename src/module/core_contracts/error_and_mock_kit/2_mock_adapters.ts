/**
 * FILE: 2_mock_adapters.ts
 * PURPOSE: Implements Rule 3 (Mock-First Collaboration). Provides working,
 * in-memory versions of the Database, Cache, and AI ports so we can build and
 * test the entire backend with zero external databases or API keys.
 */

import { randomUUID } from "node:crypto";
import {
  DocumentChunkRecord,
  FlashcardRecord,
  FlashcardRecordSchema,
  FocusSessionRecord,
  MessageRecord,
  QuizPayload,
  SessionRecord,
  SessionRecordSchema,
  UserQuotaProfile,
  UserQuotaProfileSchema,
  utcNowIso,
} from "../domain_models/index.js";

import {
  AIStreamChunk,
  FlashcardInputDTO,
  GraphEdge,
  GraphNode,
  IAIClientPort,
  ICachePort,
  IStoragePort,
  JSONCanvasExport,
  PublicToolSchema,
  ToolExecutionLog,
} from "../department_ports/index.js";

// ============================================================================
// 1. IN-MEMORY STORAGE ADAPTER (Fake Database in RAM)
// Implements every method of IStoragePort using JavaScript Map() objects.
// ============================================================================
export class InMemoryStorageAdapter implements IStoragePort {
  private quotas = new Map<string, UserQuotaProfile>();
  private sessions = new Map<string, SessionRecord>();
  private messages = new Map<string, MessageRecord[]>();
  private chunks = new Map<string, DocumentChunkRecord[]>();
  private flashcards = new Map<string, FlashcardRecord[]>();
  private quizzes = new Map<string, QuizPayload[]>();
  private focusSessions = new Map<string, FocusSessionRecord>();
  public auditLogs: ToolExecutionLog[] = [];
  private graphNodes = new Map<string, Map<string, GraphNode>>();
  private graphEdges = new Map<string, Map<string, GraphEdge>>();

  async ping(): Promise<boolean> {
    return true; // Always healthy in mock mode
  }

  async getUserQuota(userId: string): Promise<UserQuotaProfile> {
    // Auto-create a default student profile if it doesn't exist in RAM yet
    if (!this.quotas.has(userId)) {
      const profile = UserQuotaProfileSchema.parse({
        user_id: userId,
        email: `student_${userId.slice(0, 6)}@study.local`,
      });
      this.quotas.set(userId, profile);
    }
    return this.quotas.get(userId)!;
  }

  async incrementUserTokens(userId: string, deltaTokens: number): Promise<UserQuotaProfile> {
    const profile = await this.getUserQuota(userId);
    profile.tokens_used += deltaTokens;
    return profile;
  }

  async listSessions(userId: string): Promise<SessionRecord[]> {
    return Array.from(this.sessions.values()).filter((s) => s.user_id === userId);
  }

  async createSession(userId: string, title: string): Promise<SessionRecord> {
    const session = SessionRecordSchema.parse({ user_id: userId, title });
    this.sessions.set(session.session_id, session);
    this.messages.set(session.session_id, []);
    return session;
  }

  async getSessionMessages(sessionId: string, userId: string, limit = 20): Promise<MessageRecord[]> {
    const session = this.sessions.get(sessionId);
    if (!session || session.user_id !== userId) return [];
    const list = this.messages.get(sessionId) ?? [];
    return list.slice(-limit);
  }

  async appendMessage(message: MessageRecord): Promise<MessageRecord> {
    const list = this.messages.get(message.session_id) ?? [];
    list.push(message);
    this.messages.set(message.session_id, list);

    const session = this.sessions.get(message.session_id);
    if (session) {
      session.updated_at = utcNowIso();
    }
    return message;
  }

  async searchDocumentChunks(
    userId: string,
    courseTag: string,
    _queryEmbedding: number[],
    queryText: string,
    topK = 5
  ): Promise<DocumentChunkRecord[]> {
    const userChunks = (this.chunks.get(userId) ?? []).filter((c) => c.course_tag === courseTag);
    const queryWords = new Set(queryText.toLowerCase().split(/\s+/));

    // Simple keyword-overlap scoring for local testing without a vector DB
    const scored = userChunks.map((chunk) => {
      const chunkWords = new Set(chunk.content_text.toLowerCase().split(/\s+/));
      let overlap = 0;
      queryWords.forEach((w) => {
        if (chunkWords.has(w)) overlap++;
      });
      return {
        ...chunk,
        similarity_score: overlap / Math.max(queryWords.size, 1),
      };
    });

    scored.sort((a, b) => (b.similarity_score ?? 0) - (a.similarity_score ?? 0));
    return scored.slice(0, topK);
  }

  async insertDocumentWithChunks(
    userId: string,
    _courseTag: string,
    _fileName: string,
    chunks: DocumentChunkRecord[]
  ): Promise<string> {
    const docId = chunks[0]?.document_id ?? randomUUID();
    const existing = this.chunks.get(userId) ?? [];
    existing.push(...chunks);
    this.chunks.set(userId, existing);
    return docId;
  }

  async saveFlashcards(
    userId: string,
    courseTag: string,
    topic: string,
    cards: FlashcardInputDTO[]
  ): Promise<FlashcardRecord[]> {
    const saved = cards.map((c) =>
      FlashcardRecordSchema.parse({
        user_id: userId,
        course_tag: courseTag,
        topic,
        front_text: c.front_text,
        back_text: c.back_text,
        difficulty: c.difficulty,
      })
    );
    const existing = this.flashcards.get(userId) ?? [];
    existing.push(...saved);
    this.flashcards.set(userId, existing);
    return saved;
  }

  async listFlashcards(userId: string, courseTag: string): Promise<FlashcardRecord[]> {
    return (this.flashcards.get(userId) ?? []).filter((c) => c.course_tag === courseTag);
  }

  async saveQuiz(userId: string, quiz: QuizPayload): Promise<QuizPayload> {
    const existing = this.quizzes.get(userId) ?? [];
    existing.push(quiz);
    this.quizzes.set(userId, existing);
    return quiz;
  }

  async upsertFocusSession(session: FocusSessionRecord): Promise<FocusSessionRecord> {
    this.focusSessions.set(session.timer_id, session);
    return session;
  }

  async logToolExecution(logEntry: ToolExecutionLog): Promise<void> {
    this.auditLogs.push(logEntry);
  }

  async upsertGraphNodesAndEdges(
    userId: string,
    nodes: GraphNode[],
    edges: GraphEdge[]
  ): Promise<void> {
    if (!this.graphNodes.has(userId)) this.graphNodes.set(userId, new Map());
    if (!this.graphEdges.has(userId)) this.graphEdges.set(userId, new Map());

    const uNodes = this.graphNodes.get(userId)!;
    const uEdges = this.graphEdges.get(userId)!;

    nodes.forEach((n) => uNodes.set(n.id, n));
    edges.forEach((e) => uEdges.set(e.id, e));
  }

  async getKnowledgeSubgraph(userId: string, courseTag: string): Promise<JSONCanvasExport> {
    const uNodes = this.graphNodes.get(userId) ?? new Map<string, GraphNode>();
    const uEdges = this.graphEdges.get(userId) ?? new Map<string, GraphEdge>();

    const courseNodes = Array.from(uNodes.values()).filter((n) => n.course_tag === courseTag);
    const nodeIds = new Set(courseNodes.map((n) => n.id));
    const courseEdges = Array.from(uEdges.values()).filter(
      (e) => nodeIds.has(e.fromNode) && nodeIds.has(e.toNode)
    );

    return { nodes: courseNodes, edges: courseEdges };
  }
}

// ============================================================================
// 2. IN-MEMORY CACHE ADAPTER (Fake Redis in RAM)
// ============================================================================
export class InMemoryCacheAdapter implements ICachePort {
  private messageCache = new Map<string, MessageRecord[]>();
  private rateCounters = new Map<string, number>();

  async ping(): Promise<boolean> {
    return true;
  }

  async getRecentMessages(sessionId: string): Promise<MessageRecord[] | null> {
    return this.messageCache.get(sessionId) ?? null;
  }

  async setRecentMessages(
    sessionId: string,
    messages: MessageRecord[],
    _ttlSeconds = 3600
  ): Promise<void> {
    this.messageCache.set(sessionId, [...messages]);
  }

  async incrementRateLimit(key: string, _windowSeconds: number): Promise<number> {
    const nextCount = (this.rateCounters.get(key) ?? 0) + 1;
    this.rateCounters.set(key, nextCount);
    return nextCount;
  }
}

// ============================================================================
// 3. DETERMINISTIC MOCK AI ADAPTER (Fake LLM in RAM)
// Purpose: Predictably simulates AI tool calls (if prompt mentions "flashcard")
// or plain text streaming so we can test our 5-turn agent loop offline.
// ============================================================================
export class DeterministicMockAIAdapter implements IAIClientPort {
  async ping(): Promise<boolean> {
    return true;
  }

  async *streamChatStep(
    messages: MessageRecord[],
    _tools: PublicToolSchema[],
    _maxTokens = 2048
  ): AsyncIterable<AIStreamChunk> {
    const lastMsg = messages[messages.length - 1];
    const content = lastMsg?.content?.toLowerCase() ?? "";

    // If the student asks for flashcards, simulate the AI triggering a tool call!
    if (lastMsg?.role === "user" && content.includes("flashcard")) {
      yield {
        chunk_type: "tool_call",
        text_delta: null,
        tool_call: {
          tool_call_id: "call_mock_001",
          tool_name: "create_flashcards",
          arguments: { course_tag: "MATH12", topic: "Derivatives" },
        },
        tokens_used: 15,
      };
    } else {
      // Otherwise, stream back a polite study assistant answer
      yield {
        chunk_type: "text_delta",
        text_delta: "Based on your uploaded lecture notes, here is the explanation.",
        tool_call: null,
        tokens_used: 0,
      };
      yield {
        chunk_type: "usage",
        text_delta: null,
        tool_call: null,
        tokens_used: 35,
      };
    }
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    // Returns a dummy 4-number vector for each text string
    return texts.map(() => [0.25, 0.5, 0.75, 1.0]);
  }
}