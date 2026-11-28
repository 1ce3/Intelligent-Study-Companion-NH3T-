/**
 * Module 5.1: Public Tool Schema Catalog & Argument Validator
 * Path: src/modules/tool_registry/schema_catalog.js
 *
 * Responsibilities:
 * 1. Define strict JSON Schemas for the 4 core blueprint tools + 3 extended brainstorm tools
 *    (Obsidian Dot-Map, Study Roadmap, and Study Minigames).
 * 2. Enforce Mandatory Security Rule #1: NEVER include `user_id` or `userId` in any LLM-facing
 *    tool schema so the AI model cannot hallucinate or spoof another user's identity.
 * 3. Perform lightweight runtime validation and default-filling on LLM-supplied tool arguments
 *    before execution.
 */

export const CORE_TOOL_NAMES = Object.freeze({
  SEARCH_STUDY_MATERIALS: 'search_study_materials',
  CREATE_FLASHCARDS: 'create_flashcards',
  GENERATE_PRACTICE_QUIZ: 'generate_practice_quiz',
  EXPORT_DOT_MAP: 'export_dot_map',
  GENERATE_STUDY_ROADMAP: 'generate_study_roadmap',
  SET_SESSION_CHECKLIST: 'set_session_checklist',
  UPDATE_SESSION_CHECKLIST: 'update_session_checklist',
  COMPLETE_ROADMAP_LESSON: 'complete_roadmap_lesson',
  // Archived / deferred tools (kept behind opt-in flag)
  MANAGE_FOCUS_SESSION: 'manage_focus_session',
  START_STUDY_MINIGAME: 'start_study_minigame',
});

export const ARCHIVED_TOOL_SCHEMAS = Object.freeze([
  {
    name: CORE_TOOL_NAMES.MANAGE_FOCUS_SESSION,
    description:
      'Starts or stops a live Pomodoro focus session in the database and triggers the Top-Bar Pomodoro Timer in the frontend.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['start', 'stop'] },
        duration_mins: { type: 'integer', default: 25 },
        task_label: { type: 'string' },
      },
      required: ['action', 'task_label'],
      additionalProperties: false,
    },
  },
  {
    name: CORE_TOOL_NAMES.START_STUDY_MINIGAME,
    description:
      'Launches a motivational quick-study minigame card (speed_match, boss_quiz, or streak_challenge) in the UI.',
    parameters: {
      type: 'object',
      properties: {
        course_tag: { type: 'string' },
        topic: { type: 'string' },
        game_type: { type: 'string', enum: ['speed_match', 'boss_quiz', 'streak_challenge'], default: 'speed_match' },
      },
      required: ['course_tag', 'topic'],
      additionalProperties: false,
    },
  },
]);

/**
 * Canonical LLM-facing tool definitions (OpenAI / Gemini / MCP compatible JSON Schema).
 * Notice `user_id` is strictly omitted from all parameter schemas.
 */
