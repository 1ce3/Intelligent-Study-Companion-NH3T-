/**
 * Backend records -> the view-models the screens were built on (src/data/mockStudyData.ts types).
 * Pure functions; the only non-backend input is per-notebook decoration (course code, colour, starter prompts),
 * which the backend does not store yet.
 */
import {
  buildCourseTemplate,
  deriveCourseCode,
  INITIAL_COURSES,
  type AdaptiveProfileView,
  type BookmarkView,
  type ChatHallucinationCheck,
  type CitationRef,
  type ChatInlineFlashcards,
  type ChatInlineQuiz,
  type ChatLessonCompleted,
  type ChatMessage,
  type ChatQuickCheck,
  type ChatSegment,
  type ChatSessionMeta,
  type ChatVisual,
  type ConceptNode,
  type CourseData,
  type CourseFile,
  type DashboardAnalyticsView,
  type DeadlineItem,
  type Flashcard,
  type LeaderboardGroupView,
  type PlanBlock,
  type QuizQuestion,
  type RecallHistoryView,
  type RecommendationView,
  type ReminderView,
  type ReviewQuestionView,
  type RoadmapStep,
  type SavedNote,
  type ScheduleStatusView,
  type SessionChecklistView,
  type SharedNoteItem,
  type StudyGroupView,
  type TimeSlotBand,
  type TodayTask,
} from '../data/mockStudyData';
import type {
  BeAdaptiveProfile,
  BeHistoryMessage,
  BeBookmark,
  BeChatMeta,
  BeCourse,
  BeDashboard,
  BeDraftItem,
  BeEvent,
  BeFlashcard,
  BeGraph,
  BeGraphNode,
  BeGroup,
  BeLeaderboardEntry,
  BeLesson,
  BeMemory,
  BeNote,
  BeRecallHistoryItem,
  BeRecommendation,
  BeReminder,
  BeReviewItem,
  BeScheduleStatus,
  BeSessionPlan,
  BeShare,
  BeSource,
  BeSourceContent,
  ChatFlashcards,
  ChatHallucinationPacket,
  ChatLessonCompletedPacket,
  ChatQuickCheckPacket,
  ChatQuiz,
  ChatVisualPacket,
  StudentPreferences,
} from './client';

const DAYS: PlanBlock['day'][] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s: string) => new Date(`${s}T00:00:00`);
export const conceptKey = (term: string) => term.trim().toLowerCase();

/** Decoration the backend does not store: taken from the demo course with the same name, else derived. */
function decorationFor(name: string, goal: string) {
  const demo = INITIAL_COURSES.find((c) => c.title.toLowerCase() === name.toLowerCase());
  const t = demo ?? buildCourseTemplate(name, goal);
  return {
    code: demo?.code ?? deriveCourseCode(name),
    // Keyword templates ("bio" → Cell Biology) only lend starter prompts; the subtitle is the student's own goal (A-21)
    subtitle: demo ? t.subtitle : goal.trim(),
    accentHue: t.accentHue,
    starterPrompts: t.starterPrompts,
  };
}

const ROADMAP_STATUS: Record<BeLesson['status'], RoadmapStep['status']> = {
  done: 'done',
  in_progress: 'in-progress',
  todo: 'up-next',
};
export const LESSON_STATUS: Record<RoadmapStep['status'], BeLesson['status']> = {
  done: 'done',
  'in-progress': 'in_progress',
  'up-next': 'todo',
};

export function toRoadmap(lessons: BeLesson[] = []): RoadmapStep[] {
  return lessons.map((l, i) => ({
    id: l.lesson_id || l.id || `lesson-${i + 1}`,
    week: l.schedule_label || `Step ${i + 1}`,
    title: l.title,
    summary: l.description || '',
    status: ROADMAP_STATUS[l.status] ?? 'up-next',
  }));
}

export function toScheduleStatus(st?: BeScheduleStatus | null): ScheduleStatusView | null {
  if (!st) return null;
  return {
    behind: Boolean(st.behind),
    suggestRegen: Boolean(st.suggest_regen),
    message: st.message || '',
    weeksBehind: st.weeks_behind,
    daysBehind: st.days_behind,
    missedSessionsCount: st.missed_sessions_count,
    missedDeadlinesCount: st.missed_deadlines_count,
    nextLessonTitle: st.next_lesson_title,
  };
}

