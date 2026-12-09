/**
 * The only file that talks to the backend (server/, the real backend running on memory storage).
 * Every call goes to a real route; errors throw ApiError with the server's own message, so the UI can show it.
 * Response shapes are the backend's – src/api/adapters.ts turns them into the view-models the screens use.
 */

export interface AuthUser {
  id: string;
  display_name: string;
  email: string;
  is_admin?: boolean;
  is_new_user?: boolean;
}

/** Frontend view of /api/me/preferences (backend answer|tutor is shown as direct|coach). */
export interface StudentPreferences {
  profile: {
    display_name: string;
    program: string;
    year: string;
    language: 'auto' | 'en' | 'vi';
    theme: 'system' | 'light' | 'dark';
    avatar_color: string;
  };
  study: {
    availability: string[][];
    max_minutes_per_day: number;
    session_minutes: number;
    horizon_days: number;
    reminder_days: number;
    spaced_review: boolean;
    default_mode: 'direct' | 'coach';
    explanation_style: 'everyday-analogies' | 'concise-bullets' | 'visual-examples';
  };
  confidence: Record<string, number>;
  instructions: string;
}

export const DEFAULT_PREFERENCES: StudentPreferences = {
  profile: { display_name: '', program: '', year: '', language: 'auto', theme: 'light', avatar_color: 'sky' },
  study: {
    availability: [
      ['19:00-22:00'],
      ['19:00-22:00'],
      ['19:00-22:00'],
      ['19:00-22:00'],
      ['19:00-22:00'],
      ['08:00-11:00'],
      ['14:00-17:00'],
    ],
    max_minutes_per_day: 135,
    session_minutes: 45,
    horizon_days: 7,
    reminder_days: 3,
    spaced_review: true,
    default_mode: 'coach',
    explanation_style: 'everyday-analogies',
  },
  confidence: {},
  instructions: '',
};

