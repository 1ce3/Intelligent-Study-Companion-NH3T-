/**
 * FILE: 2_interfaces.ts
 * PURPOSE: The 4 abstract contracts that connect our Backend Core to the
 * Database Team, Cache/Infra Team, AI Team, and External APIs.
 */

import {
  DocumentChunkRecord,
  FlashcardRecord,
  FocusSessionRecord,
  MessageRecord,
  QuizPayload,
  SessionRecord,
  UserQuotaProfile,
} from "../domain_models/index.js";

import {
  AIStreamChunk,
  FlashcardInputDTO,
  GraphEdge,
  GraphNode,
  JSONCanvasExport,
  PublicToolSchema,
  ToolExecutionLog,
} from "./1_port_types.js";

// ============================================================================
// PORT 1: IStoragePort (Implemented by Database Team / Mocked in 1.6)
// Purpose: Handles all permanent data storage (Users, Chat, RAG, Study Tools, Graph).
// ============================================================================
export interface IStoragePort {
  // Health check for Module 2 Pre-Flight Gate
  ping(): Promise<boolean>;

  // User Quota & Token Accounting (Module 3.4)
  getUserQuota(userId: string): Promise<UserQuotaProfile>;
  incrementUserTokens(userId: string, deltaTokens: number): Promise<UserQuotaProfile>;

  // Chat Sessions & Message History (Module 4.1)
  listSessions(userId: string): Promise<SessionRecord[]>;
  createSession(userId: string, title: string): Promise<SessionRecord>;
  getSessionMessages(sessionId: string, userId: string, limit?: number): Promise<MessageRecord[]>;
  appendMessage(message: MessageRecord): Promise<MessageRecord>;

  // RAG Document Chunks & Vector Search (Module 4.3 & Module 5.4)
  searchDocumentChunks(
    userId: string,
    courseTag: string,
    queryEmbedding: number[],
    queryText: string,
    topK?: number
  ): Promise<DocumentChunkRecord[]>;

  insertDocumentWithChunks(
    userId: string,
    courseTag: string,
    fileName: string,
    chunks: DocumentChunkRecord[]
  ): Promise<string>; // Returns document_id (UUID)

  // Study Tools: Flashcards, Quizzes, and Pomodoro Focus Sessions (Module 7)
  saveFlashcards(
    userId: string,
    courseTag: string,
    topic: string,
    cards: FlashcardInputDTO[]
  ): Promise<FlashcardRecord[]>;
  listFlashcards(userId: string, courseTag: string): Promise<FlashcardRecord[]>;
  saveQuiz(userId: string, quiz: QuizPayload): Promise<QuizPayload>;
  upsertFocusSession(session: FocusSessionRecord): Promise<FocusSessionRecord>;

  // Tool Audit Logging (Module 5.3)
  logToolExecution(logEntry: ToolExecutionLog): Promise<void>;

  // Obsidian Knowledge Graph / Dot Map (Module 6)
  upsertGraphNodesAndEdges(
    userId: string,
    nodes: GraphNode[],
    edges: GraphEdge[]
  ): Promise<void>;
  getKnowledgeSubgraph(userId: string, courseTag: string): Promise<JSONCanvasExport>;
}

// ============================================================================
// PORT 2: ICachePort (Implemented by Redis/Infra Team / Mocked in 1.6)
// Purpose: Fast temporary memory for recent chat messages and rate limiting.
// ============================================================================
export interface ICachePort {
    ping(): Promise<boolean>;

    // Fast sliding-window chat history (Module 4.1)
    getRecentMessages(sessionId: string): Promise<MessageRecord[] | null>;
    setRecentMessages(
        sessionId: string,
        messages: MessageRecord[],
        ttlSeconds?: number
    ): Promise<void>;

    // Request Rate Limiter counter (Module 3.3)
    incrementRateLimit(key: string, windowSeconds: number): Promise<number>;
}

// ============================================================================
// PORT 3: IAIClientPort (Implemented by AI Team / Mocked in 1.6)
// Purpose: Connects to the LLM (OpenAI / Gemini) for streaming chat and RAG embeddings.
// ============================================================================
export interface IAIClientPort {
    ping(): Promise<boolean>;

    // Streams one turn of the AI agent loop (yields text deltas or tool call requests)
    streamChatStep(
        messages: MessageRecord[],
        tools: PublicToolSchema[],
        maxTokens?: number
    ): AsyncIterable<AIStreamChunk>;

    // Converts text strings into vector numbers for RAG search
    generateEmbeddings(texts: string[]): Promise<number[][]>;
}

// ============================================================================
// PORT 4: IExternalResourcePort (Implemented in Module 8 / Mocked in 1.6)
// Purpose: Fetches external papers (OpenAlex), definitions (MediaWiki), and YouTube videos.
// ============================================================================
export interface IExternalResourcePort {
    searchAcademicPapers(query: string, limit?: number): Promise<Record<string, unknown>[]>;
    fetchConceptSummary(concept: string): Promise<string | null>;
    searchLearningVideos(topic: string, limit?: number): Promise<Record<string, unknown>[]>;
}