export function toFile(src: BeSource, content: BeSourceContent | null): CourseFile {
  const pages = content?.pages || [];
  return {
    id: src.id,
    title: src.name,
    type: src.type,
    course: src.course ?? '',
    pages: src.pages,
    updated: src.type ? src.type.toUpperCase() : 'Uploaded',
    enabled: true,
    excerpts: pages.map((p) => {
      const [heading, ...rest] = p.text.split(/\n\s*\n/);
      return {
        page: p.page,
        heading: heading?.trim() || src.name,
        paragraphs: rest.map((x) => x.trim()).filter(Boolean),
      };
    }),
  };
}

export function toNote(n: BeNote): SavedNote {
  return {
    id: n.id,
    title: n.title,
    body: n.main_theory || n.text,
    source: n.tags?.includes('concept')
      ? 'Saved key idea'
      : n.tags?.includes('shared')
      ? 'Shared from Community'
      : 'Saved note',
    savedAt: n.created_at ? new Date(n.created_at).toLocaleDateString() : 'Just now',
  };
}

export function toFlashcard(c: BeFlashcard): Flashcard {
  const reps = c.repetitions ?? 0;
  const now = Date.now();
  const nextTs = c.next_review_at ? Date.parse(c.next_review_at) : 0;
  const isDue = !c.next_review_at || (Number.isFinite(nextTs) && nextTs <= now);
  const citation =
    c.source_citation ||
    (c.source_file ? (c.page != null ? `${c.source_file} · p. ${c.page}` : c.source_file) : '');
  return {
    id: c.id || c.card_id || '',
    front: c.front,
    back: c.back,
    hint: '',
    sourceLabel: citation || c.topic || c.course_tag || 'Flashcards',
    status: reps === 0 ? 'new' : (c.interval_days ?? 0) >= 3 ? 'got-it' : 'learning',
    difficulty: c.difficulty,
    intervalDays: c.interval_days,
    easeFactor: c.ease_factor,
    repetitions: reps,
    nextReviewAt: c.next_review_at ?? null,
    isDue,
  };
}

export function toQuiz(items: BeReviewItem[] = []): QuizQuestion[] {
  return items
    .filter((q) => q.type === 'mcq' && q.options?.length && typeof q.answer_index === 'number')
    .map((q) => ({
      id: q.id,
      prompt: q.question,
      options: q.options!,
      correctIndex: q.answer_index!,
      correctExplanation: q.explanation || 'Correct!',
      incorrectExplanation: `The answer is “${q.options![q.answer_index!]}”. ${q.explanation || ''}`.trim(),
    }));
}

export function toReviewQuestions(items: BeReviewItem[] = []): ReviewQuestionView[] {
  return items
    .filter((q) => q && typeof q.question === 'string')
    .map((q) => ({
      id: q.id,
      type: q.type,
      concept: q.concept || '',
      question: q.question,
      options: q.options,
      answerIndex: q.answer_index,
      answerBool: typeof q.answer === 'boolean' ? q.answer : undefined,
      expectedAnswer: q.expected_answer,
      terms: q.terms,
      meanings: q.meanings,
      connectAnswer: Array.isArray(q.answer) ? q.answer : undefined,
      explanation: q.explanation || '',
    }));
}

export function toRecallHistory(items: BeRecallHistoryItem[] = []): RecallHistoryView[] {
  return items.map((r) => ({
    id: r.id,
    created: r.created,
    course: r.course,
    form: r.form,
    count: r.count,
    score: r.score,
    total: r.total,
    percent: r.percent,
  }));
}

export function toBookmark(b: BeBookmark): BookmarkView {
  const snap = b.snapshot || {};
  const title =
    String(
      snap.title ||
        snap.term ||
        snap.front ||
        snap.question ||
        snap.name ||
        snap.topic ||
        `Saved ${b.kind}`
    );
  const preview =
    String(
      snap.preview ||
        snap.text ||
        snap.body ||
        snap.back ||
        snap.explanation ||
        snap.summary ||
        snap.url ||
        ''
    );
  return {
    id: b.id,
    kind: b.kind,
    refId: b.ref_id,
    title,
    preview,
    course: b.course || '',
    createdAt: b.created ? new Date(b.created).toLocaleDateString() : 'Just now',
    snapshot: snap,
  };
}