// ── backend record shapes (only the fields the UI reads) ──
export interface BeCourse {
  id: string;
  name: string;
  goal?: string;
  rules?: string;
  duration_weeks?: number;
  source_count?: number;
  roadmap_progress?: { done: number; total: number };
  readiness_percent?: number;
  questions_count?: number;
}
export interface BeLesson {
  id?: string;
  lesson_id: string;
  title: string;
  description?: string;
  status: 'todo' | 'in_progress' | 'done';
  schedule_label?: string;
  week_number?: number;
  day_number?: number;
  estimated_minutes?: number;
}
export interface BeScheduleStatus {
  behind: boolean;
  suggest_regen: boolean;
  message: string;
  pace_unit?: 'days' | 'weeks';
  weeks_behind?: number;
  days_behind?: number;
  missed_sessions_count?: number;
  missed_deadlines_count?: number;
  next_lesson_id?: string;
  next_lesson_title?: string;
}
export interface BeRoadmapQualityCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}
export interface BeRoadmapQuality {
  score: number;
  grade: string;
  mode: 'self_study' | 'document_grounded';
  checks: BeRoadmapQualityCheck[];
  warnings: string[];
}
export interface BeRoadmap {
  roadmap_id?: string;
  course_id?: string;
  title?: string;
  goal?: string;
  pace_unit?: 'days' | 'weeks';
  total_weeks?: number;
  total_days?: number | null;
  grounded?: boolean;
  origin?: string;
  cycles_removed?: number;
  lessons?: BeLesson[];
  edges?: unknown[];
  lesson_edges?: unknown[];
  schedule_status?: BeScheduleStatus;
  quality?: BeRoadmapQuality;
  preview?: boolean;
  has_existing_roadmap?: boolean;
  current_lesson_count?: number;
  created_at?: string;
}
export interface BeFeynmanResult {
  topic: string;
  score_percent: number;
  covered_points: string[];
  missing_points: string[];
  misconception: string | null;
  feedback: string;
  grader: 'ai' | 'local';
  passed: boolean;
  mastery_update?: { concept?: string; before?: number; after?: number; delta?: number } | null;
}
export interface BeRecallCheckResult {
  is_correct: boolean;
  similarity: number;
  method?: string;
  feedback?: string;
}
export interface BeSource {
  id: string;
  name: string;
  type: 'pdf' | 'txt' | 'md' | 'docx';
  pages: number;
  course: string | null;
}
export interface BeSourceContent {
  id: string;
  name: string;
  type?: 'pdf' | 'txt' | 'md' | 'docx';
  mime_type?: string;
  byte_size?: number;
  pages: { page: number; text: string }[];
}
export interface BeNote {
  id: string;
  title: string;
  text: string;
  main_theory?: string;
  course?: string;
  tags?: string[];
  created_at?: string;
}
export interface BeFlashcard {
  id: string;
  card_id?: string;
  front: string;
  back: string;
  course_tag?: string;
  topic?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  repetitions?: number;
  interval_days?: number;
  ease_factor?: number;
  next_review_at?: string | null;
  source_citation?: string | null;
  source_file?: string | null;
  page?: number | null;
}
export interface BeGraphNode {
  id: string;
  title?: string;
  text?: string;
  node_type?: string;
  content?: string;
  mastery_score?: number;
  metadata?: { x?: number; y?: number };
}
export interface BeGraph {
  nodes: BeGraphNode[];
  edges: { fromNode: string; toNode: string }[];
}
export interface BeMemory {
  enabled: boolean;
  items: { id: string; kind: string; text: string }[];
}
export interface BeEvent {
  id: string;
  title: string;
  course?: string;
  course_id?: string | null;
  lesson_id?: string | null;
  date: string;
  time: string;
  minutes: number;
  kind: 'study' | 'deadline' | 'activity' | 'test';
  status: 'todo' | 'in_progress' | 'done' | 'missed';
  description?: string;
}
export interface BeDraftItem {
  tmp_id: string;
  title: string;
  course?: string;
  course_id?: string;
  lesson_id?: string;
  date: string;
  time: string;
  minutes: number;
  reason?: string;
  event_id?: string;
}
export interface BeDraft {
  id: string;
  summary: string;
  selected_course_ids?: string[];
  weekly_usable_minutes?: number;
  planned_minutes?: number;
  items: BeDraftItem[];
  unplaced: { title: string; course?: string; reason: string }[];
}
export interface BeShare {
  id: string;
  author_id?: string;
  author: string;
  group_id?: string | null;
  share_type?: string;
  title: string;
  course_tag?: string;
  category?: string;
  tags?: string[];
  description?: string;
  payload?: { text?: string; [k: string]: unknown };
  created_at?: string;
}
export interface BeGroup {
  group_id: string;
  name: string;
  is_public?: boolean;
  invite_code: string;
  member_count?: number;
  current_group_streak?: number;
  longest_group_streak?: number;
}
export interface BeLeaderboardEntry {
  group_id: string;
  name: string;
  member_count: number;
  current_group_streak: number;
  longest_group_streak: number;
  last_all_completed_date?: string | null;
}
export interface BeReviewItem {
  id: string;
  type: 'mcq' | 'truefalse' | 'short' | 'connect';
  concept?: string;
  question: string;
  options?: string[];
  answer_index?: number;
  answer?: boolean | number[];
  expected_answer?: string;
  terms?: string[];
  meanings?: string[];
  explanation?: string;
}
export interface BeReviewSet {
  review_id?: string;
  form?: string;
  items: BeReviewItem[] | BeFlashcard[];
  saved_count?: number;
  added_count?: number;
  total_deck_count?: number;
}
export interface BeReviewGradeRes {
  score: number;
  total: number;
  percent: number;
  graded?: {
    id: string;
    type: string;
    concept: string;
    correct: boolean;
    detail: string;
    feedback: string;
    graded_by: 'exact' | 'ai';
    explanation: string;
  }[];
}
export interface BePreLessonRes {
  review_id: string;
  estimated_minutes: number;
  next_lesson: { lesson_id: string; title: string } | null;
  prerequisites_tested?: string[];
  items: BeReviewItem[];
  message?: string;
}
export interface BeQuickCheckRes {
  correct: boolean;
  match_type: string;
  graded_by: string;
  feedback: string;
  reference_answer: string;
  note_id: string | null;
  concept_mastery_updated: number | null;
}
export interface BeRecallHistoryItem {
  id: string;
  created: string;
  course: string;
  form: string;
  count: number;
  score: number;
  total: number;
  percent: number;
}
export interface BeStreak {
  user_streak: { current_streak: number; longest_streak: number; last_completed_date?: string | null };
  groups: BeGroup[];
}
export interface BeReminder {
  event_id: string;
  title: string;
  course: string;
  kind: 'study' | 'deadline' | 'activity' | 'test';
  date: string;
  time: string;
  days_until: number;
  urgency: 'high' | 'medium';
  message: string;
}
export interface BeDashboard {
  user: string;
  streak: { current: number; longest: number };
  courses_count: number;
  engagement: {
    columns: string[];
    rows: { label: string; levels: number[] }[];
  };
  stats: { id: string; label: string; value: string; change: number }[];
  goals: { id: string; text: string; done: boolean }[];
  progress: { completed: number; in_progress: number; todo: number };
  reminders: BeReminder[];
}
export interface BeBookmark {
  id: string;
  kind: 'quiz' | 'answer' | 'article' | 'source' | 'flashcard';
  ref_id: string | null;
  snapshot: Record<string, unknown>;
  course: string;
  created: string;
}
export interface BeAvatar {
  face: string | null;
  head: string | null;
  top: string | null;
}
export interface BeRecommendation {
  id: string;
  course?: string;
  type: 'video' | 'article';
  title: string;
  url: string;
  source: string;
  description?: string;
  reason?: string;
  why?: string;
  verification?: { ok: boolean; live: boolean; status: number };
}
export interface BeAdaptiveProfile {
  course_id: string | null;
  course: string;
  confidence: number;
  readiness_percent?: number;
  questions_answered?: number;
  reviewed_flashcards_count?: number;
  adaptive_strategy: 'scaffold' | 'balanced' | 'accelerate';
  recent_review_avg: number | null;
  recent_review_count: number;
  due_flashcards_count: number;
  weak_topics: { id: string; name: string; mastery_score: number; status: 'not_started' | 'learning' | 'learned'; retention?: number }[];
  decaying_topics?: { id: string; name: string; mastery_score: number; retention?: number; retention_risk?: string }[];
  active_misconceptions?: { concept_id: string; concept: string; type: string; detail: string; count: number }[];
  thriving_topics: { id: string; name: string; mastery_score: number; status: 'not_started' | 'learning' | 'learned' }[];
  next_recommended_lesson: { lesson_id: string; title: string; week_number: number; day_number: number; priority_rank: number; status: string } | null;
  next: { concept: string; why: string } | null;
}
export interface BeAdaptiveQuestion {
  id: string;
  concept: string;
  concept_id: string | null;
  lesson_id: string | null;
  type: 'mcq' | 'truefalse' | 'short' | 'connect';
  difficulty: number;
  difficulty_label: string;
  bloom_level: string;
  question: string;
  options?: string[];
  terms?: string[];
  meanings?: string[];
  hints_available: number;
  source_origin: string;
}
export interface BeAdaptiveQuizStartRes {
  quiz_id: string;
  course: string;
  status: 'in_progress' | 'completed';
  progress: { answered: number; max_questions: number; current_difficulty: number };
  current_question: BeAdaptiveQuestion | null;
}
export interface BeAdaptiveQuizAnswerRes {
  quiz_id: string;
  status: 'in_progress' | 'completed';
  graded: {
    correct: boolean;
    detail: string;
    feedback: string;
    graded_by: string;
    explanation: string;
    misconception: { type: string; detail: string; confused_with?: string } | null;
  };
  mastery_update: {
    concept_id: string;
    concept: string;
    before: number;
    after: number;
    delta: number;
    stability_days: number;
    next_review_at: string | null;
  };
  adaptation: {
    next_difficulty: number;
    next_difficulty_label: string;
    prerequisite_probe: { lesson_id: string; title: string } | null;
  };
  progress: { answered: number; max_questions: number; current_difficulty: number };
  next_question: BeAdaptiveQuestion | null;
  summary: {
    quiz_id: string;
    course: string;
    score: number;
    total: number;
    percent: number;
    stop_reason: string;
    concepts: { concept: string; p_known: number | null; stability_days: number | null }[];
    next_action: { action: string; concept: string | null; reason: string };
  } | null;
}
export interface BeDiagnosticRecs {
  tested_out_candidates: { lesson_id: string; title: string; classification: string; estimated_mastery: number; probed: boolean }[];
  needs_focus: { lesson_id: string; title: string; classification: string; estimated_mastery: number }[];
  recommended_start_lesson: { lesson_id: string; title: string } | null;
  summary_text: string;
}
export interface BeDiagnosticStartRes {
  diagnostic_id: string;
  course: string;
  status: 'in_progress' | 'completed';
  progress: { answered: number; max_questions: number; total_lessons: number; classified_lessons: number };
  current_lesson: { lesson_id: string; title: string } | null;
  current_question: BeAdaptiveQuestion | null;
  recommendations: BeDiagnosticRecs | null;
}
export interface BeDiagnosticAnswerRes {
  diagnostic_id: string;
  status: 'in_progress' | 'completed';
  graded: { correct: boolean; feedback: string; explanation: string };
  dag_inference: { lesson_id: string; title: string; classification: string }[];
  progress: { answered: number; max_questions: number; total_lessons: number; classified_lessons: number };
  next_lesson: { lesson_id: string; title: string } | null;
  next_question: BeAdaptiveQuestion | null;
  recommendations: BeDiagnosticRecs | null;
}
export interface BeRepaceRes {
  applied: boolean;
  time_crunch: boolean;
  horizon_days: number;
  pace_unit: 'days' | 'weeks';
  condensed_count: number;
  summary: string;
  changes: { lesson_id: string; title: string; action: string; old_slot: string; new_slot: string; estimated_minutes?: number; reason: string }[];
  preview_roadmap: BeRoadmap;
  roadmap?: BeRoadmap;
}
export interface BeSessionPlan {
  session_id: string;
  course_tag: string;
  lesson_id: string | null;
  event_id: string | null;
  goal_title: string;
  items: { id: string; title: string; done: boolean; pending_confirm: boolean }[];
  draft_summary: {
    lesson_title: string;
    main_theory: string;
    formulas: string[];
    ref_links: string[];
    tags: string[];
  } | null;
  goal_reached: boolean;
  confirmed: boolean;
  summary_note_id: string | null;
  updated_at: string;
}
export interface BeChatMeta {
  id: string;
  title: string;
  folder: string | null;
  updated: string;
  created_at?: string;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const enc = encodeURIComponent;

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'include',
      headers: body instanceof FormData || body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Can’t reach the study server. Is `npm run dev` running?', 0);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(json?.error || json?.message || `Server error ${res.status}`, res.status);
  return json as T;
}

