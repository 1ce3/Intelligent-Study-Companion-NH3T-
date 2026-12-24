import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import confetti from 'canvas-confetti';
import {
  CONCEPTS,
  type AvatarConfig,
  type BookmarkView,
  type ChatMessage,
  type ChatSegment,
  type ChatSessionMeta,
  type CitationRef,
  type ConceptDefinition,
  type CourseData,
  type CourseFile,
  type DashboardAnalyticsView,
  type DeadlineItem,
  type Flashcard,
  type LeaderboardGroupView,
  type PlanBlock,
  type RecallHistoryView,
  type ReminderView,
  type ReviewFormType,
  type ReviewQuestionView,
  type SessionChecklistView,
  type SharedNoteItem,
  type StudyGroupView,
  type TimeSlotBand,
  type TodayTask,
} from '../data/mockStudyData';
import {
  Api,
  ApiError,
  DEFAULT_PREFERENCES,
  type AuthUser,
  type BeCourse,
  type BeDraft,
  type BeDraftItem,
  type BeEvent,
  type BePreLessonRes,
  type BeQuickCheckRes,
  type BeReviewGradeRes,
  type BeReviewItem,
  type BeRoadmap,
  type BeShare,
  type StudentPreferences,
} from '../api/client';
import {
  conceptKey,
  dateOfDay,
  fromPreferences,
  LESSON_STATUS,
  toBookmark,
  toChatSessionMeta,
  toChatVisuals,
  toCourseData,
  toDashboardAnalytics,
  toDeadlines,
  toDraftBlocks,
  toFile,
  toFlashcard,
  toGroup,
  toHallucinationCheck,
  toHistory,
  toInlineFlashcards,
  toInlineQuiz,
  toLeaderboardGroup,
  toLessonCompleted,
  toPlanBlocks,
  toPreferences,
  toQuickCheck,
  toRecallHistory,
  toRecommendations,
  toReminder,
  toReviewQuestions,
  toSegments,
  toSessionChecklist,
  toSharedNote,
  stripInlineProseCitations,
  toTasks,
  ymd,
} from '../api/adapters';
import {
  QUICK_GUIDE_STEPS,
  DETAILED_GUIDE_STEPS,
  HELP_SPOTLIGHT_TOPICS,
  type GuideVariant,
  type TutorialStep,
  type TutorialStepId,
  type HelpTopicId,
  type MascotMood,
} from '../data/tutorialSteps';
import { playThemeSound, type ThemeId } from '../utils/sound';

export type NavDestination = 'today' | 'courses' | 'course' | 'plan' | 'group' | 'settings';
export type CourseTab = 'board' | 'chat' | 'cards' | 'quiz' | 'map' | 'bookmarks';
export type DashboardWidgetId =
  | 'checklist'
  | 'streak'
  | 'reminders'
  | 'deadlines'
  | 'due-cards'
  | 'courses'
  | 'group-streak';

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetId[] = [
  'checklist',
  'streak',
  'reminders',
  'deadlines',
  'due-cards',
  'courses',
  'group-streak',
];

export const ALL_DASHBOARD_WIDGETS: { id: DashboardWidgetId; label: string; desc: string }[] = [
  { id: 'checklist', label: 'Today’s checklist', desc: 'Bite-sized daily study tasks' },
  { id: 'streak', label: 'Study rhythm & heatmap', desc: 'Streak, 28-day activity & stats' },
  { id: 'reminders', label: 'Study reminders', desc: 'Upcoming alerts & deadlines' },
  { id: 'deadlines', label: 'Coming up soon', desc: 'Upcoming quizzes & assignments' },
  { id: 'due-cards', label: 'Flashcards ready', desc: 'Due SM-2 cards count & jump' },
  { id: 'courses', label: 'Your course notebooks', desc: 'Quick launch cards for each class' },
  { id: 'group-streak', label: 'Community sharing', desc: 'Latest shared classmate notes' },
];

export interface SavedTutorialProgress {
  variant: GuideVariant;
  stepIndex: number;
  skippedCount: number;
}

export type SignInRequest =
  | { kind: 'signup'; name: string; email: string; password: string }
  | { kind: 'login'; email: string; password: string }
  | { kind: 'demo' };

interface LocalUiState {
  theme: ThemeId;
  activeCourseId: string;
  savedTutorial: SavedTutorialProgress | null;
  tutorialActive: boolean;
  guideVariant: GuideVariant;
  tutorialStepIndex: number;
  skippedCount: number;
  quizAnswersByCourse: Record<string, Record<string, number>>;
  quizSubmittedByCourse: Record<string, boolean>;
  addedShareIds: string[];
  prefsExtra: Partial<StudentPreferences>;
  reducedMotion?: boolean;
  largeText?: boolean;
  soundEnabled?: boolean;
  companionTucked?: boolean;
  /** Chat open per notebook, so a reload reopens it instead of the oldest chat */
  activeSessionIdByCourse?: Record<string, string>;
  /** Unapproved AI week plan, kept across reloads (per user: localStorage is shared by accounts) */
  planDraft?: { userId: string; draft: BeDraft } | null;
  /** Sources the student switched off for Study Chat; kept across reloads. */
  pausedSourceIds?: string[];
}

interface StudyContextValue {
  mode: ThemeId;
  activeTheme: ThemeId;
  notFoundRoute: boolean;
  setMode: (theme: ThemeId) => void;

  user: AuthUser | null;
  authChecked: boolean;
  loading: boolean;
  guestMode: boolean;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  models: { id: string; label: string; description: string; default?: boolean }[];
  selectedModel: string;
  setSelectedModel: (modelId: string) => void;
  signIn: (req: SignInRequest, guideChoice: GuideVariant | 'skip') => Promise<string | null>;
  signOut: () => Promise<void>;
  resetConceptPrototype: () => void;

  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  nav: NavDestination;
  setNav: (nav: NavDestination, targetTab?: CourseTab) => void;
  activeCourseId: string;
  setActiveCourseId: (id: string) => void;
  courseTab: CourseTab;
  setCourseTab: (tab: CourseTab) => void;
  activeCourse: CourseData | null;
  courses: CourseData[];
  allSources: CourseFile[];

  newNotebookOpen: boolean;
  setNewNotebookOpen: (open: boolean, reason?: 'cancel' | 'close') => void;
  createNotebook: (name: string, goal?: string) => Promise<{ status: 'created' | 'duplicate'; existingId?: string }>;
  openExistingNotebook: (courseId: string) => void;
  updateCourseMeta: (courseId: string, patch: { name?: string; goal?: string; duration_weeks?: number }) => Promise<boolean>;
  deleteNotebook: (courseId: string) => Promise<void>;
  updateCourseInstructions: (text: string) => Promise<void>;
  toggleMemoryEnabled: (enabled: boolean) => Promise<void>;
  cycleRoadmapStep: (stepId: string) => Promise<void>;
  forgetMemoryItem: (memoryId: string) => void;

  // Sources (A1 #1)
  uploadSource: (file: File, courseName?: string) => Promise<string | null>;
  moveSource: (sourceId: string, courseName: string | null) => Promise<void>;
  deleteSource: (sourceId: string) => Promise<void>;

  // Roadmap builder (A1 #2)
  previewRoadmap: (
    courseId: string,
    opts: {
      goal?: string;
      lesson_list?: string;
      duration_weeks?: number;
      days_per_week?: number;
      mode?: 'grounded' | 'self_study';
      level?: 'beginner' | 'intermediate' | 'advanced';
      topic?: string;
    }
  ) => Promise<{ roadmap?: BeRoadmap; error?: string; status?: number }>;
  commitRoadmap: (courseId: string, payload: Record<string, unknown>) => Promise<boolean>;

  // Chat & A3 Chat History + Session Checklists
  chatMode: 'direct' | 'coach';
  setChatMode: (mode: 'direct' | 'coach') => void;
  isTyping: boolean;
  chatSessions: ChatSessionMeta[];
  activeSessionId: string;
  selectChatSession: (sessionId: string) => Promise<void>;
  startNewChatSession: () => void;
  updateChatFolder: (chatId: string, folder: string | null) => Promise<void>;
  activeChecklist: SessionChecklistView | null;
  updateChecklistStep: (stepId: string, body: { action?: 'confirm' | 'reject'; done?: boolean }) => Promise<void>;
  confirmSessionGoal: (confirmed: boolean, summaryTitle?: string) => Promise<void>;
  sendMessage: (
    text: string,
    overrideMode?: 'direct' | 'coach',
    opts?: { model?: string; resend?: boolean }
  ) => Promise<void>;
  /** Abort the reply that is currently streaming (no-op when idle). */
  stopGenerating: () => void;
  /** Re-ask the latest student message, replacing the last reply; pass a model id (e.g. 'reasoning') to switch route. */
  retryLastReply: (model?: string) => Promise<void>;
  /** Rate an auto-highlighted concept; 'not_a_concept' un-highlights it everywhere for this user. */
  rateConcept: (term: string, rating: 'helpful' | 'not_a_concept') => Promise<void>;
  /** Jump to Quiz → Feynman Recall with this topic pre-filled. */
  startFeynmanCheck: (topic: string) => void;
  /** Topic queued by startFeynmanCheck; QuizPanel consumes it once. */
  feynmanPrefill: string | null;
  clearFeynmanPrefill: () => void;
  rateMessage: (messageId: string, rating: 'up' | 'down') => void;
  toggleCourseFile: (fileId: string) => void;
  readingDrawerOpen: boolean;
  setReadingDrawerOpen: (open: boolean) => void;
  activeCitationId: string | null;
  openCitation: (citationId: string) => void;
  concepts: Record<string, ConceptDefinition>;
  citations: Record<string, CitationRef>;

  // Unified Bookmarks & Notes (A1 #6)
  bookmarks: BookmarkView[];
  toggleBookmark: (
    kind: BookmarkView['kind'],
    refId: string | null,
    snapshot: Record<string, unknown>,
    courseName?: string
  ) => Promise<void>;
  removeBookmark: (bookmarkId: string) => Promise<void>;
  isBookmarked: (kind: BookmarkView['kind'], refId: string | null) => boolean;
  saveConceptToNotes: (conceptKey: string) => Promise<void>;
  walkThroughConcept: (conceptKey: string) => void;
  addCustomNote: (title: string, body: string, source?: string) => Promise<void>;
  /** Deletes a saved note of the active notebook; the toast offers Undo. */
  deleteNote: (noteId: string) => Promise<void>;

  // Review & Recall (A1 #3)
  quizAnswersByCourse: Record<string, Record<string, number>>;
  quizSubmittedByCourse: Record<string, boolean>;
  setQuizAnswer: (courseId: string, qId: string, optionIdx: number) => void;
  submitQuiz: (courseId: string, score: number, total: number) => void;
  resetQuiz: (courseId: string) => void;
  generateReview: (
    form: ReviewFormType,
    count?: number
  ) => Promise<{ items: ReviewQuestionView[]; rawItems: BeReviewItem[]; flashcards?: Flashcard[]; error?: string }>;
  gradeReview: (
    rawItems: BeReviewItem[],
    answers: Array<number | boolean | number[] | string | null>
  ) => Promise<BeReviewGradeRes | null>;
  refreshCourseAndProgress: (courseId?: string) => Promise<void>;
  loadPreLessonCheckIn: (lessonId?: string) => Promise<BePreLessonRes | null>;
  runQuickCheck: (payload: Parameters<typeof Api.quickCheck>[0]) => Promise<BeQuickCheckRes | null>;
  loadRecallHistory: (courseName?: string) => Promise<RecallHistoryView[]>;

  // Flashcards SM-2 (A1 #4)
  dueFlashcardsCount: number;
  markFlashcard: (cardId: string, status: 'learning' | 'got-it') => void;
  reviewFlashcardSm2: (cardId: string, rating: 'again' | 'hard' | 'good' | 'easy') => Promise<Flashcard | null>;
  loadDueFlashcards: (courseName?: string) => Promise<Flashcard[]>;

  // Preferences, Avatar, Export (A2 + A3)
  preferences: StudentPreferences;
  prefsSaveStatus: 'idle' | 'saving' | 'saved';
  updatePreferences: (patch: Partial<StudentPreferences>) => Promise<void>;
  avatar: AvatarConfig;
  updateAvatar: (next: AvatarConfig) => Promise<void>;
  exportMyData: () => Promise<void>;

  // Recommendations (A2)
  refreshRecommendations: (courseId?: string) => Promise<void>;
  rateRecommendation: (recId: string, useful: boolean) => Promise<void>;

  // Dashboard, Streaks, Reminders (A1 #5)
  dashboardWidgets: DashboardWidgetId[];
  toggleDashboardWidget: (id: DashboardWidgetId) => void;
  moveDashboardWidget: (fromIndex: number, toIndex: number) => void;
  resetDashboardWidgets: () => void;
  tasks: TodayTask[];
  toggleTask: (taskId: string) => void;
  deadlines: DeadlineItem[];
  streak: { current: number; longest: number };
  reminders: ReminderView[];
  dashboardAnalytics: DashboardAnalyticsView | null;
  celebrate: () => void;

  // Tutorial & Mascot
  tutorialActive: boolean;
  guideVariant: GuideVariant;
  tutorialSteps: TutorialStep[];
  tutorialStepIndex: number;
  currentTutorialStep: TutorialStep | null;
  savedTutorial: SavedTutorialProgress | null;
  tutorialLeaveReason: 'none' | 'skipped' | 'cancelled' | 'navigated';
  mascotMood: MascotMood;
  startTutorial: (variant: GuideVariant) => void;
  resumeTutorial: () => void;
  startHelpSpotlight: (topic: HelpTopicId) => void;
  advanceTutorialIfStep: (stepId: TutorialStepId) => void;
  recoverCurrentStep: () => void;
  nextTutorialStep: (asSkip?: boolean) => void;
  prevTutorialStep: () => void;
  endTutorial: (completed?: boolean) => void;