export function toAdaptiveProfile(be: BeAdaptiveProfile | null): AdaptiveProfileView | null {
  if (!be) return null;
  return {
    strategy: be.adaptive_strategy,
    confidence: be.confidence,
    recentReviewAvg: be.recent_review_avg,
    dueFlashcardsCount: be.due_flashcards_count,
    weakTopics: (be.weak_topics || []).map((t) => ({
      id: t.id,
      name: t.name,
      masteryScore: t.mastery_score,
      status: t.status,
      retention: t.retention,
    })),
    decayingTopics: (be.decaying_topics || []).map((t) => ({
      id: t.id,
      name: t.name,
      masteryScore: t.mastery_score,
      retention: t.retention,
    })),
    activeMisconceptions: (be.active_misconceptions || []).map((m) => ({
      concept: m.concept,
      type: m.type,
      detail: m.detail,
      count: m.count,
    })),
    thrivingTopics: (be.thriving_topics || []).map((t) => ({
      id: t.id,
      name: t.name,
      masteryScore: t.mastery_score,
      status: t.status,
    })),
    nextRecommendedLesson: be.next_recommended_lesson
      ? {
          lessonId: be.next_recommended_lesson.lesson_id,
          title: be.next_recommended_lesson.title,
          weekNumber: be.next_recommended_lesson.week_number,
        }
      : null,
    nextSuggestion: be.next || null,
  };
}

export function toRecommendations(items: BeRecommendation[] = []): RecommendationView[] {
  return items.map((r) => ({
    id: r.id,
    course: r.course,
    type: r.type,
    title: r.title,
    url: r.url,
    source: r.source,
    reason: r.reason || r.why || r.description || '',
    verified: Boolean(r.verification?.ok ?? true),
  }));
}

export function toReminder(r: BeReminder): ReminderView {
  return {
    eventId: r.event_id,
    title: r.title,
    course: r.course,
    kind: r.kind,
    date: r.date,
    time: r.time,
    daysUntil: r.days_until,
    urgency: r.urgency,
    message: r.message,
  };
}

export function toDashboardAnalytics(d: BeDashboard | null): DashboardAnalyticsView | null {
  if (!d) return null;
  return {
    columns: d.engagement?.columns || [],
    rows: d.engagement?.rows || [],
    stats: d.stats || [],
    progress: {
      completed: d.progress?.completed ?? 0,
      inProgress: d.progress?.in_progress ?? 0,
      todo: d.progress?.todo ?? 0,
    },
    reminders: (d.reminders || []).map(toReminder),
  };
}

export function toGroup(g: BeGroup): StudyGroupView {
  return {
    id: g.group_id,
    name: g.name,
    isPublic: Boolean(g.is_public ?? true),
    inviteCode: g.invite_code,
    memberCount: g.member_count ?? 1,
    currentStreak: g.current_group_streak ?? 0,
    longestStreak: g.longest_group_streak ?? 0,
  };
}

export function toLeaderboardGroup(g: BeLeaderboardEntry): LeaderboardGroupView {
  return {
    id: g.group_id,
    name: g.name,
    memberCount: g.member_count,
    currentStreak: g.current_group_streak,
    longestStreak: g.longest_group_streak,
  };
}

export function toSessionChecklist(p: BeSessionPlan | null, bannerMessage?: string): SessionChecklistView | null {
  if (!p) return null;
  return {
    sessionId: p.session_id,
    courseTag: p.course_tag,
    goalTitle: p.goal_title,
    items: (p.items || []).map((i) => ({
      id: i.id,
      title: i.title,
      done: Boolean(i.done),
      pendingConfirm: Boolean(i.pending_confirm),
    })),
    goalReached: Boolean(p.goal_reached),
    confirmed: Boolean(p.confirmed),
    bannerMessage,
    draftSummary: p.draft_summary,
  };
}

export function toHallucinationCheck(p: ChatHallucinationPacket | null): ChatHallucinationCheck | null {
  if (!p) return null;
  return {
    status: p.status,
    ragUsed: Boolean(p.rag_used),
    groundingScore: p.grounding_score ?? null,
    flags: p.flags || [],
    summary: p.summary || '',
  };
}

