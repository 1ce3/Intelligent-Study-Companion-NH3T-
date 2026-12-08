# 01 Engineering Report: Intelligent Study Companion (NH3T)

**Course:** CSC10014 — Track A  
**Project:** Intelligent Study Companion (NH3T)  
**Document Type:** Comprehensive Engineering Report  
**Version:** 2.0  
**Date:** December 2026  

---

## Executive Summary

The **Intelligent Study Companion (NH3T)** is an adaptive academic planning and grounded AI tutoring platform built for university students. It unifies three fragmented workflows—time-budgeted study scheduling, document-grounded active recall, and cross-session concept mastery tracking—into a single cohesive system. By combining deterministic scheduling, strict security sandboxing, and a bounded tool-calling AI orchestrator, NH3T transforms raw student inputs (course deadlines, uploaded lecture PDFs, current mastery levels, and available free time) into an adaptive study plan and an interactive, citation-verified learning experience.

This report provides an exhaustive engineering analysis of NH3T across twelve core dimensions: **Problem Framing**, **Computational Thinking (CT) Reasoning**, **System Architecture**, **Data & Knowledge Design**, **Algorithms & Routing**, **Role of AI**, **Implementation**, **Risk Analysis**, **Evaluation**, **Known Errors**, **Limitations**, and **Future Roadmap**.

---

## 1. Problem Framing

### 1.1 Background and Academic Context
Modern university students operate in a high-cognitive-load environment characterized by concurrent coursework, overlapping assignment deadlines, dense multi-hundred-page lecture slides, and irregular weekly availability. Despite the proliferation of productivity and AI tools, students still rely on a fragmented toolchain:

1. **Static Calendars & Task Managers (e.g., Google Calendar, Notion, Todoist):** These tools excel at recording *when* a deadline occurs, but they are blind to *how much cognitive effort* a topic requires, *which prerequisites* must be mastered first, and *how a student's mastery evolves* over time.
2. **General-Purpose LLM Chatbots (e.g., ChatGPT, Claude):** While capable of explaining concepts, generic chatbots suffer from three structural flaws in an academic setting:
   - **Context Amnesia:** They do not persist a structured model of the student's courses, deadlines, or concept mastery across sessions.
   - **Unverified Citations (Hallucinations):** When asked about a specific lecture slide or textbook chapter, they frequently fabricate page numbers or misquote source text.
   - **Lack of Actionability:** They output passive walls of text rather than triggering structured study workflows (e.g., generating interactive flashcards, launching a Pomodoro focus timer, or updating a study roadmap).
3. **Isolated Active-Recall Tools (e.g., Anki, Quizlet):** These tools require significant manual effort to author cards and remain completely disconnected from the student's daily time budget and upcoming exam schedule.

### 1.2 Problem Statement
> *How can we engineer a unified, low-friction study companion that deterministically converts a student's deadlines, free time slots, and uploaded course materials into an adaptive study schedule, while providing a tool-augmented AI tutor whose explanations are strictly grounded in verifiable source citations—without compromising security, cost predictability, or offline/local testability?*

### 1.3 Engineering Objectives & Non-Functional Requirements
To address this problem, NH3T was designed around five non-functional requirements:
- **NFR-1 (Groundedness):** Every claim referencing uploaded student materials must be verifiable against the original document text and page number.
- **NFR-2 (Determinism at the Core):** Authentication, token quota enforcement, scheduling, and streak/gamification state transitions must be 100% deterministic and unit-testable.
- **NFR-3 (Zero-Build Simplicity & Portability):** The frontend must run as pure static HTML/CSS/JS without a complex bundler, and the backend must run on Node.js 22+ with minimal external dependencies.
- **NFR-4 (Graceful Degradation):** The system must remain functional in local development or offline environments via in-memory storage adapters and mock/fake LLM servers.
- **NFR-5 (Defense in Depth):** All AI-generated outputs (Markdown, SVG diagrams, tool arguments) and user-uploaded documents (PDFs) must be treated as untrusted inputs and sanitized at every boundary.