export const DEFAULT_PUBLIC_TOOL_SCHEMAS = Object.freeze([
  {
    name: CORE_TOOL_NAMES.SEARCH_STUDY_MATERIALS,
    description:
      'Runs vector and keyword search on uploaded course lecture PDFs and study notes (`document_chunks` table) and returns page-cited excerpts.',
    parameters: {
      type: 'object',
      properties: {
        course_tag: {
          type: 'string',
          description: 'Course identifier tag (e.g. "CS301", "BIO102").',
        },
        query: {
          type: 'string',
          description: 'Search query or concept to look up in the lecture materials.',
        },
        top_k: {
          type: 'integer',
          description: 'Maximum number of relevant chunks to retrieve (1 to 10, default 4).',
          default: 4,
        },
      },
      required: ['course_tag', 'query'],
      additionalProperties: false,
    },
  },
  {
    name: CORE_TOOL_NAMES.CREATE_FLASHCARDS,
    description:
      'Saves a deck of study flashcards into PostgreSQL and renders an interactive Flip-Card Deck widget in the chat stream.',
    parameters: {
      type: 'object',
      properties: {
        course_tag: {
          type: 'string',
          description: 'Course identifier tag (e.g. "CS301").',
        },
        topic: {
          type: 'string',
          description: 'Topic title for the flashcard deck (e.g. "OS Deadlocks").',
        },
        cards: {
          type: 'array',
          description: 'List of flashcards with front question, back answer, and difficulty.',
          items: {
            type: 'object',
            properties: {
              front: { type: 'string', description: 'Question or prompt on the front of the card.' },
              back: { type: 'string', description: 'Answer or explanation on the back of the card.' },
              difficulty: {
                type: 'string',
                enum: ['easy', 'medium', 'hard'],
                default: 'medium',
              },
            },
            required: ['front', 'back'],
          },
        },
      },
      required: ['course_tag', 'topic', 'cards'],
      additionalProperties: false,
    },
  },
  {
    name: CORE_TOOL_NAMES.GENERATE_PRACTICE_QUIZ,
    description:
      'Saves a multiple-choice practice quiz to the database and renders an interactive Multiple-Choice Quiz widget in chat.',
    parameters: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description: 'Quiz topic title.',
        },
        questions: {
          type: 'array',
          description: 'Array of multiple-choice questions.',
          items: {
            type: 'object',
            properties: {
              question: { type: 'string' },
              options: {
                type: 'array',
                items: { type: 'string' },
                description: 'List of 2 to 6 answer choices.',
              },
              answer_index: {
                type: 'integer',
                description: '0-based index of the correct option in `options`.',
              },
              explanation: {
                type: 'string',
                description: 'Why the correct option is right and friendly clarification.',
              },
              expected_value: {
                type: 'string',
                description: 'Optional exact numeric/SI-unit truth (e.g. "500 N") for deterministic Subject Checker verification.',
              },
              verification_expression: {
                type: 'string',
                description: 'Optional pure math expression (e.g. "2 * (3 + 4)") to verify/auto-correct answer_index before saving.',
              },
            },
            required: ['question', 'options', 'answer_index', 'explanation'],
          },
        },
      },
      required: ['topic', 'questions'],
      additionalProperties: false,
    },
  },
  {
    name: CORE_TOOL_NAMES.EXPORT_DOT_MAP,
    description:
      'Generates an Obsidian-style JSON Canvas dot-map graph linking notes, chats, flashcards, and study resources for a course.',
    parameters: {
      type: 'object',
      properties: {
        course_tag: {
          type: 'string',
          description: 'Course identifier tag (e.g. "CS301").',
        },
        include_external_resources: {
          type: 'boolean',
          default: true,
        },
      },
      required: ['course_tag'],
      additionalProperties: false,
    },
  },
  {
    name: CORE_TOOL_NAMES.GENERATE_STUDY_ROADMAP,
    description:
      'Saves the lesson roadmap of the active notebook. Call ONLY when the student explicitly asks for a roadmap. ' +
      'First read the notebook files (search_study_materials) and take the lessons from the syllabus, table of contents or lesson list they contain, in their order. ' +
      'Each lesson needs "evidence": 5–25 words copied word for word from the file text. Lessons whose evidence is not in the files are dropped; ' +
      'with fewer than 3 the request is declined. Never invent lessons or topics.',
    parameters: {
      type: 'object',
      properties: {
        course_tag: { type: 'string' },
        topic: { type: 'string', description: 'The goal or title of the roadmap' },
        lessons: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              description: { type: 'string' },
              evidence: { type: 'string', description: 'Exact quote from the notebook files naming this lesson' },
              prerequisite_titles: { type: 'array', items: { type: 'string' } },
            },
            required: ['title', 'evidence'],
          },
        },
      },
      required: ['course_tag', 'lessons'],
      additionalProperties: false,
    },
  },
  {
    name: CORE_TOOL_NAMES.SET_SESSION_CHECKLIST,
    description:
      'Creates the ordered in-session learning checklist (3–5 concrete sub-steps) for today’s subject goal at the start of a learning chat.',
    parameters: {
      type: 'object',
      properties: {
        course_tag: { type: 'string', description: 'Notebook/course name (e.g. "OpenGL").' },
        lesson_id: { type: 'string', description: 'Active roadmap lesson ID (optional).' },
        goal_title: { type: 'string', description: 'Today’s session goal (e.g. "Week 1: Setting up & Display Triangle").' },
        steps: {
          type: 'array',
          description: 'Ordered checklist sub-steps to follow during this learning session.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Short step id (e.g. "step_1").' },
              title: { type: 'string', description: 'Concrete sub-step to teach and verify.' },
            },
            required: ['id', 'title'],
          },
        },
      },
      required: ['course_tag', 'goal_title', 'steps'],
      additionalProperties: false,
    },
  },
  {
    name: CORE_TOOL_NAMES.UPDATE_SESSION_CHECKLIST,
    description:
      'Ticks off a completed sub-step on the active session checklist. When the last item is checked off, the server automatically notifies the student with a confirmation banner above the chat bar asking if they want to tick off today’s goal.',
    parameters: {
      type: 'object',
      properties: {
        step_id: { type: 'string', description: 'Checklist step ID to mark done (e.g. "step_1").' },
        done: { type: 'boolean', default: true },
        draft_summary: {
          type: 'object',
          description: 'Optional structured summary to attach when ticking off the final step (saved once the student confirms).',
          properties: {
            lesson_title: { type: 'string' },
            main_theory: { type: 'string' },
            formulas: { type: 'array', items: { type: 'string' } },
            ref_links: { type: 'array', items: { type: 'string' } },
            tags: { type: 'array', items: { type: 'string' } },
          },
        },
      },
      required: ['step_id'],
      additionalProperties: false,
    },
  },
  {
    name: CORE_TOOL_NAMES.COMPLETE_ROADMAP_LESSON,
    description:
      'Confirms completion of a roadmap lesson, ticks it off on the notebook roadmap, and saves a structured lesson summary note (main theory, formulas, reference links, subject tags) into Notes & Knowledge Graph.',
    parameters: {
      type: 'object',
      properties: {
        course_tag: { type: 'string', description: 'Notebook/course name (e.g. "OpenGL", "Physics").' },
        lesson_id: { type: 'string', description: 'Roadmap lesson ID to tick off (e.g. "lesson_w1_d1").' },
        lesson_title: { type: 'string', description: 'Concise title of the completed lesson.' },
        main_theory: { type: 'string', description: 'Structured summary of the core theory learned.' },
        formulas: {
          type: 'array',
          items: { type: 'string' },
          description: 'Key formulas, equations, or syntax rules learned (optional).',
        },
        ref_links: {
          type: 'array',
          items: { type: 'string' },
          description: 'Approved HTTPS reference links to related resources (optional).',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Subject-based tags (e.g. ["graphics", "math", "opengl"]).',
        },
      },
      required: ['course_tag', 'lesson_id', 'lesson_title', 'main_theory'],
      additionalProperties: false,
    },
  },
]);

