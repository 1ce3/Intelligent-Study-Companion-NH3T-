import type { NavDestination, CourseTab } from '../context/StudyContext';

export type GuideVariant = 'quick' | 'detailed';

export type TutorialStepId =
  | 'add-notebook-open'
  | 'add-notebook-submit'
  | 'notebook-board'
  | 'ask-suggested-prompt'
  | 'inspect-concept'
  | 'save-note'
  | 'try-quiz-flashcards'
  | 'explore-graph'
  | 'personalize-settings'
  | 'settings-confidence'
  // A1 Detailed-guide steps
  | 'sources-upload'
  | 'build-roadmap'
  | 'review-recall'
  | 'flashcards-sm2'
  | 'streaks-reminders'
  | 'bookmarks-save'
  // Existing detailed steps
  | 'calendar-modular'
  | 'dashboard-customizer'
  | 'community-group'
  // A2 Help-topic-only spotlight IDs
  | 'help-avatar'
  | 'help-export'
  | 'help-feedback'
  | 'help-gcal'
  | 'help-recommendations';

export type MascotMood = 'idle' | 'talking' | 'pointing' | 'reminding' | 'celebrating';

export interface TutorialStep {
  id: TutorialStepId;
  target: string;
  /** Optional simultaneous multi-target spotlight cutouts (WP1.10) */
  targets?: string[];
  fallbackTarget?: string;
  title: string;
  body: string;
  hint: string;
  kind: 'action' | 'info';
  mood: MascotMood;
  requiredNav?: NavDestination;
  requiredTab?: CourseTab;
  needsNotebook?: boolean;
  needsChatReply?: boolean;
  nextLabel?: string;
}

export const QUICK_GUIDE_STEPS: TutorialStep[] = [
  {
    id: 'add-notebook-open',
    target: 'new-notebook-btn',
    fallbackTarget: 'sidebar-new-notebook-btn',
    title: 'Create your first notebook',
    body: 'Welcome! Everything starts with a course notebook. Click the highlighted “New notebook” button to set up your first class.',
    hint: 'Do the highlighted action',
    kind: 'action',
    mood: 'pointing',
    requiredNav: 'today',
  },
  {
    id: 'add-notebook-submit',
    target: 'new-notebook-form',
    title: 'Name your course',
    body: 'Pick one of the sample courses or type your own class name, then click “Create notebook”.',
    hint: 'Do the highlighted action',
    kind: 'action',
    mood: 'talking',
  },
  {
    id: 'notebook-board',
    target: 'notebook-board-modules',
    fallbackTarget: 'notebook-board-hub',
    title: 'Your Notebook Board (Home base)',
    body: 'Every notebook opens on its Board! Pick any study tool here—or scroll down for your Course Roadmap and per-class instructions. Click “Study Chat” or press Next.',
    hint: 'Press Next (or click Study Chat)',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'course',
    requiredTab: 'board',
    needsNotebook: true,
    nextLabel: 'Next: Study Chat',
  },
  {
    id: 'ask-suggested-prompt',
    target: 'chat-ask-area',
    title: 'Ask a question effortlessly',
    body: 'Click one of the suggested starter questions—or type your own question in plain English—to get a clear answer grounded in your class notes.',
    hint: 'Do the highlighted action',
    kind: 'action',
    mood: 'pointing',
    requiredNav: 'course',
    requiredTab: 'chat',
    needsNotebook: true,
  },
  {
    id: 'inspect-concept',
    target: 'first-concept-chip',
    fallbackTarget: 'chat-ask-area',
    title: 'Tap a highlighted key idea',
    body: 'See the highlighted terms inside the answer? Click one for a bite-sized definition and an everyday example.',
    hint: 'Do the highlighted action',
    kind: 'action',
    mood: 'pointing',
    requiredNav: 'course',
    requiredTab: 'chat',
    needsNotebook: true,
    needsChatReply: true,
  },
  {
    id: 'save-note',
    target: 'save-note-btn',
    fallbackTarget: 'message-save-note-btn',
    title: 'Save your first bookmark note',
    body: 'Click “Save to Bookmarks” (or “Save note”). Saved notes appear in your Bookmarks and connect automatically inside your Knowledge Graph.',
    hint: 'Do the highlighted action',
    kind: 'action',
    mood: 'pointing',
    requiredNav: 'course',
    requiredTab: 'chat',
    needsNotebook: true,
    needsChatReply: true,
  },
  {
    id: 'try-quiz-flashcards',
    target: 'course-module-tabs',
    targets: ['course-module-tabs', 'flashcards-workspace'],
    title: 'Practice with Flashcards & Quizzes',
    body: 'Test yourself anytime! Flip SM-2 flashcards right here, or switch to Quiz for MCQ, True/False, Short Answer, and Match Sets.',
    hint: 'Press Next to see your Knowledge Graph',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'course',
    requiredTab: 'cards',
    needsNotebook: true,
    nextLabel: 'Next: Knowledge Graph',
  },
  {
    id: 'explore-graph',
    target: 'graph-workspace',
    title: 'How the Knowledge Graph works',
    body: 'Circles are course ideas colored by mastery. Pinned yellow cards are your saved notes—linked straight to matching circles! Click any item to inspect it.',
    hint: 'Press Next when ready',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'course',
    requiredTab: 'map',
    needsNotebook: true,
    nextLabel: 'Next: Settings',
  },
  {
    id: 'personalize-settings',
    target: 'settings-personalize',
    title: 'Personalize how you learn',
    body: 'Choose “Explain simply (Direct)” or “Coach step-by-step”, pick analogies or short bullets, and add personal study tips. Everything auto-saves.',
    hint: 'Press Next for Course Confidence',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'settings',
    nextLabel: 'Next: Course confidence',
  },
  {
    id: 'settings-confidence',
    target: 'settings-confidence-card',
    title: 'Rate your confidence per course (1–5)',
    body: 'Rate each class from 1 (Lost) to 5 (Confident). Lower ratings tell your Weekly Plan to schedule earlier, gentler review sessions for that class.',
    hint: 'Press Finish when ready',
    kind: 'info',
    mood: 'celebrating',
    requiredNav: 'settings',
    nextLabel: 'Finish Quick Guide ✓',
  },
];