// ── chat (SSE) ──
export interface ChatConcept {
  term: string;
  short_explanation?: string;
}
export interface ChatCitation {
  source: string;
  source_id?: string;
  page: number | null;
  quote: string | null;
  claim?: string;
}
export interface ChatQuiz {
  topic: string;
  questions: { id?: string; question: string; options: string[]; answer_index: number; explanation?: string }[];
}
export interface ChatFlashcards {
  topic: string;
  cards: { id?: string; front: string; back: string }[];
}
export interface ChatHallucinationPacket {
  status: 'verified' | 'partial' | 'warning';
  rag_used: boolean;
  grounding_score: number | null;
  flags: { code: string; severity: 'warning' | 'info'; detail: string }[];
  summary: string;
}
export interface ChatQuickCheckPacket {
  course_tag: string;
  check_id: string;
  concept: string;
  note_id: string | null;
  node_id: string | null;
  question_type: 'mcq' | 'short';
  question: string;
  options?: string[];
  answer_index?: number;
  expected_answer: string;
  hint: string;
  explanation: string;
}
export interface ChatVisualPacket {
  kind: 'bar' | 'line' | 'pie' | 'timeline' | 'flow' | 'svg';
  title: string;
  caption: string;
  labels?: string[];
  series?: { name: string; values: number[] }[];
  items?: { label: string; detail: string }[];
  nodes?: { id: string; label: string }[];
  edges?: { from: string; to: string; label: string }[];
  svg?: string;
}
export interface ChatLessonCompletedPacket {
  course_tag: string;
  lesson_id: string;
  lesson_title: string;
  summary_note_id: string | null;
  tags: string[];
  formulas: string[];
  ref_links: string[];
  adaptive_next?: { next?: { concept: string; why: string } | null } | null;
}
export interface ChatGoalReachedPacket {
  session_id: string;
  course_tag: string;
  goal_title: string;
  banner_message: string;
  draft_summary: BeSessionPlan['draft_summary'];
}
/** A saved chat message; assistant replies carry what the UI needs to redraw them after reload. */
export interface BeHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
  meta?: {
    citations: ChatCitation[];
    concepts: { term: string; short_explanation?: string }[];
    verification: ChatHallucinationPacket | null;
    route: ChatRouteInfo | null;
  };
}
export interface ChatRouteInfo {
  route: string;
  model: string;
  provider?: string;
  fallback_used?: boolean;
}
export interface ChatRoadmapWidgetPacket {
  topic?: string;
  nodes?: { title?: string; week_number?: number; status?: string }[];
}
export interface ChatDotMapWidgetPacket {
  topic?: string;
  nodes?: { id?: string; title?: string; label?: string }[];
  edges?: { fromNode?: string; toNode?: string }[];
}
export interface ChatResult {
  reply: string;
  concepts: ChatConcept[];
  citations: ChatCitation[];
  quiz: ChatQuiz | null;
  flashcards: ChatFlashcards | null;
  sessionChecklist: BeSessionPlan | null;
  goalReached: ChatGoalReachedPacket | null;
  quickCheck: ChatQuickCheckPacket | null;
  hallucinationCheck: ChatHallucinationPacket | null;
  visuals: ChatVisualPacket[];
  lessonCompleted: ChatLessonCompletedPacket | null;
  studyRoadmap: ChatRoadmapWidgetPacket | null;
  dotMap: ChatDotMapWidgetPacket | null;
  routeInfo: ChatRouteInfo | null;
}

