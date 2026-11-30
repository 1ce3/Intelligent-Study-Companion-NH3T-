/**
 * Module 5 tool: `record_learning_note`
 * Lets the AI append a short observation about the learner to the active notebook's Notes (course_notes).
 * Registered from server.js with `toolRegistry.registerTool(LEARNING_NOTE_TOOL_SCHEMA, createLearningNoteHandler(storage))`.
 *
 * Rules (enforced here, not trusted to the model):
 *   - only inside a course notebook (General has no notes), only the signed-in user's own course;
 *   - only when memory is enabled for that course (storage.addCourseNote re-checks this in the same statement);
 *   - text is trimmed, 1–500 chars; at most MAX_NOTES_PER_COURSE notes per course.
 */

export const LEARNING_NOTE_KINDS = Object.freeze(['concept', 'preference', 'milestone', 'learning_style']);
export const MAX_NOTE_CHARS = 500;
export const MAX_NOTES_PER_COURSE = 200;

export const LEARNING_NOTE_TOOL_SCHEMA = Object.freeze({
  name: 'record_learning_note',
  description:
    'Save one short, durable observation about the learner in the current notebook so future chats can adapt. ' +
    'Use for: a concept they mastered or struggle with (concept), how they like to be taught (preference), ' +
    'a milestone they reached (milestone), or how they learn best (learning_style). ' +
    'Do not record trivia, secrets, or anything the learner asked you not to remember. One fact per call.',
  parameters: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: [...LEARNING_NOTE_KINDS], description: 'Category of the observation.' },
      text: { type: 'string', description: `The observation, one sentence, at most ${MAX_NOTE_CHARS} characters.` },
    },
    required: ['kind', 'text'],
    additionalProperties: false,
  },
});

/** @param {Object} storage - storage port with getCourseByName / listCourseNotes / addCourseNote */
export function createLearningNoteHandler(storage) {
  return async function recordLearningNote(args, context) {
    const text = String(args.text || '').replace(/\s+/g, ' ').trim();
    if (!text) return { status: 'skipped', reason: 'Empty note.' };
    if (text.length > MAX_NOTE_CHARS) return { status: 'skipped', reason: `Note is longer than ${MAX_NOTE_CHARS} characters.` };
    if (!LEARNING_NOTE_KINDS.includes(args.kind)) return { status: 'skipped', reason: 'Unknown kind.' };

    const courseTag = context.courseTag;
    if (!courseTag || String(courseTag).toUpperCase() === 'GENERAL') {
      return { status: 'skipped', reason: 'Notes are only kept inside a course notebook.' };
    }
    const course = await storage.getCourseByName(context.userId, courseTag);
    if (!course) return { status: 'skipped', reason: 'This notebook is not saved for the learner.' };
    if (!course.memory_enabled) return { status: 'skipped', reason: 'The learner turned memory off for this notebook.' };

    const existing = await storage.listCourseNotes(context.userId, course.course_id, MAX_NOTES_PER_COURSE);
    if (existing.length >= MAX_NOTES_PER_COURSE) return { status: 'skipped', reason: 'This notebook already has the maximum number of notes.' };
    if (existing.some((n) => n.text.toLowerCase() === text.toLowerCase())) return { status: 'skipped', reason: 'Already noted.' };

    const note = await storage.addCourseNote(context.userId, course.course_id, { kind: args.kind, text });
    return note ? { status: 'recorded', note } : { status: 'skipped', reason: 'Memory is off for this notebook.' };
  };
}