// A1 (6 features) + Existing Detailed steps
export const DETAILED_EXTRA_STEPS: TutorialStep[] = [
  {
    id: 'sources-upload',
    target: 'board-sources-upload',
    title: 'Upload & manage class sources',
    body: 'Upload your syllabus, lecture PDFs, DOCX, or TXT notes right here or inside Class Readings. Move files between notebooks, open the original file, or delete anytime.',
    hint: 'Upload a file or press Next',
    kind: 'info',
    mood: 'pointing',
    requiredNav: 'course',
    requiredTab: 'board',
    needsNotebook: true,
    nextLabel: 'Next: Build roadmap',
  },
  {
    id: 'build-roadmap',
    target: 'build-roadmap-btn',
    targets: ['build-roadmap-btn', 'notebook-roadmap'],
    title: 'Build a roadmap from your files',
    body: 'Click “Build roadmap” to extract a week-by-week lesson plan from your uploaded syllabus, edit lessons in preview, and track whether you are ahead or behind schedule.',
    hint: 'Press Next for Review & Recall',
    kind: 'info',
    mood: 'pointing',
    requiredNav: 'course',
    requiredTab: 'board',
    needsNotebook: true,
    nextLabel: 'Next: Review & Recall',
  },
  {
    id: 'review-recall',
    target: 'review-workspace',
    title: 'Review formats, pre-lesson check-in & history',
    body: 'Switch between Multiple Choice, True/False, Short Answer, Match Terms, or Mixed Sets—run a quick pre-lesson check-in, and view your past recall history.',
    hint: 'Press Next for SM-2 Flashcards',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'course',
    requiredTab: 'quiz',
    needsNotebook: true,
    nextLabel: 'Next: SM-2 Flashcards',
  },
  {
    id: 'flashcards-sm2',
    target: 'flashcards-workspace',
    title: 'Spaced-repetition flashcards (SM-2)',
    body: 'Switch between “Due today” and “All cards”. Flip a card, then rate Again, Hard, Good, or Easy—SM-2 schedules your exact next review date automatically.',
    hint: 'Press Next for Bookmarks',
    kind: 'info',
    mood: 'pointing',
    requiredNav: 'course',
    requiredTab: 'cards',
    needsNotebook: true,
    nextLabel: 'Next: Bookmarks',
  },
  {
    id: 'bookmarks-save',
    target: 'bookmarks-workspace',
    title: 'Unified Bookmarks',
    body: 'Everything you keep—saved notes, bookmarked chat answers, quiz questions, flashcards, sources, and readings—lives in one filterable Bookmarks hub.',
    hint: 'Press Next for Weekly Plan',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'course',
    requiredTab: 'bookmarks',
    needsNotebook: true,
    nextLabel: 'Next: Weekly Plan',
  },
  {
    id: 'calendar-modular',
    target: 'calendar-controls',
    title: 'Weekly Plan (Drag, edit & Google sync)',
    body: 'Add deadlines or tests, pick which notebooks to plan, draft sessions, reschedule missed blocks, drag cards between slots, or sync with Google Calendar.',
    hint: 'Press Next for Streaks & Reminders',
    kind: 'info',
    mood: 'pointing',
    requiredNav: 'plan',
    nextLabel: 'Next: Streaks & Reminders',
  },
  {
    id: 'streaks-reminders',
    target: 'streaks-heatmap-card',
    targets: ['streaks-heatmap-card', 'today-reminders-card'],
    fallbackTarget: 'dashboard-customize-area',
    title: 'Streaks, 28-day heatmap & reminders',
    body: 'Track your daily streak, 28-day course activity heatmap, key study stats, and upcoming reminders right on Today.',
    hint: 'Press Next for Customize Today',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'today',
    nextLabel: 'Next: Customize Today',
  },
  {
    id: 'dashboard-customizer',
    target: 'dashboard-customize-area',
    title: 'Customize your Today dashboard',
    body: 'Click “Customize” to turn widgets on or off, then use the Up / Down arrows on each card to arrange Today just the way you like.',
    hint: 'Press Next for Community',
    kind: 'info',
    mood: 'pointing',
    requiredNav: 'today',
    nextLabel: 'Next: Community',
  },
  {
    id: 'community-group',
    target: 'community-workspace',
    title: 'Community note sharing',
    body: 'Browse classmates’ study sheets, share your own concise notes, and save any shared note straight into your Bookmarks in one click.',
    hint: 'Press Finish to wrap up',
    kind: 'info',
    mood: 'celebrating',
    requiredNav: 'group',
    nextLabel: 'Finish Detailed Guide ✓',
  },
];