---

## 2. Computational Thinking (CT) Reasoning

The architecture of NH3T is a direct application of the four pillars of Computational Thinking: **Decomposition**, **Pattern Recognition**, **Abstraction**, and **Algorithm Design**.

### 2.1 Decomposition
Rather than building a monolithic chat endpoint that mixes HTTP handling, prompt engineering, database queries, and business logic, the system is decomposed into orthogonal, single-responsibility modules:

- **Presentation & Gateway (`Frontend/AI_study_assistant/`, `Frontend/shared/api.js`):** Handles UI rendering, Markdown/KaTeX math formatting, and isolates all network/mock communication behind a single API client.
- **HTTP & Security Boundary (`src/module/server.js`, `api_routes.js`, `session_auth.js`, `security/`):** Manages HTTP routing, `scrypt` password hashing, session token validation, and request sanitization.
- **Agent Orchestrator (`src/module/agent_orchestrator/`):** Manages the lifecycle of a chat turn—quota verification, session context hydration, prompt assembly, Server-Sent Events (SSE) streaming, and the bounded tool-calling loop.
- **Tool Registry & Sandbox (`src/module/tool_registry/`):** Encapsulates discrete AI capabilities (flashcards, quizzes, roadmaps, focus timers, citations, visuals, concept nodes) behind a uniform, timeout-enforced execution sandbox.
- **Knowledge & Retrieval (`src/module/rag/`, `knowledge_graph/`, `source_upload.js`):** Handles PDF/document ingestion, chunking, vector/keyword retrieval, and cross-session concept graph merging.
- **Adaptive Planning & Gamification (`src/module/adaptive/`, `planner/`, `roadmap/`, `streaks/`, `study_and_gamification/`):** Implements deterministic scheduling, review intervals, and streak tracking.

### 2.2 Pattern Recognition
Analysis of student study behavior revealed three recurring structural patterns:
1. **The Plan–Execute–Review Cycle:** Students consistently alternate between macro-planning (building a weekly roadmap), micro-execution (running 25-minute Pomodoro focus blocks), and active recall (testing themselves with flashcards and quizzes).
2. **Intent-to-Tool Mapping:** Natural language requests in study chat ("quiz me on chapter 3", "make a roadmap for finals", "start focus") map cleanly to structured, schema-validated tool invocations rather than free-form text generation.
3. **Swappable Infrastructure Adapters:** Both persistence (in-memory RAM vs. PostgreSQL + `pgvector`) and LLM inference (OpenAI, Gemini, Groq, Ollama, or `fake_openai_server.js`) follow identical behavioral contracts, enabling environment-driven swapping without touching domain logic.

### 2.3 Abstraction
- **Storage Contract Abstraction:** Domain modules never issue raw SQL queries directly; they interact with storage interfaces verified by contract test suites (`db/test_storage_contract.js`, `db/test_app_storage_contract.js`).
- **Unified LLM Interface:** The orchestrator communicates with an OpenAI-compatible `/v1/chat/completions` contract, abstracting away vendor-specific SDKs.
- **Tool Sandbox Abstraction:** Every AI-callable tool is wrapped in a single sandboxed executor that strips spoofed `user_id` fields, enforces a strict 5-second timeout, and redacts secrets before writing to audit logs.

### 2.4 Algorithm Design
Key algorithmic primitives were designed to guarantee safety, boundedness, and accuracy:
- **Bounded Agent Loop:** A hard `MAX_ITERATIONS = 5` circuit breaker prevents runaway tool-calling loops and unbounded token consumption.
- **Delimiter-Guarded RAG:** Retrieved document chunks are wrapped in explicit delimiters with closing-tag neutralization (`rag_delimiter_guard`) to prevent indirect prompt injection.
- **Normalized Quote Localization (`locateQuote`):** Case-insensitive, whitespace- and line-break-normalized matching with page-preference scoring ensures accurate PDF/document citations even when PDF text extraction introduces formatting artifacts.

