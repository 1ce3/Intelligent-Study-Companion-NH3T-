import React, { useState, useEffect, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  Send,
  Trash2,
  Sparkles,
  Check,
  BookOpen,
  Upload,
  Wand2,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  ExternalLink,
  Bookmark,
  AlertTriangle,
  X,
  TrendingUp,
  FileText,
  Compass,
  Award,
  GripVertical,
} from 'lucide-react';
import { useStudy, type CourseTab } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { ThemeIcon, type IconName } from '../icons/ThemeIcons';
import {
  Api,
  type BeRoadmap,
  type BeDiagnosticStartRes,
  type BeDiagnosticAnswerRes,
  type BeDiagnosticRecs,
  type BeRepaceRes,
} from '../../api/client';

const CONFIDENCE_LABELS = ['', 'Lost', 'Shaky', 'Okay', 'Good', 'Confident'] as const;

export const NotebookBoardPanel: React.FC = () => {
  const {
    activeTheme,
    activeCourse,
    bookmarks,
    preferences,
    updatePreferences,
    setCourseTab,
    setReadingDrawerOpen,
    sendMessage,
    updateCourseInstructions,
    toggleMemoryEnabled,
    cycleRoadmapStep,
    forgetMemoryItem,
    uploadSource,
    previewRoadmap,
    commitRoadmap,
    refreshRecommendations,
    rateRecommendation,
    toggleBookmark,
    isBookmarked,
    reducedMotion,
    playClick,
  } = useStudy();

  const confidenceBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [quickAsk, setQuickAsk] = useState('');
  const [instructionsDraft, setInstructionsDraft] = useState(activeCourse?.instructions ?? '');
  const [savedStamp, setSavedStamp] = useState(false);

  // A1 #1 Board direct file upload
  const boardUploadRef = useRef<HTMLInputElement | null>(null);
  const [boardUploading, setBoardUploading] = useState(false);
  const [boardUploadErr, setBoardUploadErr] = useState<string | null>(null);

  // A1 #2 Build Roadmap modal state (Dual-mode: Document-Grounded + Self-Study Goal Plan)
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderMode, setBuilderMode] = useState<'grounded' | 'self_study'>('grounded');
  const [builderTopic, setBuilderTopic] = useState('');
  const [builderLevel, setBuilderLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [builderGoal, setBuilderGoal] = useState('');
  const [builderTopics, setBuilderTopics] = useState('');
  const [builderWeeks, setBuilderWeeks] = useState(4);
  const [builderDaysPerWeek, setBuilderDaysPerWeek] = useState(3);
  const [builderBusy, setBuilderBusy] = useState(false);
  const [builderError, setBuilderError] = useState<{ message: string; is422?: boolean } | null>(null);
  const [draftRoadmap, setDraftRoadmap] = useState<BeRoadmap | null>(null);
  const [draftLessons, setDraftLessons] = useState<
    { id: string; title: string; description: string; week_number: number }[]
  >([]);
  const [dragLessonIdx, setDragLessonIdx] = useState<number | null>(null);

  // Adaptive DAG Diagnostic Placement & Algorithmic Catch-Up Re-Pacer state
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagId, setDiagId] = useState<string | null>(null);
  const [diagLesson, setDiagLesson] = useState<{ lesson_id: string; title: string } | null>(null);
  const [diagQuestion, setDiagQuestion] = useState<BeDiagnosticStartRes['current_question']>(null);
  const [diagProgress, setDiagProgress] = useState({ answered: 0, max_questions: 8, total_lessons: 0, classified_lessons: 0 });
  const [diagAnswer, setDiagAnswer] = useState<number | boolean | string | null>(null);
  const [diagLastNote, setDiagLastNote] = useState<string | null>(null);
  const [diagRecs, setDiagRecs] = useState<BeDiagnosticRecs | null>(null);
  const [diagCheckedIds, setDiagCheckedIds] = useState<string[]>([]);
  const [repacePreview, setRepacePreview] = useState<BeRepaceRes | null>(null);
  const [repaceBusy, setRepaceBusy] = useState(false);

  const handleStartDiagnostic = async () => {
    if (!activeCourse) return;
    setDiagOpen(true);
    setDiagBusy(true);
    setDiagRecs(null);
    setDiagLastNote(null);
    setDiagAnswer(null);
    try {
      const res = await Api.startDiagnostic(activeCourse.id, 8);
      setDiagId(res.diagnostic_id);
      setDiagLesson(res.current_lesson);
      setDiagQuestion(res.current_question);
      setDiagProgress(res.progress);
      if (res.recommendations) {
        setDiagRecs(res.recommendations);
        setDiagCheckedIds(res.recommendations.tested_out_candidates.map((c) => c.lesson_id));
      }
    } catch (err) {
      setDiagLastNote(err instanceof Error ? err.message : 'Could not start diagnostic');
    } finally {
      setDiagBusy(false);
    }
  };

  const handleSubmitDiagnostic = async () => {
    if (!activeCourse || !diagId || diagAnswer === null || diagBusy) return;
    setDiagBusy(true);
    try {
      const res: BeDiagnosticAnswerRes = await Api.answerDiagnostic(activeCourse.id, diagId, diagAnswer);
      setDiagProgress(res.progress);
      setDiagAnswer(null);
      const inferredMsg = res.dag_inference.length
        ? ` · Inferred ${res.dag_inference.length} related lesson(s) via prerequisite graph`
        : '';
      setDiagLastNote(`${res.graded.correct ? '✓ Passed' : '✕ Needs review'}${inferredMsg}`);
      if (res.status === 'completed') {
        setDiagQuestion(null);
        setDiagLesson(null);
        setDiagRecs(res.recommendations);
        setDiagCheckedIds((res.recommendations?.tested_out_candidates || []).map((c) => c.lesson_id));
      } else {
        setDiagLesson(res.next_lesson);
        setDiagQuestion(res.next_question);
      }
    } catch (err) {
      setDiagLastNote(err instanceof Error ? err.message : 'Could not grade diagnostic answer');
    } finally {
      setDiagBusy(false);
    }
  };

  const handleApplyDiagnostic = async () => {
    if (!activeCourse || !diagId || diagBusy) return;
    setDiagBusy(true);
    try {
      await Api.applyDiagnostic(activeCourse.id, diagId, diagCheckedIds);
      setDiagOpen(false);
      window.location.reload();
    } catch (err) {
      setDiagLastNote(err instanceof Error ? err.message : 'Could not apply diagnostic');
    } finally {
      setDiagBusy(false);
    }
  };

  const handlePreviewRepace = async () => {
    if (!activeCourse || repaceBusy) return;
    setRepaceBusy(true);
    try {
      const res = await Api.repaceRoadmap(activeCourse.id, { apply: false });
      setRepacePreview(res);
    } catch {
      // ignore
    } finally {
      setRepaceBusy(false);
    }
  };

  const handleApplyRepace = async () => {
    if (!activeCourse || repaceBusy) return;
    setRepaceBusy(true);
    try {
      await Api.repaceRoadmap(activeCourse.id, { apply: true });
      setRepacePreview(null);
      window.location.reload();
    } finally {
      setRepaceBusy(false);
    }
  };

  useEffect(() => {
    setInstructionsDraft(activeCourse?.instructions ?? '');
  }, [activeCourse?.id, activeCourse?.instructions]);

  if (!activeCourse) return null;
  const tc = getThemeClasses(activeTheme);

  const courseBookmarkCount =
    activeCourse.notes.length +
    bookmarks.filter((b) => !b.course || b.course.toLowerCase() === activeCourse.title.toLowerCase()).length;

  const studioTools: {
    id: string;
    title: string;
    desc: string;
    badge: string;
    icon: IconName;
    action: () => void;
  }[] = [
    {
      id: 'chat',
      title: 'Study Chat',
      desc: 'Ask questions grounded in your class readings',
      badge: `${activeCourse.messages.length} msgs`,
      icon: 'chat',
      action: () => setCourseTab('chat'),
    },
    {
      id: 'cards',
      title: 'Flashcards',
      desc: 'Spaced review & due deck',
      badge: `${activeCourse.flashcards.length} cards`,
      icon: 'cards',
      action: () => setCourseTab('cards'),
    },
    {
      id: 'quiz',
      title: 'Practice Quiz',
      desc: 'MCQ, T/F, short answer & pre-lesson check-in',
      badge: `${Math.max(activeCourse.quiz.length, activeCourse.questionsCount ?? 0)} Qs`,
      icon: 'quiz',
      action: () => setCourseTab('quiz'),
    },
    {
      id: 'map',
      title: 'Knowledge Graph',
      desc: 'See how topics & your saved notes connect',
      badge: `${(activeCourse.graphNodes ?? activeCourse.conceptNodes).length} topics`,
      icon: 'map',
      action: () => setCourseTab('map'),
    },
    {
      id: 'bookmarks',
      title: 'Bookmarks',
      desc: 'Notes, saved chat answers, cards & sources',
      badge: `${courseBookmarkCount} saved`,
      icon: 'notes',
      action: () => setCourseTab('bookmarks'),
    },
    {
      id: 'readings',
      title: 'Class Readings',
      desc: 'Upload PDFs/notes, move files & inspect quotes',
      badge: `${activeCourse.files.length} ${activeCourse.files.length === 1 ? 'file' : 'files'}`,
      icon: 'reading',
      action: () => {
        playClick('click');
        setReadingDrawerOpen(true);
      },
    },
  ];

  const handleQuickAsk = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAsk.trim()) return;
    const q = quickAsk.trim();
    setQuickAsk('');
    setCourseTab('chat');
    sendMessage(q);
  };

  const handleSaveInstructions = async () => {
    await updateCourseInstructions(instructionsDraft);
    setSavedStamp(true);
    window.setTimeout(() => setSavedStamp(false), 1800);
  };

  const handleBoardUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBoardUploadErr(null);
    setBoardUploading(true);
    const err = await uploadSource(file, activeCourse.title);
    setBoardUploading(false);
    if (err) setBoardUploadErr(err);
    if (boardUploadRef.current) boardUploadRef.current.value = '';
  };

  const openRoadmapBuilder = () => {
    playClick('pop');
    setBuilderMode(activeCourse.files.length > 0 ? 'grounded' : 'self_study');
    setBuilderTopic(activeCourse.title);
    setBuilderLevel('beginner');
    setBuilderGoal(activeCourse.goal || `Master ${activeCourse.title}`);
    setBuilderTopics('');
    setBuilderWeeks(4);
    setBuilderDaysPerWeek(3);
    setBuilderError(null);
    setDraftRoadmap(null);
    setDraftLessons([]);
    setBuilderOpen(true);
  };

  const handleGeneratePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setBuilderBusy(true);
    setBuilderError(null);
    const res = await previewRoadmap(activeCourse.id, {
      mode: builderMode,
      topic: builderMode === 'self_study' ? builderTopic.trim() || activeCourse.title : undefined,
      level: builderMode === 'self_study' ? builderLevel : undefined,
      goal: builderGoal.trim(),
      lesson_list: builderMode === 'grounded' ? builderTopics.trim() || undefined : undefined,
      duration_weeks: builderWeeks,
      days_per_week: builderDaysPerWeek,
    });
    setBuilderBusy(false);
    if (res.error) {
      setBuilderError({ message: res.error, is422: res.status === 422 });
      return;
    }
    if (res.roadmap) {
      setDraftRoadmap(res.roadmap);
      setDraftLessons(
        (res.roadmap.lessons || []).map((l, idx) => ({
          id: l.lesson_id || l.id || `draft-${idx + 1}`,
          title: l.title,
          description: l.description || '',
          week_number: l.week_number || 1,
        }))
      );
    }
  };

  const handleCommitRoadmap = async () => {
    if (!draftRoadmap || draftLessons.length === 0) return;
    setBuilderBusy(true);
    const ok = await commitRoadmap(activeCourse.id, {
      roadmap_id: draftRoadmap.roadmap_id,
      title: draftRoadmap.title,
      goal: builderGoal.trim() || draftRoadmap.goal,
      pace_unit: draftRoadmap.pace_unit,
      total_weeks: draftRoadmap.total_weeks,
      grounded: draftRoadmap.grounded,
      origin: draftRoadmap.origin,
      lessons: draftLessons.map((l) => ({
        lesson_id: l.id,
        title: l.title,
        description: l.description,
        week_number: l.week_number,
        status: 'todo',
      })),
    });
    setBuilderBusy(false);
    if (ok) {
      if (draftRoadmap.origin === 'self_study_ai' || draftRoadmap.origin === 'self_study_template') {
        refreshRecommendations(activeCourse.id).catch(() => undefined);
      }
      setBuilderOpen(false);
    }
  };

  const roadmap = activeCourse.roadmap ?? [];
  const memory = activeCourse.memoryItems ?? [];
  const memoryEnabled = activeCourse.memoryEnabled ?? true;
  const adaptive = activeCourse.adaptiveProfile;
  const recs = activeCourse.recommendations ?? [];
  const sched = activeCourse.scheduleStatus;

  const quickAskSection = (
    <form onSubmit={handleQuickAsk} className={`${tc.card} p-5 space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={`${tc.heading} text-xl flex items-center gap-2`}>
          <Sparkles size={19} aria-hidden="true" />
          What do you want to work on in {activeCourse.title}?
        </h2>
        {activeCourse.goal && (
          <span className={`${tc.badgeSuccess} px-3 py-1 text-xs`}>Goal: {activeCourse.goal}</span>
        )}
      </div>
      <div className="flex flex-col sm:flex-row gap-2.5">
        <label htmlFor="board-quick-ask" className="sr-only">
          Ask a question or pick a topic to study
        </label>
        <input
          id="board-quick-ask"
          type="text"
          value={quickAsk}
          onChange={(e) => setQuickAsk(e.target.value)}
          placeholder={`Ask a question or say what you want to learn in ${activeCourse.title}…`}
          className={`${tc.input} flex-1 px-4 py-3 text-base`}
        />
        <button
          type="submit"
          className={`${tc.btnPrimary} hit-target px-5 py-3 inline-flex items-center justify-center gap-2 text-sm sm:text-base cursor-pointer shrink-0`}
        >
          <span>Start learning</span>
          <Send size={16} aria-hidden="true" />
        </button>
      </div>
    </form>
  );

  // A1 #1 Quick Sources Upload Strip on Board
  const sourcesBarSection = (
    <div data-tour="board-sources-upload" className={`${tc.cardSoft} px-4 py-3 space-y-2`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <BookOpen size={15} aria-hidden="true" />
          <span>
            Class Readings: {activeCourse.files.length}{' '}
            {activeCourse.files.length === 1 ? 'file' : 'files'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={boardUploadRef}
            type="file"
            accept=".pdf,.docx,.txt,.md"
            onChange={handleBoardUpload}
            className="sr-only"
          />
          <button
            type="button"
            disabled={boardUploading}
            onClick={() => boardUploadRef.current?.click()}
            className={`${tc.btnPrimary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50`}
          >
            <Upload size={13} aria-hidden="true" />
            <span>{boardUploading ? 'Uploading…' : 'Upload file'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playClick('click');
              setReadingDrawerOpen(true);
            }}
            className={`${tc.btnSecondary} px-3 py-1.5 text-xs cursor-pointer`}
          >
            Manage files
          </button>
        </div>
      </div>
      {activeCourse.files.length === 0 && (
        <p className={`text-xs ${tc.muted}`}>
          No files yet — <strong>Upload Class Slides/PDF</strong> above, or use <strong>Self-Study Any Skill (No Files Needed)</strong> in Course Roadmap.
        </p>
      )}
      {boardUploadErr && (
        <p role="alert" className="text-xs font-bold text-[#b91c1c]">
          {boardUploadErr}
        </p>
      )}
    </div>
  );

  const currentConfidence = preferences.confidence[activeCourse.title] ?? 3;

  const setCourseConfidence = (level: number) => {
    playClick();
    updatePreferences({
      confidence: { ...preferences.confidence, [activeCourse.title]: level },
    });
  };

  const handleConfidenceKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, current: number) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(5, current + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(1, current - 1);
    else if (e.key === 'Home') next = 1;
    else if (e.key === 'End') next = 5;
    if (next !== null && next !== current) {
      e.preventDefault();
      setCourseConfidence(next);
      confidenceBtnRefs.current[next - 1]?.focus();
    }
  };

  const hasAdaptiveSignals = Boolean(
    adaptive &&
      (adaptive.weakTopics.length > 0 ||
        adaptive.thrivingTopics.length > 0 ||
        adaptive.nextRecommendedLesson ||
        (adaptive.decayingTopics && adaptive.decayingTopics.length > 0) ||
        (adaptive.activeMisconceptions && adaptive.activeMisconceptions.length > 0)),
  );

  // A3 Adaptive Study Focus + Course Confidence (1–5) directly on Board Home
  const adaptiveSection = (
    <section data-tour="board-confidence-card" className={`${tc.card} p-5 space-y-3.5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={`${tc.heading} text-lg flex items-center gap-2`}>
          <TrendingUp size={17} aria-hidden="true" />
          Adaptive Study Focus
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {adaptive?.strategy && (
            <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs capitalize`}>
              Pace: {adaptive.strategy}
            </span>
          )}
          <span className={`${tc.badge} px-2.5 py-0.5 text-xs tabular-nums`}>
            Confidence: {currentConfidence}/5 · {CONFIDENCE_LABELS[currentConfidence]}
          </span>
        </div>
      </div>

      {/* Course Confidence 1–5 selector */}
      <div className={`${tc.cardSoft} p-3.5 space-y-2`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-bold text-xs sm:text-sm">How confident do you feel in {activeCourse.title}?</p>
            <p className={`text-[11px] sm:text-xs ${tc.muted}`}>
              Sets your adaptive pacing and weekly review cadence for this notebook.
            </p>
          </div>
        </div>
        <div
          className="grid grid-cols-5 gap-1.5"
          role="radiogroup"
          aria-label={`Confidence in ${activeCourse.title}`}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              ref={(el) => {
                confidenceBtnRefs.current[n - 1] = el;
              }}
              type="button"
              role="radio"
              aria-checked={currentConfidence === n}
              aria-label={`${n} – ${CONFIDENCE_LABELS[n]}`}
              title={`${n} – ${CONFIDENCE_LABELS[n]}`}
              tabIndex={currentConfidence === n ? 0 : -1}
              onClick={() => setCourseConfidence(n)}
              onKeyDown={(e) => handleConfidenceKeyDown(e, n)}
              className={`py-2 px-1 rounded-lg text-xs font-bold cursor-pointer transition flex flex-col items-center justify-center leading-tight ${
                n <= currentConfidence ? tc.btnGreen : tc.btnSecondary
              }`}
            >
              <span className="tabular-nums">{n}</span>
              <span className="hidden sm:inline text-[10px] font-semibold opacity-90 mt-0.5">
                {CONFIDENCE_LABELS[n]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {hasAdaptiveSignals && adaptive && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className={`${tc.cardSoft} p-3 space-y-1.5`}>
              <p className="font-bold">Needs focus</p>
              {adaptive.weakTopics.length === 0 ? (
                <p className={tc.muted}>No weak spots flagged right now.</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {adaptive.weakTopics.slice(0, 4).map((t) => (
                    <span key={t.id} className={`${tc.badgeWarn} px-2 py-0.5 text-[11px]`}>
                      {t.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className={`${tc.cardSoft} p-3 space-y-1.5`}>
              <p className="font-bold">Thriving topics</p>
              {adaptive.thrivingTopics.length === 0 ? (
                <p className={tc.muted}>Complete a quiz or flashcard set to build mastery.</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {adaptive.thrivingTopics.slice(0, 4).map((t) => (
                    <span key={t.id} className={`${tc.badgeSuccess} px-2 py-0.5 text-[11px]`}>
                      {t.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {adaptive.decayingTopics && adaptive.decayingTopics.length > 0 && (
            <div className="bg-[#fef3c7] text-[#78350f] rounded-xl p-2.5 text-xs space-y-1">
              <p className="font-bold">Forgetting alerts (due for quick refresher):</p>
              <div className="flex flex-wrap gap-1.5">
                {adaptive.decayingTopics.slice(0, 3).map((t) => (
                  <span key={t.id} className="px-2 py-0.5 rounded-full bg-white/80 font-semibold">
                    {t.name} ({Math.round((t.retention ?? 0.5) * 100)}% retention)
                  </span>
                ))}
              </div>
            </div>
          )}

          {adaptive.activeMisconceptions && adaptive.activeMisconceptions.length > 0 && (
            <div className={`${tc.cardSoft} p-2.5 text-xs space-y-1`}>
              <p className="font-bold">Active gaps your tutor is watching:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {adaptive.activeMisconceptions.slice(0, 2).map((m, idx) => (
                  <li key={idx}>
                    <strong>{m.concept}:</strong> {m.detail}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {adaptive.nextRecommendedLesson && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span>
                Recommended next: <strong>{adaptive.nextRecommendedLesson.title}</strong>
              </span>
              {adaptive.dueFlashcardsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setCourseTab('cards')}
                  className="font-bold underline cursor-pointer"
                >
                  {adaptive.dueFlashcardsCount} due cards →
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );

  // A0 Empty State + A1 #2 Build Roadmap + Schedule Status
  const roadmapSection = (
    <section data-tour="notebook-roadmap" className={`${tc.card} p-5 sm:p-6 space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className={`${tc.heading} text-xl`}>Course Roadmap</h2>
          <p className={`text-xs sm:text-sm ${tc.muted}`}>
            Build from your uploaded syllabus or click any status circle to track progress.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {roadmap.length > 0 && (
            <>
              <span className={`${tc.badgeSuccess} px-2.5 py-1 text-xs tabular-nums`}>
                {activeCourse.progress}% complete
              </span>
              <button
                type="button"
                onClick={handleStartDiagnostic}
                className={`${tc.btnGreen} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>Diagnostic test-out</span>
              </button>
            </>
          )}
          <button
            type="button"
            data-tour="build-roadmap-btn"
            onClick={openRoadmapBuilder}
            className={`${tc.btnPrimary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
          >
            <Wand2 size={13} aria-hidden="true" />
            <span>{roadmap.length > 0 ? 'Rebuild roadmap' : 'Build roadmap'}</span>
          </button>
        </div>
      </div>

      {/* A1 #2 schedule_status indicator */}
      {sched && (sched.behind || sched.message) && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
            sched.behind ? 'bg-[#fef3c7] text-[#78350f] border border-[#f59e0b]' : tc.cardSoft
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {sched.behind && <AlertTriangle size={14} aria-hidden="true" />}
            {sched.message || (sched.behind ? 'Behind schedule — consider adjusting your pace.' : 'On track!')}
          </span>
          {sched.suggestRegen && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={repaceBusy}
                onClick={handlePreviewRepace}
                className="underline font-bold cursor-pointer"
              >
                {repaceBusy ? 'Calculating…' : 'Auto catch-up re-pace'}
              </button>
              <button
                type="button"
                onClick={openRoadmapBuilder}
                className="underline font-bold cursor-pointer opacity-80"
              >
                Rebuild
              </button>
            </div>
          )}
        </div>
      )}

      {/* Algorithmic Catch-Up Re-Pace Preview */}
      {repacePreview && (
        <div className={`${tc.cardSoft} p-4 space-y-3 border border-[#0ea5e9]/40 text-xs`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-bold text-sm">Catch-Up Re-Pace Preview</p>
              <p className={tc.muted}>{repacePreview.summary}</p>
            </div>
            <button type="button" onClick={() => setRepacePreview(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
              <X size={15} />
            </button>
          </div>
          {repacePreview.changes.length > 0 && (
            <ul className="space-y-1 max-h-40 overflow-y-auto">
              {repacePreview.changes.slice(0, 8).map((ch) => (
                <li key={ch.lesson_id} className="flex flex-wrap items-center justify-between gap-1 bg-white/60 rounded-lg px-2.5 py-1.5">
                  <span>
                    <strong>{ch.title}</strong> ({ch.old_slot} → {ch.new_slot})
                  </span>
                  <span className={tc.muted}>{ch.reason}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRepacePreview(null)} className={`${tc.btnSecondary} px-3 py-1.5 cursor-pointer`}>
              Keep current
            </button>
            <button type="button" disabled={repaceBusy} onClick={handleApplyRepace} className={`${tc.btnGreen} px-3.5 py-1.5 cursor-pointer`}>
              Apply catch-up plan
            </button>
          </div>
        </div>
      )}

      {/* Adaptive DAG Diagnostic Modal */}
      {diagOpen && (
        <div className={`${tc.cardSoft} p-4 space-y-3 border-2 border-[#16a34a]/40`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-sm">Diagnostic Placement — Test Out What You Already Know</p>
              <p className={`text-xs ${tc.muted}`}>
                Probed {diagProgress.answered}/{diagProgress.max_questions} · Classified {diagProgress.classified_lessons}/{diagProgress.total_lessons} lessons
              </p>
            </div>
            <button type="button" onClick={() => setDiagOpen(false)} className={`${tc.btnSecondary} px-2.5 py-1 text-xs cursor-pointer`}>
              Close
            </button>
          </div>
          {diagLastNote && <p className={`${tc.badgeAccent} px-3 py-1 text-xs inline-block`}>{diagLastNote}</p>}
          {diagQuestion && (
            <div className="space-y-2.5">
              {diagLesson && <p className="text-xs font-bold opacity-75">Lesson probe: {diagLesson.title}</p>}
              <p className="font-bold text-sm">{diagQuestion.question}</p>
              {diagQuestion.type === 'mcq' && Array.isArray(diagQuestion.options) ? (
                <div className="space-y-1.5">
                  {diagQuestion.options.map((opt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setDiagAnswer(idx)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        diagAnswer === idx ? tc.btnPrimary : tc.btnSecondary
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              ) : diagQuestion.type === 'truefalse' ? (
                <div className="flex gap-2">
                  {[true, false].map((val) => (
                    <button
                      key={String(val)}
                      type="button"
                      onClick={() => setDiagAnswer(val)}
                      className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        diagAnswer === val ? tc.btnPrimary : tc.btnSecondary
                      }`}
                    >
                      {val ? 'True' : 'False'}
                    </button>
                  ))}
                </div>
              ) : (
                <textarea
                  rows={2}
                  value={typeof diagAnswer === 'string' ? diagAnswer : ''}
                  onChange={(e) => setDiagAnswer(e.target.value)}
                  placeholder="Write your short explanation…"
                  className={`${tc.input} w-full px-3 py-2 text-xs`}
                />
              )}
              <button
                type="button"
                disabled={diagBusy || diagAnswer === null || (typeof diagAnswer === 'string' && !diagAnswer.trim())}
                onClick={handleSubmitDiagnostic}
                className={`${tc.btnPrimary} px-4 py-2 text-xs cursor-pointer disabled:opacity-50`}
              >
                {diagBusy ? 'Checking…' : 'Submit probe'}
              </button>
            </div>
          )}
          {diagRecs && (
            <div className="space-y-2.5 text-xs">
              <p className="font-semibold">{diagRecs.summary_text}</p>
              {diagRecs.tested_out_candidates.length > 0 && (
                <div className="space-y-1">
                  <p className="font-bold">Select lessons to mark as tested-out (done):</p>
                  {diagRecs.tested_out_candidates.map((cand) => {
                    const checked = diagCheckedIds.includes(cand.lesson_id);
                    return (
                      <label key={cand.lesson_id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setDiagCheckedIds((prev) =>
                              checked ? prev.filter((id) => id !== cand.lesson_id) : [...prev, cand.lesson_id]
                            )
                          }
                        />
                        <span>
                          <strong>{cand.title}</strong> ({cand.probed ? 'Passed probe' : 'Inferred from prereq'} · {Math.round(cand.estimated_mastery * 100)}%)
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                disabled={diagBusy}
                onClick={handleApplyDiagnostic}
                className={`${tc.btnGreen} px-4 py-2 text-xs cursor-pointer`}
              >
                {diagBusy ? 'Applying…' : 'Apply placement to roadmap'}
              </button>
            </div>
          )}
        </div>
      )}

      {roadmap.length === 0 ? (
        <div className="space-y-3">
          <p className={`text-xs sm:text-sm ${tc.muted}`}>
            Pick how to kick off <strong>{activeCourse.title}</strong>:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 gap-3">
            {activeCourse.files.length > 0 ? (
              <div className="rounded-2xl bg-gradient-to-b from-[#eaf7ff] to-[#dff2ff]/80 border border-[#7cc6ec] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-xs text-[#053559] min-w-0">
                      <BookOpen size={14} className="text-[#0284c7] shrink-0" aria-hidden="true" />
                      <span className="truncate" title={activeCourse.files[0].title}>
                        Build roadmap from {activeCourse.files.length === 1 ? activeCourse.files[0].title : `${activeCourse.files.length} class files`}
                      </span>
                    </span>
                    <span className={`${tc.badgeAccent} px-2 py-0.5 text-[10px] shrink-0`}>
                      {activeCourse.files.length} {activeCourse.files.length === 1 ? 'file ready' : 'files ready'}
                    </span>
                  </div>
                  <p className={`text-[11px] leading-snug ${tc.muted}`}>
                    Use {activeCourse.files[0].title}
                    {activeCourse.files.length > 1 ? ` and ${activeCourse.files.length - 1} more` : ''} to build a study roadmap grounded in your readings.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={openRoadmapBuilder}
                    className={`${tc.btnPrimary} w-full px-3 py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer`}
                  >
                    <Wand2 size={13} aria-hidden="true" />
                    <span className="truncate">
                      Build roadmap from {activeCourse.files.length === 1 ? activeCourse.files[0].title : 'your files'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => boardUploadRef.current?.click()}
                    className={`w-full py-1 text-[11px] font-bold underline underline-offset-4 ${tc.muted} cursor-pointer`}
                  >
                    Upload another file
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-gradient-to-b from-[#eaf7ff] to-[#dff2ff]/80 border border-[#7cc6ec] p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-xs text-[#053559]">
                      <Upload size={14} className="text-[#0284c7] shrink-0" aria-hidden="true" />
                      Upload Class Slides/PDF
                    </span>
                    <span className={`${tc.badgeAccent} px-2 py-0.5 text-[10px]`}>From files</span>
                  </div>
                  <p className={`text-[11px] leading-snug ${tc.muted}`}>
                    Upload your syllabus, lecture PDFs, or DOCX notes to extract a document-grounded roadmap.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => boardUploadRef.current?.click()}
                  className={`${tc.btnPrimary} w-full px-3 py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer`}
                >
                  <Upload size={13} aria-hidden="true" />
                  <span>Upload Class Slides/PDF</span>
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-gradient-to-b from-[#ebfdf2] to-[#dcfce7]/80 border border-[#6ee7a0] p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-xs text-[#0c4a26]">
                    <Compass size={14} className="text-[#15803d] shrink-0" aria-hidden="true" />
                    Self-Study Any Skill
                  </span>
                  <span className={`${tc.badgeSuccess} px-2 py-0.5 text-[10px]`}>No files</span>
                </div>
                <p className={`text-[11px] leading-snug ${tc.muted}`}>
                  No files needed—generate a structured self-study plan for any topic, exam, or skill.
                </p>
              </div>
              <button
                type="button"
                onClick={openRoadmapBuilder}
                className={`${tc.btnGreen} w-full px-3 py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer`}
              >
                <Wand2 size={13} aria-hidden="true" />
                <span>Self-Study Any Skill (No Files Needed)</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className={`${tc.progressTrack} h-2.5 w-full`}>
            <div
              className={`${tc.progressFill} h-full transition-[width] duration-300`}
              style={{ width: `${activeCourse.progress}%` }}
            />
          </div>

          <ol className="space-y-3">
            {roadmap.map((step) => {
              const isDone = step.status === 'done';
              const isInProgress = step.status === 'in-progress';
              return (
                <li
                  key={step.id}
                  className={`${tc.cardSoft} p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-l-4 ${
                    isDone
                      ? 'border-l-[#16a34a] bg-[#f0fdf4]/85'
                      : isInProgress
                      ? 'border-l-[#0284c7] bg-[#f0f9ff]/90'
                      : 'border-l-[#93c5fd]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => cycleRoadmapStep(step.id)}
                      aria-label={`Change status for ${step.title} (currently ${step.status})`}
                      className="w-8 h-8 -ml-1 flex items-center justify-center shrink-0 cursor-pointer rounded-full hover:bg-black/5"
                    >
                      {isDone ? (
                        <CheckCircle2 size={21} className="text-[#15803d]" />
                      ) : isInProgress ? (
                        <Clock size={21} className="text-[#2454c8]" />
                      ) : (
                        <Circle size={21} className="opacity-45" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold opacity-70">{step.week}</span>
                        <span
                          className={`${
                            isDone ? tc.badgeSuccess : isInProgress ? tc.badgeAccent : tc.badge
                          } px-2 py-0.5 text-[11px]`}
                        >
                          {isDone ? 'Done' : isInProgress ? 'In progress' : 'Up next'}
                        </span>
                      </div>
                      <p
                        className={`font-bold text-sm sm:text-base mt-0.5 ${
                          isDone ? 'line-through opacity-75' : ''
                        }`}
                      >
                        {step.title}
                      </p>
                      {step.summary && <p className={`text-xs ${tc.muted}`}>{step.summary}</p>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isDone && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick('click');
                          setCourseTab('quiz' as CourseTab);
                        }}
                        className={`${tc.btnSecondary} px-3 py-2 text-xs cursor-pointer`}
                      >
                        Warm-up
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCourseTab('chat' as CourseTab);
                        sendMessage(`Walk me through "${step.title}" step by step.`, 'coach');
                      }}
                      className={`${tc.btnPrimary} px-3.5 py-2 text-xs cursor-pointer`}
                    >
                      Study step
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );

  // A2 Recommended Reading Card
  const recommendationsSection = (
    <section data-tour="board-recommendations" className={`${tc.card} p-5 space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className={`${tc.heading} text-lg`}>Recommended reading</h2>
          <p className={`text-xs ${tc.muted}`}>
            Verified articles &amp; videos matched to {activeCourse.title}.
          </p>
        </div>
        <button
          type="button"
          disabled={activeCourse.recommendationsRefreshing}
          onClick={() => refreshRecommendations(activeCourse.id)}
          className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50`}
        >
          <RefreshCw
            size={12}
            className={activeCourse.recommendationsRefreshing ? 'animate-spin' : ''}
            aria-hidden="true"
          />
          <span>{activeCourse.recommendationsRefreshing ? 'Checking…' : 'Refresh'}</span>
        </button>
      </div>

      {recs.length === 0 ? (
        <p className={`text-xs ${tc.muted}`}>
          No external reading picks yet—click Refresh to search for verified resources on {activeCourse.title}.
        </p>
      ) : (
        <div className="space-y-2.5">
          {recs.map((rec) => {
            const saved = isBookmarked('article', rec.id);
            return (
              <div key={rec.id} className={`${tc.cardSoft} p-3.5 space-y-2`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className={`${tc.badge} px-2 py-0.5 text-[10px] uppercase`}>{rec.type}</span>
                    <a
                      href={rec.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-sm hover:underline flex items-center gap-1 mt-1"
                    >
                      <span>{rec.title}</span>
                      <ExternalLink size={12} className="shrink-0" aria-hidden="true" />
                    </a>
                    <p className={`text-xs ${tc.muted} mt-0.5`}>{rec.reason || rec.source}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/10">
                  <span className={`text-[11px] font-semibold ${tc.muted}`}>{rec.source}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Mark ${rec.title} useful`}
                      onClick={() => rateRecommendation(rec.id, true)}
                      className="p-1.5 rounded-lg hover:bg-black/8 cursor-pointer"
                    >
                      <ThumbsUp size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Mark ${rec.title} not useful`}
                      onClick={() => rateRecommendation(rec.id, false)}
                      className="p-1.5 rounded-lg hover:bg-black/8 cursor-pointer"
                    >
                      <ThumbsDown size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-pressed={saved}
                      onClick={() =>
                        toggleBookmark(
                          'article',
                          rec.id,
                          { title: rec.title, preview: rec.reason || rec.source, url: rec.url },
                          activeCourse.title
                        )
                      }
                      className={`${saved ? tc.btnPrimary : tc.btnSecondary} px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer`}
                    >
                      <Bookmark size={11} aria-hidden="true" />
                      {saved ? 'Saved' : 'Save'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  // Instructions + Memory (with A3 Memory On/Off toggle)
  const instructionsAndMemory = (
    <div className="space-y-5">
      <section data-tour="notebook-instructions" className={`${tc.card} p-5 space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className={`${tc.heading} text-xl`}>Notebook instructions</h2>
          {savedStamp && (
            <span className={`${tc.badgeSuccess} px-2.5 py-0.5 text-xs inline-flex items-center gap-1`}>
              <Check size={12} />
              Saved
            </span>
          )}
        </div>
        <p className={`text-xs sm:text-sm ${tc.muted}`}>
          Tell your companion how to help specifically in <strong>{activeCourse.title}</strong>.
        </p>
        <label htmlFor="nb-instructions" className="sr-only">
          Instructions for this notebook
        </label>
        <textarea
          id="nb-instructions"
          rows={3}
          value={instructionsDraft}
          onChange={(e) => setInstructionsDraft(e.target.value)}
          onBlur={handleSaveInstructions}
          placeholder="e.g. Focus on lab quiz diagrams and quiz me with 1 short question after each answer."
          className={`${tc.input} w-full px-3.5 py-2.5 text-sm resize-none`}
        />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSaveInstructions}
            className={`${tc.btnSecondary} px-3.5 py-1.5 text-xs cursor-pointer`}
          >
            Save instructions
          </button>
        </div>
      </section>

      <section className={`${tc.card} p-5 space-y-3`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className={`${tc.heading} text-lg`}>What your companion remembers here</h2>
            <p className={`text-xs ${tc.muted}`}>
              Helpful study habits learned in this notebook—pause or remove anytime.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={memoryEnabled}
            aria-label="Enable notebook memory"
            onClick={() => toggleMemoryEnabled(!memoryEnabled)}
            className={`px-3 py-1 text-xs font-bold cursor-pointer shrink-0 ${
              memoryEnabled ? tc.btnGreen : tc.btnSecondary
            }`}
          >
            {memoryEnabled ? 'On' : 'Paused'}
          </button>
        </div>
        {memory.length === 0 ? (
          <p className={`text-xs ${tc.muted} italic`}>
            Nothing stored yet. As you study, helpful habits appear here.
          </p>
        ) : (
          <ul className={`space-y-2 ${!memoryEnabled ? 'opacity-55' : ''}`}>
            {memory.map((item) => (
              <li
                key={item.id}
                className={`${tc.cardSoft} px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm`}
              >
                <span>{item.text}</span>
                <button
                  type="button"
                  onClick={() => forgetMemoryItem(item.id)}
                  aria-label={`Forget "${item.text}"`}
                  title="Forget"
                  className="p-1.5 rounded-lg hover:bg-black/8 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );

  // A1 #2 Roadmap Builder Modal
  const roadmapBuilderModal = (
    <Dialog.Root open={builderOpen} onOpenChange={setBuilderOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[78] bg-black/40 backdrop-blur-[2px]" />
        <Dialog.Content
          data-modal-layer="true"
          className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[79] w-[calc(100vw-2rem)] max-w-xl max-h-[85vh] flex flex-col overflow-hidden focus:outline-none ${tc.card}`}
        >
          {/* Fixed Modal Header */}
          <div className="shrink-0 px-5 sm:px-6 pt-5 pb-3.5 border-b border-[#8fd1f4]/45 flex items-start justify-between gap-2">
            <div>
              <Dialog.Title className={`${tc.heading} text-xl`}>Build course roadmap</Dialog.Title>
              <Dialog.Description className={`text-xs sm:text-sm ${tc.muted}`}>
                Generate a preview from your uploaded files (or build a zero-file self-study plan), edit lessons, then save.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close roadmap builder"
                className={`${tc.btnSecondary} w-10 h-10 flex items-center justify-center shrink-0 cursor-pointer`}
              >
                <X size={16} />
              </button>
            </Dialog.Close>
          </div>

          {!draftRoadmap ? (
            <form onSubmit={handleGeneratePreview} className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 py-4 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="group" aria-label="Roadmap creation mode">
                  <button
                    type="button"
                    aria-pressed={builderMode === 'grounded'}
                    onClick={() => {
                      setBuilderMode('grounded');
                      setBuilderError(null);
                    }}
                    className={`p-3 rounded-2xl text-left space-y-1.5 border-2 transition cursor-pointer ${
                      builderMode === 'grounded'
                        ? 'bg-gradient-to-b from-[#e4f5ff] to-[#d0ecff] border-[#0284c7] shadow-sm text-[#053559]'
                        : 'bg-white/75 border-[#9ad4f2]/65 hover:border-[#38bdf8] text-[#072236]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-xs">
                        <FileText size={14} className="text-[#0284c7] shrink-0" aria-hidden="true" />
                        Document-Grounded
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0284c7]/15 text-[#035388]">
                        Instant
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug opacity-80">
                      Extracts chapters &amp; weeks directly from your uploaded syllabus or slides.
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-pressed={builderMode === 'self_study'}
                    onClick={() => {
                      setBuilderMode('self_study');
                      setBuilderError(null);
                    }}
                    className={`p-3 rounded-2xl text-left space-y-1.5 border-2 transition cursor-pointer ${
                      builderMode === 'self_study'
                        ? 'bg-gradient-to-b from-[#e5fced] to-[#ccf5dc] border-[#16a34a] shadow-sm text-[#0c4a26]'
                        : 'bg-white/75 border-[#9ad4f2]/65 hover:border-[#34d399] text-[#072236]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-xs">
                        <Compass size={14} className="text-[#15803d] shrink-0" aria-hidden="true" />
                        Self-Study Plan
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#16a34a]/15 text-[#115e32]">
                        No files
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug opacity-80">
                      Creates a structured skill roadmap from any topic &amp; level—no uploads needed.
                    </p>
                  </button>
                </div>

                {builderMode === 'self_study' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="rm-topic" className="text-xs font-bold block">
                        Skill / Subject to self-study
                      </label>
                      <input
                        id="rm-topic"
                        type="text"
                        value={builderTopic}
                        onChange={(e) => setBuilderTopic(e.target.value)}
                        placeholder="e.g. Japanese N5, Python, Guitar"
                        className={`${tc.input} w-full px-3 py-2 text-sm`}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="rm-level" className="text-xs font-bold block">
                        Current level
                      </label>
                      <select
                        id="rm-level"
                        value={builderLevel}
                        onChange={(e) => setBuilderLevel(e.target.value as 'beginner' | 'intermediate' | 'advanced')}
                        className={`${tc.input} w-full px-3 py-2 text-sm`}
                      >
                        <option value="beginner">Beginner (starting fresh)</option>
                        <option value="intermediate">Intermediate</option>
                        <option value="advanced">Advanced / Mastery</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <label htmlFor="rm-goal" className="text-xs font-bold block">
                    {builderMode === 'self_study' ? 'Target outcome' : 'Course goal'}
                  </label>
                  <input
                    id="rm-goal"
                    type="text"
                    value={builderGoal}
                    onChange={(e) => setBuilderGoal(e.target.value)}
                    placeholder={
                      builderMode === 'self_study'
                        ? 'e.g. Hold basic travel conversations in 4 weeks'
                        : 'e.g. Ace the midterm on kinematics'
                    }
                    className={`${tc.input} w-full px-3.5 py-2 text-sm`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="rm-weeks" className="text-xs font-bold block">
                      Duration (weeks)
                    </label>
                    <input
                      id="rm-weeks"
                      type="number"
                      min={1}
                      max={20}
                      value={builderWeeks}
                      onChange={(e) => setBuilderWeeks(Number(e.target.value) || 4)}
                      className={`${tc.input} w-full px-3.5 py-2 text-sm`}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="rm-days" className="text-xs font-bold block">
                      Study days / week
                    </label>
                    <input
                      id="rm-days"
                      type="number"
                      min={1}
                      max={7}
                      value={builderDaysPerWeek}
                      onChange={(e) => setBuilderDaysPerWeek(Number(e.target.value) || 3)}
                      className={`${tc.input} w-full px-3.5 py-2 text-sm`}
                    />
                  </div>
                </div>

                {builderMode === 'grounded' && (
                  <div className="space-y-1">
                    <label htmlFor="rm-topics" className="text-xs font-bold block">
                      Optional syllabus / topic outline (one per line)
                    </label>
                    <textarea
                      id="rm-topics"
                      rows={4}
                      value={builderTopics}
                      onChange={(e) => setBuilderTopics(e.target.value)}
                      placeholder="Leave blank to extract from your uploaded files, or paste a syllabus outline here…"
                      className={`${tc.input} w-full px-3.5 py-2 text-sm resize-none`}
                    />
                  </div>
                )}

                {builderError && (
                  <div role="alert" className="p-3 rounded-xl bg-[#fee2e2] text-[#7f1d1d] text-xs space-y-2">
                    <p className="font-bold">{builderError.message}</p>
                    {builderError.is422 && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setBuilderOpen(false);
                            setReadingDrawerOpen(true);
                          }}
                          className={`${tc.btnPrimary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
                        >
                          <Upload size={12} aria-hidden="true" />
                          Upload class files
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBuilderMode('self_study');
                            setBuilderError(null);
                          }}
                          className={`${tc.btnGreen} px-3 py-1.5 text-xs cursor-pointer`}
                        >
                          Switch to Self-Study Goal mode
                        </button>
                      </div>
                    )}
                  </div>
                )}

              </div>

              {/* Sticky Form Footer */}
              <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-[#8fd1f4]/45 bg-white/55 flex justify-end gap-2">
                <Dialog.Close asChild>
                  <button type="button" className={`${tc.btnSecondary} px-4 py-2 text-sm cursor-pointer`}>
                    Cancel
                  </button>
                </Dialog.Close>
                <button
                  type="submit"
                  disabled={builderBusy}
                  className={`${tc.btnPrimary} hit-target px-5 py-2 text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50`}
                >
                  <Wand2 size={14} aria-hidden="true" />
                  <span>{builderBusy ? 'Generating preview…' : 'Preview roadmap'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col">
              {/* Single Scrollable Preview Body (no nested scrollbars) */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 py-4 space-y-3.5">
                {/* Roadmap Quality Rubric Hero Card & Distinct Mode Pill */}
                {draftRoadmap.quality && (() => {
                  const q = draftRoadmap.quality;
                  const isSelfStudy = q.mode === 'self_study';
                  const highScore = q.score >= 85;
                  return (
                    <div
                      className={`rounded-2xl p-3.5 sm:p-4 space-y-3 border-2 shadow-sm ${
                        highScore
                          ? 'bg-gradient-to-br from-[#ecfdf5] via-[#f4fcff] to-[#e6f7ff] border-[#34d399]/75'
                          : 'bg-gradient-to-br from-[#fffbeb] via-[#fffdf7] to-[#fef3c7]/65 border-[#f59e0b]/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                                isSelfStudy
                                  ? 'bg-[#dcfce7] text-[#115e32] border-[#4ade80]'
                                  : 'bg-[#dbeafe] text-[#074173] border-[#60a5fa]'
                              }`}
                            >
                              {isSelfStudy ? (
                                <Compass size={11} aria-hidden="true" />
                              ) : (
                                <FileText size={11} aria-hidden="true" />
                              )}
                              {isSelfStudy ? 'Self-Study Plan' : 'Document-Grounded'}
                            </span>
                            <span className={`text-[11px] font-bold ${tc.muted}`}>Quality Rubric</span>
                          </div>
                        </div>
                        <div
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold tabular-nums shadow-xs border ${
                            highScore
                              ? 'bg-[#16a34a] text-white border-[#15803d]'
                              : 'bg-[#d97706] text-white border-[#b45309]'
                          }`}
                        >
                          <Award size={13} aria-hidden="true" />
                          <span>
                            Score {q.score}/100 (Grade {q.grade})
                          </span>
                        </div>
                      </div>

                      <div className={`${tc.progressTrack} h-2 w-full`} aria-hidden="true">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(0, q.score))}%`,
                            background: highScore
                              ? 'linear-gradient(90deg, #22c55e 0%, #0ea5e9 100%)'
                              : 'linear-gradient(90deg, #f59e0b 0%, #ea580c 100%)',
                          }}
                        />
                      </div>

                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {q.checks.map((chk) => (
                          <li
                            key={chk.id}
                            className="flex items-start gap-1.5 text-[11px] bg-white/80 rounded-xl px-2.5 py-1.5 border border-black/5"
                          >
                            <span
                              className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 mt-0.5 text-[10px] font-extrabold ${
                                chk.ok
                                  ? 'bg-[#dcfce7] text-[#15803d]'
                                  : 'bg-[#fef3c7] text-[#b45309]'
                              }`}
                            >
                              {chk.ok ? '✓' : '△'}
                            </span>
                            <span className="leading-snug">
                              <strong>{chk.label}:</strong> <span className={tc.muted}>{chk.detail}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold">
                    Preview ({draftLessons.length} lessons) — rename, reorder, or remove before saving:
                  </p>
                  <span className={`text-[11px] ${tc.muted}`}>Drag the grip or use ↑ / ↓ to reorder</span>
                </div>
                <div className="space-y-2">
                  {draftLessons.map((lesson, idx) => (
                    <div
                      key={lesson.id}
                      onDragOver={(e) => {
                        if (dragLessonIdx !== null) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const from = dragLessonIdx;
                        setDragLessonIdx(null);
                        if (from === null || from === idx) return;
                        setDraftLessons((prev) => {
                          const next = [...prev];
                          const [moved] = next.splice(from, 1);
                          next.splice(idx, 0, moved);
                          return next;
                        });
                      }}
                      className={`${tc.cardSoft} p-2.5 flex items-center gap-1.5 ${
                        dragLessonIdx === idx ? 'opacity-50' : ''
                      }`}
                    >
                      {/* Keyboard users reorder with the ↑ / ↓ buttons; the grip is a pointer-only shortcut. */}
                      <span
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(idx));
                          setDragLessonIdx(idx);
                        }}
                        onDragEnd={() => setDragLessonIdx(null)}
                        title="Drag to reorder"
                        className="opacity-60 hover:opacity-100 shrink-0 cursor-grab active:cursor-grabbing"
                        aria-hidden="true"
                      >
                        <GripVertical size={14} />
                      </span>
                      <span className={`${tc.badge} px-2 py-0.5 text-[10px] tabular-nums shrink-0`}>
                        W{lesson.week_number}
                      </span>
                      <input
                        type="text"
                        aria-label={`Lesson ${idx + 1} title`}
                        value={lesson.title}
                        onChange={(e) =>
                          setDraftLessons((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                          )
                        }
                        className={`${tc.input} flex-1 min-w-0 px-2.5 py-1 text-xs font-semibold`}
                      />
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={`Move ${lesson.title} up`}
                        onClick={() =>
                          setDraftLessons((prev) => {
                            if (idx <= 0) return prev;
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return next;
                          })
                        }
                        className="w-7 h-7 rounded-full hover:bg-white/80 text-xs font-bold text-[#093554] flex items-center justify-center disabled:opacity-25 cursor-pointer shrink-0"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === draftLessons.length - 1}
                        aria-label={`Move ${lesson.title} down`}
                        onClick={() =>
                          setDraftLessons((prev) => {
                            if (idx >= prev.length - 1) return prev;
                            const next = [...prev];
                            [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                            return next;
                          })
                        }
                        className="w-7 h-7 rounded-full hover:bg-white/80 text-xs font-bold text-[#093554] flex items-center justify-center disabled:opacity-25 cursor-pointer shrink-0"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove lesson ${lesson.title}`}
                        onClick={() => setDraftLessons((prev) => prev.filter((_, i) => i !== idx))}
                        className="w-7 h-7 rounded-full hover:bg-[#fee2e2] text-[#b91c1c] flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sticky Preview Footer */}
              <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-[#8fd1f4]/45 bg-white/55 flex justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setDraftRoadmap(null)}
                  className={`${tc.btnSecondary} px-4 py-2 text-sm cursor-pointer`}
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={builderBusy || draftLessons.length === 0}
                  onClick={handleCommitRoadmap}
                  className={`${tc.btnGreen} hit-target px-5 py-2 text-sm cursor-pointer disabled:opacity-45`}
                >
                  {builderBusy ? 'Saving…' : `Save ${draftLessons.length} lessons`}
                </button>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );

  return (
    <div data-tour="notebook-board-hub" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 space-y-6">
        {quickAskSection}
        {sourcesBarSection}
        {adaptiveSection}
        <section data-tour="notebook-board-modules" className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className={`${tc.heading} text-xl`}>Choose a study tool</h2>
            <span className={`text-xs font-bold ${tc.muted}`}>Everything stays synced</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {studioTools.map((tool, i) => (
              <motion.button
                key={tool.id}
                type="button"
                initial={reducedMotion ? false : { opacity: 0, transform: 'translateY(8px)' }}
                animate={{ opacity: 1, transform: 'translateY(0px)' }}
                transition={{ duration: 0.2, delay: i * 0.03, ease: [0.23, 1, 0.32, 1] }}
                onClick={tool.action}
                className={`${tc.card} p-4 text-left flex flex-col justify-between gap-3 cursor-pointer group transition-transform active:scale-[0.98]`}
              >
                <div className="flex items-start justify-between gap-2">
                  <ThemeIcon theme="aero" name={tool.icon} size={26} />
                  <span className={`${tc.badge} px-2.5 py-0.5 text-xs tabular-nums`}>{tool.badge}</span>
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-base flex items-center justify-between gap-2">
                    <span>{tool.title}</span>
                    <ArrowRight
                      size={15}
                      className="opacity-60 group-hover:translate-x-0.5 transition-transform"
                      aria-hidden="true"
                    />
                  </h3>
                  <p className={`text-xs leading-relaxed ${tc.muted}`}>{tool.desc}</p>
                </div>
              </motion.button>
            ))}
          </div>
        </section>
        {recommendationsSection}
      </div>

      <div className="lg:col-span-5 space-y-6">
        {roadmapSection}
        {instructionsAndMemory}
      </div>
      {roadmapBuilderModal}
    </div>
  );
};