async function chat(
  sessionId: string,
  payload: {
    message: string;
    course: string | null;
    mode: 'answer' | 'tutor';
    model?: string;
    lesson_id?: string | null;
    source_ids?: string[];
  },
  onText?: (soFar: string) => void,
  signal?: AbortSignal
): Promise<ChatResult> {
  let res: Response;
  try {
    res = await fetch(`/api/v1/sessions/${enc(sessionId)}/chat`, {
      method: 'POST',
      credentials: 'include',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: payload.message,
        course_tag: payload.course,
        mode: payload.mode,
        ...(payload.model ? { model: payload.model } : {}),
        ...(payload.lesson_id ? { lesson_id: payload.lesson_id } : {}),
        ...(payload.source_ids?.length ? { source_ids: payload.source_ids } : {}),
      }),
    });
  } catch (err) {
    if (signal?.aborted) throw err; // AbortError: caller stopped the reply on purpose
    throw new ApiError('Can’t reach the study server. Please try again in a moment.', 0);
  }
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => null);
    throw new ApiError(j?.error || `Server error ${res.status}`, res.status);
  }
  const out: ChatResult = {
    reply: '',
    concepts: [],
    citations: [],
    quiz: null,
    flashcards: null,
    sessionChecklist: null,
    goalReached: null,
    quickCheck: null,
    hallucinationCheck: null,
    visuals: [],
    lessonCompleted: null,
    studyRoadmap: null,
    dotMap: null,
    routeInfo: null,
  };
  let error: string | null = null;
  const handle = (pkt: { type: string; data: Record<string, any> }) => {
    const d = pkt.data || {};
    if (pkt.type === 'text_delta') {
      out.reply += d.delta || '';
      onText?.(out.reply);
    } else if (pkt.type === 'route') {
      out.routeInfo = {
        route: String(d.route || 'default'),
        model: String(d.model || ''),
        provider: d.provider ? String(d.provider) : undefined,
        fallback_used: Boolean(d.fallback_used),
      };
    } else if (pkt.type === 'status' && d.state === 'error') {
      error = d.message || 'Something went wrong';
    } else if (pkt.type === 'tool_end' && d.tool_name === 'cite_sources' && d.status === 'success') {
      out.citations = d.result?.citations || [];
    } else if (pkt.type === 'ui_widget') {
      switch (d.widget_type) {
        case 'concept_highlights':
          out.concepts = d.concepts || [];
          break;
        case 'practice_quiz':
          out.quiz = { topic: d.topic || '', questions: d.questions || [] };
          break;
        case 'flashcard_deck':
          out.flashcards = { topic: d.topic || '', cards: d.cards || [] };
          break;
        case 'session_checklist':
          out.sessionChecklist = d as unknown as BeSessionPlan;
          break;
        case 'session_goal_reached':
          out.goalReached = d as unknown as ChatGoalReachedPacket;
          break;
        case 'in_lesson_quick_check':
          out.quickCheck = d as unknown as ChatQuickCheckPacket;
          break;
        case 'hallucination_check':
          out.hallucinationCheck = d as unknown as ChatHallucinationPacket;
          break;
        case 'visual':
          out.visuals.push(d as unknown as ChatVisualPacket);
          break;
        case 'lesson_completed':
          out.lessonCompleted = d as unknown as ChatLessonCompletedPacket;
          break;
        case 'study_roadmap':
          out.studyRoadmap = d as unknown as ChatRoadmapWidgetPacket;
          break;
        case 'dot_map_canvas':
          out.dotMap = d as unknown as ChatDotMapWidgetPacket;
          break;
        default:
          break;
      }
    } else if (pkt.type === 'done' && d.verification && !out.hallucinationCheck) {
      out.hallucinationCheck = d.verification as ChatHallucinationPacket;
    }
  };
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let k;
    while ((k = buf.indexOf('\n\n')) >= 0) {
      const line = buf.slice(0, k).split('\n').find((l) => l.startsWith('data:'));
      buf = buf.slice(k + 2);
      if (line) {
        try {
          handle(JSON.parse(line.slice(5)));
        } catch {
          /* skip malformed packet */
        }
      }
    }
  }
  if (error && !out.reply) throw new ApiError(error, 500);
  return out;
}