---

## 3. System Architecture

NH3T is structured as a **layered, modular monolith** in Node.js (ES Modules) paired with a zero-build static frontend. This architecture avoids the operational overhead of microservices while preserving strict module boundaries.

```mermaid
flowchart TD
    subgraph Client ["Client Layer (Browser)"]
        UI["Frontend UI (HTML / CSS / JS)"]
        Gateway["API Gateway (Frontend/shared/api.js)"]
        UI --> Gateway
    end

    subgraph Edge ["HTTP & Security Layer"]
        Server["HTTP Server (server.js & api_routes.js)"]
        Auth["Session Auth (session_auth.js)"]
        Guard["Auth & Guardrails (auth_and_guardrails/)"]
        Server --> Auth
        Server --> Guard
    end

    subgraph Core ["Orchestration & Domain Layer"]
        Orch["Agent Orchestrator (agent_orchestrator/)"]
        Tools["Tool Registry & 5s Sandbox (tool_registry/)"]
        Planner["Adaptive Planner & Roadmap (adaptive/, planner/, roadmap/)"]
        KG["Knowledge Graph (knowledge_graph/)"]
        RAG["RAG & Citation Locator (rag/, source_upload.js)"]
        Orch --> Tools
        Tools --> KG
        Tools --> RAG
    end

    subgraph Infra ["Persistence & External Layer"]
        DB["Storage Adapter (RAM / PostgreSQL + pgvector)"]
        LLM["LLM Router (OpenAI / Gemini / Groq / Fake Server)"]
        Ext["External Hub (external_hub/)"]
    end

    Gateway -->|"HTTP / SSE (POST /api/v1/sessions/:id/chat)"| Server
    Server --> Orch
    Server --> Planner
    Server --> RAG
    Orch --> LLM
    Tools --> Ext
    Auth --> DB
    Planner --> DB
    KG --> DB
    RAG --> DB
```

### 3.1 Layer Responsibilities
1. **Client Layer (`Frontend/`):** Renders the study workspace, chat stream, Markdown/KaTeX equations, and interactive widgets (flashcards, quizzes, SVG visuals). When the backend is unreachable, `Frontend/shared/api.js` transparently serves mock responses labeled `"Fast"` or `"Balanced"`.
2. **HTTP & Security Layer (`src/module/server.js`, `api_routes.js`):** Parses incoming requests, validates session tokens, enforces rate/quota limits, and routes requests to the appropriate domain handler.
3. **Orchestration Layer (`src/module/agent_orchestrator/`):** Coordinates `POST /api/v1/sessions/:id/chat` using Server-Sent Events (SSE), streaming tokens and tool-execution status updates to the client in real time.
4. **Domain & Tool Layer:** Contains all study-specific business logic, isolated from HTTP and database internals.
5. **Persistence & External Layer:** Provides dual-mode storage (in-memory for zero-config local development; PostgreSQL + `pgvector` for production durability) and external material discovery.

---

## 4. Data and Knowledge Design

NH3T manages four distinct categories of data: **Relational State**, **Feature Store Preferences**, **Vectorized Document Chunks**, and a **Concept Knowledge Graph**.

### 4.1 Relational & Vector Schema (PostgreSQL + `pgvector`)
When `DATABASE_URL` is configured, `npm run db:setup` initializes the PostgreSQL schema:
- **Users & Authentication:** Stores `user_id`, email, and `scrypt`-hashed passwords (salted, never plaintext).
- **Sessions & Quotas:** Tracks active session tokens, expiration timestamps, and remaining token budgets per user.
- **Document Chunks:** Uploaded PDFs and notes are split into overlapping text chunks, each tagged with `file_id`, `page_number`, `chunk_index`, and a `pgvector` embedding for semantic similarity search.