export const DETAILED_GUIDE_STEPS: TutorialStep[] = [
  ...QUICK_GUIDE_STEPS.slice(0, -1),
  {
    ...QUICK_GUIDE_STEPS[QUICK_GUIDE_STEPS.length - 1],
    mood: 'talking',
    hint: 'Press Next for Sources & Uploads',
    nextLabel: 'Next: Class Sources',
  },
  ...DETAILED_EXTRA_STEPS,
];

// A2 Help-Topic-Only Spotlight Steps (NO Detailed Guide step!)
const HELP_ONLY_STEPS: Record<
  'avatar' | 'data-export' | 'feedback' | 'google-calendar' | 'recommendations',
  TutorialStep
> = {
  avatar: {
    id: 'help-avatar',
    target: 'settings-avatar-card',
    title: 'Customize your Study Avatar',
    body: 'Pick your face, headwear, top, and badge color here in Settings. Your avatar saves automatically to your account.',
    hint: 'Press Done when ready',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'settings',
    nextLabel: 'Got it ✓',
  },
  'data-export': {
    id: 'help-export',
    target: 'settings-export-card',
    title: 'Download all your study data',
    body: 'Click “Download my data (JSON)” anytime to export a portable backup of your notebooks, notes, events, chats, and preferences.',
    hint: 'Press Done when ready',
    kind: 'info',
    mood: 'pointing',
    requiredNav: 'settings',
    nextLabel: 'Got it ✓',
  },
  feedback: {
    id: 'help-feedback',
    target: 'chat-feedback-actions',
    fallbackTarget: 'chat-ask-area',
    title: 'Rate answers to improve explanations',
    body: 'Use “Helpful” or “Make simpler” beneath any companion reply so your study companion learns which explanations work best for you.',
    hint: 'Press Done when ready',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'course',
    requiredTab: 'chat',
    needsNotebook: true,
    needsChatReply: true,
    nextLabel: 'Got it ✓',
  },
  'google-calendar': {
    id: 'help-gcal',
    target: 'google-calendar-controls',
    title: 'Connect & sync Google Calendar',
    body: 'Connect your Google Calendar and hit Sync to push your approved study sessions and deadlines straight to your calendar.',
    hint: 'Press Done when ready',
    kind: 'info',
    mood: 'pointing',
    requiredNav: 'plan',
    nextLabel: 'Got it ✓',
  },
  recommendations: {
    id: 'help-recommendations',
    target: 'board-recommendations',
    title: 'Recommended reading & videos',
    body: 'Find verified external articles and videos for this course, bookmark favorites, refresh links, and give thumbs up/down feedback.',
    hint: 'Press Done when ready',
    kind: 'info',
    mood: 'talking',
    requiredNav: 'course',
    requiredTab: 'board',
    needsNotebook: true,
    nextLabel: 'Got it ✓',
  },
};

