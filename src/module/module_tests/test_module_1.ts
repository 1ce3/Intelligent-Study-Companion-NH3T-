/**
 * FILE: src/test_module_1.ts
 * PURPOSE: Quick sanity check to verify all Module 1 contracts and mock adapters.
 */

import { randomUUID } from "node:crypto";
import {
  DocumentChunkRecordSchema,
  MessageRecordSchema,
  InMemoryStorageAdapter,
  InMemoryCacheAdapter,
  DeterministicMockAIAdapter,
  SSEWireSerializer,
  QuotaExceededError,
} from "../core_contracts/index.ts"; // (Remove .js if your tsconfig doesn't use it)

async function testModule1() {
  console.log("=== STARTING MODULE 1 TEST ===\n");

  // Initialize our fake RAM Database, Cache, and AI
  const db = new InMemoryStorageAdapter();
  const cache = new InMemoryCacheAdapter();
  const ai = new DeterministicMockAIAdapter();
  const userId = randomUUID();

  // 1. Test User Quota & Session Creation (Sub-Modules 1.1 & 1.6)
  const quota = await db.getUserQuota(userId);
  const session = await db.createSession(userId, "Calculus Derivatives Study");
  console.log(`1. Created Session: "${session.title}" for ${quota.email}`);

  // 2. Test Saving & Searching RAG Lecture Chunks
  const chunk = DocumentChunkRecordSchema.parse({
    document_id: randomUUID(),
    course_tag: "MATH12",
    file_name: "calculus_lecture_1.pdf",
    page_number: 5,
    content_text: "The chain rule formula states that dy/dx = dy/du * du/dx.",
  });
  await db.insertDocumentWithChunks(userId, "MATH12", "calculus_lecture_1.pdf", [chunk]);
  const searchHits = await db.searchDocumentChunks(userId, "MATH12", [0.1, 0.2], "chain rule formula");
  console.log(`2. RAG Search Hit (Score ${searchHits[0].similarity_score}): "${searchHits[0].content_text}"`);

  // 3. Test Mock AI Tool-Calling Stream
  const userMsg = MessageRecordSchema.parse({
    session_id: session.session_id,
    role: "user",
    content: "Please make a flashcard for derivatives",
  });
  await db.appendMessage(userMsg);
  await cache.setRecentMessages(session.session_id, [userMsg]);

  for await (const step of ai.streamChatStep([userMsg], [])) {
    console.log("3. Mock AI Stream Output:", step);
  }

  // 4. Test SSE Wire Protocol & Error Taxonomy (Sub-Modules 1.3 & 1.6)
  const ssePacket = SSEWireSerializer.clientCommand("start_pomodoro", { minutes: 25 });
  console.log("4. SSE Wire Packet Ready for Frontend:\n  ", ssePacket.trim());

  const sampleError = new QuotaExceededError(userId, quota.token_limit);
  console.log("5. Sample Error Envelope:", sampleError.envelope);

  console.log("\n=== ALL MODULE 1 CHECKS PASSED! ===");
}

testModule1();