### 4.2 Feature Store (`src/module/storage/`)
The Feature Store persists user-level study state across server restarts:
- **Persisted State:** Study preferences, daily time budgets, active roadmaps, and streak counters.
- **Security Boundary:** Verified by `storage/feature_store.test.js`, sensitive ephemeral credentials (such as third-party calendar OAuth tokens) are **explicitly excluded** from persistence to minimize blast radius if storage is compromised.
- **Failure Recovery:** Failed database writes reject the promise cleanly and are retried on subsequent write cycles without corrupting in-memory state.

### 4.3 Concept Knowledge Graph (`src/module/knowledge_graph/`)
Unlike flat chat histories, NH3T builds a persistent, cross-session **Knowledge Graph** for each student:
- **Nodes:** Represent academic concepts (e.g., *"Eigenvalues"*, *"Dynamic Programming"*), storing `concept_name`, `summary`, and `mastery_level`.
- **Edges:** Represent prerequisite or semantic links between concepts.
- **Cross-Chat Merging:** When a concept is revisited in a new chat session, the graph merges it with the existing node—updating `mastery_level` based on quiz/flashcard performance while preserving the canonical `summary`.

### 4.4 Evidence & Citation Data Model
To guarantee academic integrity, the `cite_sources` tool enforces a strict provenance model:
- Every retrieved chunk carries `{ source_id, page, text }`.
- When the LLM proposes a citation, `locateQuote` verifies the quote against the actual source text. Exact matches are highlighted; slightly misquoted strings fall back to the verified page number; citations referencing unknown or non-existent files are **dropped** before reaching the user.

---

## 5. Algorithms and Routing

### 5.1 Agent Runner Loop & Circuit Breaker (`agent_runner_loop`)
The chat orchestrator executes a deterministic state machine for every user message:

1. **Pre-Flight Quota Check (`checkRemainingTokens`):** Verifies that the user has remaining token budget. Exhausted users are immediately blocked with `HTTP 429 QuotaExceededError` before any LLM call is made.
2. **Context Hydration (`hydrateSessionContext`):** Attempts to load session history from the fast cache layer; if the cache (e.g., Redis) is down, it transparently falls back to PostgreSQL.
3. **Prompt Assembly & RAG Guard:** Retrieves relevant document chunks and wraps them using `rag_delimiter_guard`, neutralizing any closing XML/delimiter tags inside the document text to prevent prompt breakout.
4. **Bounded Iteration Loop (`MAX_ITERATIONS = 5`):**
   - Sends messages and tool schemas to the configured LLM endpoint.
   - If the LLM requests tool calls, each tool is executed inside the 5-second sandbox.
   - Tool outputs are appended to the message array, and the loop repeats.
   - If `MAX_ITERATIONS` (5) is reached, the circuit breaker halts execution and returns a safe summary.
5. **SSE Emission (`sse_stream_emitter`):** Formats tokens and events into valid SSE wire strings (`data: ...\n\n`) and safely ignores any writes attempted after the stream has closed.