  // Calendar & Google Calendar (A2 + A3)
  planBlocks: PlanBlock[];
  missedEvents: BeEvent[];
  draftUnplaced: { title: string; course?: string; reason: string }[];
  draftFutureItems: BeDraftItem[];
  planDraftState: 'idle' | 'generating' | 'reviewing' | 'approved';
  startPlanDraft: (opts?: { notebook_ids?: string[]; reschedule_event_ids?: string[]; note?: string }) => void;
  toggleDraftBlock: (blockId: string) => void;
  approvePlanDraft: () => void;
  discardPlanDraft: () => void;
  movePlanBlock: (blockId: string, day: PlanBlock['day'], slot: TimeSlotBand) => void;
  updatePlanBlock: (blockId: string, patch: Partial<PlanBlock>) => void;
  addPlanBlock: (block: Omit<PlanBlock, 'id'> & { eventKind?: BeEvent['kind']; exactDate?: string }) => void;
  deletePlanBlock: (blockId: string) => void;
  googleCalConnected: boolean;
  connectGoogleCalendar: () => Promise<void>;
  syncGoogleCalendar: () => Promise<void>;

  // Community (A0 + A3)
  groups: StudyGroupView[];
  leaderboard: LeaderboardGroupView[];
  sharedNotes: SharedNoteItem[];
  saveSharedNote: (sharedId: string) => void;
  createStudyGroup: (name: string, isPublic?: boolean) => Promise<boolean>;
  joinStudyGroup: (code: string) => Promise<boolean>;
  /** Leaves a study group (the last member leaving deletes it). */
  leaveStudyGroup: (groupId: string, name?: string) => Promise<boolean>;
  shareOwnNote: (payload: { title: string; course?: string; groupId?: string | null; description: string }) => Promise<boolean>;
  deleteOwnShare: (shareId: string) => Promise<void>;

  // Accessibility & Sound
  reducedMotion: boolean;
  setReducedMotion: (val: boolean) => void;
  largeText: boolean;
  setLargeText: (val: boolean) => void;
  soundEnabled: boolean;
  setSoundEnabled: (val: boolean) => void;
  companionTucked: boolean;
  setCompanionTucked: (val: boolean) => void;
  playClick: (kind?: 'click' | 'flip' | 'success' | 'pop') => void;
}

const StudyContext = createContext<StudyContextValue | null>(null);

const UI_STORAGE_KEY = 'study_companion_ui_v3';
const VALID_NAVS: NavDestination[] = ['today', 'courses', 'course', 'plan', 'group', 'settings'];
const VALID_TABS: CourseTab[] = ['board', 'chat', 'cards', 'quiz', 'map', 'bookmarks'];
const DEFAULT_SLOT_TIME24: Record<TimeSlotBand, string> = { morning: '10:00', afternoon: '14:30', evening: '19:00' };
const sessionIdFor = (courseId: string) => `course-${courseId}`;
const showError = (err: unknown) => toast.error(err instanceof Error ? err.message : 'Something went wrong');

const HASH_PREFIX: Record<ThemeId, string> = { aero: 'aero', webcore: 'os99' };
const THEME_FROM_PREFIX: Record<string, ThemeId> = { aero: 'aero', os99: 'webcore', webcore: 'webcore' };

interface ParsedHash {
  theme?: ThemeId;
  nav?: NavDestination;
  tab?: CourseTab;
  /** `#/course/<tab>/<courseId>`: the notebook this tab shows, so two tabs / a reload / a shared link keep it */
  courseId?: string;
  notFound: boolean;
}

