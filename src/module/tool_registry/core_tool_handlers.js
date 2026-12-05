/**
 * Module 5.4: Core Tool Handlers & Plug-and-Play Tool Registry
 * Path: src/modules/tool_registry/core_tool_handlers.js
 *
 * Responsibilities:
 * 1. Implement the 4 mandatory blueprint tool handlers (`search_study_materials`,
 *    `create_flashcards`, `generate_practice_quiz`, `manage_focus_session`) plus the
 *    3 brainstorm tool handlers (`export_dot_map`, `generate_study_roadmap`, `start_study_minigame`).
 * 2. Expose `createToolRegistry({ storagePort, aiClientPort, knowledgeGraphEngine, studyGamificationEngine, timeoutMs })`
 *    which provides the exact `{ getPublicToolSchemas, registerTool, executeToolSafely, getAuditLogs }`
 *    interface consumed by Module 4 (`agent_runner_loop.js`).
 */

import {
  CORE_TOOL_NAMES,
  DEFAULT_PUBLIC_TOOL_SCHEMAS,
  ARCHIVED_TOOL_SCHEMAS,
  sanitizePublicToolSchema,
  validateAndSanitizeToolArgs,
} from './schema_catalog.js';
import {
  DEFAULT_TOOL_TIMEOUT_MS,
  executeInSandbox,
} from './sandbox_executor.js';
import { createToolAuditLogger } from './tool_audit_logger.js';
import { isAllowedExternalUrl } from '../security/guardrails.js';
import { verifyPracticeQuizPayload } from '../security/hallucination_checker.js';
import { buildAdaptiveLearnerProfile } from '../adaptive/learner_profile.js';
import { groundLessons, layoutRoadmap, loadRoadmapMaterial, MIN_LESSONS } from '../roadmap/roadmap_generator.js';
import { compressChunkForQuery } from '../rag/text_compressor.js';
import { randomUUID } from 'node:crypto';

/**
 * Creates the default handler functions for the 4 core blueprint tools + 3 extended brainstorm tools.
 * Each handler receives `(sanitizedArgs, internalContext)` where `internalContext.userId` is guaranteed
 * to come from the verified server JWT session.
 *
 * @param {Object} deps
 * @param {Object} deps.storagePort - Database adapter
 * @param {Object} [deps.aiClientPort=null] - Optional AI adapter (for query embeddings in RAG search)
 * @param {Object} [deps.knowledgeGraphEngine=null] - Optional Module 6 engine for dot-map & roadmaps
 * @param {Object} [deps.studyGamificationEngine=null] - Optional Module 7 engine for SRS, quizzes, minigames & Pomodoro
 * @returns {Object<string, Function>} Map of `toolName -> async (args, context) => result`
 */