export function toQuickCheck(p: ChatQuickCheckPacket | null): ChatQuickCheck | null {
  if (!p) return null;
  return {
    checkId: p.check_id,
    courseTag: p.course_tag,
    concept: p.concept,
    noteId: p.note_id,
    nodeId: p.node_id,
    questionType: p.question_type,
    question: p.question,
    options: p.options,
    answerIndex: p.answer_index,
    expectedAnswer: p.expected_answer,
    hint: p.hint,
    explanation: p.explanation,
  };
}

export function toChatVisuals(list: ChatVisualPacket[] = []): ChatVisual[] {
  return list.map((v) => ({
    kind: v.kind,
    title: v.title,
    caption: v.caption,
    labels: v.labels,
    series: v.series,
    items: v.items,
    nodes: v.nodes,
    edges: v.edges,
    svg: v.svg,
  }));
}

export function toInlineQuiz(q: ChatQuiz | null): ChatInlineQuiz | null {
  if (!q || !q.questions?.length) return null;
  return {
    topic: q.topic,
    questions: q.questions.map((item) => ({
      id: item.id,
      question: item.question,
      options: item.options,
      answerIndex: item.answer_index,
      explanation: item.explanation || '',
    })),
  };
}

export function toInlineFlashcards(f: ChatFlashcards | null): ChatInlineFlashcards | null {
  if (!f || !f.cards?.length) return null;
  return { topic: f.topic, cards: f.cards };
}

export function toLessonCompleted(p: ChatLessonCompletedPacket | null): ChatLessonCompleted | null {
  if (!p) return null;
  return {
    lessonId: p.lesson_id,
    lessonTitle: p.lesson_title,
    tags: p.tags || [],
    formulas: p.formulas || [],
    nextConcept: p.adaptive_next?.next?.concept ?? null,
    nextWhy: p.adaptive_next?.next?.why ?? null,
  };
}

export function toChatSessionMeta(m: BeChatMeta): ChatSessionMeta {
  return {
    id: m.id,
    title: m.title,
    folder: m.folder,
    updated: m.updated,
  };
}

/** Graph nodes keep their saved x/y (percent); nodes without one are placed on a ring. */
export function toGraphNodes(graph: BeGraph | null): ConceptNode[] {
  const all = graph?.nodes || [];
  const label = (n: BeGraphNode) => n.title || n.text || n.id;
  const topics = new Set(all.filter((n) => n.node_type !== 'note').map((n) => label(n).toLowerCase()));
  const nodes = all.filter((n) => n.node_type !== 'note' || !topics.has(label(n).toLowerCase()));
  const ids = new Set(nodes.map((n) => n.id));
  const links = new Map<string, string[]>();
  for (const e of graph?.edges || []) {
    if (ids.has(e.fromNode) && ids.has(e.toNode)) links.set(e.fromNode, [...(links.get(e.fromNode) || []), e.toNode]);
  }
  const free = nodes.filter((n) => n.metadata?.x == null);
  return nodes.map((n) => {
    const i = free.indexOf(n);
    const angle = (2 * Math.PI * i) / Math.max(1, free.length);
    const r = free.length === 1 ? 0 : i % 2 ? 30 : 42;
    const score = Number(n.mastery_score ?? 0.5);
    return {
      id: n.id,
      label: label(n),
      kind: n.node_type === 'note' ? 'note' : 'concept',
      x: n.metadata?.x ?? Math.round(50 + r * Math.cos(angle)),
      y: n.metadata?.y ?? Math.round(50 + r * Math.sin(angle)),
      mastery: score >= 0.75 ? 'solid' : score >= 0.4 ? 'practicing' : 'up-next',
      summary: n.content || '',
      linkedTo: links.get(n.id) || [],
    };
  });
}

/** Removes duplicate inline prose source tags like `*(Source: file.pdf, Page 52)*` when structured citation pills exist (R-09). */
export function stripInlineProseCitations(text: string): string {
  return String(text || '')
    .replace(
      /[ \t]*\*{0,2}\(\s*(?:Source|Nguồn)\s*:[^\n)]*(?:\.(?:pdf|txt|docx?|pptx?|md)|(?:page|p\.|trang|slide|section|ch\.)\s*\d+)[^\n)]*\)\*{0,2}/gi,
      ''
    )
    .replace(/[ \t]+\n/g, '\n')
    .trimEnd();
}