export type HelpTopicId =
  | 'notebook'
  | 'board'
  | 'sources'
  | 'roadmap-builder'
  | 'chat-notes'
  | 'review-recall'
  | 'flashcards-sm2'
  | 'bookmarks'
  | 'graph'
  | 'streaks-reminders'
  | 'settings'
  | 'calendar'
  | 'dashboard'
  | 'community'
  // A2 help-only topics
  | 'avatar'
  | 'data-export'
  | 'feedback'
  | 'google-calendar'
  | 'recommendations';

export const HELP_SPOTLIGHT_TOPICS: Record<HelpTopicId, TutorialStep[]> = {
  notebook: [QUICK_GUIDE_STEPS[0], QUICK_GUIDE_STEPS[1]],
  board: [QUICK_GUIDE_STEPS[2]],
  sources: [DETAILED_EXTRA_STEPS[0]],
  'roadmap-builder': [DETAILED_EXTRA_STEPS[1]],
  'chat-notes': [QUICK_GUIDE_STEPS[3], QUICK_GUIDE_STEPS[4], QUICK_GUIDE_STEPS[5]],
  'review-recall': [DETAILED_EXTRA_STEPS[2]],
  'flashcards-sm2': [DETAILED_EXTRA_STEPS[3]],
  bookmarks: [DETAILED_EXTRA_STEPS[4]],
  graph: [QUICK_GUIDE_STEPS[7]],
  calendar: [DETAILED_EXTRA_STEPS[5]],
  'streaks-reminders': [DETAILED_EXTRA_STEPS[6]],
  dashboard: [DETAILED_EXTRA_STEPS[7]],
  community: [DETAILED_EXTRA_STEPS[8]],
  settings: [QUICK_GUIDE_STEPS[8], QUICK_GUIDE_STEPS[9]],
  // A2 help-only topics
  avatar: [HELP_ONLY_STEPS.avatar],
  'data-export': [HELP_ONLY_STEPS['data-export']],
  feedback: [HELP_ONLY_STEPS.feedback],
  'google-calendar': [HELP_ONLY_STEPS['google-calendar']],
  recommendations: [HELP_ONLY_STEPS.recommendations],
};