export function createCoreToolHandlers({
  storagePort,
  featureStore = null,
  aiClientPort = null,
  knowledgeGraphEngine = null,
  studyGamificationEngine = null,
} = {}) {
  return {
    /**
     * Tool 1: `search_study_materials`
     * Input: `{ course_tag: str, query: str, top_k: int }`
     * Action: Searches uploaded chunks (filtered by `context.sourceIds` when set) via featureStore and/or storagePort.
     */
    async [CORE_TOOL_NAMES.SEARCH_STUDY_MATERIALS](args, context) {
      const courseTag = context.courseTag || args.course_tag || 'GENERAL'   // notebook của chat thắng: mô hình hay viết sai tên (bỏ "[...]");
      const topK = Math.min(10, Math.max(1, Number(args.top_k ?? 4)));
      const sourceIds = Array.isArray(context.sourceIds) && context.sourceIds.length ? context.sourceIds : null;

      let queryEmbedding = null;
      if (aiClientPort && typeof aiClientPort.generateEmbeddings === 'function') {
        const embeddings = await aiClientPort.generateEmbeddings([args.query]);
        if (Array.isArray(embeddings) && embeddings.length > 0) {
          queryEmbedding = embeddings[0];
        }
      }

      let rawChunks = [];
      if (featureStore && typeof featureStore.searchSourceChunks === 'function') {
        rawChunks = await featureStore.searchSourceChunks({
          userId: context.userId,
          courseTag,
          queryText: args.query,
          queryEmbedding,
          sourceIds,
          topK,
        });
      }
      if (rawChunks.length === 0 && storagePort && typeof storagePort.searchDocumentChunks === 'function') {
        rawChunks = await storagePort.searchDocumentChunks({
          userId: context.userId,
          courseTag,
          queryText: args.query,
          queryEmbedding,
          sourceIds,
          topK,
        });
      }

      const normalizedChunks = (Array.isArray(rawChunks) ? rawChunks : []).map((c) => {
        const rawText = String(c.excerpt ?? c.content_text ?? '').normalize('NFC').trim();
        // Extractive query-focused compression (~480 chars vs 1,500 chars/page -> ~68% fewer RAG tokens!)
        // `raw_excerpt` is kept internally for exact citation span alignment and stripped before LLM serialization.
        const compressed = compressChunkForQuery(rawText, args.query, { maxChars: 480 });
        return {
          chunk_id: c.chunk_id || c.id || null,
          source_id: c.source_id || null,   // để trích dẫn mở đúng tệp (cite_sources / khung xem)
          file: c.file || c.file_name || 'LectureNotes.pdf',
          page: Number(c.page ?? c.page_number ?? 1),
          excerpt: compressed,
          raw_excerpt: rawText.slice(0, 1500),
        };
      });

      return {
        course_tag: courseTag,
        query: args.query,
        chunks: normalizedChunks,
      };
    },

    /**
     * Tool 2: `create_flashcards`
     * Input: `{ course_tag: str, topic: str, cards: [{ front, back, difficulty }] }`
     * Action: Schedules initial review timestamps (via Module 7 if attached) and inserts into `flashcards` table.
     */
    async [CORE_TOOL_NAMES.CREATE_FLASHCARDS](args, context) {
      const courseTag = context.courseTag || args.course_tag || 'GENERAL'   // notebook của chat thắng: mô hình hay viết sai tên (bỏ "[...]");
      const rawCards = Array.isArray(args.cards) ? args.cards : [];

      let preparedCards = rawCards.map((card, idx) => ({
        id: card.id || `fc_${Date.now()}_${idx + 1}`,
        front: String(card.front || '').trim(),
        back: String(card.back || '').trim(),
        difficulty: card.difficulty || 'medium',
        next_review_at: card.next_review_at || new Date().toISOString(),
      }));

      // Delegate initial SRS scheduling to Module 7 if connected
      if (
        studyGamificationEngine &&
        typeof studyGamificationEngine.prepareFlashcardDeck === 'function'
      ) {
        preparedCards = await studyGamificationEngine.prepareFlashcardDeck({
          userId: context.userId,
          courseTag,
          topic: args.topic,
          cards: preparedCards,
        });
      }

      if (storagePort && typeof storagePort.saveFlashcards === 'function') {
        // Storage contract (core_contracts IStoragePort): positional args + FlashcardInputDTO { front_text, back_text }
        const saved = await storagePort.saveFlashcards(
          context.userId,
          courseTag,
          args.topic,
          preparedCards.map((c) => ({ front_text: c.front, back_text: c.back, difficulty: c.difficulty }))
        );
        if (Array.isArray(saved) && saved.length > 0) {
          preparedCards = saved.map((c, idx) => ({
            id: c.id || c.card_id || preparedCards[idx]?.id || `fc_${idx + 1}`,
            front: c.front || c.front_text || preparedCards[idx]?.front,
            back: c.back || c.back_text || preparedCards[idx]?.back,
            difficulty: c.difficulty || preparedCards[idx]?.difficulty || 'medium',
          }));
        }
      }

      if (featureStore && typeof featureStore.saveFlashcards === 'function') {
        await featureStore.saveFlashcards(context.userId, courseTag, args.topic, preparedCards).catch(() => {});
      }

      return {
        course_tag: courseTag,
        topic: args.topic,
        cards: preparedCards,
        ui_widget: {
          widget_type: 'flashcard_deck',
          topic: args.topic,
          course_tag: courseTag,
          cards: preparedCards,
        },
      };
    },

    /**
     * Tool 3: `generate_practice_quiz`
     * Input: `{ topic: str, questions: [{ question, options[], answer_index, explanation }] }`
     * Action: Saves quiz payload to DB and returns interactive `practice_quiz` widget event.
     */
    async [CORE_TOOL_NAMES.GENERATE_PRACTICE_QUIZ](args, context) {
      const quizId = `quiz_${Date.now()}`;
      const courseTag = context.courseTag || 'GENERAL';
      let adaptiveMeta = null;
      if (featureStore && typeof featureStore.getCourseMasteryMap === 'function' && context.userId) {
        const mMap = await featureStore.getCourseMasteryMap(context.userId, courseTag).catch(() => ({}));
        const entries = Object.values(mMap || {});
        if (entries.length) {
          const weak = entries.filter((r) => Number(r.p_known ?? 0.5) < 0.6).map((r) => r.title).slice(0, 3);
          const avg = entries.reduce((s, r) => s + Number(r.p_known ?? 0.5), 0) / entries.length;
          adaptiveMeta = {
            course_tag: courseTag,
            recommended_difficulty: avg < 0.45 ? 1 : avg <= 0.75 ? 2 : 3,
            targeted_weak_topics: weak,
          };
        }
      }

      const rawQuestions = (Array.isArray(args.questions) ? args.questions : []).map(
        (q, idx) => ({
          id: q.id || `q_${idx + 1}`,
          topic_id: q.topic_id || null,
          concept: q.concept || args.topic || courseTag,
          difficulty: q.difficulty ?? adaptiveMeta?.recommended_difficulty ?? 2,
          question: q.question,
          options: Array.isArray(q.options) ? q.options : [],
          answer_index: Number(q.answer_index ?? 0),
          explanation: q.explanation || '',
          ...(q.expected_value !== undefined ? { expected_value: q.expected_value } : {}),
          ...(q.verification_expression ? { verification_expression: q.verification_expression } : {}),
        })
      );

      // Layer 1 Hallucination Check: verify & auto-correct STEM/math quiz answer keys before saving!
      const { questions: verifiedQuestions, summary: verificationSummary } =
        verifyPracticeQuizPayload(rawQuestions);

      let quizPayload = {
        quiz_id: quizId,
        course_tag: courseTag,
        topic: args.topic,
        questions: verifiedQuestions.map((vq, idx) => ({
          ...vq,
          concept: rawQuestions[idx]?.concept || args.topic || courseTag,
          difficulty: rawQuestions[idx]?.difficulty ?? 2,
        })),
        verification: verificationSummary,
        ...(adaptiveMeta ? { adaptive_context: adaptiveMeta } : {}),
      };

      if (storagePort && typeof storagePort.saveQuiz === 'function') {
        const savedQuiz = await storagePort.saveQuiz(context.userId, quizPayload); // IStoragePort.saveQuiz(userId, quiz)
        if (savedQuiz && typeof savedQuiz === 'object') {
          quizPayload = { ...quizPayload, ...savedQuiz, questions: verifiedQuestions, verification: verificationSummary };
        }
      }

      const extraWidgets = [];
      if (verificationSummary.warning_count > 0 || verificationSummary.auto_corrected_count > 0) {
        extraWidgets.push({
          widget_type: 'hallucination_check',
          course_tag: context.courseTag || 'GENERAL',
          status: verificationSummary.status,
          rag_used: false,
          grounding_score: null,
          flags: verificationSummary.flags,
          summary:
            verificationSummary.warning_count > 0
              ? `Quiz verification flagged ${verificationSummary.warning_count} issue(s).`
              : `Subject Checker auto-corrected ${verificationSummary.auto_corrected_count} quiz answer key(s).`,
        });
      }

      return {
        ...quizPayload,
        ui_widget: {
          widget_type: 'practice_quiz',
          quiz_id: quizPayload.quiz_id,
          topic: quizPayload.topic,
          questions: quizPayload.questions,
          verification: verificationSummary,
        },
        ...(extraWidgets.length ? { extra_ui_widgets: extraWidgets } : {}),
      };
    },

    /**
     * Tool 4: `manage_focus_session`
     * Input: `{ action: "start"|"stop", duration_mins: int, task_label: str }`
     * Action: Logs session in `focus_sessions` table and emits Top-Bar Pomodoro `client_command`.
     */
    async [CORE_TOOL_NAMES.MANAGE_FOCUS_SESSION](args, context) {
      const action = args.action === 'stop' ? 'stop' : 'start';
      const durationMinutes = Math.max(1, Math.min(180, Number(args.duration_mins ?? 25)));
      const taskLabel = String(args.task_label || 'Focus Study Session').trim();

      if (
        studyGamificationEngine &&
        typeof studyGamificationEngine.manageFocusSession === 'function'
      ) {
        return await studyGamificationEngine.manageFocusSession({
          userId: context.userId,
          action,
          durationMinutes,
          taskLabel,
        });
      }

      const status = action === 'stop' ? 'completed' : 'active';
      // FocusSessionRecord (core_contracts): timer_id is a UUID primary key
      const sessionRecord = {
        timer_id: randomUUID(),
        user_id: context.userId,
        task_label: taskLabel,
        planned_minutes: durationMinutes,
        completed_minutes: action === 'stop' ? durationMinutes : 0,
        status,
        started_at: new Date().toISOString(),
        ended_at: action === 'stop' ? new Date().toISOString() : null,
      };

      if (storagePort && typeof storagePort.upsertFocusSession === 'function') {
        const persisted = await storagePort.upsertFocusSession(sessionRecord);
        if (persisted && persisted.timer_id) {
          sessionRecord.timer_id = persisted.timer_id;
        }
      }

      const commandName = action === 'stop' ? 'stop_pomodoro' : 'start_pomodoro';
      return {
        action,
        session_timer_id: sessionRecord.timer_id,
        duration_minutes: durationMinutes,
        task_label: taskLabel,
        status,
        client_command: {
          command: commandName,
          session_timer_id: sessionRecord.timer_id,
          duration_minutes: durationMinutes,
          task_label: taskLabel,
        },
      };
    },

    /**
     * Extended Tool 5: `export_dot_map` (Obsidian JSON Canvas Knowledge Graph)
     */
    async [CORE_TOOL_NAMES.EXPORT_DOT_MAP](args, context) {
      const courseTag = context.courseTag || args.course_tag || 'GENERAL'   // notebook của chat thắng: mô hình hay viết sai tên (bỏ "[...]");

      if (knowledgeGraphEngine && typeof knowledgeGraphEngine.exportDotMap === 'function') {
        return await knowledgeGraphEngine.exportDotMap({
          userId: context.userId,
          courseTag,
          includeExternalResources: Boolean(args.include_external_resources ?? true),
        });
      }

      const subgraph =
        storagePort && typeof storagePort.getKnowledgeSubgraph === 'function'
          ? await storagePort.getKnowledgeSubgraph(context.userId, courseTag)
          : { nodes: [], edges: [] };

      return {
        course_tag: courseTag,
        nodes: subgraph?.nodes || [],
        edges: subgraph?.edges || [],
        ui_widget: {
          widget_type: 'dot_map_canvas',
          course_tag: courseTag,
          nodes: subgraph?.nodes || [],
          edges: subgraph?.edges || [],
        },
      };
    },

    /**
     * Extended Tool 6: `generate_study_roadmap` (Priority-Ranked Knowledge DAG)
     */
    // Chống bịa: mỗi bài phải có trích dẫn nguyên văn tìm thấy trong tệp của notebook; còn < MIN_LESSONS bài -> từ chối.
    // Lưu thành roadmap của notebook (giống nút "Build roadmap"), không phải sơ đồ tạm trong chat.
    async [CORE_TOOL_NAMES.GENERATE_STUDY_ROADMAP](args, context) {
      const course = featureStore && (await featureStore.getCourse(context.userId, context.courseTag || args.course_tag));
      if (!course) return { status: 'declined', message: 'Roadmaps belong to a notebook. Ask the student to open the notebook for this course first.' };
      const material = await loadRoadmapMaterial({ storage: storagePort, userId: context.userId, courseName: course.name });
      const { kept, dropped } = groundLessons(args.lessons || [], material);
      if (kept.length < MIN_LESSONS) {
        return {
          status: 'declined',
          message: `Only ${kept.length} lesson(s) could be traced to the notebook's files. Do not list lessons yourself. Tell the student to upload a syllabus, table of contents or lesson list, or to paste one in Overview › Roadmap › Build roadmap.`,
          dropped,
        };
      }
      const existingRoadmap = await featureStore.getNotebookRoadmap(context.userId, course.id).catch(() => null);
      const durationWeeks = args.days_until_exam && Number(args.days_until_exam) >= 1
        ? Math.max(1, Math.min(52, Math.ceil(Number(args.days_until_exam) / 7)))
        : null;
      const roadmap = layoutRoadmap({
        courseId: course.id,
        courseName: course.name,
        goal: args.topic || course.goal || '',
        durationWeeks,
        lessons: kept,
        origin: 'assistant_from_files',
        existingRoadmap,
      });
      const saved = await featureStore.saveNotebookRoadmap(context.userId, course.id, roadmap);
      if (knowledgeGraphEngine?.buildStudyRoadmap) {
        await knowledgeGraphEngine.buildStudyRoadmap({ userId: context.userId, courseTag: course.name, topic: saved.title, nodes: saved.lessons }).catch(() => {});
      }
      const nodes = saved.lessons.map((l) => ({ id: l.id, title: l.title, prerequisite_ids: l.prerequisite_ids, evidence: l.evidence }));
      return {
        status: 'saved',
        course_tag: course.name,
        lessons_saved: nodes.length,
        dropped,
        ui_widget: { widget_type: 'study_roadmap', course_tag: course.name, topic: saved.title, nodes, edges: saved.edges },
      };
    },

    /**
     * Active Tool: `set_session_checklist`
     * Creates the Level-3 in-session learning checklist for today's goal at the start of a chat.
     */
    async [CORE_TOOL_NAMES.SET_SESSION_CHECKLIST](args, context) {
      if (!featureStore || typeof featureStore.upsertSessionPlan !== 'function') {
        throw new Error('Feature store unavailable for session checklists.');
      }
      const courseTag = context.courseTag || args.course_tag || 'GENERAL'   // notebook của chat thắng: mô hình hay viết sai tên (bỏ "[...]");
      const sessionId = context.sessionId || `sess_${Date.now()}`;
      const rawSteps = Array.isArray(args.steps) ? args.steps : [];
      if (rawSteps.length === 0) {
        return { status: 'error', message: 'Checklist must include at least one step.' };
      }

      // Link to today's scheduled calendar event for this course/lesson if one exists
      let matchedEventId = null;
      if (typeof featureStore.listEvents === 'function') {
        const d = new Date();
        const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const evs = await featureStore.listEvents(context.userId);
        const hit = evs.find(
          (e) =>
            e.date === todayStr &&
            e.status !== 'done' &&
            e.kind === 'study' &&
            ((args.lesson_id && e.lesson_id === args.lesson_id) || e.course === courseTag)
        );
        if (hit) matchedEventId = hit.id;
      }

      const plan = await featureStore.upsertSessionPlan(context.userId, sessionId, {
        course_tag: courseTag,
        lesson_id: args.lesson_id || null,
        event_id: matchedEventId,
        goal_title: args.goal_title,
        items: rawSteps.slice(0, 10).map((s, idx) => ({
          id: String(s.id || `step_${idx + 1}`),
          title: String(s.title || `Step ${idx + 1}`).trim(),
          done: false,
        })),
      });

      return {
        ...plan,
        ui_widget: {
          widget_type: 'session_checklist',
          ...plan,
        },
      };
    },

    /**
     * Active Tool: `update_session_checklist`
     * Proposes a checklist item as ready for STUDENT confirmation (`pending_confirm: true`) instead of
     * silently assuming mastery and auto-ticking it. The step only turns `done: true` once the student clicks
     * "Got it" (or ticks it manually) via PATCH /api/sessions/:id/checklist/:stepId.
     */
    async [CORE_TOOL_NAMES.UPDATE_SESSION_CHECKLIST](args, context) {
      if (!featureStore || typeof featureStore.updateSessionChecklistItem !== 'function') {
        throw new Error('Feature store unavailable for session checklists.');
      }
      const sessionId = context.sessionId;
      if (!sessionId) {
        return { status: 'error', message: 'Missing active sessionId for checklist update.' };
      }

      let safeSummary = null;
      if (args.draft_summary && typeof args.draft_summary === 'object') {
        safeSummary = {
          lesson_title: String(args.draft_summary.lesson_title || '').trim(),
          main_theory: String(args.draft_summary.main_theory || '').trim(),
          formulas: Array.isArray(args.draft_summary.formulas)
            ? args.draft_summary.formulas.map(String).filter(Boolean).slice(0, 20)
            : [],
          ref_links: Array.isArray(args.draft_summary.ref_links)
            ? args.draft_summary.ref_links.map(String).filter((u) => isAllowedExternalUrl(u))
            : [],
          tags: Array.isArray(args.draft_summary.tags)
            ? [...new Set(args.draft_summary.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 10)
            : [],
        };
      }

      const proposeDone = args.done !== false;
      const plan = await featureStore.updateSessionChecklistItem(context.userId, sessionId, {
        stepId: args.step_id,
        ...(proposeDone ? { pendingConfirm: true } : { done: false, pendingConfirm: false }),
        draftSummary: safeSummary,
      });

      if (!plan) {
        return { status: 'error', message: `Checklist or step "${args.step_id}" not found for this session.` };
      }

      const targetStep = plan.items.find((i) => String(i.id) === String(args.step_id));
      const alreadyDone = Boolean(targetStep?.done);

      return {
        ...plan,
        awaiting_user_confirmation: proposeDone && !alreadyDone,
        note_for_assistant: proposeDone && !alreadyDone
          ? `Step "${targetStep?.title || args.step_id}" is now marked pending student confirmation. Ask the student to click "Got it" on the checklist once they feel confident, or "Not yet" if they want more practice.`
          : undefined,
        ui_widget: {
          widget_type: 'session_checklist',
          ...plan,
        },
      };
    },

    /**
     * Active Tool: `complete_roadmap_lesson`
     * Confirms lesson completion -> ticks off roadmap lesson + saves structured summary note
     * (main_theory, formulas, ref_links, subject tags) + updates Knowledge Graph.
     */
    async [CORE_TOOL_NAMES.COMPLETE_ROADMAP_LESSON](args, context) {
      const courseTag = context.courseTag || args.course_tag || 'GENERAL'   // notebook của chat thắng: mô hình hay viết sai tên (bỏ "[...]");
      const lessonId = String(args.lesson_id || '').trim();
      const title = String(args.lesson_title || 'Lesson Summary').trim();
      const mainTheory = String(args.main_theory || '').trim();
      const formulas = Array.isArray(args.formulas) ? args.formulas.map(String).filter(Boolean) : [];
      const refLinks = Array.isArray(args.ref_links)
        ? args.ref_links.map(String).filter((u) => isAllowedExternalUrl(u))
        : [];
      const tags = Array.isArray(args.tags)
        ? [...new Set(args.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))]
        : [courseTag.toLowerCase()];

      const formattedText = [
        `## ${title}`,
        '',
        '### Main Theory',
        mainTheory,
        formulas.length ? `\n### Key Formulas\n${formulas.map((f) => `- \`${f}\``).join('\n')}` : '',
        refLinks.length ? `\n### Reference Links\n${refLinks.map((u) => `- ${u}`).join('\n')}` : '',
      ].filter(Boolean).join('\n');

      let savedNote = null;
      let tickedLesson = null;

      if (featureStore && typeof featureStore.createNote === 'function') {
        savedNote = await featureStore.createNote(context.userId, {
          notebook_id: courseTag,
          course: courseTag,
          title,
          text: formattedText,
          main_theory: mainTheory,
          formulas,
          ref_links: refLinks,
          tags,
          chat_id: context.sessionId || null,
          lesson_id: lessonId,
          is_finalized: true,
        });
      }

      if (featureStore && typeof featureStore.updateRoadmapLessonStatus === 'function') {
        const ack = await featureStore.updateRoadmapLessonStatus(context.userId, courseTag, lessonId, {
          status: 'done',
          summaryNoteId: savedNote?.id || null,
        });
        tickedLesson = ack?.lesson || null;
      }

      if (knowledgeGraphEngine && typeof knowledgeGraphEngine.ingestNodeWithAutoLinks === 'function') {
        await knowledgeGraphEngine.ingestNodeWithAutoLinks({
          userId: context.userId,
          courseTag,
          node: {
            id: savedNote ? `note_${savedNote.id}` : `lesson_${lessonId}`,
            node_type: 'note',
            title,
            content: `${mainTheory} ${formulas.join(' ')}`,
            tags,
            mastery_score: 0.75,
          },
        }).catch(() => {});
      }

      let adaptiveNext = null;
      if (featureStore) {
        const profile = await buildAdaptiveLearnerProfile({
          userId: context.userId,
          courseTag,
          featureStore,
          storagePort,
          knowledgeGraphEngine,
        }).catch(() => null);
        if (profile) {
          adaptiveNext = {
            adaptive_strategy: profile.adaptive_strategy,
            weak_topics: profile.weak_topics,
            next_recommended_lesson: profile.next_recommended_lesson,
            next: profile.next,
          };
        }
      }

      return {
        acknowledged: true,
        course_tag: courseTag,
        lesson_id: lessonId,
        lesson_ticked: Boolean(tickedLesson),
        summary_note: savedNote,
        adaptive_next: adaptiveNext,
        ui_widget: {
          widget_type: 'lesson_completed',
          course_tag: courseTag,
          lesson_id: lessonId,
          lesson_title: title,
          summary_note_id: savedNote?.id || null,
          tags,
          formulas,
          ref_links: refLinks,
          adaptive_next: adaptiveNext,
        },
      };
    },

    /**
     * Extended Tool 7 (Archived): `start_study_minigame`
     */
    async [CORE_TOOL_NAMES.START_STUDY_MINIGAME](args, context) {
      if (
        studyGamificationEngine &&
        typeof studyGamificationEngine.startStudyMinigame === 'function'
      ) {
        return await studyGamificationEngine.startStudyMinigame({
          userId: context.userId,
          courseTag: args.course_tag,
          topic: args.topic,
          gameType: args.game_type || 'speed_match',
        });
      }

      const gameState = {
        game_id: `game_${Date.now()}`,
        course_tag: args.course_tag,
        topic: args.topic,
        game_type: args.game_type || 'speed_match',
        streak_multiplier: 1,
        time_limit_seconds: 60,
      };

      return {
        ...gameState,
        ui_widget: {
          widget_type: 'minigame_card',
          game_type: gameState.game_type,
          state: gameState,
        },
      };
    },
  };
}