/** Plain assistant text -> segments, marking known concept terms outside LaTeX math spans. */
export function toSegments(text: string, terms: string[]): ChatSegment[] {
  const sorted = [...new Set(terms)].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!sorted.length) return [{ type: 'text', content: text }];
  // Protect LaTeX display/inline math spans (including nested parens inside \(...\)) so concept chips never split inside math
  const mathRe = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\((?:[^\\\n]|\\(?!\)))+\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$)/g;
  const termRe = new RegExp(
    `(?:\\*\\*)?\\b(${sorted.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b(?:\\*\\*)?`,
    'gi'
  );
  const out: ChatSegment[] = [];
  const seen = new Set<string>();
  const parts = text.split(mathRe);
  for (const part of parts) {
    if (!part) continue;
    if (
      (part.startsWith('$$') && part.endsWith('$$')) ||
      (part.startsWith('\\[') && part.endsWith('\\]')) ||
      (part.startsWith('\\(') && part.endsWith('\\)')) ||
      (part.startsWith('$') && part.endsWith('$') && part.length > 2)
    ) {
      out.push({ type: 'text', content: part });
      continue;
    }
    let last = 0;
    for (const m of part.matchAll(termRe)) {
      const label = m[1] || m[0];
      const key = conceptKey(label);
      if (seen.has(key)) continue;
      seen.add(key);
      if (m.index! > last) out.push({ type: 'text', content: part.slice(last, m.index) });
      out.push({ type: 'concept', content: label, conceptKey: key });
      last = m.index! + m[0].length;
    }
    if (last < part.length) out.push({ type: 'text', content: part.slice(last) });
  }
  return out;
}

let historyCiteSeq = 0;

export function toHistory(messages: BeHistoryMessage[], terms: string[]): ChatMessage[] {
  return messages.flatMap((m, i): ChatMessage[] => {
    if (m.role === 'user') {
      const student: ChatMessage = { id: `hist-${i}`, sender: 'student', timestamp: '', segments: [{ type: 'text', content: m.text }], helpful: null };
      // A question with no saved answer (page left mid-reply, or reply still finishing): say so instead of a blank.
      if (messages[i + 1]?.role === 'assistant') return [student];
      return [
        student,
        {
          id: `hist-${i}-missing`,
          sender: 'companion',
          timestamp: '',
          segments: [{ type: 'text', content: 'No answer was saved for this question yet. It may still be finishing — reload in a moment, or ask again.' }],
          helpful: null,
        },
      ];
    }
    const meta = m.meta;
    const citationRefs: CitationRef[] = (meta?.citations || [])
      .filter((c) => c.page != null)
      .map((c) => ({
        id: `hcite-${++historyCiteSeq}`,
        fileId: c.source_id || '',
        fileName: c.source,
        page: c.page as number,
        label: `${c.source.replace(/\.[a-z]+$/i, '').split(' — ')[0]} · p. ${c.page}`,
        quote: c.quote || '',
      }));
    const displayBody = citationRefs.length > 0 ? stripInlineProseCitations(m.text) : m.text;
    const segments: ChatSegment[] = [
      ...toSegments(displayBody, [...(meta?.concepts || []).map((c) => c.term), ...terms]),
      ...citationRefs.flatMap((r): ChatSegment[] => [
        { type: 'text', content: ' ' },
        { type: 'citation', content: r.label, citationId: r.id },
      ]),
    ];
    return [
      {
        id: `hist-${i}`,
        sender: 'companion',
        timestamp: '',
        segments,
        concepts: [...new Set(segments.filter((s) => s.type === 'concept').map((s) => s.conceptKey!))],
        helpful: null,
        hallucinationCheck: toHallucinationCheck(meta?.verification ?? null),
        routeInfo: meta?.route ?? null,
        citationRefs,
        conceptDefs: (meta?.concepts || []).map((c) => ({
          term: c.term,
          summary: String(c.short_explanation || '').replace(/^[\s,;:.—–-]+/, '').trim(),
        })),
      },
    ];
  });
}