function parseHash(): ParsedHash {
  const rawParts = window.location.hash.replace(/^#\/?/, '').trim().split('/').filter(Boolean);
  const parts = rawParts.map((p) => p.toLowerCase());
  if (!parts.length) return { theme: 'aero', notFound: false };
  // Support both clean routes (#/today, #/course/quiz) and legacy #/aero/... prefixes
  const hasPrefix = parts[0] in THEME_FROM_PREFIX;
  const rest = hasPrefix ? parts.slice(1) : parts;
  if (!rest.length) return { theme: 'aero', notFound: false };
  // The nav item reads "Community", so #/community is an alias of #/group (D-17)
  const nav = (rest[0] === 'community' ? 'group' : rest[0]) as NavDestination;
  if (!VALID_NAVS.includes(nav)) return { theme: 'aero', notFound: true };
  if (nav === 'course' && rest[1]) {
    const rawTab = rest[1] === 'notes' ? 'bookmarks' : rest[1];
    const tab = rawTab as CourseTab;
    if (!VALID_TABS.includes(tab) || rest.length > 3) return { theme: 'aero', notFound: true };
    const rawId = rest[2] ? rawParts[rawParts.length - 1] : undefined;
    return { theme: 'aero', nav, tab, courseId: rawId ? decodeURIComponent(rawId) : undefined, notFound: false };
  }
  return rest.length > 1 ? { theme: 'aero', notFound: true } : { theme: 'aero', nav, notFound: false };
}

function writeHash(_theme: ThemeId, nav: NavDestination, tab: CourseTab) {
  const next = nav === 'course' ? `#/course/${tab}` : `#/${nav}`;
  const cur = window.location.hash;
  // `#/course/chat/<id>` already is `#/course/chat` (the id is added by the course-id sync effect)
  if (cur !== next && !(nav === 'course' && cur.startsWith(`${next}/`))) window.location.hash = next;
}

function loadUi(): LocalUiState {
  const base: LocalUiState = {
    theme: 'aero',
    activeCourseId: '',
    savedTutorial: null,
    tutorialActive: false,
    guideVariant: 'quick',
    tutorialStepIndex: 0,
    skippedCount: 0,
    quizAnswersByCourse: {},
    quizSubmittedByCourse: {},
    addedShareIds: [],
    prefsExtra: {},
  };
  try {
    const raw = localStorage.getItem(UI_STORAGE_KEY);
    if (raw) {
      const ui: LocalUiState = { ...base, ...JSON.parse(raw) };
      // Never auto-restart a tour on page load: the step list (guide vs. Aqua Buddy spotlight) is not stored, so a
      // spotlight left open came back as guide step 1 "Create your first notebook". Offer it as Resume instead.
      if (ui.tutorialActive) {
        ui.savedTutorial = ui.savedTutorial ?? { variant: ui.guideVariant, stepIndex: ui.tutorialStepIndex, skippedCount: ui.skippedCount };
        ui.tutorialActive = false;
      }
      return ui;
    }
  } catch {
    // ignore corrupted storage
  }
  return base;
}

const toWidgets = (l: { main?: string[]; hidden?: string[] } | null): DashboardWidgetId[] => {
  const ids = (l?.main || []).filter((w): w is DashboardWidgetId =>
    ALL_DASHBOARD_WIDGETS.some((x) => x.id === w)
  );
  if (!ids.length) return DEFAULT_DASHBOARD_WIDGETS;
  // Auto-include newly introduced 'reminders' widget if user has never explicitly hidden it
  const hidden = new Set(l?.hidden || []);
  if (!ids.includes('reminders') && !hidden.has('reminders')) {
    return [...ids, 'reminders'];
  }
  return ids;
};
const fromWidgets = (w: DashboardWidgetId[]) => ({
  main: w,
  side: [],
  hidden: ALL_DASHBOARD_WIDGETS.map((x) => x.id).filter((id) => !w.includes(id)),
});

async function loadCourse(
  c: BeCourse,
  allBeSources: Awaited<ReturnType<typeof Api.sources>>,
  terms: string[],
  knownChatIds?: Set<string>
): Promise<CourseData> {
  const empty = <T,>(fallback: T) => (err: unknown) => {
    if (err instanceof ApiError && err.status === 404) return fallback;
    return fallback;
  };
  const mine = allBeSources.filter((s) => s.course === c.name);
  const sid = sessionIdFor(c.id);
  const shouldLoadChat = !knownChatIds || knownChatIds.has(sid);
  const [roadmap, notes, flashcards, graph, memory, history, adaptive, recs, contents] = await Promise.all([
    Api.roadmap(c.id).catch(empty<BeRoadmap>({ lessons: [] })),
    Api.notes(c.name).catch(empty([])),
    Api.flashcards(c.name).catch(empty([])),
    Api.graph(c.name).catch(empty(null)),
    Api.memory(c.id).catch(empty(null)),
    shouldLoadChat
      ? Api.chatHistory(sid).catch(empty({ id: sid, title: '', folder: null, messages: [] }))
      : Promise.resolve({ id: sid, title: '', folder: null, messages: [] }),
    Api.adaptiveProfile(c.id).catch(empty(null)),
    Api.recommendations(c.name).catch(empty({ items: [], refreshing: false, checked_at: null })),
    Promise.all(mine.map((s) => Api.sourceContent(s.id).catch(() => null))),
  ]);
  const mcqItems: BeReviewItem[] = [];
  return toCourseData(c, {
    lessons: roadmap.lessons || [],
    scheduleStatus: roadmap.schedule_status ?? null,
    files: (() => {
      const paused = new Set(loadUi().pausedSourceIds || []);
      return mine.map((s, i) => ({ ...toFile(s, contents[i]), enabled: !paused.has(s.id) }));
    })(),
    notes,
    flashcards,
    quiz: notes.length >= 2 || mine.length > 0 ? mcqItems : [],
    graph,
    memory,
    adaptiveProfile: adaptive,
    recommendations: recs.items || [],
    recommendationsRefreshing: Boolean(recs.refreshing),
    messages: toHistory(history.messages || [], [...terms, ...(graph?.nodes || []).map((n) => n.title || '')]),
  });
}

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialUi = useRef(loadUi()).current;
  const initialRoute = parseHash();
  const [theme, setTheme] = useState<ThemeId>('aero');
  const [notFoundRoute, setNotFoundRoute] = useState<boolean>(initialRoute.notFound);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [guestMode, setGuestMode] = useState(false);
  const [models, setModels] = useState<{ id: string; label: string; description: string; default?: boolean }[]>([
    { id: 'auto', label: 'Auto', description: 'Picks the best model for each message', default: true },
  ]);
  const [selectedModel, setSelectedModel] = useState<string>('auto');

  useEffect(() => {
    Api.models()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setModels(list);
      })
      .catch(() => undefined);
  }, []);

  const enterGuestMode = useCallback(() => {
    setGuestMode(true);
  }, []);

  const exitGuestMode = useCallback(() => {
    setGuestMode(false);
  }, []);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const [nav, setNavState] = useState<NavDestination>(initialRoute.nav ?? 'today');
  const [courseTab, setCourseTabState] = useState<CourseTab>(initialRoute.tab ?? 'board');
  const [courses, setCourses] = useState<CourseData[]>([]);
  const [allSources, setAllSources] = useState<CourseFile[]>([]);
  const [activeCourseId, setActiveCourseId] = useState<string>(initialRoute.courseId || initialUi.activeCourseId);
  const [newNotebookOpen, setNewNotebookOpenState] = useState(false);

  const [preferences, setPreferences] = useState<StudentPreferences>(DEFAULT_PREFERENCES);
  const [prefsExtra, setPrefsExtra] = useState<Partial<StudentPreferences>>(initialUi.prefsExtra);
  const [prefsSaveStatus, setPrefsSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [avatar, setAvatar] = useState<AvatarConfig>({ face: null, head: null, top: null });
  const [dashboardWidgets, setDashboardWidgets] = useState<DashboardWidgetId[]>(DEFAULT_DASHBOARD_WIDGETS);

  const [chatMode, setChatMode] = useState<'direct' | 'coach'>('coach');
  const [isTyping, setIsTyping] = useState(false);
  const chatAbortRef = useRef<AbortController | null>(null);
  const [feynmanPrefill, setFeynmanPrefill] = useState<string | null>(null);
  const [chatSessions, setChatSessions] = useState<ChatSessionMeta[]>([]);
  const [activeSessionIdByCourse, setActiveSessionIdByCourse] = useState<Record<string, string>>(
    {}
  );
  const [sessionChecklists, setSessionChecklists] = useState<Record<string, SessionChecklistView>>({});
  const [readingDrawerOpen, setReadingDrawerOpen] = useState(false);
  const [activeCitationId, setActiveCitationId] = useState<string | null>(null);
  const [concepts, setConcepts] = useState<Record<string, ConceptDefinition>>(CONCEPTS);
  const [citations, setCitations] = useState<Record<string, CitationRef>>({});
  // Replies restored from history bring their citations and concept definitions along; register them so
  // citation chips open the right page and concept chips render as popovers again.
  useEffect(() => {
    const restored = courses.flatMap((c) => c.messages.flatMap((m) => m.citationRefs || []));
    if (restored.length) {
      setCitations((prev) => {
        const missing = restored.filter((r) => !prev[r.id]);
        return missing.length ? { ...prev, ...Object.fromEntries(missing.map((r) => [r.id, r])) } : prev;
      });
    }
    const defs = courses.flatMap((c) =>
      c.messages.flatMap((m) => (m.conceptDefs || []).map((d) => ({ ...d, courseId: c.id })))
    );
    if (defs.length) {
      setConcepts((prev) => {
        const missing = defs.filter((d) => !prev[conceptKey(d.term)]);
        if (!missing.length) return prev;
        const next = { ...prev };
        for (const d of missing) next[conceptKey(d.term)] = { term: d.term, summary: d.summary, example: '', courseId: d.courseId };
        return next;
      });
    }
  }, [courses]);

  // Bookmarks & Flashcards SM-2
  const [bookmarks, setBookmarks] = useState<BookmarkView[]>([]);
  const [dueFlashcardsCount, setDueFlashcardsCount] = useState(0);

  // Tutorial & Mascot state
  const [tutorialActive, setTutorialActive] = useState<boolean>(initialUi.tutorialActive);
  const [guideVariant, setGuideVariant] = useState<GuideVariant>(initialUi.guideVariant);
  const [tutorialSteps, setTutorialSteps] = useState<TutorialStep[]>(
    initialUi.guideVariant === 'detailed' ? DETAILED_GUIDE_STEPS : QUICK_GUIDE_STEPS
  );
  const [tutorialStepIndex, setTutorialStepIndex] = useState<number>(initialUi.tutorialStepIndex);
  const [skippedCount, setSkippedCount] = useState<number>(initialUi.skippedCount);
  const [savedTutorial, setSavedTutorial] = useState<SavedTutorialProgress | null>(initialUi.savedTutorial);
  const [tutorialLeaveReason, setTutorialLeaveReason] = useState<'none' | 'skipped' | 'cancelled' | 'navigated'>('none');
  const [tempMood, setTempMood] = useState<MascotMood | null>(null);
  const stepLockUntilRef = useRef<number>(0);

  // Events, Calendar, Dashboard, Community
  const [events, setEvents] = useState<BeEvent[]>([]);
  const [draft, setDraft] = useState<BeDraft | null>(null);
  const [draftBlocks, setDraftBlocks] = useState<PlanBlock[]>([]);
  const [planDraftState, setPlanDraftState] = useState<'idle' | 'generating' | 'reviewing' | 'approved'>('idle');
  const [googleCalConnected, setGoogleCalConnected] = useState(false);

  const [shares, setShares] = useState<BeShare[]>([]);
  const [groups, setGroups] = useState<StudyGroupView[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardGroupView[]>([]);
  const [addedShareIds, setAddedShareIds] = useState<string[]>(initialUi.addedShareIds);
  const [streak, setStreak] = useState({ current: 0, longest: 0 });
  const [reminders, setReminders] = useState<ReminderView[]>([]);
  const [dashboardAnalytics, setDashboardAnalytics] = useState<DashboardAnalyticsView | null>(null);

  const [quizAnswersByCourse, setQuizAnswersByCourse] = useState<Record<string, Record<string, number>>>(
    initialUi.quizAnswersByCourse
  );
  const [quizSubmittedByCourse, setQuizSubmittedByCourse] = useState<Record<string, boolean>>(
    initialUi.quizSubmittedByCourse
  );

  const [reducedMotion, setReducedMotionState] = useState<boolean>(() =>
    typeof initialUi.reducedMotion === 'boolean'
      ? initialUi.reducedMotion
      : typeof window !== 'undefined'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false
  );
  const [largeText, setLargeText] = useState<boolean>(() => Boolean(initialUi.largeText));
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => Boolean(initialUi.soundEnabled));
  const [companionTucked, setCompanionTucked] = useState<boolean>(() => Boolean(initialUi.companionTucked));
  const [pausedSourceIds, setPausedSourceIds] = useState<string[]>(() => initialUi.pausedSourceIds || []);

  const activeTheme = theme;
  const activeCourse = courses.find((c) => c.id === activeCourseId) ?? (courses.length > 0 ? courses[0] : null);
  const activeSessionId = activeCourse
    ? activeSessionIdByCourse[activeCourse.id] || sessionIdFor(activeCourse.id)
    : 'general';
  const activeChecklist = sessionChecklists[activeSessionId] ?? null;

  const currentTutorialStep =
    tutorialActive && tutorialSteps[tutorialStepIndex] ? tutorialSteps[tutorialStepIndex] : null;
  const mascotMood: MascotMood = tempMood ?? (currentTutorialStep ? currentTutorialStep.mood : 'idle');

  // Derived views of server events
  const todayStr = ymd(new Date());
  // Chronological inside every day/slot cell (the grid renders in array order)
  const planBlocks = [...toPlanBlocks(events, courses), ...draftBlocks].sort((a, b) =>
    a.time24.localeCompare(b.time24)
  );
  const missedEvents = events.filter(
    (e) => e.status === 'missed' || (e.kind === 'study' && e.status !== 'done' && e.date < todayStr)
  );
  const draftUnplaced = draft?.unplaced || [];
  const last7Day = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 6);
    return ymd(d);
  })();
  const draftFutureItems = (draft?.items || []).filter((it) => it.date > last7Day);
  const tasks = toTasks(events, courses);
  const deadlines = toDeadlines(events, courses);
  const sharedNotes = shares.map((s) => toSharedNote(s, courses, addedShareIds.includes(s.id), user?.id));

  useEffect(() => {
    const ui: LocalUiState = {
      theme,
      activeCourseId,
      savedTutorial,
      tutorialActive,
      guideVariant,
      tutorialStepIndex,
      skippedCount,
      quizAnswersByCourse,
      quizSubmittedByCourse,
      addedShareIds,
      prefsExtra,
      reducedMotion,
      largeText,
      soundEnabled,
      companionTucked,
      pausedSourceIds,
      activeSessionIdByCourse,
      planDraft: user ? (draft ? { userId: user.id, draft } : null) : initialUi.planDraft ?? null,
    };
    try {
      localStorage.setItem(UI_STORAGE_KEY, JSON.stringify(ui));
    } catch {
      // ignore
    }
  }, [
    theme,
    activeCourseId,
    savedTutorial,
    tutorialActive,
    guideVariant,
    tutorialStepIndex,
    skippedCount,
    quizAnswersByCourse,
    quizSubmittedByCourse,
    addedShareIds,
    prefsExtra,
    reducedMotion,
    largeText,
    soundEnabled,
    companionTucked,
    pausedSourceIds,
    activeSessionIdByCourse,
    draft,
    user,
  ]);

  // ── loading from backend ──
  const learnConcepts = useCallback((list: CourseData[]) => {
    setConcepts((prev) => {
      const next = { ...prev };
      for (const c of list) {
        for (const n of c.graphNodes || []) {
          const key = conceptKey(n.label);
          if (!next[key] && n.summary) next[key] = { term: n.label, summary: n.summary, example: '', courseId: c.id };
        }
      }
      return next;
    });
  }, []);

  const conceptTerms = useCallback(() => Object.values(concepts).map((d) => d.term), [concepts]);

  const fetchVisibleShares = useCallback(async (groupIds: string[]): Promise<BeShare[]> => {
    const [pubShares, ...groupShares] = await Promise.all([
      Api.shares().catch(() => []),
      ...groupIds.map((gid) => Api.shares(gid).catch(() => [])),
    ]);
    const byId = new Map<string, BeShare>();
    for (const s of [...groupShares.flat(), ...pubShares]) {
      if (!byId.has(s.id)) byId.set(s.id, s);
    }
    return Array.from(byId.values()).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  }, []);

  const reloadSourcesAndCourses = useCallback(async () => {
    const [list, beSources, chatsList] = await Promise.all([
      Api.courses(),
      Api.sources(),
      Api.chats().catch(() => []),
    ]);
    const knownChatIds = new Set(chatsList.map((ch) => ch.id));
    const allContent = await Promise.all(beSources.map((s) => Api.sourceContent(s.id).catch(() => null)));
    setAllSources(beSources.map((s, i) => toFile(s, allContent[i])));
    const loaded = await Promise.all(list.map((c) => loadCourse(c, beSources, conceptTerms(), knownChatIds)));
    setCourses((prev) =>
      loaded.map((fresh) => {
        const old = prev.find((p) => p.id === fresh.id);
        return old && old.messages.length >= fresh.messages.length ? { ...fresh, messages: old.messages } : fresh;
      })
    );
    learnConcepts(loaded);
  }, [conceptTerms, learnConcepts]);

  const reloadCourse = useCallback(
    async (courseId: string) => {
      const [list, beSources, dueCards, chatsList] = await Promise.all([
        Api.courses(),
        Api.sources(),
        Api.flashcards(undefined, true).catch(() => []),
        Api.chats().catch(() => []),
      ]);
      const knownChatIds = new Set(chatsList.map((ch) => ch.id));
      setDueFlashcardsCount(dueCards.length);
      const allContent = await Promise.all(beSources.map((s) => Api.sourceContent(s.id).catch(() => null)));
      setAllSources(beSources.map((s, i) => toFile(s, allContent[i])));
      const be = list.find((c) => c.id === courseId);
      if (!be) return;
      const fresh = await loadCourse(be, beSources, conceptTerms(), knownChatIds);
      setCourses((prev) =>
        prev.map((c) =>
          c.id === courseId
            ? { ...fresh, messages: c.messages.length >= fresh.messages.length ? c.messages : fresh.messages }
            : c
        )
      );
      learnConcepts([fresh]);
    },
    [conceptTerms, learnConcepts]
  );

  const reloadEventsAndDashboard = useCallback(async (reminderDays = 3) => {
    const [evs, st, dash, rem, grp] = await Promise.all([
      Api.events().catch(() => []),
      Api.streak().catch(() => ({ user_streak: { current_streak: 0, longest_streak: 0 }, groups: [] })),
      Api.dashboard().catch(() => null),
      Api.reminders(reminderDays).catch(() => ({ window_days: reminderDays, reminders: [] })),
      Api.groups().catch(() => []),
    ]);
    setEvents(evs);
    setStreak({ current: st.user_streak.current_streak, longest: st.user_streak.longest_streak });
    setDashboardAnalytics(toDashboardAnalytics(dash));
    setReminders((rem.reminders || []).map(toReminder));
    const mergedGroups = (grp.length ? grp : st.groups || []).map(toGroup);
    setGroups(mergedGroups);
  }, []);

  const reloadCommunity = useCallback(async () => {
    const [grp, lb] = await Promise.all([
      Api.groups().catch(() => []),
      Api.leaderboard(10).catch(() => []),
    ]);
    const sh = await fetchVisibleShares(grp.map((g) => g.group_id));
    setGroups(grp.map(toGroup));
    setLeaderboard(lb.map(toLeaderboardGroup));
    setShares(sh);
  }, [fetchVisibleShares]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [prefs, layout, list, beSources, bmList, dueCards, av, chatsList, lbList, grpList] = await Promise.all([
        Api.getPrefs(),
        Api.getLayout(),
        Api.courses(),
        Api.sources(),
        Api.bookmarks().catch(() => []),
        Api.flashcards(undefined, true).catch(() => []),
        Api.getAvatar().catch(() => ({ face: null, head: null, top: null })),
        Api.chats().catch(() => []),
        Api.leaderboard(10).catch(() => []),
        Api.groups().catch(() => []),
      ]);
      const knownChatIds = new Set(chatsList.map((ch) => ch.id));
      const [allContent, shareList] = await Promise.all([
        Promise.all(beSources.map((s) => Api.sourceContent(s.id).catch(() => null))),
        fetchVisibleShares(grpList.map((g) => g.group_id)),
      ]);
      setAllSources(beSources.map((s, i) => toFile(s, allContent[i])));
      const loaded = await Promise.all(
        list.map((c) => loadCourse(c, beSources, Object.values(CONCEPTS).map((d) => d.term), knownChatIds))
      );
      const p = toPreferences(prefs, prefsExtra);
      setPreferences(p);
      setChatMode(p.study.default_mode);
      setDashboardWidgets(toWidgets(layout));
      setCourses(loaded);
      learnConcepts(loaded);
      setShares(shareList);
      setBookmarks(bmList.map(toBookmark));
      setDueFlashcardsCount(dueCards.length);
      setAvatar(av);
      setChatSessions(chatsList.map(toChatSessionMeta));
      setLeaderboard(lbList.map(toLeaderboardGroup));
      setActiveCourseId((cur) => (loaded.some((c) => c.id === cur) ? cur : loaded[0]?.id || ''));
      await reloadEventsAndDashboard(p.study.reminder_days || 3);
    } catch (err) {
      showError(err);
    } finally {
      setLoading(false);
    }
  }, [fetchVisibleShares, learnConcepts, prefsExtra, reloadEventsAndDashboard]);

  useEffect(() => {
    Api.me()
      .then(({ user: u }) => {
        setUser(u);
        return loadAll();
      })
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load session checklist whenever activeSessionId changes and exists on backend
  useEffect(() => {
    if (!user || !activeSessionId) return;
    if (!chatSessions.some((s) => s.id === activeSessionId)) return;
    Api.getSessionChecklist(activeSessionId)
      .then((plan) => {
        if (!plan) return;
        const mapped = toSessionChecklist(plan);
        if (mapped) setSessionChecklists((prev) => ({ ...prev, [activeSessionId]: mapped }));
      })
      .catch(() => undefined);
  }, [activeSessionId, chatSessions.length, user]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHash();
      setNotFoundRoute(parsed.notFound);
      if (parsed.notFound) return;
      if (parsed.theme) setTheme(parsed.theme);
      if (parsed.nav) setNavState(parsed.nav);
      if (parsed.tab) setCourseTabState(parsed.tab);
      if (parsed.courseId) setActiveCourseId(parsed.courseId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Keep the open notebook's id in the URL (in place, no extra history entry): reload, a second tab and a
  // shared link show this notebook instead of whichever one was opened last in another tab.
  useEffect(() => {
    if (nav !== 'course' || !activeCourseId || notFoundRoute) return;
    const want = `#/course/${courseTab}/${encodeURIComponent(activeCourseId)}`;
    if (window.location.hash !== want) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${want}`);
    }
  }, [nav, courseTab, activeCourseId, notFoundRoute]);

  useEffect(() => {
    if (notFoundRoute) {
      document.title = 'Page Not Found · Study Companion';
      return;
    }
    const themeLabel = theme === 'aero' ? 'Aura Study' : "StudyOS '99";
    const currentCourseTitle =
      courses.find((c) => c.id === activeCourseId)?.title ?? courses[0]?.title ?? 'Notebook';
    const navLabel: Record<NavDestination, string> = {
      today: 'Today',
      courses: 'Courses',
      course: currentCourseTitle,
      plan: 'Weekly Plan',
      group: 'Community',
      settings: 'Settings',
    };
    document.title = user ? `${navLabel[nav]} · ${themeLabel}` : `Sign in · ${themeLabel}`;
  }, [activeCourseId, courses, theme, nav, notFoundRoute, user]);

  useEffect(() => {
    document.documentElement.classList.toggle('a11y-large-text', largeText);
    document.documentElement.classList.toggle('a11y-reduced-motion', reducedMotion);
  }, [largeText, reducedMotion]);

  const setReducedMotion = useCallback((val: boolean) => {
    setReducedMotionState(val);
    if (val) {
      try {
        confetti.reset();
      } catch {
        // ignore
      }
    }
  }, []);

  const setMode = useCallback(
    (next: ThemeId) => {
      document.documentElement.classList.add('suppress-theme-transitions');
      setNotFoundRoute(false);
      setTheme(next);
      writeHash(next, nav, courseTab);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          document.documentElement.classList.remove('suppress-theme-transitions');
        });
      });
    },
    [courseTab, nav]
  );

  const playClick = useCallback(
    (kind: 'click' | 'flip' | 'success' | 'pop' = 'click') => {
      playThemeSound(activeTheme, kind, soundEnabled);
    },
    [activeTheme, soundEnabled]
  );

  const flashMood = useCallback((mood: MascotMood, ms = 1200) => {
    setTempMood(mood);
    window.setTimeout(() => setTempMood(null), ms);
  }, []);

  const celebrate = useCallback(() => {
    playClick('success');
    flashMood('celebrating', 1500);
    if (reducedMotion) {
      try {
        confetti.reset();
      } catch {
        // ignore
      }
      return;
    }
    const colors =
      activeTheme === 'aero'
        ? ['#2AB6FF', '#42D378', '#7DD3FC', '#FDE047']
        : ['#2B50B8', '#FFE156', '#D9385A', '#1F824C'];
    confetti({
      particleCount: 40,
      spread: 58,
      ticks: 105,
      gravity: 1.25,
      origin: { y: 0.72 },
      colors,
      disableForReducedMotion: true,
    });
  }, [activeTheme, flashMood, playClick, reducedMotion]);

  // ── tutorial engine ──
  const createNotebookRef = useRef<(name: string, goal?: string) => Promise<unknown>>(async () => undefined);
  const sendMessageRef = useRef<(text: string) => Promise<void>>(async () => undefined);

  const ensurePrerequisitesForStep = useCallback(
    (step: TutorialStep) => {
      const target = activeCourse;
      if (step.needsNotebook && !target) {
        createNotebookRef.current('Cell Biology', 'Ace Friday’s lab quiz');
        return;
      }
      if (step.needsChatReply && target && !target.messages.some((m) => m.sender === 'companion')) {
        sendMessageRef.current(target.starterPrompts[0] || `Overview of ${target.title}`);
      }
    },
    [activeCourse]
  );

  const syncRouteForStep = useCallback(
    (step: TutorialStep | undefined) => {
      if (!step) return;
      ensurePrerequisitesForStep(step);
      const nextNav = step.requiredNav ?? nav;
      const nextTab = step.requiredTab ?? courseTab;
      if (step.requiredNav) setNavState(step.requiredNav);
      if (step.requiredTab) setCourseTabState(step.requiredTab);
      writeHash(theme, nextNav, nextTab);
      if (step.id !== 'add-notebook-submit') setNewNotebookOpenState(false);
    },
    [courseTab, ensurePrerequisitesForStep, theme, nav]
  );

  const startTutorial = useCallback(
    (variant: GuideVariant) => {
      playClick('pop');
      const steps = variant === 'detailed' ? DETAILED_GUIDE_STEPS : QUICK_GUIDE_STEPS;
      const startIdx = courses.length > 0 ? 2 : 0;
      setGuideVariant(variant);
      setTutorialSteps(steps);
      setTutorialStepIndex(startIdx);
      setSkippedCount(0);
      setSavedTutorial(null);
      setTutorialLeaveReason('none');
      setTutorialActive(true);
      setNewNotebookOpenState(false);
      syncRouteForStep(steps[startIdx]);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [courses.length, playClick, syncRouteForStep]
  );

  const resumeTutorial = useCallback(() => {
    if (!savedTutorial) return;
    playClick('pop');
    const steps = savedTutorial.variant === 'detailed' ? DETAILED_GUIDE_STEPS : QUICK_GUIDE_STEPS;
    const clampedIdx = Math.min(savedTutorial.stepIndex, steps.length - 1);
    setGuideVariant(savedTutorial.variant);
    setTutorialSteps(steps);
    setTutorialStepIndex(clampedIdx);
    setSkippedCount(savedTutorial.skippedCount);
    setTutorialLeaveReason('none');
    setTutorialActive(true);
    syncRouteForStep(steps[clampedIdx]);
  }, [playClick, savedTutorial, syncRouteForStep]);

  const startHelpSpotlight = useCallback(
    (topic: HelpTopicId) => {
      const steps = HELP_SPOTLIGHT_TOPICS[topic];
      if (!steps?.length) return;
      playClick('pop');
      setTutorialSteps(steps);
      setTutorialStepIndex(0);
      setSkippedCount(0);
      setTutorialLeaveReason('none');
      setTutorialActive(true);
      syncRouteForStep(steps[0]);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [playClick, syncRouteForStep]
  );

  const endTutorial = useCallback(
    (completed = false) => {
      if (!completed && tutorialActive) {
        setSavedTutorial({ variant: guideVariant, stepIndex: tutorialStepIndex, skippedCount });
      } else if (completed) {
        setSavedTutorial(null);
      }
      setTutorialActive(false);
      setTutorialLeaveReason('none');
      if (completed) {
        celebrate();
        if (skippedCount > 0) {
          toast.success(
            `Tour finished (${skippedCount} step${skippedCount === 1 ? '' : 's'} skipped — resume any time from your companion!).`
          );
        } else {
          toast.success('Tour complete! Tap your study companion anytime for help.');
        }
      } else {
        playClick('click');
      }
    },
    [celebrate, guideVariant, playClick, skippedCount, tutorialActive, tutorialStepIndex]
  );

  const nextTutorialStep = useCallback(
    (asSkip = false) => {
      if (!tutorialActive) return;
      const now = Date.now();
      if (now < stepLockUntilRef.current) return;
      stepLockUntilRef.current = now + 400;

      setNewNotebookOpenState(false);
      if (asSkip) {
        setSkippedCount((c) => c + 1);
        setTutorialLeaveReason('skipped');
      } else {
        setTutorialLeaveReason('none');
      }

      const nextIdx = tutorialStepIndex + 1;
      if (nextIdx >= tutorialSteps.length) {
        endTutorial(true);
      } else {
        playClick('pop');
        setTutorialStepIndex(nextIdx);
        syncRouteForStep(tutorialSteps[nextIdx]);
      }
    },
    [endTutorial, playClick, syncRouteForStep, tutorialActive, tutorialStepIndex, tutorialSteps]
  );

  const prevTutorialStep = useCallback(() => {
    if (!tutorialActive || tutorialStepIndex <= 0) return;
    const now = Date.now();
    if (now < stepLockUntilRef.current) return;
    stepLockUntilRef.current = now + 350;

    playClick('click');
    setTutorialLeaveReason('none');
    const prevIdx = tutorialStepIndex - 1;
    setTutorialStepIndex(prevIdx);
    syncRouteForStep(tutorialSteps[prevIdx]);
  }, [playClick, syncRouteForStep, tutorialActive, tutorialStepIndex, tutorialSteps]);

  const recoverCurrentStep = useCallback(() => {
    if (!currentTutorialStep) return;
    playClick('pop');
    setTutorialLeaveReason('none');
    ensurePrerequisitesForStep(currentTutorialStep);
    if (currentTutorialStep.id === 'add-notebook-submit') {
      setNewNotebookOpenState(true);
    }
    if (currentTutorialStep.id === 'save-note') {
      const inspectIdx = tutorialSteps.findIndex((s) => s.id === 'inspect-concept');
      if (inspectIdx >= 0) {
        setTutorialStepIndex(inspectIdx);
        syncRouteForStep(tutorialSteps[inspectIdx]);
        return;
      }
    }
    syncRouteForStep(currentTutorialStep);
  }, [currentTutorialStep, ensurePrerequisitesForStep, playClick, syncRouteForStep, tutorialSteps]);

  const advanceTutorialIfStep = useCallback(
    (stepId: TutorialStepId) => {
      if (!tutorialActive) return;
      const cur = tutorialSteps[tutorialStepIndex];
      if (!cur || cur.id !== stepId) return;
      const now = Date.now();
      if (now < stepLockUntilRef.current) return;
      stepLockUntilRef.current = now + 350;

      setTutorialLeaveReason('none');
      const nextIdx = tutorialStepIndex + 1;
      if (nextIdx >= tutorialSteps.length) {
        endTutorial(true);
      } else {
        setTutorialStepIndex(nextIdx);
        syncRouteForStep(tutorialSteps[nextIdx]);
      }
    },
    [endTutorial, syncRouteForStep, tutorialActive, tutorialStepIndex, tutorialSteps]
  );

  // ── auth ──
  const signIn = useCallback(
    async (req: SignInRequest, guideChoice: GuideVariant | 'skip'): Promise<string | null> => {
      let signedIn: AuthUser;
      try {
        if (req.kind === 'signup') signedIn = (await Api.signup(req.name, req.email, req.password)).user;
        else if (req.kind === 'login') signedIn = (await Api.login(req.email, req.password)).user;
        else return 'Please enter your email and password.';
      } catch (err) {
        return err instanceof Error ? err.message : 'Could not sign in';
      }
      playClick('success');
      setUser(signedIn);
      setCourses([]);
      setDraft(null);
      setDraftBlocks([]);
      setPlanDraftState('idle');
      setNavState('today');
      setCourseTabState('board');
      writeHash(theme, 'today', 'board');
      window.scrollTo({ top: 0, behavior: 'auto' });
      await loadAll();

      if (guideChoice !== 'skip') {
        const steps = guideChoice === 'detailed' ? DETAILED_GUIDE_STEPS : QUICK_GUIDE_STEPS;
        setGuideVariant(guideChoice);
        setTutorialSteps(steps);
        setTutorialStepIndex(req.kind === 'signup' ? 0 : 2);
        setSkippedCount(0);
        setSavedTutorial(null);
        setTutorialLeaveReason('none');
        setTutorialActive(true);
      } else {
        setTutorialActive(false);
        toast.success(`Welcome, ${signedIn.display_name}!`);
      }
      return null;
    },
    [loadAll, playClick, theme]
  );

  const signOut = useCallback(async () => {
    playClick('click');
    await Api.logout().catch(() => undefined);
    setTutorialActive(false);
    setNewNotebookOpenState(false);
    setUser(null);
    setCourses([]);
    setAllSources([]);
    setEvents([]);
    setShares([]);
    setGroups([]);
    setBookmarks([]);
    setReminders([]);
    setDashboardAnalytics(null);
    setSessionChecklists({});
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith('aerostudy:quiz-draft:')) sessionStorage.removeItem(k);
      }
    } catch {
      // sessionStorage unavailable
    }
    writeHash(theme, 'today', 'board');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [playClick, theme]);

  const resetConceptPrototype = useCallback(() => {
    try {
      localStorage.removeItem(UI_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSavedTutorial(null);
    setTutorialStepIndex(0);
    setSkippedCount(0);
    setQuizAnswersByCourse({});
    setQuizSubmittedByCourse({});
    setAddedShareIds([]);
    setPrefsExtra({});
    signOut();
    toast.info('Signed out and reset guide progress');
  }, [signOut]);

  const setNav = useCallback(
    (next: NavDestination, targetTab?: CourseTab) => {
      playClick('click');
      const resolvedTab = targetTab ?? courseTab;
      setNavState(next);
      if (targetTab) setCourseTabState(targetTab);
      writeHash(theme, next, resolvedTab);
      window.scrollTo({ top: 0, behavior: 'auto' });
      if (next === 'today') {
        void reloadEventsAndDashboard(preferences.study.reminder_days || 3);
      }
      if (tutorialActive && currentTutorialStep?.requiredNav && currentTutorialStep.requiredNav !== next) {
        setTutorialLeaveReason('navigated');
      }
    },
    [courseTab, currentTutorialStep?.requiredNav, preferences.study.reminder_days, theme, playClick, reloadEventsAndDashboard, tutorialActive]
  );

  const setCourseTab = useCallback(
    (next: CourseTab) => {
      playClick('click');
      setCourseTabState(next);
      writeHash(theme, 'course', next);
      window.scrollTo({ top: 0, behavior: 'auto' });
      if (next === 'chat' && tutorialActive && currentTutorialStep?.id === 'notebook-board') {
        advanceTutorialIfStep('notebook-board');
      }
    },
    [advanceTutorialIfStep, currentTutorialStep?.id, theme, playClick, tutorialActive]
  );

  const setNewNotebookOpen = useCallback(
    (open: boolean, reason?: 'cancel' | 'close') => {
      setNewNotebookOpenState(open);
      if (!open && reason === 'cancel' && tutorialActive && currentTutorialStep?.id === 'add-notebook-submit') {
        setTutorialLeaveReason('cancelled');
      }
    },
    [currentTutorialStep?.id, tutorialActive]
  );

  // ── notebooks & A3 management ──
  const creatingRef = useRef(false);
  const createNotebook = useCallback(
    async (name: string, goal = '') => {
      const clean = name.trim();
      if (!clean || creatingRef.current) return { status: 'duplicate' as const };
      const existing = courses.find((c) => c.title.trim().toLowerCase() === clean.toLowerCase());
      if (existing) return { status: 'duplicate' as const, existingId: existing.id };

      let be: BeCourse;
      creatingRef.current = true;
      try {
        be = await Api.addCourse(clean, goal.trim());
      } catch (err) {
        creatingRef.current = false;
        // 409: the server already has it but our list is stale (e.g. tutorial Skip pressed mid-create) — resync instead of erroring
        if (err instanceof ApiError && err.status === 409) await loadAll();
        else showError(err);
        return { status: 'duplicate' as const };
      }
      playClick('success');
      let created: CourseData;
      try {
        created = await loadCourse(be, [], conceptTerms(), new Set());
      } finally {
        creatingRef.current = false; // release only once the new notebook is about to be in state, so a second click can't re-create it
      }
      setCourses((prev) => (prev.some((c) => c.id === created.id) ? prev : [created, ...prev]));
      setActiveCourseId(created.id);
      setPreferences((prev) => ({ ...prev, confidence: { ...prev.confidence, [created.title]: 3 } }));
      setNewNotebookOpenState(false);
      setNavState('course');
      setCourseTabState('board');
      writeHash(theme, 'course', 'board');
      window.scrollTo({ top: 0, behavior: 'auto' });
      toast.success(`Created notebook “${created.title}”!`);
      advanceTutorialIfStep('add-notebook-submit');
      return { status: 'created' as const };
    },
    [advanceTutorialIfStep, conceptTerms, courses, loadAll, theme, playClick]
  );
  createNotebookRef.current = createNotebook;

  const openExistingNotebook = useCallback(
    (courseId: string) => {
      playClick('click');
      setActiveCourseId(courseId);
      setNewNotebookOpenState(false);
      setNavState('course');
      setCourseTabState('board');
      writeHash(theme, 'course', 'board');
      window.scrollTo({ top: 0, behavior: 'auto' });
      advanceTutorialIfStep('add-notebook-submit');
    },
    [advanceTutorialIfStep, theme, playClick]
  );

  const updateCourseMeta = useCallback(
    async (courseId: string, patch: { name?: string; goal?: string; duration_weeks?: number }) => {
      try {
        await Api.updateCourse(courseId, patch);
        playClick('success');
        await reloadSourcesAndCourses();
        toast.success('Notebook updated');
        return true;
      } catch (err) {
        showError(err);
        return false;
      }
    },
    [playClick, reloadSourcesAndCourses]
  );

  const deleteNotebook = useCallback(
    async (courseId: string) => {
      const target = courses.find((c) => c.id === courseId);
      try {
        await Api.deleteCourse(courseId);
        playClick('click');
        const remaining = courses.filter((c) => c.id !== courseId);
        setCourses(remaining);
        if (activeCourseId === courseId) {
          setActiveCourseId(remaining[0]?.id || '');
          setNavState('courses');
          writeHash(theme, 'courses', 'board');
        }
        await reloadSourcesAndCourses().catch(() => undefined);
        toast.success(`Deleted notebook “${target?.title ?? 'notebook'}” — its files stay in your Class Readings`);
      } catch (err) {
        showError(err);
      }
    },
    [activeCourseId, courses, playClick, reloadSourcesAndCourses, theme]
  );

  const updateCourseInstructions = useCallback(
    async (text: string) => {
      if (!activeCourse) return;
      setCourses((prev) => prev.map((c) => (c.id === activeCourse.id ? { ...c, instructions: text } : c)));
      await Api.saveInstructions(activeCourse.id, text).catch(showError);
    },
    [activeCourse]
  );

  const toggleMemoryEnabled = useCallback(
    async (enabled: boolean) => {
      if (!activeCourse) return;
      playClick('click');
      setCourses((prev) => prev.map((c) => (c.id === activeCourse.id ? { ...c, memoryEnabled: enabled } : c)));
      try {
        await Api.setMemoryEnabled(activeCourse.id, enabled);
        toast.info(enabled ? 'Notebook memory turned on' : 'Notebook memory paused');
      } catch (err) {
        showError(err);
        setCourses((prev) => prev.map((c) => (c.id === activeCourse.id ? { ...c, memoryEnabled: !enabled } : c)));
      }
    },
    [activeCourse, playClick]
  );

  const cycleRoadmapStep = useCallback(
    async (stepId: string) => {
      if (!activeCourse?.roadmap) return;
      playClick('click');
      const order = ['up-next', 'in-progress', 'done'] as const;
      const step = activeCourse.roadmap.find((s) => s.id === stepId);
      if (!step) return;
      const nextStatus = order[(order.indexOf(step.status) + 1) % order.length];
      try {
        await Api.setLessonStatus(activeCourse.id, stepId, LESSON_STATUS[nextStatus]);
      } catch (err) {
        showError(err);
        return;
      }
      setCourses((prev) =>
        prev.map((c) => {
          if (c.id !== activeCourse.id || !c.roadmap) return c;
          const roadmap = c.roadmap.map((s) => (s.id === stepId ? { ...s, status: nextStatus } : s));
          return { ...c, roadmap };
        })
      );
      toast.success(
        nextStatus === 'done'
          ? 'Marked roadmap step done!'
          : nextStatus === 'in-progress'
          ? 'Marked step in progress'
          : 'Moved step back to Up next'
      );
      void reloadCourse(activeCourse.id).catch(() => undefined);
      if (nextStatus === 'done') {
        void reloadEventsAndDashboard(preferences.study.reminder_days || 3);
      }
    },
    [activeCourse, playClick, preferences.study.reminder_days, reloadCourse, reloadEventsAndDashboard]
  );

  const forgetMemoryItem = useCallback(
    (memoryId: string) => {
      if (!activeCourse) return;
      playClick('click');
      Api.forget(activeCourse.id, memoryId)
        .then(() => {
          setCourses((prev) =>
            prev.map((c) =>
              c.id === activeCourse.id
                ? { ...c, memoryItems: (c.memoryItems ?? []).filter((m) => m.id !== memoryId) }
                : c
            )
          );
          toast.info('Removed item from notebook memory');
        })
        .catch(showError);
    },
    [activeCourse, playClick]
  );

  // ── A1 #1 Sources ──
  const uploadSource = useCallback(
    async (file: File, courseName?: string): Promise<string | null> => {
      try {
        const uploaded = await Api.uploadSource(file, courseName ?? activeCourse?.title);
        playClick('success');
        await reloadSourcesAndCourses();
        toast.success(`Uploaded “${uploaded.name}” (${uploaded.pages} ${uploaded.pages === 1 ? 'page' : 'pages'})`);
        advanceTutorialIfStep('sources-upload');
        return null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        toast.error(msg);
        return msg;
      }
    },
    [activeCourse?.title, advanceTutorialIfStep, playClick, reloadSourcesAndCourses]
  );

  const moveSource = useCallback(
    async (sourceId: string, courseName: string | null) => {
      try {
        await Api.moveSource(sourceId, courseName);
        playClick('click');
        await reloadSourcesAndCourses();
        toast.success(courseName ? `Moved file to ${courseName}` : 'Moved file to General');
      } catch (err) {
        showError(err);
      }
    },
    [playClick, reloadSourcesAndCourses]
  );

  const deleteSource = useCallback(
    async (sourceId: string) => {
      try {
        await Api.deleteSource(sourceId);
        playClick('click');
        await reloadSourcesAndCourses();
        toast.info('Removed source file');
      } catch (err) {
        showError(err);
      }
    },
    [playClick, reloadSourcesAndCourses]
  );

  // ── A1 #2 Build Roadmap from Files ──
  const previewRoadmap = useCallback(
    async (
      courseId: string,
      opts: {
        goal?: string;
        lesson_list?: string;
        duration_weeks?: number;
        days_per_week?: number;
        mode?: 'grounded' | 'self_study';
        level?: 'beginner' | 'intermediate' | 'advanced';
        topic?: string;
      }
    ) => {
      try {
        const roadmap = await Api.generateRoadmap(courseId, { ...opts, preview: true });
        playClick('pop');
        return { roadmap };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not build roadmap';
        const status = err instanceof ApiError ? err.status : 500;
        return { error: msg, status };
      }
    },
    [playClick]
  );

  const commitRoadmap = useCallback(
    async (courseId: string, payload: Record<string, unknown>) => {
      try {
        await Api.commitRoadmap(courseId, payload);
        playClick('success');
        await reloadCourse(courseId);
        toast.success('Roadmap saved to your notebook!');
        advanceTutorialIfStep('build-roadmap');
        return true;
      } catch (err) {
        showError(err);
        return false;
      }
    },
    [advanceTutorialIfStep, playClick, reloadCourse]
  );

  // ── Chat + A3 Chat History & Session Checklists ──
  const appendMessage = useCallback((courseId: string, msg: ChatMessage) => {
    setCourses((prev) => prev.map((c) => (c.id === courseId ? { ...c, messages: [...c.messages, msg] } : c)));
  }, []);

  const selectChatSession = useCallback(
    async (sessionId: string) => {
      if (!activeCourse) return;
      playClick('click');
      setActiveSessionIdByCourse((prev) => ({ ...prev, [activeCourse.id]: sessionId }));
      try {
        const h = await Api.chatHistory(sessionId);
        const mapped = toHistory(h.messages || [], conceptTerms());
        setCourses((prev) => prev.map((c) => (c.id === activeCourse.id ? { ...c, messages: mapped } : c)));
      } catch {
        setCourses((prev) => prev.map((c) => (c.id === activeCourse.id ? { ...c, messages: [] } : c)));
      }
    },
    [activeCourse, conceptTerms, playClick]
  );

  const startNewChatSession = useCallback(() => {
    if (!activeCourse) return;
    playClick('pop');
    const newId = `course-${activeCourse.id}-${Date.now().toString(36)}`;
    setActiveSessionIdByCourse((prev) => ({ ...prev, [activeCourse.id]: newId }));
    setCourses((prev) => prev.map((c) => (c.id === activeCourse.id ? { ...c, messages: [] } : c)));
    toast.info('Started a fresh chat session');
  }, [activeCourse, playClick]);

  const updateChatFolder = useCallback(
    async (chatId: string, folder: string | null) => {
      try {
        const res = await Api.updateChatFolder(chatId, folder);
        playClick('click');
        setChatSessions((prev) =>
          prev.map((c) => (c.id === chatId ? toChatSessionMeta(res.chat) : c))
        );
        toast.success(folder ? `Moved chat to “${folder}”` : 'Cleared chat folder');
      } catch (err) {
        showError(err);
      }
    },
    [playClick]
  );

  const updateChecklistStep = useCallback(
    async (stepId: string, body: { action?: 'confirm' | 'reject'; done?: boolean }) => {
      try {
        const res = await Api.patchSessionChecklist(activeSessionId, stepId, body);
        playClick('click');
        const mapped = toSessionChecklist(res.plan, res.goal_reached_widget?.banner_message);
        if (mapped) {
          setSessionChecklists((prev) => ({ ...prev, [activeSessionId]: mapped }));
        }
      } catch (err) {
        showError(err);
      }
    },
    [activeSessionId, playClick]
  );

  const confirmSessionGoal = useCallback(
    async (confirmed: boolean, summaryTitle?: string) => {
      try {
        const current = sessionChecklists[activeSessionId];
        await Api.confirmSessionGoal(activeSessionId, {
          confirmed,
          summary: summaryTitle && current?.draftSummary
            ? { ...current.draftSummary, lesson_title: summaryTitle }
            : undefined,
        });
        if (confirmed) {
          celebrate();
          toast.success('Lesson goal confirmed & summary saved!');
          if (activeCourse) await reloadCourse(activeCourse.id).catch(() => undefined);
          await reloadEventsAndDashboard(preferences.study.reminder_days || 3).catch(() => undefined);
        } else {
          playClick('click');
          toast.info('Kept session open for more practice');
        }
        setSessionChecklists((prev) => {
          const cur = prev[activeSessionId];
          if (!cur) return prev;
          return { ...prev, [activeSessionId]: { ...cur, confirmed, goalReached: confirmed ? cur.goalReached : false } };
        });
      } catch (err) {
        showError(err);
      }
    },
    [activeCourse, activeSessionId, celebrate, playClick, preferences.study.reminder_days, reloadCourse, reloadEventsAndDashboard, sessionChecklists]
  );

  const sendMessage = useCallback(
    async (text: string, overrideMode?: 'direct' | 'coach', opts?: { model?: string; resend?: boolean }) => {
      const clean = text.trim();
      if (!clean || !activeCourse || isTyping) return;
      const effectiveMode = overrideMode ?? chatMode;
      const targetCourse = activeCourse;
      const sid = activeSessionIdByCourse[targetCourse.id] || sessionIdFor(targetCourse.id);
      playClick('click');
      const nowStr = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      if (!opts?.resend) {
        appendMessage(targetCourse.id, {
          id: `msg-u-${Date.now()}`,
          sender: 'student',
          timestamp: nowStr(),
          segments: [{ type: 'text', content: clean }],
        });
      }

      const controller = new AbortController();
      chatAbortRef.current = controller;
      setIsTyping(true);
      try {
        const enabledSourceIds = targetCourse.files.filter((f) => f.enabled).map((f) => f.id);
        const res = await Api.chat(
          sid,
          {
            message: clean,
            course: targetCourse.title,
            mode: effectiveMode === 'coach' ? 'tutor' : 'answer',
            model: opts?.model ?? selectedModel,
            ...(enabledSourceIds.length < targetCourse.files.length ? { source_ids: enabledSourceIds } : {}),
          },
          undefined,
          controller.signal
        );

        const newDefs: Record<string, ConceptDefinition> = {};
        for (const c of res.concepts) {
          newDefs[conceptKey(c.term)] = {
            term: c.term,
            summary: String(c.short_explanation || '').replace(/^[\s,;:.—–-]+/, '').trim(),
            example: '',
            courseId: targetCourse.id,
          };
        }
        setConcepts((prev) => {
          const next = { ...prev };
          for (const [k, d] of Object.entries(newDefs)) if (!next[k] || !next[k].summary) next[k] = d;
          return next;
        });

        const citeRefs: CitationRef[] = res.citations
          .filter((c) => c.page != null)
          .map((c, i) => ({
            id: `cite-${Date.now()}-${i}`,
            fileId: c.source_id || '',
            fileName: c.source,
            page: c.page as number,
            label: `${c.source.replace(/\.[a-z]+$/i, '').split(' — ')[0]} · p. ${c.page}`,
            quote: c.quote || '',
          }));
        setCitations((prev) => ({ ...prev, ...Object.fromEntries(citeRefs.map((r) => [r.id, r])) }));

        if (res.sessionChecklist) {
          const mappedPlan = toSessionChecklist(res.sessionChecklist, res.goalReached?.banner_message);
          if (mappedPlan) setSessionChecklists((prev) => ({ ...prev, [sid]: mappedPlan }));
        } else if (res.goalReached) {
          setSessionChecklists((prev) => {
            const existing = prev[sid];
            return {
              ...prev,
              [sid]: {
                sessionId: sid,
                courseTag: res.goalReached!.course_tag,
                goalTitle: res.goalReached!.goal_title,
                items: existing?.items || [],
                goalReached: true,
                confirmed: false,
                bannerMessage: res.goalReached!.banner_message,
                draftSummary: res.goalReached!.draft_summary,
              },
            };
          });
        }

        const paragraphs = res.reply.split(/\n\n/);
        const followUp =
          effectiveMode === 'coach' && paragraphs.length > 1 && /\?\s*$/.test(paragraphs[paragraphs.length - 1])
            ? paragraphs[paragraphs.length - 1]
            : undefined;
        const body = followUp ? paragraphs.slice(0, -1).join('\n\n') : res.reply;
        const cleanBody = citeRefs.length > 0 ? stripInlineProseCitations(body) : body;
        const terms = [...res.concepts.map((c) => c.term), ...Object.values(concepts).map((d) => d.term)];
        const segments: ChatSegment[] = [
          ...toSegments(cleanBody, terms),
          ...citeRefs.flatMap((r): ChatSegment[] => [
            { type: 'text', content: ' ' },
            { type: 'citation', content: r.label, citationId: r.id },
          ]),
        ];
        appendMessage(targetCourse.id, {
          id: `msg-a-${Date.now()}`,
          sender: 'companion',
          mode: effectiveMode,
          timestamp: nowStr(),
          segments,
          concepts: [...new Set(segments.filter((s) => s.type === 'concept').map((s) => s.conceptKey!))],
          followUpQuestion: followUp,
          helpful: null,
          hallucinationCheck: toHallucinationCheck(res.hallucinationCheck),
          quickCheck: toQuickCheck(res.quickCheck),
          visuals: toChatVisuals(res.visuals),
          inlineQuiz: toInlineQuiz(res.quiz),
          inlineFlashcards: toInlineFlashcards(res.flashcards),
          lessonCompleted: toLessonCompleted(res.lessonCompleted),
          inlineRoadmap: res.studyRoadmap?.nodes?.length
            ? {
                topic: res.studyRoadmap.topic || targetCourse.title,
                nodes: res.studyRoadmap.nodes.map((n, i) => ({
                  title: n.title || `Lesson ${i + 1}`,
                  week_number: n.week_number,
                  status: n.status,
                })),
              }
            : null,
          inlineDotMap: res.dotMap?.nodes?.length
            ? {
                topic: res.dotMap.topic || targetCourse.title,
                nodes: res.dotMap.nodes.map((n, i) => ({
                  id: n.id || `n_${i}`,
                  title: n.title || n.label || `Topic ${i + 1}`,
                })),
                edges: (res.dotMap.edges || [])
                  .filter((e) => e.fromNode && e.toNode)
                  .map((e) => ({ fromNode: e.fromNode!, toNode: e.toNode! })),
              }
            : null,
          routeInfo: res.routeInfo,
        });

        // Refresh chat history list in background
        Api.chats()
          .then((list) => setChatSessions(list.map(toChatSessionMeta)))
          .catch(() => undefined);

        if (res.flashcards) {
          toast.success('New flashcards created & rendered inline');
          reloadCourse(targetCourse.id).catch(() => undefined);
        } else if (res.quiz) {
          toast.success('Practice quiz ready right in chat!');
        }
        playClick('pop');
        advanceTutorialIfStep('ask-suggested-prompt');
      } catch (err) {
        if (controller.signal.aborted) toast('Reply stopped');
        else showError(err);
      } finally {
        if (chatAbortRef.current === controller) chatAbortRef.current = null;
        setIsTyping(false);
      }
    },
    [
      activeCourse,
      activeSessionIdByCourse,
      advanceTutorialIfStep,
      appendMessage,
      chatMode,
      concepts,
      isTyping,
      playClick,
      reloadCourse,
    ]
  );
  sendMessageRef.current = sendMessage;

  const stopGenerating = useCallback(() => {
    chatAbortRef.current?.abort();
  }, []);

  const retryLastReply = useCallback(
    async (model?: string) => {
      if (!activeCourse || isTyping) return;
      const msgs = activeCourse.messages;
      let lastStudent = -1;
      for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].sender === 'student') { lastStudent = i; break; }
      if (lastStudent < 0) return;
      const text = msgs[lastStudent].segments.map((seg) => seg.content).join('');
      // Drop the replies after that student message so the new answer takes their place.
      setCourses((prev) =>
        prev.map((c) => (c.id === activeCourse.id ? { ...c, messages: c.messages.slice(0, lastStudent + 1) } : c))
      );
      await sendMessage(text, msgs[lastStudent + 1]?.mode, { model, resend: true });
    },
    [activeCourse, isTyping, sendMessage]
  );

  const rateConcept = useCallback(async (term: string, rating: 'helpful' | 'not_a_concept') => {
    try {
      await Api.conceptFeedback(term, rating);
    } catch (err) {
      showError(err);
      return;
    }
    if (rating !== 'not_a_concept') {
      toast.success('Thanks — noted as helpful');
      return;
    }
    const key = conceptKey(term);
    // Turn existing chips for this term back into plain text; the server stops highlighting it from now on.
    setCourses((prev) =>
      prev.map((c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.segments.some((seg) => seg.type === 'concept' && seg.conceptKey === key)
            ? {
                ...m,
                segments: m.segments.map((seg) =>
                  seg.type === 'concept' && seg.conceptKey === key ? { type: 'text', content: seg.content } : seg
                ),
                concepts: (m.concepts || []).filter((k) => k !== key),
              }
            : m
        ),
      }))
    );
    setConcepts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    toast.success(`“${term}” won’t be highlighted anymore`);
  }, []);

  const startFeynmanCheck = useCallback(
    (topic: string) => {
      setFeynmanPrefill(topic.trim() || activeCourse?.title || '');
      setCourseTab('quiz');
    },
    [activeCourse, setCourseTab]
  );
  const clearFeynmanPrefill = useCallback(() => setFeynmanPrefill(null), []);

  const rateMessage = useCallback(
    (messageId: string, rating: 'up' | 'down') => {
      if (!activeCourse) return;
      playClick('click');
      const idx = activeCourse.messages.findIndex((m) => m.id === messageId);
      setCourses((prev) =>
        prev.map((c) =>
          c.id === activeCourse.id
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId ? { ...m, helpful: m.helpful === rating ? null : rating } : m
                ),
              }
            : c
        )
      );
      Api.feedback(activeSessionId, Math.max(0, idx), rating === 'up').catch(showError);
      toast.success(
        rating === 'up'
          ? 'Thanks — we will keep explanations like this.'
          : 'Got it — we will explain more simply next time.'
      );
    },
    [activeCourse, activeSessionId, playClick]
  );

  // shortcut: "Using/Paused" lives in the browser only – the backend has no per-file toggle yet
  const toggleCourseFile = useCallback(
    (fileId: string) => {
      if (!activeCourse) return;
      const file = activeCourse.files.find((f) => f.id === fileId);
      if (!file) return;
      const nowEnabled = !file.enabled;
      playClick('click');
      setCourses((prev) =>
        prev.map((c) =>
          c.id === activeCourse.id
            ? { ...c, files: c.files.map((f) => (f.id === fileId ? { ...f, enabled: nowEnabled } : f)) }
            : c
        )
      );
      setPausedSourceIds((prev) => (nowEnabled ? prev.filter((id) => id !== fileId) : [...new Set([...prev, fileId])]));
      toast(nowEnabled ? `Study Chat will use ${file.title} again` : `Paused: Study Chat won’t use ${file.title}`);
    },
    [activeCourse, playClick]
  );

  const openCitation = useCallback(
    (citationId: string) => {
      playClick('pop');
      setActiveCitationId(citationId);
      setReadingDrawerOpen(true);
      const ref = citations[citationId];
      if (ref) toast.info(`Opened ${ref.fileName} (Page ${ref.page})`);
    },
    [citations, playClick]
  );

  // ── Unified Bookmarks + Notes (A1 #6) ──
  const isBookmarked = useCallback(
    (kind: BookmarkView['kind'], refId: string | null) => {
      if (!refId) return false;
      return bookmarks.some((b) => b.kind === kind && b.refId === refId);
    },
    [bookmarks]
  );

  const toggleBookmark = useCallback(
    async (
      kind: BookmarkView['kind'],
      refId: string | null,
      snapshot: Record<string, unknown>,
      courseName?: string
    ) => {
      const existing = refId ? bookmarks.find((b) => b.kind === kind && b.refId === refId) : undefined;
      if (existing) {
        try {
          await Api.deleteBookmark(existing.id);
          playClick('click');
          setBookmarks((prev) => prev.filter((b) => b.id !== existing.id));
          toast.info('Removed bookmark');
        } catch (err) {
          showError(err);
        }
        return;
      }
      try {
        const created = await Api.addBookmark({
          kind,
          ref_id: refId,
          snapshot,
          course: courseName ?? activeCourse?.title ?? '',
        });
        playClick('success');
        setBookmarks((prev) => [toBookmark(created), ...prev]);
        toast.success('Saved to Bookmarks!');
        advanceTutorialIfStep('bookmarks-save');
      } catch (err) {
        showError(err);
      }
    },
    [activeCourse?.title, advanceTutorialIfStep, bookmarks, playClick]
  );

  const removeBookmark = useCallback(
    async (bookmarkId: string) => {
      try {
        await Api.deleteBookmark(bookmarkId);
        playClick('click');
        setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
        toast.info('Removed bookmark');
      } catch (err) {
        showError(err);
      }
    },
    [playClick]
  );

  const deleteNote = useCallback(
    async (noteId: string) => {
      const course = activeCourse;
      const note = course?.notes.find((n) => n.id === noteId);
      if (!course || !note) return;
      try {
        await Api.deleteNote(noteId);
      } catch (err) {
        showError(err);
        return;
      }
      playClick('click');
      await reloadCourse(course.id).catch(() => undefined);
      toast.info(`Deleted “${note.title}”`, {
        action: {
          label: 'Undo',
          onClick: () => {
            Api.addNote({ title: note.title, text: note.body, course: course.title })
              .then(() => reloadCourse(course.id))
              .catch(showError);
          },
        },
      });
    },
    [activeCourse, playClick, reloadCourse]
  );

  const saveConceptToNotes = useCallback(
    async (key: string) => {
      const def = concepts[key];
      if (!def || !activeCourse) return;
      if (activeCourse.notes.some((n) => n.title.toLowerCase() === def.term.toLowerCase())) {
        toast.info(`“${def.term}” is already saved in your Bookmarks.`);
        advanceTutorialIfStep('save-note');
        return;
      }
      try {
        await Api.saveConcept(
          def.term,
          def.example ? `${def.summary} Example: ${def.example}` : def.summary,
          activeCourse.title
        );
      } catch (err) {
        showError(err);
        return;
      }
      playClick('success');
      await reloadCourse(activeCourse.id).catch(() => undefined);
      toast.success(`Saved “${def.term}” to Bookmarks & linked it in your Knowledge Graph!`);
      advanceTutorialIfStep('save-note');
    },
    [activeCourse, advanceTutorialIfStep, concepts, playClick, reloadCourse]
  );

  const walkThroughConcept = useCallback(
    async (key: string) => {
      const def = concepts[key];
      if (!def) return;
      setChatMode('coach');
      if (activeCourse) {
        try {
          const discovered = await Api.discoverConcept(def.term, activeCourse.title);
          setActiveSessionIdByCourse((prev) => ({ ...prev, [activeCourse.id]: discovered.session_id }));
          setCourses((prev) =>
            prev.map((c) => (c.id === activeCourse.id ? { ...c, messages: [] } : c))
          );
          await sendMessage(discovered.initial_prompt, 'coach');
          return;
        } catch {
          // Fall back cleanly to current thread
        }
      }
      sendMessage(`Walk me through "${def.term}" step by step with a simple example.`, 'coach');
    },
    [activeCourse, concepts, sendMessage]
  );

  const addCustomNote = useCallback(
    async (title: string, body: string) => {
      if (!title.trim() || !body.trim() || !activeCourse) return;
      if (activeCourse.notes.some((n) => n.title.toLowerCase() === title.trim().toLowerCase())) {
        toast.info(`“${title.trim()}” is already saved in your Bookmarks.`);
        advanceTutorialIfStep('save-note');
        return;
      }
      try {
        await Api.addNote({ title: title.trim(), text: body.trim(), course: activeCourse.title });
      } catch (err) {
        showError(err);
        return;
      }
      playClick('success');
      await reloadCourse(activeCourse.id).catch(() => undefined);
      toast.success('Saved to Bookmarks & linked in your Knowledge Graph!');
      advanceTutorialIfStep('save-note');
    },
    [activeCourse, advanceTutorialIfStep, playClick, reloadCourse]
  );

  // ── Review & Recall (A1 #3) ──
  const setQuizAnswer = useCallback(
    (courseId: string, qId: string, optionIdx: number) => {
      playClick('click');
      setQuizAnswersByCourse((prev) => ({
        ...prev,
        [courseId]: { ...(prev[courseId] || {}), [qId]: optionIdx },
      }));
    },
    [playClick]
  );

  const submitQuiz = useCallback(
    (courseId: string, score: number, total: number) => {
      setQuizSubmittedByCourse((prev) => ({ ...prev, [courseId]: true }));
      const course = courses.find((c) => c.id === courseId);
      if (course?.quiz.length) {
        const answers = course.quiz.map((q) => quizAnswersByCourse[courseId]?.[q.id] ?? null);
        const items: BeReviewItem[] = course.quiz.map((q) => ({
          id: q.id,
          type: 'mcq',
          concept: q.prompt.match(/"([^"]+)"/)?.[1],
          question: q.prompt,
          options: q.options,
          answer_index: q.correctIndex,
        }));
        Api.gradeReview(course.title, items, answers).catch(showError);
      }
      if (score >= Math.ceil(total * 0.6)) celebrate();
      else playClick('pop');
    },
    [celebrate, courses, playClick, quizAnswersByCourse]
  );

  const resetQuiz = useCallback(
    (courseId: string) => {
      playClick('click');
      setQuizAnswersByCourse((prev) => ({ ...prev, [courseId]: {} }));
      setQuizSubmittedByCourse((prev) => ({ ...prev, [courseId]: false }));
    },
    [playClick]
  );

  const refreshCourseAndProgress = useCallback(
    async (courseId?: string) => {
      const targetId = courseId || activeCourse?.id;
      await Promise.all([
        targetId ? reloadCourse(targetId).catch(() => undefined) : Promise.resolve(),
        reloadEventsAndDashboard(preferences.study.reminder_days || 3).catch(() => undefined),
      ]);
    },
    [activeCourse?.id, preferences.study.reminder_days, reloadCourse, reloadEventsAndDashboard]
  );

  const generateReview = useCallback(
    async (form: ReviewFormType, count = 4) => {
      if (!activeCourse) return { items: [], rawItems: [], error: 'Open a notebook first' };
      try {
        const res = await Api.makeReview(activeCourse.title, { form, count, course_id: activeCourse.id });
        playClick('pop');
        if (form === 'flashcards') {
          const cards = (res.items as any[]).map(toFlashcard);
          await reloadCourse(activeCourse.id).catch(() => undefined);
          const added = typeof res.added_count === 'number' ? res.added_count : cards.length;
          if (added > 0) {
            toast.success(`Added ${added} new flashcard${added === 1 ? '' : 's'} to ${activeCourse.title}`);
          } else if (cards.length > 0) {
            toast.info(`${activeCourse.title} flashcard deck is already up to date`);
          }
          return { items: [], rawItems: [], flashcards: cards };
        }
        const rawItems = (res.items as BeReviewItem[]) || [];
        return { items: toReviewQuestions(rawItems), rawItems };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not generate review';
        return { items: [], rawItems: [], error: msg };
      }
    },
    [activeCourse, playClick, reloadCourse]
  );

  const gradeReview = useCallback(
    async (rawItems: BeReviewItem[], answers: Array<number | boolean | number[] | string | null>) => {
      if (!activeCourse) return null;
      try {
        const res = await Api.gradeReview(activeCourse.title, rawItems, answers);
        if (res.percent >= 60) celebrate();
        else playClick('pop');
        void refreshCourseAndProgress(activeCourse.id);
        return res;
      } catch (err) {
        showError(err);
        return null;
      }
    },
    [activeCourse, celebrate, playClick, refreshCourseAndProgress]
  );

  const loadPreLessonCheckIn = useCallback(
    async (lessonId?: string) => {
      if (!activeCourse) return null;
      try {
        const res = await Api.preLessonCheckIn(activeCourse.title, activeCourse.id, lessonId);
        playClick('pop');
        return res;
      } catch (err) {
        showError(err);
        return null;
      }
    },
    [activeCourse, playClick]
  );

  const runQuickCheck = useCallback(
    async (payload: Parameters<typeof Api.quickCheck>[0]) => {
      try {
        const res = await Api.quickCheck({
          ...payload,
          course: payload.course || activeCourse?.title,
        });
        playClick(res.correct ? 'success' : 'click');
        void refreshCourseAndProgress(activeCourse?.id);
        return res;
      } catch (err) {
        showError(err);
        return null;
      }
    },
    [activeCourse?.id, activeCourse?.title, playClick, refreshCourseAndProgress]
  );

  const loadRecallHistory = useCallback(async (courseName?: string) => {
    try {
      const list = await Api.recallHistory(courseName);
      return toRecallHistory(list);
    } catch {
      return [];
    }
  }, []);

  // ── Flashcards SM-2 (A1 #4) ──
  const reviewFlashcardSm2 = useCallback(
    async (cardId: string, rating: 'again' | 'hard' | 'good' | 'easy'): Promise<Flashcard | null> => {
      if (!activeCourse) return null;
      playClick(rating === 'good' || rating === 'easy' ? 'success' : 'click');
      try {
        const updated = await Api.reviewFlashcard(cardId, rating);
        const mapped = toFlashcard(updated);
        setCourses((prev) =>
          prev.map((c) =>
            c.id === activeCourse.id
              ? { ...c, flashcards: c.flashcards.map((fc) => (fc.id === cardId ? mapped : fc)) }
              : c
          )
        );
        const due = await Api.flashcards(undefined, true).catch(() => []);
        setDueFlashcardsCount(due.length);
        void refreshCourseAndProgress(activeCourse.id);
        advanceTutorialIfStep('flashcards-sm2');
        return mapped;
      } catch (err) {
        showError(err);
        return null;
      }
    },
    [activeCourse, advanceTutorialIfStep, playClick, refreshCourseAndProgress]
  );

  const markFlashcard = useCallback(
    (cardId: string, status: 'learning' | 'got-it') => {
      reviewFlashcardSm2(cardId, status === 'got-it' ? 'good' : 'again');
    },
    [reviewFlashcardSm2]
  );

  const loadDueFlashcards = useCallback(async (courseName?: string) => {
    try {
      const list = await Api.flashcards(courseName, true);
      return list.map(toFlashcard);
    } catch {
      return [];
    }
  }, []);

  // ── Preferences, Avatar, Export (A2 + A3) ──
  const updatePreferences = useCallback(
    async (patch: Partial<StudentPreferences>) => {
      playClick('click');
      setPrefsSaveStatus('saving');
      const next: StudentPreferences = {
        profile: { ...preferences.profile, ...(patch.profile || {}) },
        study: { ...preferences.study, ...(patch.study || {}) },
        confidence: { ...preferences.confidence, ...(patch.confidence || {}) },
        instructions: patch.instructions ?? preferences.instructions,
      };
      setPreferences(next);
      setPrefsExtra({
        profile: { avatar_color: next.profile.avatar_color } as StudentPreferences['profile'],
        study: { explanation_style: next.study.explanation_style } as StudentPreferences['study'],
      });
      if (patch.study?.default_mode) setChatMode(patch.study.default_mode);
      if (patch.profile?.display_name && user) setUser({ ...user, display_name: patch.profile.display_name });
      try {
        await Api.savePrefs(fromPreferences(next));
        setPrefsSaveStatus('saved');
        if (patch.study?.reminder_days) {
          reloadEventsAndDashboard(patch.study.reminder_days).catch(() => undefined);
        }
        window.setTimeout(() => setPrefsSaveStatus('idle'), 2000);
      } catch (err) {
        showError(err);
        setPrefsSaveStatus('idle');
      }
    },
    [playClick, preferences, reloadEventsAndDashboard, user]
  );

  const updateAvatar = useCallback(
    async (next: AvatarConfig) => {
      playClick('click');
      setAvatar(next);
      try {
        const saved = await Api.saveAvatar(next);
        setAvatar(saved);
        toast.success('Avatar updated');
      } catch (err) {
        showError(err);
      }
    },
    [playClick]
  );

  const exportMyData = useCallback(async () => {
    try {
      const data = await Api.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `study-companion-export-${ymd(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      playClick('success');
      toast.success('Downloaded your study data as JSON');
    } catch (err) {
      showError(err);
    }
  }, [playClick]);

  // ── Recommendations (A2) ──
  const refreshRecommendations = useCallback(
    async (courseId?: string) => {
      const target = courses.find((c) => c.id === (courseId || activeCourse?.id));
      if (!target) return;
      playClick('click');
      setCourses((prev) => prev.map((c) => (c.id === target.id ? { ...c, recommendationsRefreshing: true } : c)));
      try {
        const res = await Api.recommendations(target.title, true);
        setCourses((prev) =>
          prev.map((c) =>
            c.id === target.id
              ? {
                  ...c,
                  recommendations: toRecommendations(res.items || []),
                  recommendationsRefreshing: Boolean(res.refreshing),
                }
              : c
          )
        );
        toast.info(res.refreshing ? 'Checking fresh reading links in the background…' : 'Recommended reading updated');
      } catch (err) {
        showError(err);
        setCourses((prev) => prev.map((c) => (c.id === target.id ? { ...c, recommendationsRefreshing: false } : c)));
      }
    },
    [activeCourse?.id, courses, playClick]
  );

  const rateRecommendation = useCallback(
    async (recId: string, useful: boolean) => {
      playClick('click');
      try {
        await Api.recommendationFeedback(recId, useful);
        toast.success(useful ? 'Thanks! We’ll find more like this.' : 'Noted — we’ll tune future picks.');
      } catch (err) {
        showError(err);
      }
    },
    [playClick]
  );

  // ── Dashboard layout ──
  const saveWidgets = useCallback((next: DashboardWidgetId[]) => {
    setDashboardWidgets(next);
    Api.saveLayout(fromWidgets(next)).catch(showError);
  }, []);

  const toggleDashboardWidget = useCallback(
    (id: DashboardWidgetId) => {
      playClick('click');
      saveWidgets(
        dashboardWidgets.includes(id)
          ? dashboardWidgets.filter((w) => w !== id)
          : [...dashboardWidgets, id]
      );
    },
    [dashboardWidgets, playClick, saveWidgets]
  );

  const moveDashboardWidget = useCallback(
    (fromIndex: number, toIndex: number) => {
      playClick('click');
      const n = dashboardWidgets.length;
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= n || toIndex >= n || fromIndex === toIndex) return;
      const copy = [...dashboardWidgets];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      saveWidgets(copy);
    },
    [dashboardWidgets, playClick, saveWidgets]
  );

  const resetDashboardWidgets = useCallback(() => {
    playClick('click');
    saveWidgets(DEFAULT_DASHBOARD_WIDGETS);
    toast.info('Dashboard restored to default widgets');
  }, [playClick, saveWidgets]);

  // ── Today & Calendar (A2 Google Calendar + A3 Events/Reschedule/Filter) ──
  const patchEvent = useCallback(
    async (id: string, patch: Partial<BeEvent>) => {
      setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
      try {
        await Api.updateEvent(id, patch);
        if (patch.status === 'done') {
          reloadEventsAndDashboard(preferences.study.reminder_days || 3).catch(() => undefined);
        }
      } catch (err) {
        showError(err);
        reloadEventsAndDashboard(preferences.study.reminder_days || 3).catch(() => undefined);
      }
    },
    [preferences.study.reminder_days, reloadEventsAndDashboard]
  );

  const toggleTask = useCallback(
    (taskId: string) => {
      playClick('click');
      const t = tasks.find((x) => x.id === taskId);
      if (!t) return;
      if (!t.done) toast.success(`Completed “${t.title}”`);
      patchEvent(taskId, { status: t.done ? 'todo' : 'done' });
    },
    [patchEvent, playClick, tasks]
  );

  // Once, after the first load: reopen each notebook's last chat and the unapproved week plan from before the reload
  const restoredAfterReloadRef = useRef(false);
  useEffect(() => {
    if (restoredAfterReloadRef.current || !user || loading || !courses.length) return;
    restoredAfterReloadRef.current = true;
    const known = new Set(chatSessions.map((s) => s.id));
    const valid = Object.fromEntries(
      Object.entries(initialUi.activeSessionIdByCourse ?? {}).filter(
        ([cid, sid]) => courses.some((c) => c.id === cid) && known.has(sid)
      )
    );
    setActiveSessionIdByCourse(valid);
    for (const [cid, sid] of Object.entries(valid)) {
      if (sid === sessionIdFor(cid)) continue; // the default chat is what loadAll already shows
      Api.chatHistory(sid)
        .then((h) => {
          const mapped = toHistory(h.messages || [], conceptTerms());
          setCourses((prev) => prev.map((c) => (c.id === cid ? { ...c, messages: mapped } : c)));
        })
        .catch(() => undefined);
    }
    const saved = initialUi.planDraft;
    if (saved && saved.userId === user.id && !draft) {
      setDraft(saved.draft);
      setDraftBlocks(toDraftBlocks(saved.draft.items, courses));
      setPlanDraftState('reviewing');
    }
  }, [chatSessions, conceptTerms, courses, draft, initialUi, loading, user]);

  const startPlanDraft = useCallback(
    (opts?: { notebook_ids?: string[]; reschedule_event_ids?: string[]; note?: string }) => {
      playClick('click');
      setPlanDraftState('generating');
      Api.draftPlan(opts)
        .then((d) => {
          setDraft(d);
          setDraftBlocks(toDraftBlocks(d.items, courses));
          setPlanDraftState('reviewing');
          playClick('pop');
          toast.info(d.summary || 'Draft week ready — drag sessions or click any card to adjust.');
        })
        .catch((err) => {
          showError(err);
          setPlanDraftState('idle');
        });
    },
    [courses, playClick]
  );

  const toggleDraftBlock = useCallback(
    (blockId: string) => {
      playClick('click');
      setDraftBlocks((prev) => prev.map((b) => (b.id === blockId ? { ...b, included: !b.included } : b)));
    },
    [playClick]
  );

  const approvePlanDraft = useCallback(() => {
    if (!draft) return;
    const items = draft.items.flatMap((it) => {
      const b = draftBlocks.find((x) => x.id === it.tmp_id);
      if (!b) return [it];
      if (!b.included) return [];
      return [
        {
          ...it,
          title: b.title,
          date: dateOfDay(b.day),
          time: b.time24,
          minutes: parseInt(b.duration, 10) || it.minutes,
        },
      ];
    });
    Api.approvePlan(draft.id, items)
      .then(({ created }) => {
        setDraft(null);
        setDraftBlocks([]);
        setPlanDraftState('approved');
        celebrate();
        toast.success(`Added ${created.length} study session${created.length === 1 ? '' : 's'} to your calendar!`);
        return reloadEventsAndDashboard(preferences.study.reminder_days || 3);
      })
      .catch(showError);
  }, [celebrate, draft, draftBlocks, preferences.study.reminder_days, reloadEventsAndDashboard]);

  const discardPlanDraft = useCallback(() => {
    playClick('click');
    const previous = { draft, draftBlocks };
    setDraftBlocks([]);
    setPlanDraftState('idle');
    toast('Discarded draft study plan', {
      duration: 5000,
      action: {
        label: 'Undo',
        onClick: () => {
          setDraftBlocks(previous.draftBlocks);
          setPlanDraftState('reviewing');
        },
      },
    });
  }, [draft, draftBlocks, playClick]);

  const movePlanBlock = useCallback(
    (blockId: string, day: PlanBlock['day'], slot: TimeSlotBand) => {
      playClick('pop');
      const draftBlock = draftBlocks.find((b) => b.id === blockId);
      const block = draftBlock ?? planBlocks.find((b) => b.id === blockId);
      if (!block) return;
      const time24 = block.slot === slot ? block.time24 : DEFAULT_SLOT_TIME24[slot];
      if (draftBlock) {
        setDraftBlocks((prev) => prev.map((b) => (b.id === blockId ? { ...b, day, slot, time24 } : b)));
      } else {
        patchEvent(blockId, { date: dateOfDay(day), time: time24 });
      }
      toast.success(`Moved “${block.title}” to ${day} · ${slot[0].toUpperCase() + slot.slice(1)}`);
    },
    [draftBlocks, patchEvent, planBlocks, playClick]
  );

  const updatePlanBlock = useCallback(
    (blockId: string, patch: Partial<PlanBlock>) => {
      playClick('success');
      if (draftBlocks.some((b) => b.id === blockId)) {
        setDraftBlocks((prev) => prev.map((b) => (b.id === blockId ? { ...b, ...patch } : b)));
      } else {
        const be: Partial<BeEvent> = {};
        if (patch.title) be.title = patch.title;
        if (patch.day) be.date = dateOfDay(patch.day);
        if (patch.time24) be.time = patch.time24;
        if (patch.duration) be.minutes = parseInt(patch.duration, 10) || 45;
        if (patch.completed !== undefined) be.status = patch.completed ? 'done' : 'todo';
        patchEvent(blockId, be);
      }
      toast.success('Updated study session');
    },
    [draftBlocks, patchEvent, playClick]
  );

  const addPlanBlock = useCallback(
    (block: Omit<PlanBlock, 'id'> & { eventKind?: BeEvent['kind']; exactDate?: string }) => {
      playClick('success');
      const course = courses.find((c) => c.code === block.courseCode);
      const eventKind = block.eventKind ?? 'study';
      Api.addEvent({
        title: block.title,
        course: course?.title || '',
        date: block.exactDate || dateOfDay(block.day),
        time: block.time24,
        minutes: parseInt(block.duration, 10) || 45,
        kind: eventKind,
      })
        .then((ev) => {
          setEvents((prev) => [...prev, ev]);
          toast.success(
            eventKind === 'deadline' || eventKind === 'test'
              ? `Added ${eventKind} “${block.title}” (${ev.date})`
              : `Added “${block.title}” to ${block.day}`
          );
          reloadEventsAndDashboard(preferences.study.reminder_days || 3).catch(() => undefined);
        })
        .catch(showError);
    },
    [courses, playClick, preferences.study.reminder_days, reloadEventsAndDashboard]
  );

  const deletePlanBlock = useCallback(
    (blockId: string) => {
      playClick('click');
      if (draftBlocks.some((b) => b.id === blockId)) {
        setDraftBlocks((prev) => prev.filter((b) => b.id !== blockId));
        return;
      }
      const removed = events.find((e) => e.id === blockId);
      if (!removed) return;
      setEvents((prev) => prev.filter((e) => e.id !== blockId));
      let undone = false;
      toast(`Removed “${removed.title}”`, {
        duration: 5000,
        action: {
          label: 'Undo',
          onClick: () => {
            undone = true;
            setEvents((prev) => [...prev, removed]);
          },
        },
        onAutoClose: () => {
          if (!undone) Api.deleteEvent(blockId).catch(showError);
        },
        onDismiss: () => {
          if (!undone) Api.deleteEvent(blockId).catch(showError);
        },
      });
    },
    [draftBlocks, events, playClick]
  );

  const connectGoogleCalendar = useCallback(async () => {
    try {
      const res = await Api.googleCalendarAuthUrl();
      playClick('success');
      if (res.auth_url) {
        window.open(res.auth_url, '_blank', 'noopener');
        toast.info('Opened Google Calendar sign-in in a new tab');
      } else if (res.connected) {
        setGoogleCalConnected(true);
        toast.success(res.mock ? 'Connected Google Calendar (mock mode)' : 'Connected Google Calendar');
      }
    } catch (err) {
      showError(err);
    }
  }, [playClick]);

  const syncGoogleCalendar = useCallback(async () => {
    try {
      const res = await Api.syncGoogleCalendar();
      playClick('success');
      const count = typeof res.synced === 'number' ? res.synced : res.synced.length;
      setGoogleCalConnected(true);
      toast.success(
        `Synced ${count} event${count === 1 ? '' : 's'} to Google Calendar${res.mock ? ' (mock)' : ''}`
      );
    } catch (err) {
      showError(err);
    }
  }, [playClick]);

  // ── Community (A0 + A3) ──
  const saveSharedNote = useCallback(
    (sharedId: string) => {
      const item = shares.find((s) => s.id === sharedId);
      if (!item || addedShareIds.includes(sharedId)) return;
      const target = courses.find((c) => c.title === item.course_tag) ?? activeCourse;
      if (!target) {
        toast.info('Create a course notebook first to save shared notes into it.');
        return;
      }
      Api.addNote({
        title: item.title,
        text: item.description || (typeof item.payload?.text === 'string' ? item.payload.text : '') || item.title,
        course: target.title,
        tags: ['shared'],
      })
        .then(() => {
          playClick('success');
          setAddedShareIds((prev) => [...prev, sharedId]);
          toast.success(`Added “${item.title}” to ${target.title} Bookmarks`);
          return reloadCourse(target.id);
        })
        .catch(showError);
    },
    [activeCourse, addedShareIds, courses, playClick, reloadCourse, shares]
  );

  const createStudyGroup = useCallback(
    async (name: string, isPublic = true) => {
      try {
        const g = await Api.createGroup(name.trim(), isPublic);
        playClick('success');
        await reloadCommunity();
        toast.success(`Created group “${g.name}” (code: ${g.invite_code})`);
        return true;
      } catch (err) {
        showError(err);
        return false;
      }
    },
    [playClick, reloadCommunity]
  );

  const joinStudyGroup = useCallback(
    async (code: string) => {
      try {
        const res = await Api.joinGroup(code.trim());
        if (res.already_member) {
          toast.info(`You're already in “${res.name}”.`);
          return true;
        }
        playClick('success');
        await reloadCommunity();
        toast.success(`Joined “${res.name}” (${res.member_count} ${res.member_count === 1 ? 'member' : 'members'})`);
        return true;
      } catch (err) {
        showError(err);
        return false;
      }
    },
    [playClick, reloadCommunity]
  );

  const leaveStudyGroup = useCallback(
    async (groupId: string, name = 'the group') => {
      try {
        await Api.leaveGroup(groupId);
        playClick('click');
        await reloadCommunity();
        toast.success(`Left “${name}”.`);
        return true;
      } catch (err) {
        showError(err);
        return false;
      }
    },
    [playClick, reloadCommunity]
  );

  const shareOwnNote = useCallback(
    async (payload: { title: string; course?: string; groupId?: string | null; description: string }) => {
      try {
        await Api.createShare({
          title: payload.title.trim(),
          course: payload.course || activeCourse?.title || '',
          group_id: payload.groupId ?? null,
          description: payload.description.trim(),
          payload: { text: payload.description.trim() },
        });
        playClick('success');
        await reloadCommunity();
        toast.success('Shared your note with the Community!');
        return true;
      } catch (err) {
        showError(err);
        return false;
      }
    },
    [activeCourse?.title, playClick, reloadCommunity]
  );

  const deleteOwnShare = useCallback(
    async (shareId: string) => {
      try {
        await Api.deleteShare(shareId);
        playClick('click');
        setShares((prev) => prev.filter((s) => s.id !== shareId));
        toast.info('Deleted shared note');
      } catch (err) {
        showError(err);
      }
    },
    [playClick]
  );

  return (
    <StudyContext.Provider
      value={{
        mode: theme,
        activeTheme,
        notFoundRoute,
        setMode,
        user,
        authChecked,
        loading,
        guestMode,
        enterGuestMode,
        exitGuestMode,
        models,
        selectedModel,
        setSelectedModel,
        signIn,
        signOut,
        resetConceptPrototype,
        sidebarOpen,
        setSidebarOpen,
        nav,
        setNav,
        activeCourseId,
        setActiveCourseId,
        courseTab,
        setCourseTab,
        activeCourse,
        courses,
        allSources,
        newNotebookOpen,
        setNewNotebookOpen,
        createNotebook,
        openExistingNotebook,
        updateCourseMeta,
        deleteNotebook,
        updateCourseInstructions,
        toggleMemoryEnabled,
        cycleRoadmapStep,
        forgetMemoryItem,
        uploadSource,
        moveSource,
        deleteSource,
        previewRoadmap,
        commitRoadmap,
        chatMode,
        setChatMode,
        isTyping,
        chatSessions,
        activeSessionId,
        selectChatSession,
        startNewChatSession,
        updateChatFolder,
        activeChecklist,
        updateChecklistStep,
        confirmSessionGoal,
        sendMessage,
        stopGenerating,
        retryLastReply,
        rateConcept,
        startFeynmanCheck,
        feynmanPrefill,
        clearFeynmanPrefill,
        rateMessage,
        toggleCourseFile,
        readingDrawerOpen,
        setReadingDrawerOpen,
        activeCitationId,
        openCitation,
        concepts,
        citations,
        bookmarks,
        toggleBookmark,
        removeBookmark,
        isBookmarked,
        saveConceptToNotes,
        walkThroughConcept,
        addCustomNote,
        deleteNote,
        quizAnswersByCourse,
        quizSubmittedByCourse,
        setQuizAnswer,
        submitQuiz,
        resetQuiz,
        generateReview,
        gradeReview,
        refreshCourseAndProgress,
        loadPreLessonCheckIn,
        runQuickCheck,
        loadRecallHistory,
        dueFlashcardsCount,
        markFlashcard,
        reviewFlashcardSm2,
        loadDueFlashcards,
        preferences,
        prefsSaveStatus,
        updatePreferences,
        avatar,
        updateAvatar,
        exportMyData,
        refreshRecommendations,
        rateRecommendation,
        dashboardWidgets,
        toggleDashboardWidget,
        moveDashboardWidget,
        resetDashboardWidgets,
        tasks,
        toggleTask,
        deadlines,
        streak,
        reminders,
        dashboardAnalytics,
        celebrate,
        tutorialActive,
        guideVariant,
        tutorialSteps,
        tutorialStepIndex,
        currentTutorialStep,
        savedTutorial,
        tutorialLeaveReason,
        mascotMood,
        startTutorial,
        resumeTutorial,
        startHelpSpotlight,
        advanceTutorialIfStep,
        recoverCurrentStep,
        nextTutorialStep,
        prevTutorialStep,
        endTutorial,
        planBlocks,
        missedEvents,
        draftUnplaced,
        draftFutureItems,
        planDraftState,
        startPlanDraft,
        toggleDraftBlock,
        approvePlanDraft,
        discardPlanDraft,
        movePlanBlock,
        updatePlanBlock,
        addPlanBlock,
        deletePlanBlock,
        googleCalConnected,
        connectGoogleCalendar,
        syncGoogleCalendar,
        groups,
        leaderboard,
        sharedNotes,
        saveSharedNote,
        createStudyGroup,
        joinStudyGroup,
        leaveStudyGroup,
        shareOwnNote,
        deleteOwnShare,
        reducedMotion,
        setReducedMotion,
        largeText,
        setLargeText,
        soundEnabled,
        setSoundEnabled,
        companionTucked,
        setCompanionTucked,
        playClick,
      }}
    >
      {children}
    </StudyContext.Provider>
  );
};

export function useStudy() {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudy must be used within StudyProvider');
  return ctx;
}