/**
 * Factory that creates the complete Module 5 Tool Registry instance.
 * Plugs directly into Module 4's `runAgentChatTurn({ ..., toolRegistry })`.
 *
 * @param {Object} options
 * @param {Object} options.storagePort - Database adapter
 * @param {Object} [options.aiClientPort=null] - AI adapter for query embeddings
 * @param {Object} [options.knowledgeGraphEngine=null] - Module 6 adapter
 * @param {Object} [options.studyGamificationEngine=null] - Module 7 adapter
 * @param {number} [options.timeoutMs=DEFAULT_TOOL_TIMEOUT_MS] - Per-tool timeout (default 5000ms)
 * @returns {Object} ToolRegistry instance
 */
export function createToolRegistry({
  storagePort,
  featureStore = null,
  aiClientPort = null,
  knowledgeGraphEngine = null,
  studyGamificationEngine = null,
  timeoutMs = DEFAULT_TOOL_TIMEOUT_MS,
  includeArchivedTools = false,
  allowArchivedExecution = true,
} = {}) {
  const schemasMap = new Map();
  const archivedSchemasMap = new Map();
  const handlersMap = new Map();
  const auditLogger = createToolAuditLogger(storagePort);

  const defaultHandlers = createCoreToolHandlers({
    storagePort,
    featureStore,
    aiClientPort,
    knowledgeGraphEngine,
    studyGamificationEngine,
  });

  const activeSchemas = includeArchivedTools
    ? [...DEFAULT_PUBLIC_TOOL_SCHEMAS, ...ARCHIVED_TOOL_SCHEMAS]
    : DEFAULT_PUBLIC_TOOL_SCHEMAS;

  for (const schema of activeSchemas) {
    const cleanSchema = sanitizePublicToolSchema(schema);
    schemasMap.set(cleanSchema.name, cleanSchema);
    if (defaultHandlers[cleanSchema.name]) {
      handlersMap.set(cleanSchema.name, defaultHandlers[cleanSchema.name]);
    }
  }
  if (!includeArchivedTools && allowArchivedExecution) {
    for (const schema of ARCHIVED_TOOL_SCHEMAS) {
      const cleanSchema = sanitizePublicToolSchema(schema);
      archivedSchemasMap.set(cleanSchema.name, cleanSchema);
      if (defaultHandlers[cleanSchema.name]) {
        handlersMap.set(cleanSchema.name, defaultHandlers[cleanSchema.name]);
      }
    }
  }

  return {
    /**
     * Registers a new tool or overrides an existing tool handler without touching Module 4.
     * Automatically strips `user_id` from the public schema.
     *
     * @param {Object} schemaDef - { name, description, parameters }
     * @param {Function} handlerFn - `async (sanitizedArgs, internalContext) => Object`
     */
    registerTool(schemaDef, handlerFn) {
      const cleanSchema = sanitizePublicToolSchema(schemaDef);
      if (typeof handlerFn !== 'function') {
        throw new Error(`registerTool("${cleanSchema.name}") requires a handler function.`);
      }
      schemasMap.set(cleanSchema.name, cleanSchema);
      handlersMap.set(cleanSchema.name, handlerFn);
    },

    /**
     * Returns the array of public JSON schemas exposed to the AI Team (`user_id` excluded).
     * @returns {Array<Object>}
     */
    getPublicToolSchemas() {
      return Array.from(schemasMap.values());
    },

    /**
     * Validates arguments, injects server-side `userId`, runs the tool handler inside the 5-second
     * timeout sandbox, and writes an audit record to `tool_executions`.
     *
     * @param {string} toolName
     * @param {Object} rawArgs - LLM-provided arguments
     * @param {Object} context - Server-side context `{ userId, sessionId, courseTag, toolCallId }`
     * @returns {Promise<{ status: 'success'|'error', result: Object, latencyMs: number }>}
     */
    async executeToolSafely(toolName, rawArgs = {}, context = {}) {
      const schemaDef = schemasMap.get(toolName) || archivedSchemasMap.get(toolName);
      const handlerFn = handlersMap.get(toolName);

      if (!schemaDef || !handlerFn) {
        const notFoundPayload = {
          status: 'error',
          message: `Unknown tool "${toolName}".`,
        };
        await auditLogger.recordExecution({
          sessionId: context.sessionId || null,
          userId: context.userId || null,
          toolName,
          inputParams: rawArgs,
          outputPayload: notFoundPayload,
          status: 'failed',
          latencyMs: 0,
        });
        return {
          status: 'error',
          result: notFoundPayload,
          latencyMs: 0,
        };
      }

      // 1. Validate arguments and strip any hallucinated `user_id`
      const { valid, sanitizedArgs, errors } = validateAndSanitizeToolArgs(schemaDef, rawArgs);
      if (!valid) {
        const validationErrorPayload = {
          status: 'error',
          message: `Invalid tool arguments for "${toolName}": ${errors.join(' ')}`,
        };
        await auditLogger.recordExecution({
          sessionId: context.sessionId || null,
          userId: context.userId || null,
          toolName,
          inputParams: sanitizedArgs,
          outputPayload: validationErrorPayload,
          status: 'failed',
          latencyMs: 0,
        });
        return {
          status: 'error',
          result: validationErrorPayload,
          latencyMs: 0,
        };
      }

      // 2. Run inside the 5-second timeout sandbox with verified server-side userId
      const sandboxOutcome = await executeInSandbox({
        toolName,
        handlerFn,
        sanitizedArgs,
        context,
        timeoutMs: context.timeoutMs ?? timeoutMs,
      });

      // 3. Record telemetry in `tool_executions` audit log
      await auditLogger.recordExecution({
        sessionId: context.sessionId || null,
        userId: context.userId || null,
        toolName,
        inputParams: sanitizedArgs,
        outputPayload: sandboxOutcome.result,
        status: sandboxOutcome.status,
        latencyMs: sandboxOutcome.latencyMs,
      });

      return sandboxOutcome;
    },

    /**
     * Returns recent in-memory tool execution audit logs for testing and diagnostics.
     */
    getAuditLogs() {
      return auditLogger.getRecentAuditLogs();
    },
  };
}