export interface CourseParts {
  lessons: BeLesson[];
  scheduleStatus?: BeScheduleStatus | null;
  files: CourseFile[];
  notes: BeNote[];
  flashcards: BeFlashcard[];
  quiz: BeReviewItem[];
  graph: BeGraph | null;
  memory: BeMemory | null;
  adaptiveProfile?: BeAdaptiveProfile | null;
  recommendations?: BeRecommendation[];
  recommendationsRefreshing?: boolean;
  messages: ChatMessage[];
}

export function toCourseData(c: BeCourse, p: CourseParts): CourseData {
  const deco = decorationFor(c.name, c.goal || '');
  const roadmap = toRoadmap(p.lessons);
  const done = roadmap.filter((s) => s.status === 'done').length;
  const graphNodes = toGraphNodes(p.graph);
  return {
    id: c.id,
    code: deco.code,
    title: c.name,
    subtitle: deco.subtitle,
    goal: c.goal || '',
    instructions: c.rules || '',
    memoryEnabled: p.memory ? Boolean(p.memory.enabled) : true,
    memoryItems: (p.memory?.items || []).map((m) => ({ id: m.id, text: m.text })),
    roadmap,
    scheduleStatus: toScheduleStatus(p.scheduleStatus),
    adaptiveProfile: toAdaptiveProfile(p.adaptiveProfile ?? null),
    recommendations: toRecommendations(p.recommendations || []),
    recommendationsRefreshing: Boolean(p.recommendationsRefreshing),
    progress:
      typeof p.adaptiveProfile?.readiness_percent === 'number'
        ? p.adaptiveProfile.readiness_percent
        : typeof c.readiness_percent === 'number'
          ? c.readiness_percent
          : roadmap.length
            ? Math.round((done / roadmap.length) * 100)
            : 0,
    questionsCount: Math.max(
      p.quiz.length,
      Number(p.adaptiveProfile?.questions_answered || 0),
      Number(c.questions_count || 0),
      roadmap.length
    ),
    nextLesson:
      roadmap.find((s) => s.status !== 'done')?.title ||
      (roadmap.length > 0
        ? 'All lessons complete — ready for review'
        : p.files.length > 0
          ? 'Ready to build your roadmap'
          : 'Add a file to build a roadmap'),
    accentHue: deco.accentHue,
    starterPrompts: deco.starterPrompts,
    files: p.files,
    messages: p.messages,
    flashcards: p.flashcards.map(toFlashcard),
    quiz: toQuiz(p.quiz),
    conceptNodes: graphNodes.filter((n) => n.kind === 'concept'),
    graphNodes,
    notes: p.notes.map(toNote),
  };
}

// ── calendar ──
export function slotOf(time: string): TimeSlotBand {
  const h = Number(time.slice(0, 2));
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}
export function dateOfDay(day: PlanBlock['day'], today = new Date()): string {
  const d = new Date(today);
  d.setDate(d.getDate() + ((DAYS.indexOf(day) - ((today.getDay() + 6) % 7) + 7) % 7));
  return ymd(d);
}
const lastPlanDay = (today: Date) => {
  const d = new Date(today);
  d.setDate(d.getDate() + 6);
  return ymd(d);
};
const dayOf = (date: string) => DAYS[(parseYmd(date).getDay() + 6) % 7];

const codeOf = (course: string | undefined, courses: CourseData[]) =>
  courses.find((c) => c.title === course)?.code ?? (course ? deriveCourseCode(course) : 'GEN');

export function toPlanBlocks(events: BeEvent[], courses: CourseData[], today = new Date()): PlanBlock[] {
  // Weekly Plan pages through weeks (prev/next) and matches blocks by exact date, so load 5 weeks back to
  // 8 weeks ahead, with deadlines/tests on the grid too (was today..today+6 study/activity only: B-25, §8 #2)
  const shift = (days: number) => ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));
  const start = shift(-35);
  const end = shift(56);
  return events
    .filter((e) => e.date >= start && e.date <= end)
    .map((e) => ({
      id: e.id,
      day: dayOf(e.date),
      slot: slotOf(e.time),
      time24: e.time,
      title: e.title,
      courseCode: codeOf(e.course, courses),
      duration: `${e.minutes} min`,
      kind: 'confirmed' as const,
      eventKind: e.kind,
      date: e.date,
      completed: e.status === 'done',
    }));
}