/**
 * Strips any forbidden identity keys (`user_id`, `userId`) from a tool schema definition
 * to guarantee Mandatory Rule #1 even when custom tools are registered dynamically.
 *
 * @param {Object} schemaDef - { name, description, parameters }
 * @returns {Object} Sanitized public tool schema
 */
export function sanitizePublicToolSchema(schemaDef) {
  if (!schemaDef || typeof schemaDef !== 'object' || !schemaDef.name) {
    throw new Error('Tool schema definition must include a valid `name` string.');
  }

  const rawParams = schemaDef.parameters || { type: 'object', properties: {}, required: [] };
  const cleanProps = { ...(rawParams.properties || {}) };
  delete cleanProps.user_id;
  delete cleanProps.userId;

  const cleanRequired = Array.isArray(rawParams.required)
    ? rawParams.required.filter((key) => key !== 'user_id' && key !== 'userId')
    : [];

  return {
    name: String(schemaDef.name),
    description: String(schemaDef.description || ''),
    parameters: {
      type: 'object',
      properties: cleanProps,
      required: cleanRequired,
      additionalProperties: Boolean(rawParams.additionalProperties ?? false),
    },
  };
}

/**
 * Validates and normalizes LLM-supplied arguments against a tool's schema definition,
 * stripping `user_id` / `userId` and filling schema defaults.
 *
 * @param {Object} schemaDef - Tool schema from catalog
 * @param {Object} rawArgs - Arguments object parsed from LLM tool_call
 * @returns {{ valid: boolean, sanitizedArgs: Object, errors: Array<string> }}
 */
export function validateAndSanitizeToolArgs(schemaDef, rawArgs = {}) {
  const errors = [];
  if (!schemaDef || !schemaDef.parameters) {
    return { valid: false, sanitizedArgs: {}, errors: ['Unknown tool schema.'] };
  }

  const argsObj = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? { ...rawArgs } : {};

  // Mandatory Rule #1: Strip any hallucinated user identity fields
  delete argsObj.user_id;
  delete argsObj.userId;

  const { properties = {}, required = [] } = schemaDef.parameters;

  // Apply defaults for omitted optional parameters
  for (const [propName, propSpec] of Object.entries(properties)) {
    if (argsObj[propName] === undefined && propSpec.default !== undefined) {
      argsObj[propName] = propSpec.default;
    }
  }

  // Check required fields
  for (const reqKey of required) {
    const val = argsObj[reqKey];
    if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
      errors.push(`Missing required parameter: "${reqKey}".`);
    }
  }

  // Check enum & basic type constraints
  for (const [propName, propSpec] of Object.entries(properties)) {
    const val = argsObj[propName];
    if (val === undefined || val === null) continue;

    if (propSpec.type === 'string' && typeof val !== 'string') {
      errors.push(`Parameter "${propName}" must be a string.`);
    } else if (propSpec.type === 'integer' && (!Number.isInteger(Number(val)) || typeof val === 'boolean')) {
      errors.push(`Parameter "${propName}" must be an integer.`);
    } else if (propSpec.type === 'array' && !Array.isArray(val)) {
      errors.push(`Parameter "${propName}" must be an array.`);
    }

    if (Array.isArray(propSpec.enum) && !propSpec.enum.includes(val)) {
      errors.push(`Parameter "${propName}" must be one of: ${propSpec.enum.join(', ')}.`);
    }
  }

  return {
    valid: errors.length === 0,
    sanitizedArgs: argsObj,
    errors,
  };
}