### 5.2 LLM Routing (`llm_routing.test.js`)
NH3T decouples the orchestrator from any single AI vendor. Through environment configuration (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`) and request profiles (`Fast` vs. `Balanced`), the router can direct lightweight tasks (e.g., flashcard formatting) to faster/cheaper models and complex reasoning tasks to stronger models, or route to `dev_adapters/fake_openai_server.js` for deterministic offline testing.

### 5.3 Adaptive Scheduling & Roadmap Generation
- **Roadmap Generator (`src/module/roadmap/`):** Decomposes a target exam or project deadline into ordered study milestones weighted by topic difficulty and remaining days.
- **Adaptive Planner (`src/module/adaptive/`, `planner/`):** Maps milestones into the student's available free time slots, dynamically reprioritizing topics with lower `mastery_level` in the Knowledge Graph.

---

## 6. Role of AI

NH3T adopts a **"Deterministic Core, Probabilistic Edge"** philosophy. AI is used strictly where natural language understanding, synthesis, or pedagogical adaptation is required, while all system state, security, and scheduling invariants remain deterministic.

| System Capability | Execution Mode | Rationale |
| :--- | :--- | :--- |
| **Authentication & Quotas** | Deterministic (`scrypt`, HTTP 429) | Security and billing/quota limits cannot be probabilistic. |
| **Study Scheduling & Streaks** | Deterministic (`adaptive/`, `streaks/`) | Time-slot allocation and streak math must be predictable and reproducible. |
| **Flashcards, Quizzes, Roadmaps** | LLM + `zod` Schema Validation | AI generates pedagogical content; strict schemas enforce valid JSON structure. |
| **Visual Diagrams & Charts** | LLM + `sanitizeSvg` / `create_visual` | AI proposes chart/diagram data; deterministic sanitizer strips `<script>`, event handlers, and external links. |
| **Document Q&A** | RAG + `cite_sources` (`locateQuote`) | AI synthesizes explanations; deterministic string/page matching verifies every citation. |

---

## 7. Implementation

### 7.1 Technology Stack
- **Frontend:** Vanilla HTML5, CSS3, JavaScript (ES6+), custom Markdown + KaTeX renderer.
- **Backend:** Node.js 22+ (ES Modules), `zod` for runtime schema validation.
- **Database:** PostgreSQL + `pgvector` (optional; falls back to in-memory storage).
- **Testing:** Native `node:test` and `node:assert` (backend), plus `vm`-based DOM-free unit tests (frontend).

### 7.2 Tool Registry & Security Sandbox (`src/module/tool_registry/`)
The backend exposes 7+ AI-callable tools (including `cite_sources`, `create_visual`, `concept_tool`, flashcards, quizzes, roadmaps, and Pomodoro focus triggers). Every tool invocation passes through a unified sandbox:
1. **Identity Enforcement:** Any `user_id` supplied by the LLM in tool arguments is stripped and replaced with the authenticated session's `user_id`.
2. **Timeout Enforcement:** Each tool execution is bounded by a strict **5-second timeout**.
3. **Audit Redaction:** Tool inputs and outputs are logged for observability, with API keys and secrets automatically redacted.

---

## 8. Risk Analysis

| Risk Category | Specific Threat | Severity | Implemented Mitigation |
| :--- | :--- | :--- | :--- |
| **Prompt Injection** | Malicious instructions embedded in uploaded PDFs attempting to hijack the system prompt. | **High** | `rag_delimiter_guard` neutralizes closing tags and isolates retrieved chunks. |
| **Cross-Site Scripting (XSS)** | AI-generated Markdown or SVG containing `<script>` tags, `onload` handlers, or `javascript:` links. | **High** | Frontend escapes raw HTML and restricts links to `http(s)`; `sanitizeSvg` strips scripts, handlers, and external links. |
| **Privilege Escalation** | LLM tricked into passing another user's `user_id` to a tool call. | **High** | Tool sandbox strips spoofed `user_id` and injects the verified session `user_id`. |
| **Runaway Cost / DoS** | Infinite tool-calling loops or exhausted user quotas. | **Medium** | `MAX_ITERATIONS = 5` circuit breaker, 5s tool timeout, and `HTTP 429` quota gate. |
| **Secret Leakage** | API keys or session tokens written to console/audit logs. | **Medium** | Audit logger automatically redacts secrets; calendar tokens are never persisted. |
| **Infrastructure Outage** | Cache (Redis) or Database (PostgreSQL) unavailability. | **Medium** | `hydrateSessionContext` falls back to PostgreSQL; local dev falls back to RAM storage. |

---

## 9. Evaluation

To assess system correctness and reliability, we executed the repository's automated test suites directly in the workspace.

### 9.1 Frontend Test Suite (`node --test Frontend/tests/markdown.test.js`)
- **Result:** **6 / 6 tests passed (100%)** in ~280 ms.
- **Verified Behaviors:**
  - Headings, bold, italic, inline code, and horizontal rules.
  - Unordered, ordered, and indent-nested lists.
  - Inline (`$...$`) and display (`$$...$$`) KaTeX math rendering.
  - Price disambiguation (`$100` is not misparsed as math).
  - Tables and fenced code blocks.
  - XSS prevention (raw HTML escaped; only `http(s)` links permitted).

### 9.2 Backend Test Suite (`cd src/module && npm test`)
- **Result:** **28 / 36 tests passed**, **8 failed** due to missing optional npm packages (`pdfjs-dist` and `pg`) in the local environment.
- **Verified Passing Suites:**
  - **Agent Orchestrator:** `HTTP 429 QuotaExceededError` enforcement, PostgreSQL fallback on cache outage, `rag_delimiter_guard` tag neutralization, `sse_stream_emitter` wire formatting, and `MAX_ITERATIONS = 5` circuit breaker.
  - **Tool Registry & Sandbox:** Spoofed `user_id` stripping, 5-second timeout enforcement, secret redaction in audit logs, `locateQuote` normalization, `cite_sources` fallback/dropping, `sanitizeSvg` XSS stripping, and `create_visual` chart validation.
  - **Auth & Storage:** `scrypt` password hashing and token expiration (`session_auth`), restart persistence and calendar-token exclusion (`feature_store`), and cross-chat concept merging (`knowledge_graph`).

---

## 10. Known Errors & Failure Modes

1. **Missing Optional Dependencies (`ERR_MODULE_NOT_FOUND`):** In a fresh environment without `pdfjs-dist` and `pg` installed, 8 backend test files (`api_routes.test.js`, `run_server_tests.js`, `run_backend_e2e_tests.js`, `run_adaptive_tests.js`, `llm_routing.test.js`, and the `db/` Postgres contract tests) fail on import.
2. **Volatile In-Memory State:** When `DATABASE_URL` is unset, all user sessions, roadmaps, and knowledge graph nodes reside in RAM and are lost upon server restart.
3. **Partial Frontend-Backend Integration:** As documented in `docs/INTEGRATION.md`, only the **chat** endpoint (`POST /api/v1/sessions/:id/chat`) is currently wired to the live backend; auxiliary UI panels still rely on mock data in `Frontend/shared/api.js`.

---

## 11. Limitations

- **Single-Process Concurrency:** The Node.js backend runs as a single-process modular monolith; horizontal scaling across multiple instances requires externalizing all in-memory state to PostgreSQL/Redis.
- **PDF Extraction Scope:** Current ingestion relies on standard text extraction (`pdfjs-dist`) and does not support OCR for scanned lecture slides or complex multi-column academic table reconstruction.
- **Web-Only Delivery:** There is no native mobile application or offline-first local database sync (e.g., IndexedDB).

---

## 12. Roadmap

### Phase 1: Stabilization & Full Integration (Short-Term, 1–2 Months)
- Wire remaining frontend panels (Adaptive Planner, Flashcards, Streaks) to live backend endpoints, retiring mock fallbacks in `Frontend/shared/api.js`.
- Add graceful dependency guards or workspace-level `npm install` automation so all 36 backend tests pass out-of-the-box.

### Phase 2: Retrieval & Scheduling Intelligence (Mid-Term, 3–6 Months)
- Implement **Hybrid RAG** combining `pgvector` cosine similarity with BM25 keyword scoring for higher retrieval precision.
- Add **OCR support** for scanned PDFs and lecture slide images.
- Integrate two-way **Google Calendar / ICS sync** for automatic free-slot detection and **SM-2 / FSRS spaced-repetition** scheduling in `src/module/review/`.

### Phase 3: Scale & Continuous Evaluation (Long-Term, 6–12 Months)
- Build an automated **LLM-as-a-Judge & Citation Precision/Recall** evaluation harness for regression testing prompt and model changes.
- Support collaborative study groups with shared Knowledge Graphs and peer-reviewed flashcard decks.