export function toDraftBlocks(items: BeDraftItem[], courses: CourseData[], today = new Date()): PlanBlock[] {
  const end = lastPlanDay(today);
  return items
    .filter((it) => it.date <= end)
    .map((it) => ({
      id: it.tmp_id,
      day: dayOf(it.date),
      slot: slotOf(it.time),
      time24: it.time,
      title: it.title,
      courseCode: codeOf(it.course, courses),
      duration: `${it.minutes} min`,
      kind: 'draft' as const,
      date: it.date,
      included: true,
    }));
}

export function toTasks(events: BeEvent[], courses: CourseData[], today = new Date()): TodayTask[] {
  return events
    .filter((e) => e.date === ymd(today) && e.kind !== 'deadline' && e.kind !== 'test')
    .map((e) => {
      const course = courses.find((c) => c.title === e.course);
      return {
        id: e.id,
        title: e.title,
        courseCode: codeOf(e.course, courses),
        minutes: e.minutes,
        done: e.status === 'done',
        targetCourseId: course?.id || courses[0]?.id || '',
        targetTab: /flashcard|cards/i.test(e.title)
          ? 'cards'
          : /quiz/i.test(e.title)
          ? 'quiz'
          : /chat|ask/i.test(e.title)
          ? 'chat'
          : 'board',
      };
    });
}

export function toDeadlines(events: BeEvent[], courses: CourseData[], today = new Date()): DeadlineItem[] {
  const t = ymd(today);
  return events
    .filter((e) => (e.kind === 'deadline' || e.kind === 'test') && e.date >= t && e.status !== 'done')
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => {
      const days = Math.round((parseYmd(e.date).getTime() - parseYmd(t).getTime()) / 86_400_000);
      const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : dayOf(e.date) + (days > 6 ? ` ${e.date.slice(5)}` : '');
      const [h, m] = e.time.split(':').map(Number);
      const time = `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;
      return {
        id: e.id,
        title: e.title,
        courseCode: codeOf(e.course, courses),
        dueLabel: `${when} · ${time}`,
        urgency: days <= 1 ? 'soon' : days <= 4 ? 'upcoming' : 'later',
      };
    });
}

export function toSharedNote(
  s: BeShare,
  courses: CourseData[],
  added: boolean,
  currentUserId?: string | null
): SharedNoteItem {
  return {
    id: s.id,
    authorId: s.author_id,
    author: s.author,
    avatarInitials: s.author
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase(),
    courseCode: codeOf(s.course_tag, courses),
    courseName: s.course_tag || '',
    groupId: s.group_id ?? null,
    shareType: s.share_type || 'notes',
    title: s.title,
    preview: s.description || (typeof s.payload?.text === 'string' ? s.payload.text : '') || '',
    likes: 0,
    added,
    isOwn: Boolean(currentUserId && s.author_id && s.author_id === currentUserId),
  };
}

// ── preferences: backend has no explanation_style / avatar_color (kept in the browser), uses answer|tutor ──
export function toPreferences(be: any, local: Partial<StudentPreferences> = {}): StudentPreferences {
  return {
    profile: {
      display_name: be.profile?.display_name || '',
      program: be.profile?.program || '',
      year: be.profile?.year || '',
      language: be.profile?.language === 'en' || be.profile?.language === 'vi' ? be.profile.language : 'auto',
      theme: be.profile?.theme || 'light',
      avatar_color: local.profile?.avatar_color || 'sky',
    },
    study: {
      ...be.study,
      default_mode: be.study?.default_mode === 'answer' ? 'direct' : 'coach',
      explanation_style: local.study?.explanation_style || 'everyday-analogies',
    },
    confidence: be.confidence || {},
    instructions: be.instructions || '',
  };
}

export function fromPreferences(p: StudentPreferences) {
  const { explanation_style: _style, ...study } = p.study;
  const { avatar_color: _color, ...profile } = p.profile;
  return {
    profile,
    study: { ...study, default_mode: study.default_mode === 'direct' ? 'answer' : 'tutor' },
    confidence: p.confidence,
    instructions: p.instructions,
  };
}