export const Api = {
  // Auth
  me: () => request<{ user: AuthUser }>('GET', '/api/auth/me'),
  login: (email: string, password: string) => request<{ user: AuthUser }>('POST', '/api/auth/login', { email, password }),
  signup: (display_name: string, email: string, password: string) =>
    request<{ user: AuthUser }>('POST', '/api/auth/signup', { display_name, email, password }),
  logout: () => request<{ ok: boolean }>('POST', '/api/auth/logout'),

  // Preferences, Layout, Avatar, Quota, Models, Export
  models: () => request<{ id: string; label: string; description: string; default?: boolean }[]>('GET', '/api/models'),
  quota: () => request<{ token_limit: number; tokens_used: number; remaining_tokens: number; percent_used: number }>('GET', '/api/me/quota'),
  getPrefs: () => request<any>('GET', '/api/me/preferences'),
  savePrefs: (body: unknown) => request<{ ok: boolean }>('PUT', '/api/me/preferences', body),
  getLayout: () => request<{ main: string[]; side: string[]; hidden: string[] } | null>('GET', '/api/me/layout'),
  saveLayout: (layout: { main: string[]; side: string[]; hidden: string[] }) =>
    request<{ ok: boolean }>('PUT', '/api/me/layout', layout),
  getAvatar: () => request<BeAvatar>('GET', '/api/me/avatar'),
  saveAvatar: (avatar: BeAvatar) => request<BeAvatar>('PUT', '/api/me/avatar', avatar),
  exportData: () => request<Record<string, unknown>>('GET', '/api/me/export'),

  // Courses, Roadmap, Progress, Memory
  courses: () => request<BeCourse[]>('GET', '/api/courses'),
  addCourse: (name: string, goal: string) => request<BeCourse>('POST', '/api/courses', { name, goal }),
  updateCourse: (courseId: string, patch: { name?: string; goal?: string; rules?: string; duration_weeks?: number }) =>
    request<BeCourse>('PATCH', `/api/courses/${enc(courseId)}`, patch),
  deleteCourse: (courseId: string) => request<{ ok: boolean }>('DELETE', `/api/courses/${enc(courseId)}`),
  saveInstructions: (courseId: string, text: string) =>
    request<{ ok: boolean }>('PUT', `/api/courses/${enc(courseId)}/instructions`, { text }),
  roadmap: (courseId: string) => request<BeRoadmap>('GET', `/api/courses/${enc(courseId)}/roadmap`),
  generateRoadmap: (
    courseId: string,
    body: {
      goal?: string;
      lesson_list?: string;
      duration_weeks?: number;
      days_per_week?: number;
      preview?: boolean;
      mode?: 'grounded' | 'self_study';
      level?: 'beginner' | 'intermediate' | 'advanced';
      topic?: string;
    }
  ) => request<BeRoadmap>('POST', `/api/courses/${enc(courseId)}/roadmap/generate`, body),
  evaluateFeynman: (
    courseId: string,
    body: { topic: string; explanation: string; lesson_id?: string | null }
  ) => request<BeFeynmanResult>('POST', `/api/courses/${enc(courseId)}/feynman/evaluate`, body),
  checkRecallAnswer: (student_answer: string, expected_answer: string) =>
    request<BeRecallCheckResult>('POST', '/api/recall/check-answer', { student_answer, expected_answer }),
  /** Rate a highlighted term; 'not_a_concept' hides it for this user from now on. */
  conceptFeedback: (term: string, rating: 'helpful' | 'not_a_concept') =>
    request<{ ok: boolean; term: string; rating: string; hidden_for_user: boolean; globally_suppressed: boolean }>(
      'POST',
      '/api/concepts/feedback',
      { term, rating }
    ),
  /** Vision OCR for one rendered PDF page; cached server-side after the first call (0 tokens on repeat). */
  ocrSourcePage: (sourceId: string, page: number, image_data_url: string, force = false) =>
    request<{ ok: boolean; source_id: string; page: number; text: string; cached: boolean }>(
      'POST',
      `/api/sources/${enc(sourceId)}/pages/${page}/ocr`,
      { image_data_url, force }
    ),
  discoverConcept: (term: string, course: string) =>
    request<{ session_id: string; course_tag: string; mode: 'tutor'; initial_prompt: string }>(
      'POST',
      '/api/concepts/discover',
      { term, course }
    ),
  commitRoadmap: (courseId: string, body: Record<string, unknown>) =>
    request<BeRoadmap>('POST', `/api/courses/${enc(courseId)}/roadmap/commit`, body),
  setLessonStatus: (courseId: string, lessonId: string, status: BeLesson['status']) =>
    request<unknown>('PATCH', `/api/courses/${enc(courseId)}/roadmap/lessons/${enc(lessonId)}`, { status }),
  graph: (courseName: string) => request<BeGraph>('GET', `/api/courses/${enc(courseName)}/graph`),
  memory: (courseId: string) => request<BeMemory>('GET', `/api/courses/${enc(courseId)}/notes`),
  setMemoryEnabled: (courseId: string, enabled: boolean) =>
    request<{ ok: boolean }>('PUT', `/api/courses/${enc(courseId)}/notes`, { enabled }),
  forget: (courseId: string, itemId: string) =>
    request<{ ok: boolean }>('DELETE', `/api/courses/${enc(courseId)}/notes/${enc(itemId)}`),
  adaptiveProfile: (courseId: string) =>
    request<BeAdaptiveProfile>('GET', `/api/courses/${enc(courseId)}/adaptive-profile`),

  // Sources (A1 #1)
  sources: () => request<BeSource[]>('GET', '/api/sources'),
  uploadSource: (file: File, course?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (course) form.append('course', course);
    return request<BeSource>('POST', '/api/sources', form);
  },
  moveSource: (sourceId: string, course: string | null) =>
    request<{ ok: boolean }>('PATCH', `/api/sources/${enc(sourceId)}`, { course }),
  deleteSource: (sourceId: string) => request<{ ok: boolean }>('DELETE', `/api/sources/${enc(sourceId)}`),
  sourceContent: (id: string) => request<BeSourceContent>('GET', `/api/sources/${enc(id)}/content`),
  sourceFileUrl: (id: string) => `/api/sources/${enc(id)}/content?format=file`,

  // Notes & Concepts
  notes: (course: string) => request<BeNote[]>('GET', `/api/notes?course=${enc(course)}`),
  addNote: (note: { title: string; text: string; course: string; tags?: string[] }) =>
    // require_notebook: the server refuses a note for a notebook deleted in another tab (D-14)
    request<BeNote>('POST', '/api/notes', { ...note, require_notebook: true }),
  deleteNote: (id: string) => request<{ ok: boolean }>('DELETE', `/api/notes/${enc(id)}`),
  saveConcept: (term: string, explanation: string, notebook: string) =>
    request<{ note: BeNote }>('POST', '/api/concepts/save', { term, explanation, notebook }),
  explainConcept: (term: string, course: string) =>
    request<{ term: string; explanation: string }>('POST', '/api/concepts/explain', { term, course }),

  // Bookmarks (A1 #6)
  bookmarks: (course?: string) =>
    request<BeBookmark[]>('GET', course !== undefined ? `/api/bookmarks?course=${enc(course)}` : '/api/bookmarks'),
  addBookmark: (body: {
    kind: BeBookmark['kind'];
    ref_id?: string | null;
    snapshot: Record<string, unknown>;
    course?: string | null;
  }) => request<BeBookmark>('POST', '/api/bookmarks', body),
  deleteBookmark: (id: string) => request<{ ok: boolean }>('DELETE', `/api/bookmarks/${enc(id)}`),

  // Flashcards SM-2 (A1 #4)
  flashcards: (course?: string, due?: boolean) => {
    const params = new URLSearchParams();
    if (course) params.set('course', course);
    if (due) params.set('due', 'true');
    const qs = params.toString();
    return request<BeFlashcard[]>('GET', qs ? `/api/flashcards?${qs}` : '/api/flashcards');
  },
  reviewFlashcard: (card_id: string, rating: 'again' | 'hard' | 'good' | 'easy') =>
    request<BeFlashcard>('POST', '/api/flashcards/review', { card_id, rating }),

  // Review & Quick Recall (A1 #3)
  makeReview: (
    course: string,
    opts?: { form?: 'mcq' | 'truefalse' | 'short' | 'connect' | 'flashcards' | 'mix'; count?: number; course_id?: string }
  ) =>
    request<BeReviewSet>('POST', '/api/review/generate', {
      course,
      form: opts?.form ?? 'mcq',
      count: opts?.count ?? 4,
      ...(opts?.course_id ? { course_id: opts.course_id } : {}),
    }),
  gradeReview: (
    course: string,
    items: BeReviewItem[],
    answers: Array<number | boolean | number[] | string | null>
  ) => request<BeReviewGradeRes>('POST', '/api/review/grade', { course, items, answers }),
  preLessonCheckIn: (course: string, course_id?: string, lesson_id?: string) =>
    request<BePreLessonRes>('POST', '/api/review/pre-lesson', { course, course_id, lesson_id }),
  quickCheck: (body: {
    note_id?: string | null;
    node_id?: string | null;
    course?: string;
    concept?: string;
    question?: string;
    student_answer?: string;
    expected_answer?: string;
    selected_index?: number;
    answer_index?: number;
  }) => request<BeQuickCheckRes>('POST', '/api/recall/quick-check', body),
  recallHistory: (course?: string) =>
    request<BeRecallHistoryItem[]>('GET', course ? `/api/recall?course=${enc(course)}` : '/api/recall'),

  // Chat, History & Session Checklists (A3)
  chat,
  chats: () => request<BeChatMeta[]>('GET', '/api/chats'),
  chatHistory: (sessionId: string) =>
    request<{ id: string; title: string; folder: string | null; messages: BeHistoryMessage[] }>(
      'GET',
      `/api/chats/${enc(sessionId)}`
    ),
  updateChatFolder: (chatId: string, folder: string | null) =>
    request<{ ok: boolean; chat: BeChatMeta }>('PATCH', `/api/chats/${enc(chatId)}`, { folder }),
  getSessionChecklist: async (sessionId: string): Promise<BeSessionPlan | null> => {
    const res = await request<BeSessionPlan | { checklist: null }>(
      'GET',
      `/api/sessions/${enc(sessionId)}/checklist?optional=1`
    );
    if (!res || ('checklist' in res && res.checklist === null)) return null;
    return res as BeSessionPlan;
  },
  patchSessionChecklist: (sessionId: string, stepId: string, body: { action?: 'confirm' | 'reject'; done?: boolean }) =>
    request<{ ok: boolean; plan: BeSessionPlan; goal_reached_widget?: ChatGoalReachedPacket }>(
      'PATCH',
      `/api/sessions/${enc(sessionId)}/checklist/${enc(stepId)}`,
      body
    ),
  confirmSessionGoal: (sessionId: string, body: { confirmed?: boolean; summary?: Partial<NonNullable<BeSessionPlan['draft_summary']>> }) =>
    request<{ ok: boolean; confirmed: boolean; summary_note?: BeNote }>('POST', `/api/sessions/${enc(sessionId)}/confirm-goal`, body),
  feedback: (chat_id: string, message_index: number, useful: boolean) =>
    request<{ ok: boolean }>('POST', '/api/feedback', { chat_id, message_index, useful }),

  // Calendar, Planner & Google Calendar (A2 + A3)
  events: () => request<BeEvent[]>('GET', '/api/events'),
  addEvent: (ev: Partial<BeEvent>) => request<BeEvent>('POST', '/api/events', ev),
  updateEvent: (id: string, patch: Partial<BeEvent>) =>
    request<{ event: BeEvent }>('PATCH', `/api/events/${enc(id)}`, patch),
  deleteEvent: (id: string) => request<{ ok: boolean }>('DELETE', `/api/events/${enc(id)}`),
  draftPlan: (opts?: { notebook_ids?: string[]; reschedule_event_ids?: string[]; note?: string }) =>
    request<BeDraft>('POST', '/api/plan/drafts', opts ?? {}),
  approvePlan: (draftId: string, items: BeDraftItem[]) =>
    request<{ created: BeEvent[]; updated: BeEvent[] }>('POST', `/api/plan/drafts/${enc(draftId)}/approve`, { items }),
  discardPlan: (draftId: string) => request<{ ok: boolean }>('DELETE', `/api/plan/drafts/${enc(draftId)}`),
  googleCalendarAuthUrl: () =>
    request<{ auth_url: string | null; connected?: boolean; mock?: boolean }>('GET', '/api/calendar/google/auth-url'),
  syncGoogleCalendar: () =>
    request<{ synced: number | unknown[]; failed: number | unknown[]; mock?: boolean }>(
      'POST',
      '/api/calendar/google/sync',
      {}
    ),

  // Streaks, Reminders, Dashboard (A1 #5)
  streak: () => request<BeStreak>('GET', '/api/streaks/me'),
  reminders: (days = 3) => request<{ window_days: number; reminders: BeReminder[] }>('GET', `/api/reminders?days=${days}`),
  dashboard: () => request<BeDashboard>('GET', '/api/dashboard'),

  // Recommendations (A2)
  recommendations: (course?: string, refresh = false) => {
    const params = new URLSearchParams();
    if (course) params.set('course', course);
    if (refresh) params.set('refresh', '1');
    const qs = params.toString();
    return request<{ items: BeRecommendation[]; refreshing: boolean; checked_at: string | null }>(
      'GET',
      qs ? `/api/recommendations?${qs}` : '/api/recommendations'
    );
  },
  recommendationFeedback: (id: string, useful: boolean) =>
    request<{ ok: boolean }>('POST', `/api/recommendations/${enc(id)}/feedback`, { useful }),

  // Community (A0 + A3)
  groups: () => request<BeGroup[]>('GET', '/api/groups'),
  createGroup: (name: string, is_public = true) =>
    request<BeGroup>('POST', '/api/groups', { name, is_public }),
  joinGroup: (code: string) =>
    request<{ group_id: string; name: string; is_public: boolean; member_count: number; already_member?: boolean }>(
      'POST',
      `/api/groups/${enc(code)}/join`,
      {}
    ),
  leaveGroup: (groupId: string) => request<{ ok: boolean }>('POST', `/api/groups/${enc(groupId)}/leave`, {}),
  leaderboard: (limit = 10) =>
    request<BeLeaderboardEntry[]>('GET', `/api/community/leaderboard?limit=${limit}`),
  shares: (groupId?: string) =>
    request<BeShare[]>('GET', groupId ? `/api/community/shares?group_id=${enc(groupId)}` : '/api/community/shares'),
  createShare: (body: {
    title: string;
    course?: string;
    group_id?: string | null;
    description?: string;
    payload?: Record<string, unknown>;
  }) => request<BeShare>('POST', '/api/community/shares', body),
  deleteShare: (id: string) => request<{ ok: boolean }>('DELETE', `/api/community/shares/${enc(id)}`),

  // Adaptive Learning & Quizzes v2 (CAT Quiz, DAG Diagnostic, Catch-Up Re-Pacer, Chat Quiz Grade)
  startAdaptiveQuiz: (body: { course: string; max_questions?: number; focus_concepts?: string[]; include_hard_ai?: boolean }) =>
    request<BeAdaptiveQuizStartRes>('POST', '/api/adaptive/quiz/start', body),
  hintAdaptiveQuiz: (quizId: string) =>
    request<{ quiz_id: string; hint_level: number; hint: string; hints_remaining: number }>(
      'POST',
      `/api/adaptive/quiz/${enc(quizId)}/hint`,
      {}
    ),
  answerAdaptiveQuiz: (quizId: string, answer: number | boolean | string | number[]) =>
    request<BeAdaptiveQuizAnswerRes>('POST', `/api/adaptive/quiz/${enc(quizId)}/answer`, { answer }),
  startDiagnostic: (courseId: string, max_questions = 8) =>
    request<BeDiagnosticStartRes>('POST', `/api/courses/${enc(courseId)}/diagnostic/start`, { max_questions }),
  answerDiagnostic: (courseId: string, diagId: string, answer: number | boolean | string | number[]) =>
    request<BeDiagnosticAnswerRes>(
      'POST',
      `/api/courses/${enc(courseId)}/diagnostic/${enc(diagId)}/answer`,
      { answer }
    ),
  applyDiagnostic: (courseId: string, diagId: string, approve_test_out_lesson_ids?: string[]) =>
    request<{ ok: boolean; tested_out_lesson_ids: string[]; roadmap?: BeRoadmap }>(
      'POST',
      `/api/courses/${enc(courseId)}/diagnostic/${enc(diagId)}/apply`,
      approve_test_out_lesson_ids ? { approve_test_out_lesson_ids } : {}
    ),
  repaceRoadmap: (courseId: string, body: { target_days?: number; target_weeks?: number; apply?: boolean }) =>
    request<BeRepaceRes>('POST', `/api/courses/${enc(courseId)}/roadmap/repace`, body),
  gradeChatQuiz: (course: string, topic: string, questions: unknown[], answers: unknown[]) =>
    request<BeReviewGradeRes>('POST', '/api/quizzes/grade', { course, topic, questions, answers }),

  // Admin Settings & Vault (is_admin only)
  adminSettings: () => request<Record<string, unknown>>('GET', '/api/admin/settings'),
  saveAdminSettings: (body: Record<string, unknown>) =>
    request<{ ok: boolean }>('PUT', '/api/admin/settings', body),
  adminSecrets: () => request<{ items: { name: string; last4: string; updated_at: string | null }[] }>('GET', '/api/admin/secrets'),
  saveAdminSecret: (name: string, value: string) =>
    request<{ ok: boolean }>('PUT', `/api/admin/secrets/${enc(name)}`, { value }),
};
