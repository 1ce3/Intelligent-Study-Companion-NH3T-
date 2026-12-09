export interface ConceptDefinition {
  term: string;
  summary: string;
  example: string;
  courseId: string;
}

export interface CitationRef {
  id: string;
  fileId: string;
  fileName: string;
  page: number;
  label: string;
  quote: string;
}

export interface ChatSegment {
  type: 'text' | 'concept' | 'citation';
  content: string;
  conceptKey?: string;
  citationId?: string;
}

export interface ChatVisual {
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

export interface ChatHallucinationCheck {
  status: 'verified' | 'partial' | 'warning';
  ragUsed: boolean;
  groundingScore: number | null;
  flags: { code: string; severity: 'warning' | 'info'; detail: string }[];
  summary: string;
}

export interface ChatQuickCheck {
  checkId: string;
  courseTag: string;
  concept: string;
  noteId: string | null;
  nodeId: string | null;
  questionType: 'mcq' | 'short';
  question: string;
  options?: string[];
  answerIndex?: number;
  expectedAnswer: string;
  hint: string;
  explanation: string;
}

export interface ChatInlineQuiz {
  topic: string;
  questions: {
    id?: string;
    question: string;
    options: string[];
    answerIndex: number;
    explanation: string;
  }[];
}

export interface ChatInlineFlashcards {
  topic: string;
  cards: { id?: string; front: string; back: string }[];
}

export interface ChatLessonCompleted {
  lessonId: string;
  lessonTitle: string;
  tags: string[];
  formulas: string[];
  nextConcept?: string | null;
  nextWhy?: string | null;
}

export interface SessionChecklistItem {
  id: string;
  title: string;
  done: boolean;
  pendingConfirm: boolean;
}

export interface SessionChecklistView {
  sessionId: string;
  courseTag: string;
  goalTitle: string;
  items: SessionChecklistItem[];
  goalReached: boolean;
  confirmed: boolean;
  bannerMessage?: string;
  draftSummary?: {
    lesson_title: string;
    main_theory: string;
    formulas: string[];
    ref_links: string[];
    tags: string[];
  } | null;
}

export interface ChatMessage {
  id: string;
  sender: 'student' | 'companion';
  mode?: 'direct' | 'coach';
  timestamp: string;
  segments: ChatSegment[];
  concepts?: string[];
  followUpQuestion?: string;
  helpful?: 'up' | 'down' | null;
  hallucinationCheck?: ChatHallucinationCheck | null;
  quickCheck?: ChatQuickCheck | null;
  visuals?: ChatVisual[];
  inlineQuiz?: ChatInlineQuiz | null;
  inlineFlashcards?: ChatInlineFlashcards | null;
  lessonCompleted?: ChatLessonCompleted | null;
  inlineRoadmap?: { topic: string; nodes: { title: string; week_number?: number; status?: string }[] } | null;
  inlineDotMap?: { topic: string; nodes: { id: string; title: string }[]; edges: { fromNode: string; toNode: string }[] } | null;
  routeInfo?: { route: string; model: string; fallback_used?: boolean } | null;
  /** Citations restored from chat history; merged into the citations map so the chips stay clickable. */
  citationRefs?: CitationRef[];
  /** Concept definitions restored from chat history; registered so the chips render as popovers again. */
  conceptDefs?: { term: string; summary: string }[];
}

export interface CourseFile {
  id: string;
  title: string;
  type?: 'pdf' | 'txt' | 'md' | 'docx';
  course?: string;
  pages: number;
  updated: string;
  enabled: boolean;
  excerpts: {
    page: number;
    heading: string;
    paragraphs: string[];
    highlightQuote?: string;
    citationId?: string;
  }[];
}

export interface Flashcard {
  id: string;
  front: string;
  hint: string;
  back: string;
  sourceLabel: string;
  status: 'new' | 'learning' | 'got-it';
  difficulty?: 'easy' | 'medium' | 'hard';
  intervalDays?: number;
  easeFactor?: number;
  repetitions?: number;
  nextReviewAt?: string | null;
  isDue?: boolean;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  correctExplanation: string;
  incorrectExplanation: string;
}

export type ReviewFormType = 'mcq' | 'truefalse' | 'short' | 'connect' | 'flashcards' | 'mix';

export interface ReviewQuestionView {
  id: string;
  type: 'mcq' | 'truefalse' | 'short' | 'connect';
  concept: string;
  question: string;
  options?: string[];
  answerIndex?: number;
  answerBool?: boolean;
  expectedAnswer?: string;
  terms?: string[];
  meanings?: string[];
  connectAnswer?: number[];
  explanation: string;
}

export interface RecallHistoryView {
  id: string;
  created: string;
  course: string;
  form: string;
  count: number;
  score: number;
  total: number;
  percent: number;
}

export interface ScheduleStatusView {
  behind: boolean;
  suggestRegen: boolean;
  message: string;
  weeksBehind?: number;
  daysBehind?: number;
  missedSessionsCount?: number;
  missedDeadlinesCount?: number;
  nextLessonTitle?: string;
}

export interface AdaptiveTopicView {
  id: string;
  name: string;
  masteryScore: number;
  status: 'not_started' | 'learning' | 'learned';
  retention?: number;
}

export interface AdaptiveProfileView {
  strategy: 'scaffold' | 'balanced' | 'accelerate';
  confidence: number;
  recentReviewAvg: number | null;
  dueFlashcardsCount: number;
  weakTopics: AdaptiveTopicView[];
  decayingTopics?: { id: string; name: string; masteryScore: number; retention?: number }[];
  activeMisconceptions?: { concept: string; type: string; detail: string; count: number }[];
  thrivingTopics: AdaptiveTopicView[];
  nextRecommendedLesson: { lessonId: string; title: string; weekNumber: number } | null;
  nextSuggestion: { concept: string; why: string } | null;
}

export interface RecommendationView {
  id: string;
  course?: string;
  type: 'video' | 'article';
  title: string;
  url: string;
  source: string;
  reason: string;
  verified: boolean;
}

export interface BookmarkView {
  id: string;
  kind: 'quiz' | 'answer' | 'article' | 'source' | 'flashcard';
  refId: string | null;
  title: string;
  preview: string;
  course: string;
  createdAt: string;
  snapshot: Record<string, unknown>;
}

export interface StudyGroupView {
  id: string;
  name: string;
  isPublic: boolean;
  inviteCode: string;
  memberCount: number;
  currentStreak: number;
  longestStreak: number;
}

export interface LeaderboardGroupView {
  id: string;
  name: string;
  memberCount: number;
  currentStreak: number;
  longestStreak: number;
}

export interface ReminderView {
  eventId: string;
  title: string;
  course: string;
  kind: 'study' | 'deadline' | 'activity' | 'test';
  date: string;
  time: string;
  daysUntil: number;
  urgency: 'high' | 'medium';
  message: string;
}

export interface DashboardAnalyticsView {
  columns: string[];
  rows: { label: string; levels: number[] }[];
  stats: { id: string; label: string; value: string; change: number }[];
  progress: { completed: number; inProgress: number; todo: number };
  reminders: ReminderView[];
}

export interface AvatarConfig {
  face: string | null;
  head: string | null;
  top: string | null;
}

export interface ChatSessionMeta {
  id: string;
  title: string;
  folder: string | null;
  updated: string;
}

export interface ConceptNode {
  id: string;
  label: string;
  kind?: 'concept' | 'note';
  x: number;
  y: number;
  mastery: 'solid' | 'practicing' | 'up-next';
  summary: string;
  linkedTo: string[];
}

export interface SavedNote {
  id: string;
  title: string;
  body: string;
  source: string;
  savedAt: string;
}

export interface RoadmapStep {
  id: string;
  week: string;
  title: string;
  summary: string;
  status: 'done' | 'in-progress' | 'up-next';
}

export interface CourseData {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  goal?: string;
  instructions?: string;
  memoryEnabled?: boolean;
  memoryItems?: { id: string; text: string }[];
  roadmap?: RoadmapStep[];
  scheduleStatus?: ScheduleStatusView | null;
  adaptiveProfile?: AdaptiveProfileView | null;
  recommendations?: RecommendationView[];
  recommendationsRefreshing?: boolean;
  progress: number;
  nextLesson: string;
  accentHue: 'teal' | 'indigo';
  starterPrompts: string[];
  files: CourseFile[];
  messages: ChatMessage[];
  flashcards: Flashcard[];
  quiz: QuizQuestion[];
  questionsCount?: number;
  conceptNodes: ConceptNode[];
  graphNodes?: ConceptNode[];
  notes: SavedNote[];
}

export interface TodayTask {
  id: string;
  title: string;
  courseCode: string;
  minutes: number;
  done: boolean;
  targetCourseId: string;
  targetTab: 'board' | 'chat' | 'cards' | 'quiz' | 'map' | 'bookmarks';
}

export interface DeadlineItem {
  id: string;
  title: string;
  courseCode: string;
  dueLabel: string;
  urgency: 'soon' | 'upcoming' | 'later';
}

export type TimeSlotBand = 'morning' | 'afternoon' | 'evening';

export interface PlanBlock {
  id: string;
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  slot: TimeSlotBand;
  time24: string; // HH:MM validated 24h time
  title: string;
  courseCode: string;
  duration: string;
  kind: 'confirmed' | 'draft';
  eventKind?: 'study' | 'deadline' | 'activity' | 'test';
  date?: string;
  included?: boolean;
  completed?: boolean;
}

export interface SharedNoteItem {
  id: string;
  authorId?: string;
  author: string;
  avatarInitials: string;
  courseCode: string;
  courseName?: string;
  groupId?: string | null;
  shareType?: string;
  title: string;
  preview: string;
  likes: number;
  added?: boolean;
  isOwn?: boolean;
}

export function formatTime12h(time24: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time24.trim());
  if (!match) return time24;
  const h = Number(match[1]);
  const m = match[2];
  if (h < 0 || h > 23) return time24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${suffix}`;
}

export function deriveCourseCode(name: string): string {
  const clean = name.trim();
  if (/bio|cell|osmosis/i.test(clean)) return 'BIO 101';
  if (/phys|motion|mech|force/i.test(clean)) return 'PHYS 101';
  if (/psych|memory|mind|brain/i.test(clean)) return 'PSYC 101';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const letters = words
      // Fold diacritics first so "Đạo hàm" gives D (not the next plain letter).
      .map((w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'D').replace(/[^a-zA-Z]/g, '')[0])
      .filter(Boolean)
      .join('')
      .toUpperCase()
      .slice(0, 4);
    if (letters.length >= 2) return `${letters} 101`;
  }
  const letters = clean.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 4);
  return `${letters || 'CRS'} 101`;
}

export const CONCEPTS: Record<string, ConceptDefinition> = {
  osmosis: {
    term: 'Osmosis',
    summary:
      'Water moving naturally across a selective membrane from where water is plentiful to where dissolved particles are more crowded.',
    example:
      'Crisp lettuce revives in cold water because water flows into the plant cells by osmosis.',
    courseId: 'bio-101',
  },
  'semi-permeable membrane': {
    term: 'Semi-permeable membrane',
    summary:
      'A cell boundary that acts like a fine mesh strainer—letting tiny water molecules pass freely while blocking larger solutes.',
    example: 'Your cell membranes let oxygen and water cross easily, but keep proteins inside.',
    courseId: 'bio-101',
  },
  'active transport': {
    term: 'Active transport',
    summary:
      'Moving substances uphill against their natural crowd gradient by spending cell energy.',
    example:
      'Root hair cells pump scarce minerals from soil into the plant using energy from ATP.',
    courseId: 'bio-101',
  },
  atp: {
    term: 'ATP',
    summary:
      'Adenosine triphosphate—the tiny rechargeable energy currency cells spend to power pumps and movement.',
    example: 'Think of ATP like a charged AA battery that powers a protein pump for one push.',
    courseId: 'bio-101',
  },
  'concentration gradient': {
    term: 'Concentration gradient',
    summary:
      'The difference in how tightly packed molecules are on one side of a space compared to the other.',
    example: 'Spraying perfume in one corner creates a steep gradient that slowly evens out.',
    courseId: 'bio-101',
  },
  'reference frame': {
    term: 'Reference frame',
    summary:
      'The viewpoint you choose to measure position and speed from—like sitting inside a train versus standing on the platform.',
    example: 'To you inside a smooth airplane, your coffee cup is sitting still.',
    courseId: 'phys-101',
  },
  'relative motion': {
    term: 'Relative motion',
    summary:
      'Motion is always described compared to something else; there is no single universal standstill point.',
    example: 'Two cars cruising side-by-side at 60 mph appear stationary relative to each other.',
    courseId: 'phys-101',
  },
  inertia: {
    term: 'Inertia',
    summary:
      'An object’s natural tendency to keep doing whatever it is already doing—staying still or gliding at the same speed—unless pushed.',
    example: 'You lean forward when a bus brakes suddenly because your body keeps moving forward.',
    courseId: 'phys-101',
  },
  'working memory': {
    term: 'Working memory',
    summary:
      'Your brain’s small active scratchpad that holds a few pieces of information for seconds while you use them.',
    example: 'Holding a phone number in your head just long enough to dial it.',
    courseId: 'psyc-101',
  },
  'retrieval cue': {
    term: 'Retrieval cue',
    summary:
      'A reminder, word, smell, or question that unlocks a stored memory from long-term storage.',
    example: 'Hearing the first three notes of a song immediately brings back all the lyrics.',
    courseId: 'psyc-101',
  },
  'spaced repetition': {
    term: 'Spaced repetition',
    summary:
      'Reviewing key ideas right before you are about to forget them—1 day, 3 days, and 7 days later—to remember more in less time.',
    example: 'Reviewing 5 flashcards for 3 minutes across 4 days beats cramming the night before.',
    courseId: 'general',
  },
  'active recall': {
    term: 'Active recall',
    summary:
      'Testing yourself from memory instead of passively re-reading notes, which builds stronger memory links.',
    example: 'Closing your handout and explaining the main idea out loud in your own words.',
    courseId: 'general',
  },
};

export const INITIAL_COURSES: CourseData[] = [
  {
    id: 'bio-101',
    code: 'BIO 101',
    title: 'Cell Biology',
    subtitle: 'Membranes, transport & energy',
    goal: 'Feel ready for tomorrow’s Cell Membranes Lab Quiz',
    instructions: 'Use everyday analogies first and keep answers short enough to scan before lab.',
    memoryItems: [
      { id: 'mem-1', text: 'Prefers visual analogies before formal biology terms' },
      { id: 'mem-2', text: 'Wants extra practice telling osmosis apart from active transport' },
    ],
    roadmap: [
      {
        id: 'rm-bio-1',
        week: 'Step 1',
        title: 'Cell Membrane Structure',
        summary: 'Phospholipid bilayer & selective permeability',
        status: 'done',
      },
      {
        id: 'rm-bio-2',
        week: 'Step 2',
        title: 'Osmosis & Passive Diffusion',
        summary: 'Water flow down a concentration gradient (no ATP)',
        status: 'in-progress',
      },
      {
        id: 'rm-bio-3',
        week: 'Step 3',
        title: 'Active Transport & ATP Pumps',
        summary: 'Moving molecules uphill using cellular energy',
        status: 'up-next',
      },
      {
        id: 'rm-bio-4',
        week: 'Step 4',
        title: 'Plant Cell Lab Quiz Prep',
        summary: 'Turgor pressure & Elodea plasmolysis review',
        status: 'up-next',
      },
    ],
    progress: 68,
    nextLesson: 'Osmosis vs. Active Transport',
    accentHue: 'teal',
    starterPrompts: [
      'Give me an everyday analogy for osmosis',
      'Compare passive and active transport in 3 bullets',
      'What might show up on tomorrow’s lab quiz?',
    ],
    files: [
      {
        id: 'bio-file-1',
        title: 'Lecture 4 — Cell Membranes & Transport.pdf',
        pages: 12,
        updated: 'Added Tue',
        enabled: true,
        excerpts: [
          {
            page: 4,
            heading: '4.2 Passive Movement & Osmosis',
            paragraphs: [
              'Cells constantly balance water and dissolved nutrients without wasting energy. Passive transport lets molecules drift naturally from crowded areas to less crowded ones.',
              'Osmosis requires zero cellular energy (ATP) because water follows its own concentration gradient across the semi-permeable lipid bilayer.',
              'In plant cells, incoming water builds healthy turgor pressure against the rigid cell wall, keeping stems upright.',
            ],
            highlightQuote:
              'Osmosis requires zero cellular energy (ATP) because water follows its own concentration gradient across the semi-permeable lipid bilayer.',
            citationId: 'bio-p4',
          },
          {
            page: 7,
            heading: '4.5 Active Transport Pumps',
            paragraphs: [
              'Sometimes a cell needs more of a nutrient than exists outside—like pulling potassium ions inside a nerve cell.',
              'Unlike passive diffusion, active transport uses specialized carrier proteins and ATP hydrolysis to pump ions from low to high concentration.',
            ],
            highlightQuote:
              'Unlike passive diffusion, active transport uses specialized carrier proteins and ATP hydrolysis to pump ions from low to high concentration.',
            citationId: 'bio-p7',
          },
        ],
      },
      {
        id: 'bio-file-2',
        title: 'Lab Guide — Osmosis in Plant Cells.pdf',
        pages: 5,
        updated: 'Added Wed',
        enabled: true,
        excerpts: [
          {
            page: 2,
            heading: 'Elodea Leaf Salt-Water Observation',
            paragraphs: [
              'Place a single leaf in 10% salt solution and observe under 400x magnification. Water exits the central vacuole, causing the membrane to pull gently away from the cell wall (plasmolysis).',
            ],
          },
        ],
      },
    ],
    messages: [
      {
        id: 'm1',
        sender: 'student',
        timestamp: '6:12 PM',
        segments: [
          {
            type: 'text',
            content: 'I keep mixing up osmosis and active transport. Can you explain the key difference simply?',
          },
        ],
      },
      {
        id: 'm2',
        sender: 'companion',
        mode: 'coach',
        timestamp: '6:12 PM',
        segments: [
          { type: 'text', content: 'Picture floating downstream in a kayak versus paddling upstream! ' },
          { type: 'concept', content: 'Osmosis', conceptKey: 'osmosis' },
          { type: 'text', content: ' is the effortless drift: water slides through a ' },
          { type: 'concept', content: 'semi-permeable membrane', conceptKey: 'semi-permeable membrane' },
          { type: 'text', content: ' along its natural ' },
          { type: 'concept', content: 'concentration gradient', conceptKey: 'concentration gradient' },
          { type: 'text', content: ' with zero energy spent ' },
          { type: 'citation', content: 'Lecture 4 · p. 4', citationId: 'bio-p4' },
          { type: 'text', content: '.\n\nBy contrast, ' },
          { type: 'concept', content: 'active transport', conceptKey: 'active transport' },
          { type: 'text', content: ' is paddling uphill—the cell spends ' },
          { type: 'concept', content: 'ATP', conceptKey: 'atp' },
          { type: 'text', content: ' to push molecules where they are already crowded ' },
          { type: 'citation', content: 'Lecture 4 · p. 7', citationId: 'bio-p7' },
          { type: 'text', content: '.' },
        ],
        concepts: ['osmosis', 'semi-permeable membrane', 'active transport', 'atp'],
        followUpQuestion:
          'Quick check: If a root cell pulls scarce minerals from dry soil into a mineral-rich root, is that passive or active transport?',
        helpful: null,
      },
    ],
    flashcards: [
      {
        id: 'fc1',
        front: 'What makes osmosis different from general diffusion?',
        hint: 'Think about what molecule is moving and what it crosses.',
        back: 'Osmosis specifically refers to WATER moving across a semi-permeable membrane—never dissolved solids.',
        sourceLabel: 'Lecture 4 · p. 4',
        status: 'new',
      },
      {
        id: 'fc2',
        front: 'Why does active transport require ATP?',
        hint: 'Which direction are molecules traveling?',
        back: 'It pushes molecules UPHILL—from lower concentration to higher concentration—against their natural drift.',
        sourceLabel: 'Lecture 4 · p. 7',
        status: 'new',
      },
      {
        id: 'fc3',
        front: 'What happens to a plant cell placed in salty (hypertonic) water?',
        hint: 'Where is water more plentiful?',
        back: 'Water leaves the cell by osmosis, shrinking the vacuole so the membrane pulls away from the cell wall (plasmolysis).',
        sourceLabel: 'Lab Guide · p. 2',
        status: 'learning',
      },
      {
        id: 'fc4',
        front: 'Does facilitated diffusion spend ATP energy?',
        hint: 'Protein channels act like open doorways, not motorized pumps.',
        back: 'No! It uses helpful channel proteins, but molecules still flow downhill passively with zero ATP.',
        sourceLabel: 'Lecture 4 · p. 5',
        status: 'got-it',
      },
      {
        id: 'fc5',
        front: 'What is a concentration gradient in plain English?',
        hint: 'Picture a crowded room opening into an empty hallway.',
        back: 'An uneven spread of particles—high crowd on one side, low crowd on the other.',
        sourceLabel: 'Lecture 4 · p. 3',
        status: 'got-it',
      },
    ],
    quiz: [
      {
        id: 'q1',
        prompt:
          'A wilting basil plant perks back up after you water the soil. Which process brought water into its cells?',
        options: [
          'Active transport using ATP pumps',
          'Osmosis across the cell membrane',
          'Protein synthesis in the nucleus',
        ],
        correctIndex: 1,
        correctExplanation:
          'Spot on! Water moved naturally from the wet soil (higher water concentration) into the plant cells by osmosis—no ATP needed.',
        incorrectExplanation:
          'Not quite—the correct answer is Osmosis. Water moves passively from wet soil into dry plant cells with zero ATP energy spent.',
      },
      {
        id: 'q2',
        prompt:
          'Which clue immediately tells you a process is ACTIVE transport rather than passive?',
        options: [
          'Molecules move from crowded to empty areas',
          'Water passes through a membrane',
          'The cell spends ATP to move molecules uphill',
        ],
        correctIndex: 2,
        correctExplanation:
          'Exactly right! Spending ATP to move substances against their concentration gradient is the signature of active transport.',
        incorrectExplanation:
          'Close—look for energy use! Active transport always spends ATP to push molecules uphill from low to high concentration.',
      },
      {
        id: 'q3',
        prompt: 'In the lab, why did Elodea leaf cells shrink slightly when salt water was added?',
        options: [
          'Water flowed out of the cells toward the saltier outside',
          'The cell wall dissolved in salt water',
          'ATP pumps broke down the chlorophyll',
        ],
        correctIndex: 0,
        correctExplanation:
          'Nice work! Because the outside solution had less free water, water flowed out of the cell by osmosis.',
        incorrectExplanation:
          'Not quite—the saltier water outside drew water out of the leaf cells by osmosis, causing them to shrink slightly.',
      },
    ],
    conceptNodes: [
      {
        id: 'n-membrane',
        label: 'Cell Membrane',
        kind: 'concept',
        x: 50,
        y: 16,
        mastery: 'solid',
        summary: 'Selective phospholipid barrier controlling everything entering and leaving the cell.',
        linkedTo: ['n-osmosis', 'n-active', 'n-gradient'],
      },
      {
        id: 'n-gradient',
        label: 'Concentration Gradient',
        kind: 'concept',
        x: 24,
        y: 42,
        mastery: 'solid',
        summary: 'Difference in particle density between two sides—drives all passive movement.',
        linkedTo: ['n-osmosis', 'n-diffusion'],
      },
      {
        id: 'n-osmosis',
        label: 'Osmosis',
        kind: 'concept',
        x: 47,
        y: 54,
        mastery: 'practicing',
        summary: 'Passive movement of water across a semi-permeable membrane.',
        linkedTo: ['n-turgor'],
      },
      {
        id: 'n-diffusion',
        label: 'Facilitated Diffusion',
        kind: 'concept',
        x: 22,
        y: 80,
        mastery: 'solid',
        summary: 'Passive downhill drift assisted by channel proteins—no energy spent.',
        linkedTo: [],
      },
      {
        id: 'n-active',
        label: 'Active Transport',
        kind: 'concept',
        x: 76,
        y: 44,
        mastery: 'practicing',
        summary: 'Energy-powered uphill pumping against the natural gradient.',
        linkedTo: ['n-atp'],
      },
      {
        id: 'n-atp',
        label: 'ATP Energy',
        kind: 'concept',
        x: 80,
        y: 78,
        mastery: 'up-next',
        summary: 'Rechargeable energy currency fueling protein pumps and cellular work.',
        linkedTo: [],
      },
      {
        id: 'n-turgor',
        label: 'Plant Turgor',
        kind: 'concept',
        x: 52,
        y: 84,
        mastery: 'up-next',
        summary: 'Internal water pressure keeping plant stems firm and upright.',
        linkedTo: [],
      },
    ],
    notes: [
      {
        id: 'note-1',
        title: 'Downhill vs. Uphill rule',
        body: 'Passive (diffusion + osmosis) = downhill, free, no ATP. Active transport = uphill, costs ATP energy.',
        source: 'Lecture 4 · p. 4–7',
        savedAt: 'Yesterday',
      },
      {
        id: 'note-2',
        title: 'Lab reminder for tomorrow',
        body: 'Bring goggles & sketch both fresh-water (turgid) and salt-water (plasmolyzed) Elodea cells.',
        source: 'Lab Guide · p. 2',
        savedAt: '2 days ago',
      },
    ],
  },
  {
    id: 'phys-101',
    code: 'PHYS 101',
    title: 'Everyday Motion',
    subtitle: 'Reference frames, inertia & forces',
    goal: 'Finish Problem Set 3 with confidence',
    instructions: 'Explain concepts without heavy equations until I ask for formulas.',
    memoryItems: [
      { id: 'pmem-1', text: 'Clicks quickly with train and airplane thought experiments' },
    ],
    roadmap: [
      {
        id: 'rm-phys-1',
        week: 'Step 1',
        title: 'Choosing a Reference Frame',
        summary: 'Position and speed depend on your viewpoint',
        status: 'done',
      },
      {
        id: 'rm-phys-2',
        week: 'Step 2',
        title: 'Relative Velocity in Real Life',
        summary: 'Comparing moving objects side by side',
        status: 'in-progress',
      },
      {
        id: 'rm-phys-3',
        week: 'Step 3',
        title: 'Inertia & Problem Set 3',
        summary: 'Why objects keep moving unless pushed',
        status: 'up-next',
      },
    ],
    progress: 52,
    nextLesson: 'Relative Velocity in Real Life',
    accentHue: 'indigo',
    starterPrompts: [
      'Why does a ball fall straight down on an airplane?',
      'Explain inertia without equations',
      'Give me a quick 2-minute concept check',
    ],
    files: [
      {
        id: 'phys-file-1',
        title: 'Week 3 — Relative Motion & Frames.pdf',
        pages: 9,
        updated: 'Added Mon',
        enabled: true,
        excerpts: [
          {
            page: 3,
            heading: '3.1 Choosing a Frame of Reference',
            paragraphs: [
              'Imagine sitting comfortably inside a moving train. Relative to your seat, you are completely at rest. To someone standing on the platform, you are gliding past at 80 km/h.',
              'Inside a smoothly cruising airplane, a dropped ball keeps the plane’s forward velocity by inertia, so it falls straight down to the passenger.',
            ],
            highlightQuote:
              'Inside a smoothly cruising airplane, a dropped ball keeps the plane’s forward velocity by inertia, so it falls straight down to the passenger.',
            citationId: 'phys-p3',
          },
        ],
      },
    ],
    messages: [
      {
        id: 'pm1',
        sender: 'student',
        timestamp: 'Yesterday',
        segments: [
          {
            type: 'text',
            content: 'If I drop a ball on a smooth airplane, why doesn’t it fly backward to the tail?',
          },
        ],
      },
      {
        id: 'pm2',
        sender: 'companion',
        mode: 'direct',
        timestamp: 'Yesterday',
        segments: [
          {
            type: 'text',
            content: 'Before you let go, the ball is already traveling forward at the exact same speed as the plane. Because of ',
          },
          { type: 'concept', content: 'inertia', conceptKey: 'inertia' },
          {
            type: 'text',
            content: ', it keeps moving forward with you while gravity pulls it straight down. From your ',
          },
          { type: 'concept', content: 'reference frame', conceptKey: 'reference frame' },
          { type: 'text', content: ' inside the cabin, it drops straight to your lap ' },
          { type: 'citation', content: 'Week 3 Notes · p. 3', citationId: 'phys-p3' },
          { type: 'text', content: '—a classic example of ' },
          { type: 'concept', content: 'relative motion', conceptKey: 'relative motion' },
          { type: 'text', content: '.' },
        ],
        concepts: ['inertia', 'reference frame', 'relative motion'],
        helpful: 'up',
      },
    ],
    flashcards: [
      {
        id: 'pfc1',
        front: 'What is a reference frame?',
        hint: 'Think about where the observer is standing.',
        back: 'The viewpoint or coordinate system from which you measure whether something is moving or at rest.',
        sourceLabel: 'Week 3 Notes · p. 3',
        status: 'new',
      },
      {
        id: 'pfc2',
        front: 'Why do passengers lurch forward when a train brakes quickly?',
        hint: 'What did your body want to keep doing?',
        back: 'Inertia! The train slowed down, while your body tended to maintain its forward motion.',
        sourceLabel: 'Week 3 Notes · p. 5',
        status: 'learning',
      },
    ],
    quiz: [
      {
        id: 'pq1',
        prompt: 'You toss an apple straight up while riding a constant-speed train. Where does it land?',
        options: ['Behind your seat', 'Right back in your hand', 'In front of your seat'],
        correctIndex: 1,
        correctExplanation:
          'Right back in your hand! The apple shares the train’s forward speed by inertia throughout the toss.',
        incorrectExplanation:
          'Actually, it lands right back in your hand! Because of inertia, the apple keeps moving forward at the train’s speed.',
      },
      {
        id: 'pq2',
        prompt: 'Two trains travel side-by-side at 60 mph in the same direction. How fast do they move relative to each other?',
        options: ['0 mph (they look still to each other)', '60 mph', '120 mph'],
        correctIndex: 0,
        correctExplanation:
          'Spot on! Because both share the exact same velocity, their relative speed is 0 mph.',
        incorrectExplanation:
          'Not quite—since both trains move together at 60 mph, they appear stationary (0 mph) relative to one another.',
      },
      {
        id: 'pq3',
        prompt: 'Which term describes an object’s tendency to keep moving at the same speed unless pushed?',
        options: ['Friction', 'Inertia', 'Gravity'],
        correctIndex: 1,
        correctExplanation:
          'Yes! Inertia is an object’s built-in resistance to changing its motion.',
        incorrectExplanation:
          'The term is Inertia—it describes why moving objects keep gliding unless an outside force changes their speed.',
      },
    ],
    conceptNodes: [
      {
        id: 'pn-frame',
        label: 'Reference Frame',
        kind: 'concept',
        x: 30,
        y: 32,
        mastery: 'solid',
        summary: 'Your chosen viewpoint for measuring motion.',
        linkedTo: ['pn-rel', 'pn-inertia'],
      },
      {
        id: 'pn-rel',
        label: 'Relative Motion',
        kind: 'concept',
        x: 70,
        y: 32,
        mastery: 'practicing',
        summary: 'All speed depends on what you compare it against.',
        linkedTo: ['pn-inertia'],
      },
      {
        id: 'pn-inertia',
        label: 'Inertia',
        kind: 'concept',
        x: 50,
        y: 72,
        mastery: 'up-next',
        summary: 'Objects keep their current motion unless an outside force acts.',
        linkedTo: [],
      },
    ],
    notes: [
      {
        id: 'pnote-1',
        title: 'Train & Airplane intuition',
        body: 'Constant smooth speed feels identical to standing still—you only feel changes in speed (acceleration).',
        source: 'Week 3 Notes · p. 3',
        savedAt: 'Monday',
      },
    ],
  },
];

export const INITIAL_TASKS: TodayTask[] = [
  {
    id: 't1',
    title: 'Review 5 Cell Biology flashcards',
    courseCode: 'BIO 101',
    minutes: 4,
    done: false,
    targetCourseId: 'bio-101',
    targetTab: 'cards',
  },
  {
    id: 't2',
    title: 'Check Osmosis passage on Page 4 before lab',
    courseCode: 'BIO 101',
    minutes: 6,
    done: false,
    targetCourseId: 'bio-101',
    targetTab: 'chat',
  },
  {
    id: 't3',
    title: 'Try the 3-question transport warm-up quiz',
    courseCode: 'BIO 101',
    minutes: 5,
    done: false,
    targetCourseId: 'bio-101',
    targetTab: 'quiz',
  },
  {
    id: 't4',
    title: 'Glance over Relative Motion notes',
    courseCode: 'PHYS 101',
    minutes: 3,
    done: true,
    targetCourseId: 'phys-101',
    targetTab: 'bookmarks',
  },
];

export const INITIAL_DEADLINES: DeadlineItem[] = [
  {
    id: 'd1',
    title: 'Cell Biology Lab Quiz',
    courseCode: 'BIO 101',
    dueLabel: 'Tomorrow · 2:00 PM',
    urgency: 'soon',
  },
  {
    id: 'd2',
    title: 'Physics Problem Set 3',
    courseCode: 'PHYS 101',
    dueLabel: 'Friday · 5:00 PM',
    urgency: 'upcoming',
  },
  {
    id: 'd3',
    title: 'Midterm Study Sheet',
    courseCode: 'BIO 101',
    dueLabel: 'Next Mon · 10:00 AM',
    urgency: 'later',
  },
];

export const INITIAL_PLAN_BLOCKS: PlanBlock[] = [
  {
    id: 'pb0',
    day: 'Tue',
    slot: 'evening',
    time24: '19:00',
    title: 'Cell Membrane Reading',
    courseCode: 'BIO 101',
    duration: '30 min',
    kind: 'confirmed',
    completed: true,
  },
  {
    id: 'pb1',
    day: 'Thu',
    slot: 'afternoon',
    time24: '14:00',
    title: 'Cell Biology Lab Quiz',
    courseCode: 'BIO 101',
    duration: '45 min',
    kind: 'confirmed',
  },
  {
    id: 'pb2',
    day: 'Fri',
    slot: 'afternoon',
    time24: '17:00',
    title: 'Physics Problem Set 3 Due',
    courseCode: 'PHYS 101',
    duration: '45 min',
    kind: 'confirmed',
  },
];

export const INITIAL_SHARED_NOTES: SharedNoteItem[] = [
  {
    id: 'sn1',
    author: 'Priya N.',
    avatarInitials: 'PN',
    courseCode: 'BIO 101',
    title: '1-Page Membrane Transport Cheat Sheet',
    preview: 'Side-by-side table of diffusion, osmosis, facilitated diffusion & active pumps with real examples.',
    likes: 18,
  },
  {
    id: 'sn2',
    author: 'Leo M.',
    avatarInitials: 'LM',
    courseCode: 'PHYS 101',
    title: 'Everyday Reference Frames Visuals',
    preview: 'Train, escalator, and airplane examples drawn in simple plain-English steps.',
    likes: 12,
  },
  {
    id: 'sn3',
    author: 'Sam K.',
    avatarInitials: 'SK',
    courseCode: 'BIO 101',
    title: 'Hypertonic vs. Hypotonic Memory Trick',
    preview: 'HypO = swells like a Hippo! Hyper = shrinks when water rushes out.',
    likes: 27,
  },
];

/** Course-aware notebook generator: tailored content for Biology, Physics, Psychology, AND any custom subject! */
export function buildCourseTemplate(name: string, goal = ''): CourseData {
  const cleanName = name.trim();
  const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const id = `nb-${uid}`;
  const code = deriveCourseCode(cleanName);
  const isBio = /bio|cell|osmosis/i.test(cleanName);
  const isPhys = /phys|motion|mech|force/i.test(cleanName);
  const isPsyc = /psych|memory|mind|brain/i.test(cleanName);

  if (isBio) {
    return {
      ...INITIAL_COURSES[0],
      id,
      code,
      title: cleanName,
      goal: goal.trim() || INITIAL_COURSES[0].goal,
      messages: [],
      notes: [],
      progress: 25,
    };
  }

  if (isPhys) {
    return {
      ...INITIAL_COURSES[1],
      id,
      code,
      title: cleanName,
      goal: goal.trim() || INITIAL_COURSES[1].goal,
      messages: [],
      notes: [],
      progress: 25,
    };
  }

  if (isPsyc) {
    return {
      id,
      code,
      title: cleanName,
      subtitle: goal.trim() || 'Memory, attention & how learning sticks',
      goal: goal.trim() || 'Understand memory & retrieval before next week’s quiz',
      instructions: 'Connect psychology terms to everyday college life examples.',
      memoryItems: [
        { id: `${id}-mem-1`, text: `Enjoys everyday memory stories for ${cleanName}` },
      ],
      roadmap: [
        {
          id: `${id}-rm-1`,
          week: 'Step 1',
          title: 'Working Memory vs. Long-Term Memory',
          summary: 'Why our mental scratchpad holds ~4 items at once',
          status: 'in-progress',
        },
        {
          id: `${id}-rm-2`,
          week: 'Step 2',
          title: 'Retrieval Cues & Encoding',
          summary: 'How context and examples unlock stored memories',
          status: 'up-next',
        },
        {
          id: `${id}-rm-3`,
          week: 'Step 3',
          title: 'Spaced Practice Quiz Prep',
          summary: 'Active recall strategies backed by cognitive science',
          status: 'up-next',
        },
      ],
      progress: 20,
      nextLesson: 'Working Memory vs. Long-Term Memory',
      accentHue: 'indigo',
      starterPrompts: [
        'Explain working memory with an everyday example',
        'How do retrieval cues help during exams?',
        'Build a 3-point study checklist for memory chapters',
      ],
      files: [
        {
          id: 'psyc-file-1',
          title: 'Chapter 5 — Memory & Retrieval.pdf',
          pages: 10,
          updated: 'Added just now',
          enabled: true,
          excerpts: [
            {
              page: 2,
              heading: '5.1 Working Memory Limits',
              paragraphs: [
                'Working memory acts like a tiny desktop scratchpad where your brain juggles information you are actively thinking about.',
                'Working memory holds roughly 4 chunks at a time; linking new ideas to familiar cues transfers them into durable long-term memory.',
              ],
              highlightQuote:
                'Working memory holds roughly 4 chunks at a time; linking new ideas to familiar cues transfers them into durable long-term memory.',
              citationId: 'psyc-p2',
            },
          ],
        },
      ],
      messages: [],
      flashcards: [
        {
          id: `${id}-fc1`,
          front: 'What is working memory in plain English?',
          hint: 'Think of a small mental scratchpad.',
          back: 'Your brain’s short-term active workspace that holds ~4 chunks of information for seconds while you process them.',
          sourceLabel: 'Chapter 5 · p. 2',
          status: 'new',
        },
        {
          id: `${id}-fc2`,
          front: 'How does a retrieval cue help you remember?',
          hint: 'Think about hearing the first notes of a familiar song.',
          back: 'It acts as a mental trigger that unlocks related memories from long-term storage.',
          sourceLabel: 'Chapter 5 · p. 4',
          status: 'new',
        },
        {
          id: `${id}-fc3`,
          front: 'Why does spaced repetition beat cramming?',
          hint: 'Think about rebuilding memory right before forgetting.',
          back: 'Reviewing across several days strengthens retrieval pathways far better than repeating everything in one sitting.',
          sourceLabel: 'Chapter 5 · p. 7',
          status: 'new',
        },
      ],
      quiz: [
        {
          id: `${id}-q1`,
          prompt: 'Roughly how many chunks of information can working memory actively hold at once?',
          options: ['About 4 chunks', 'About 40 chunks', 'Unlimited chunks'],
          correctIndex: 0,
          correctExplanation: 'Spot on! Working memory is small—roughly 4 chunks—which is why grouping ideas helps.',
          incorrectExplanation: 'Not quite—working memory only holds roughly 4 chunks at a time, which is why chunking helps so much.',
        },
        {
          id: `${id}-q2`,
          prompt: 'Smelling fresh coffee reminds you of studying for your midterm. That smell acts as a:',
          options: ['Sensory overload', 'Retrieval cue', 'Short-term block'],
          correctIndex: 1,
          correctExplanation: 'Exactly right! A retrieval cue triggers stored memories linked to that context.',
          incorrectExplanation: 'Close—the right term is a Retrieval cue, which unlocks a linked memory from long-term storage.',
        },
        {
          id: `${id}-q3`,
          prompt: 'Which study habit moves facts into long-term memory most reliably?',
          options: ['Re-reading highlighted sentences silently', 'Active recall spaced across multiple days', 'Studying once right before midnight'],
          correctIndex: 1,
          correctExplanation: 'Yes! Testing yourself with active recall over spaced days builds strong memory.',
          incorrectExplanation: 'Active recall spaced across multiple days is much stronger than passive re-reading or cramming.',
        },
      ],
      conceptNodes: [
        {
          id: `${id}-n1`,
          label: 'Working Memory',
          kind: 'concept',
          x: 50,
          y: 20,
          mastery: 'practicing',
          summary: 'Small active mental scratchpad holding ~4 chunks at a time.',
          linkedTo: [`${id}-n2`, `${id}-n3`],
        },
        {
          id: `${id}-n2`,
          label: 'Retrieval Cue',
          kind: 'concept',
          x: 26,
          y: 58,
          mastery: 'solid',
          summary: 'A prompt, word, or context that unlocks stored long-term memory.',
          linkedTo: [],
        },
        {
          id: `${id}-n3`,
          label: 'Spaced Repetition',
          kind: 'concept',
          x: 74,
          y: 58,
          mastery: 'up-next',
          summary: 'Reviewing ideas across spaced intervals so they stick effortlessly.',
          linkedTo: [],
        },
      ],
      notes: [],
    };
  }

  // Neutral, genuinely course-named template for ANY custom subject!
  return {
    id,
    code,
    title: cleanName,
    subtitle: goal.trim() || `Your guided notebook for ${cleanName}`,
    goal: goal.trim(),
    instructions: `Explain ${cleanName} clearly in plain English with short everyday examples.`,
    memoryItems: [
      { id: `${id}-mem-1`, text: `Building foundations in ${cleanName} step by step` },
    ],
    roadmap: [
      {
        id: `${id}-rm-1`,
        week: 'Step 1',
        title: `${cleanName} Core Ideas`,
        summary: 'Key terms and big-picture overview',
        status: 'in-progress',
      },
      {
        id: `${id}-rm-2`,
        week: 'Step 2',
        title: 'Active Recall & Practice',
        summary: 'Short flashcards and self-check questions',
        status: 'up-next',
      },
      {
        id: `${id}-rm-3`,
        week: 'Step 3',
        title: 'Review & Knowledge Connections',
        summary: 'Link saved notes inside your Knowledge Graph',
        status: 'up-next',
      },
    ],
    progress: 15,
    nextLesson: `${cleanName} Core Ideas`,
    accentHue: 'teal',
    starterPrompts: [
      `Give me a friendly beginner overview of ${cleanName}`,
      `How can I use active recall to remember ${cleanName}?`,
      `Build a 3-point study checklist for ${cleanName}`,
    ],
    files: [
      {
        id: `${id}-file-1`,
        title: `${cleanName} — Starter Study Guide.pdf`,
        pages: 6,
        updated: 'Added just now',
        enabled: true,
        excerpts: [
          {
            page: 1,
            heading: `1.1 Getting Started with ${cleanName}`,
            paragraphs: [
              `Begin ${cleanName} by organizing the biggest ideas first and connecting new vocabulary to examples you already know.`,
              'Pairing active recall with spaced repetition helps you remember concepts with far less total study time.',
            ],
            highlightQuote:
              'Pairing active recall with spaced repetition helps you remember concepts with far less total study time.',
          },
        ],
      },
    ],
    messages: [],
    flashcards: [
      {
        id: `${id}-fc1`,
        front: `What is the fastest way to make ${cleanName} concepts stick?`,
        hint: 'Think active self-testing vs. passive re-reading.',
        back: 'Active recall—explaining ideas from memory in your own words—paired with short spaced reviews.',
        sourceLabel: 'Starter Guide · p. 1',
        status: 'new',
      },
      {
        id: `${id}-fc2`,
        front: 'When should you review a new topic for spaced repetition?',
        hint: 'Right before you forget it.',
        back: 'Roughly 1 day, 3 days, and 7 days after first learning it.',
        sourceLabel: 'Starter Guide · p. 2',
        status: 'new',
      },
      {
        id: `${id}-fc3`,
        front: `How does your ${cleanName} Knowledge Graph help before an exam?`,
        hint: 'Look at circle colors and linked notes.',
        back: 'It shows which ideas already feel solid, which need practice, and how your saved notes connect to them.',
        sourceLabel: 'Starter Guide · p. 3',
        status: 'new',
      },
    ],
    quiz: [
      {
        id: `${id}-q1`,
        prompt: `Which habit helps you retain ${cleanName} material longest?`,
        options: [
          'Re-reading notes 5 times in one night',
          'Short active recall checks spaced across the week',
          'Highlighting every sentence in yellow',
        ],
        correctIndex: 1,
        correctExplanation: 'Spot on! Active recall spaced over several days builds durable long-term memory.',
        incorrectExplanation: 'Not quite—short active recall checks spaced across the week beat passive re-reading or cramming.',
      },
      {
        id: `${id}-q2`,
        prompt: 'What do pinned note cards represent in your Knowledge Graph?',
        options: [
          'Notes you chose to save from chats or wrote yourself',
          'Chapters you have deleted',
          'Random web links',
        ],
        correctIndex: 0,
        correctExplanation: 'Exactly right! Saved notes join your graph and link straight to matching course concepts.',
        incorrectExplanation: 'Pinned cards represent notes you personally saved—automatically linked to related concepts.',
      },
      {
        id: `${id}-q3`,
        prompt: 'Why is rating a course 1 or 2 in Confidence Settings helpful?',
        options: [
          'It hides the course from your calendar',
          'It tells Weekly Plan to schedule earlier, gentler review blocks for it',
          'It deletes your flashcards',
        ],
        correctIndex: 1,
        correctExplanation: 'Yes! Lower confidence ratings tell your Weekly Plan to prioritize that course earlier.',
        incorrectExplanation: 'Rating a course lower (1–2) tells your Weekly Plan to give it earlier, gentler practice sessions.',
      },
    ],
    conceptNodes: [
      {
        id: `${id}-n1`,
        label: `${cleanName} Basics`,
        kind: 'concept',
        x: 50,
        y: 20,
        mastery: 'practicing',
        summary: `Core foundation concepts for ${cleanName}.`,
        linkedTo: [`${id}-n2`, `${id}-n3`],
      },
      {
        id: `${id}-n2`,
        label: 'Active Recall',
        kind: 'concept',
        x: 26,
        y: 58,
        mastery: 'solid',
        summary: 'Self-testing from memory to build durable understanding.',
        linkedTo: [],
      },
      {
        id: `${id}-n3`,
        label: 'Spaced Repetition',
        kind: 'concept',
        x: 74,
        y: 58,
        mastery: 'up-next',
        summary: 'Reviewing ideas across spaced intervals so you remember effortlessly.',
        linkedTo: [],
      },
    ],
    notes: [],
  };
}

