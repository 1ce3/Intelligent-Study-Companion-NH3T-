import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  Trophy,
  Sparkles,
  Bookmark,
  History,
  Compass,
  Plus,
  Lightbulb,
  Zap,
  ArrowRight,
  FilePenLine,
  BookOpen,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import {
  Api,
  type BeReviewGradeRes,
  type BeReviewItem,
  type BePreLessonRes,
  type BeAdaptiveQuestion,
  type BeAdaptiveQuizAnswerRes,
  type BeFeynmanResult,
} from '../../api/client';
import type { RecallHistoryView, ReviewFormType, ReviewQuestionView } from '../../data/mockStudyData';

const REVIEW_FORMS: { id: ReviewFormType; label: string }[] = [
  { id: 'mcq', label: 'Multiple choice' },
  { id: 'truefalse', label: 'True / False' },
  { id: 'short', label: 'Short answer' },
  { id: 'connect', label: 'Match terms' },
  { id: 'mix', label: 'Mixed set' },
  { id: 'flashcards', label: 'Flashcards' },
];

export const QuizPanel: React.FC = () => {
  const {
    user,
    activeTheme,
    activeCourse,
    setCourseTab,
    generateReview,
    gradeReview,
    refreshCourseAndProgress,
    loadPreLessonCheckIn,
    loadRecallHistory,
    toggleBookmark,
    isBookmarked,
    playClick,
    reducedMotion,
    setReadingDrawerOpen,
    feynmanPrefill,
    clearFeynmanPrefill,
  } = useStudy();

  const [form, setForm] = useState<ReviewFormType>('mcq');
  const [count, setCount] = useState<number>(4);
  const [loadingSet, setLoadingSet] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const [items, setItems] = useState<ReviewQuestionView[]>([]);
  const [rawItems, setRawItems] = useState<BeReviewItem[]>([]);
  const [answers, setAnswers] = useState<Record<string, number | boolean | string | number[]>>({});
  const [gradeResult, setGradeResult] = useState<BeReviewGradeRes | null>(null);
  const [grading, setGrading] = useState(false);
  // Track hydrated draft key in React state (not a ref mutated in Effect 1) so Effect 2 never runs with stale state in StrictMode (R-01)
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const activeCourseIdRef = useRef<string | null>(activeCourse?.id ?? null);
  activeCourseIdRef.current = activeCourse?.id ?? null;

  const [preLesson, setPreLesson] = useState<BePreLessonRes | null>(null);
  const [loadingPreLesson, setLoadingPreLesson] = useState(false);
  const [history, setHistory] = useState<RecallHistoryView[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  // Live CAT Adaptive Quiz state
  const [catOpen, setCatOpen] = useState(false);
  const [catBusy, setCatBusy] = useState(false);
  const [catQuizId, setCatQuizId] = useState<string | null>(null);
  const [catQuestion, setCatQuestion] = useState<BeAdaptiveQuestion | null>(null);
  const [catProgress, setCatProgress] = useState({ answered: 0, max_questions: 8, current_difficulty: 2 });
  const [catAnswer, setCatAnswer] = useState<number | boolean | string | null>(null);
  const [catHints, setCatHints] = useState<string[]>([]);
  const [catLastFeedback, setCatLastFeedback] = useState<BeAdaptiveQuizAnswerRes | null>(null);
  const [catSummary, setCatSummary] = useState<BeAdaptiveQuizAnswerRes['summary']>(null);
  const [catError, setCatError] = useState<string | null>(null);

  // Feynman Blank-Sheet Active Recall state
  const [feynmanOpen, setFeynmanOpen] = useState(false);
  const [feynmanTopic, setFeynmanTopic] = useState('');
  const [feynmanDraft, setFeynmanDraft] = useState('');
  const [feynmanBusy, setFeynmanBusy] = useState(false);
  const [feynmanResult, setFeynmanResult] = useState<BeFeynmanResult | null>(null);
  const [feynmanError, setFeynmanError] = useState<string | null>(null);

  // "Feynman Check" from chat: open the blank sheet with that topic, once.
  useEffect(() => {
    if (feynmanPrefill === null) return;
    setFeynmanTopic(feynmanPrefill);
    setFeynmanDraft('');
    setFeynmanResult(null);
    setFeynmanError(null);
    setFeynmanOpen(true);
    clearFeynmanPrefill();
  }, [feynmanPrefill, clearFeynmanPrefill]);

  const optionRefs = useRef<Record<string, Array<HTMLButtonElement | null>>>({});

  const tc = getThemeClasses(activeTheme);

  const quizDraftKey = activeCourse ? `aerostudy:quiz-draft:${user?.id || 'anon'}:${activeCourse.id}` : null;

  // Restore persisted quiz draft across reloads / tab switches (#19 / B-18 / R-01 / R-05), or sync from activeCourse
  useEffect(() => {
    if (!activeCourse || !quizDraftKey) return;
    let cancelled = false;
    setGenError(null);
    setPreLesson(null);
    // Reset course-specific CAT & Feynman panels on course change so Course A never bleeds into Course B (R-05)
    setCatOpen(false);
    setCatQuizId(null);
    setCatQuestion(null);
    setCatHints([]);
    setCatLastFeedback(null);
    setCatSummary(null);
    setCatError(null);
    if (feynmanPrefill === null) {
      setFeynmanOpen(false);
      setFeynmanTopic('');
      setFeynmanDraft('');
      setFeynmanResult(null);
      setFeynmanError(null);
    }

    let restored = false;
    try {
      const saved = sessionStorage.getItem(quizDraftKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.items) && parsed.items.length > 0 && Array.isArray(parsed?.rawItems)) {
          if (parsed.form) setForm(parsed.form);
          if (typeof parsed.count === 'number') setCount(parsed.count);
          setItems(parsed.items);
          setRawItems(parsed.rawItems);
          setAnswers(parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {});
          setGradeResult(parsed.gradeResult ?? null);
          restored = true;
        }
      }
    } catch {
      // sessionStorage unavailable or corrupted draft
    }
    if (!restored) {
      setGradeResult(null);
      setAnswers({});
      if (activeCourse.quiz.length > 0) {
        const mapped: ReviewQuestionView[] = activeCourse.quiz.map((q) => ({
          id: q.id,
          type: 'mcq',
          concept: q.prompt.match(/"([^"]+)"/)?.[1] || '',
          question: q.prompt,
          options: q.options,
          answerIndex: q.correctIndex,
          explanation: q.correctExplanation,
        }));
        const raw: BeReviewItem[] = activeCourse.quiz.map((q) => ({
          id: q.id,
          type: 'mcq',
          concept: q.prompt.match(/"([^"]+)"/)?.[1],
          question: q.prompt,
          options: q.options,
          answer_index: q.correctIndex,
          explanation: q.correctExplanation,
        }));
        setItems(mapped);
        setRawItems(raw);
      } else {
        setItems([]);
        setRawItems([]);
      }
    }
    setHydratedKey(quizDraftKey);
    loadRecallHistory(activeCourse.title).then((h) => {
      if (!cancelled) setHistory(h);
    });
    return () => {
      cancelled = true;
    };
  }, [activeCourse?.id, quizDraftKey, loadRecallHistory]);

  // Save active generated quiz & in-progress answers only AFTER hydratedKey matches on the committed render (R-01)
  useEffect(() => {
    if (!activeCourse || !quizDraftKey || hydratedKey !== quizDraftKey) return;
    try {
      if (items.length > 0) {
        sessionStorage.setItem(
          quizDraftKey,
          JSON.stringify({ form, count, items, rawItems, answers, gradeResult })
        );
      } else {
        sessionStorage.removeItem(quizDraftKey);
      }
    } catch {
      // ignore quota/privacy errors
    }
  }, [activeCourse?.id, quizDraftKey, hydratedKey, form, count, items, rawItems, answers, gradeResult]);

  if (!activeCourse) return null;

  const hasEnoughNotes = activeCourse.notes.length >= 2 || activeCourse.files.length > 0;

  const handleStartAdaptiveCat = async () => {
    setFeynmanOpen(false);
    setCatOpen(true);
    setCatBusy(true);
    setCatError(null);
    setCatLastFeedback(null);
    setCatSummary(null);
    setCatHints([]);
    setCatAnswer(null);
    try {
      const res = await Api.startAdaptiveQuiz({ course: activeCourse.title, max_questions: 8, include_hard_ai: true });
      setCatQuizId(res.quiz_id);
      setCatQuestion(res.current_question);
      setCatProgress(res.progress);
      if (!res.current_question) setCatError('Add at least one file or note to start an adaptive quiz.');
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Could not start adaptive quiz');
    } finally {
      setCatBusy(false);
    }
  };

  const handleRequestCatHint = async () => {
    if (!catQuizId || catBusy) return;
    setCatBusy(true);
    try {
      const r = await Api.hintAdaptiveQuiz(catQuizId);
      setCatHints((prev) => (prev.includes(r.hint) ? prev : [...prev, r.hint]));
    } catch {
      // ignore
    } finally {
      setCatBusy(false);
    }
  };

  const handleSubmitCatAnswer = async () => {
    if (!catQuizId || catAnswer === null || catBusy) return;
    setCatBusy(true);
    setCatError(null);
    try {
      const res = await Api.answerAdaptiveQuiz(catQuizId, catAnswer);
      setCatLastFeedback(res);
      setCatProgress(res.progress);
      setCatHints([]);
      setCatAnswer(null);
      if (res.status === 'completed') {
        setCatQuestion(null);
        setCatSummary(res.summary);
        loadRecallHistory(activeCourse.title).then(setHistory);
        void refreshCourseAndProgress(activeCourse.id);
      } else {
        setCatQuestion(res.next_question);
      }
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Could not submit answer');
    } finally {
      setCatBusy(false);
    }
  };

  const handleEvaluateFeynman = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse || !feynmanTopic.trim() || !feynmanDraft.trim() || feynmanBusy) return;
    const targetCourseId = activeCourse.id;
    const targetCourseTitle = activeCourse.title;
    setFeynmanBusy(true);
    setFeynmanError(null);
    try {
      const res = await Api.evaluateFeynman(targetCourseId, {
        topic: feynmanTopic.trim(),
        explanation: feynmanDraft.trim(),
      });
      if (activeCourseIdRef.current !== targetCourseId) return;
      setFeynmanResult(res);
      loadRecallHistory(targetCourseTitle).then((h) => {
        if (activeCourseIdRef.current === targetCourseId) setHistory(h);
      });
      void refreshCourseAndProgress(targetCourseId);
    } catch (err) {
      if (activeCourseIdRef.current === targetCourseId) {
        setFeynmanError(err instanceof Error ? err.message : 'Could not evaluate Feynman recall');
      }
    } finally {
      if (activeCourseIdRef.current === targetCourseId) {
        setFeynmanBusy(false);
      }
    }
  };

  const handleGenerate = async (selectedForm: ReviewFormType = form, selectedCount = count) => {
    const targetCourseId = activeCourse.id;
    setGenError(null);
    setLoadingSet(true);
    const res = await generateReview(selectedForm, selectedCount);
    if (activeCourseIdRef.current !== targetCourseId) return;
    setLoadingSet(false);
    if (res.error) {
      setGenError(res.error);
      return;
    }
    if (selectedForm === 'flashcards') {
      setCourseTab('cards');
      return;
    }
    setGradeResult(null);
    setAnswers({});
    setItems(res.items);
    setRawItems(res.rawItems);
    if (res.items.length === 0) {
      setGenError('Not enough saved notes yet to generate this review set. Save at least 2 notes first.');
    }
  };

  const handlePreLesson = async () => {
    setLoadingPreLesson(true);
    const res = await loadPreLessonCheckIn();
    setLoadingPreLesson(false);
    if (!res) return;
    setPreLesson(res);
    if (res.items.length > 0) {
      const mapped: ReviewQuestionView[] = res.items.map((q) => ({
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
      setItems(mapped);
      setRawItems(res.items);
      setAnswers({});
      setGradeResult(null);
    }
  };

  const isQuestionAnswered = (q: ReviewQuestionView): boolean => {
    const val = answers[q.id];
    if (q.type === 'mcq') return typeof val === 'number';
    if (q.type === 'truefalse') return typeof val === 'boolean';
    if (q.type === 'short') return typeof val === 'string' && val.trim().length > 0;
    if (q.type === 'connect') {
      return Array.isArray(val) && q.terms ? val.length === q.terms.length && val.every((n) => n >= 0) : false;
    }
    return false;
  };

  const answeredAll = items.length > 0 && items.every(isQuestionAnswered);

  const handleGrade = async () => {
    if (!answeredAll || grading) return;
    setGrading(true);
    const orderedAnswers = items.map((q) => {
      const a = answers[q.id];
      return a === undefined ? null : a;
    });
    const res = await gradeReview(rawItems, orderedAnswers);
    setGrading(false);
    if (res) {
      setGradeResult(res);
      loadRecallHistory(activeCourse.title).then(setHistory);
    }
  };

  const handleReset = () => {
    playClick('click');
    setAnswers({});
    setGradeResult(null);
  };

  const handleMcqKeyDown = (e: React.KeyboardEvent, qId: string, optIdx: number, totalOptions: number) => {
    if (gradeResult) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIdx = (optIdx + 1) % totalOptions;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft')
      nextIdx = (optIdx - 1 + totalOptions) % totalOptions;
    if (nextIdx !== null) {
      e.preventDefault();
      playClick('click');
      setAnswers((prev) => ({ ...prev, [qId]: nextIdx }));
      optionRefs.current[qId]?.[nextIdx]?.focus();
    }
  };

  return (
    <div data-tour="review-workspace" className="w-full space-y-5">
      {/* A1 #3 Review Form Picker, Pre-Lesson Check-In & Recall History Bar */}
      <section className={`${tc.card} p-4 sm:p-5 space-y-3.5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className={`${tc.heading} text-lg sm:text-xl`}>Review &amp; Quick Recall</h2>
            <p className={`text-xs ${tc.muted}`}>
              Pick a question style, run a pre-lesson warm-up, or check your recall history.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={catBusy}
              aria-pressed={catOpen}
              onClick={handleStartAdaptiveCat}
              className={`${catOpen ? tc.btnPrimary : tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Zap size={13} aria-hidden="true" />
              <span>{catOpen ? 'Restart Adaptive Quiz' : 'Adaptive Quiz (Live)'}</span>
            </button>
            <button
              type="button"
              aria-pressed={feynmanOpen}
              onClick={() => {
                playClick('click');
                setCatOpen(false);
                setFeynmanOpen((v) => !v);
                if (!feynmanTopic && (activeCourse.roadmap?.length ?? 0) > 0) {
                  setFeynmanTopic(activeCourse.roadmap![0].title);
                } else if (!feynmanTopic) {
                  setFeynmanTopic(activeCourse.title);
                }
              }}
              className={`${feynmanOpen ? tc.btnPrimary : tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>Feynman Recall</span>
            </button>
            <button
              type="button"
              disabled={loadingPreLesson}
              onClick={handlePreLesson}
              className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Compass size={13} aria-hidden="true" />
              <span>{loadingPreLesson ? 'Checking…' : 'Pre-lesson check-in'}</span>
            </button>
            <button
              type="button"
              aria-expanded={showHistory}
              onClick={() => {
                playClick('click');
                setShowHistory((v) => !v);
              }}
              className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <History size={13} aria-hidden="true" />
              <span>History ({history.length})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Review question format">
          {REVIEW_FORMS.map((f) => {
            const isSelected = !catOpen && !feynmanOpen && form === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  playClick('click');
                  setCatOpen(false);
                  setFeynmanOpen(false);
                  setForm(f.id);
                }}
                className={`px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  isSelected ? tc.btnPrimary : tc.btnSecondary
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2 text-xs font-bold">
            <label htmlFor="review-count" className={tc.muted}>
              Questions:
            </label>
            <select
              id="review-count"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className={`${tc.input} px-2.5 py-1 text-xs`}
            >
              {[3, 4, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={loadingSet || !hasEnoughNotes}
            onClick={() => handleGenerate(form, count)}
            className={`${tc.btnPrimary} hit-target px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45`}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>{loadingSet ? 'Building set…' : 'Generate review set'}</span>
          </button>
        </div>

        {preLesson && preLesson.items.length === 0 && preLesson.message && (
          <p className={`${tc.cardSoft} px-3.5 py-2.5 text-xs font-semibold`}>{preLesson.message}</p>
        )}
        {preLesson && preLesson.items.length > 0 && (
          <div className={`${tc.badgeAccent} inline-flex items-center gap-1.5 px-3 py-1 text-xs`}>
            <span>
              Pre-lesson check-in for {preLesson.next_lesson?.title || activeCourse.title} (~
              {preLesson.estimated_minutes} min)
            </span>
          </div>
        )}
        {genError && (
          <p role="alert" className="text-xs font-bold text-[#b91c1c]">
            {genError}
          </p>
        )}

        {/* Recall History Panel */}
        {showHistory && (
          <div className={`${tc.cardSoft} p-3.5 space-y-2`}>
            <p className="text-xs font-bold">Recent recall sessions ({activeCourse.title})</p>
            {history.length === 0 ? (
              <p className={`text-xs ${tc.muted}`}>
                No completed quizzes yet. Grade a review set below to track your mastery over time.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {history.slice(0, 6).map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-2 text-xs">
                    <span>
                      <strong>{h.form.toUpperCase()}</strong> · {h.created}
                    </span>
                    <span className={`${h.percent >= 70 ? tc.badgeSuccess : tc.badgeWarn} px-2 py-0.5 tabular-nums`}>
                      {h.score}/{h.total} ({h.percent}%)
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Feynman Blank-Sheet Active Recall Card */}
      {feynmanOpen && (() => {
        const feynmanWordCount = feynmanDraft.trim() ? feynmanDraft.trim().split(/\s+/).length : 0;
        return (
          <section
            aria-label="Feynman Blank-Sheet Recall"
            className="rounded-3xl bg-gradient-to-b from-[#fffefb] to-[#f4fbff] border-2 border-[#86efac]/70 shadow-lg p-5 sm:p-7 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#bae6fd]/70">
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`${tc.badgeSuccess} px-2.5 py-0.5 text-[11px] inline-flex items-center gap-1`}>
                    <FilePenLine size={12} aria-hidden="true" />
                    Blank Sheet · No Peeking
                  </span>
                </div>
                <h3 className={`${tc.heading} text-xl`}>Feynman Blank-Sheet Recall</h3>
                <p className={`text-xs sm:text-sm ${tc.muted} leading-relaxed`}>
                  Close your notes and teach this topic in plain words. We’ll highlight what stuck and pinpoint exact gaps to review.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeynmanOpen(false)}
                className={`${tc.btnSecondary} px-3.5 py-1.5 text-xs cursor-pointer shrink-0`}
              >
                Close
              </button>
            </div>

            <form onSubmit={handleEvaluateFeynman} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="feynman-topic" className="text-xs font-bold block text-[#072236]">
                  Topic to explain from memory
                </label>
                <input
                  id="feynman-topic"
                  type="text"
                  value={feynmanTopic}
                  onChange={(e) => setFeynmanTopic(e.target.value)}
                  placeholder="e.g. Tangential & normal acceleration, or Japanese particles は vs が"
                  className={`${tc.input} w-full px-3.5 py-2.5 text-sm`}
                />
                {(activeCourse.roadmap?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className={`text-[11px] font-bold ${tc.muted}`}>Quick pick:</span>
                    {(activeCourse.roadmap || []).slice(0, 5).map((step) => (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => setFeynmanTopic(step.title)}
                        className={`${
                          feynmanTopic === step.title ? tc.badgeSuccess : tc.badge
                        } px-2.5 py-0.5 text-[11px] cursor-pointer hover:opacity-85 transition`}
                      >
                        {step.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="feynman-body" className="text-xs font-bold text-[#072236]">
                    Your blank-sheet explanation
                  </label>
                  <div className="flex items-center gap-2 text-xs tabular-nums">
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-bold ${
                        feynmanWordCount >= 30
                          ? 'bg-[#dcfce7] text-[#115e32] border border-[#86efac]'
                          : 'bg-[#e3f4ff] text-[#054573] border border-[#9ad4f2]'
                      }`}
                      aria-live="polite"
                    >
                      {feynmanWordCount} {feynmanWordCount === 1 ? 'word' : 'words'}
                    </span>
                    <span className={`text-[11px] ${tc.muted} hidden sm:inline`}>
                      {feynmanWordCount >= 30 ? 'Great detail!' : 'Aim for 30+ words from memory'}
                    </span>
                  </div>
                </div>
                <textarea
                  id="feynman-body"
                  rows={6}
                  value={feynmanDraft}
                  onChange={(e) => setFeynmanDraft(e.target.value)}
                  placeholder="Write the core idea, how it works step by step, any key formula or rule, and one concrete example from memory…"
                  className="aero-feynman-paper w-full px-4 py-2 text-sm sm:text-base resize-y min-h-[192px]"
                />
              </div>

              {feynmanError && (
                <p role="alert" className={`${tc.badgeWarn} px-3 py-1.5 text-xs`}>
                  {feynmanError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className={`text-[11px] ${tc.muted}`}>
                  Tip: Simple everyday language reveals real understanding faster than memorized jargon.
                </span>
                <button
                  type="submit"
                  disabled={feynmanBusy || !feynmanTopic.trim() || feynmanDraft.trim().length < 10}
                  className={`${tc.btnGreen} hit-target px-5 py-2.5 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50`}
                >
                  {feynmanBusy ? 'Checking your recall…' : 'Grade my recall'}
                </button>
              </div>
            </form>

            {feynmanResult && (
              <div className="space-y-4 pt-4 border-t border-[#bae6fd]/70">
                <div className={`${tc.cardSoft} p-4 flex flex-wrap items-center justify-between gap-3`}>
                  <div className="space-y-0.5">
                    <span className="font-extrabold text-base text-[#072236] tabular-nums">
                      Recall score: {feynmanResult.score_percent}%{' '}
                      <span className={feynmanResult.passed ? 'text-[#15803d]' : 'text-[#b45309]'}>
                        ({feynmanResult.passed ? 'Solid recall' : 'Keep practicing'})
                      </span>
                    </span>
                    {feynmanResult.feedback && (
                      <p className={`text-xs sm:text-sm ${tc.muted} leading-relaxed`}>
                        {feynmanResult.feedback}
                      </p>
                    )}
                  </div>
                  {feynmanResult.mastery_update && typeof feynmanResult.mastery_update.after === 'number' && (
                    <span className={`${tc.badgeSuccess} px-3 py-1 text-xs tabular-nums shrink-0`}>
                      Mastery: {Math.round(feynmanResult.mastery_update.after * 100)}%
                    </span>
                  )}
                </div>

                {/* Clear 2-Column Split: Remembered Well vs Gaps to Review */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="rounded-2xl bg-[#f0fdf4] border border-[#86efac] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-extrabold text-sm text-[#115e32] inline-flex items-center gap-1.5">
                        <CheckCircle2 size={16} aria-hidden="true" />
                        Remembered Well
                      </h4>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#dcfce7] text-[#115e32] tabular-nums">
                        {feynmanResult.covered_points.length}
                      </span>
                    </div>
                    {feynmanResult.covered_points.length > 0 ? (
                      <ul className="space-y-1.5 text-xs sm:text-sm text-[#14532d] list-disc pl-4">
                        {feynmanResult.covered_points.map((pt, i) => (
                          <li key={i} className="leading-snug">
                            {pt}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#15803d]/80">
                        Keep building from the core definition and try another pass.
                      </p>
                    )}
                  </div>

                  <div className="rounded-2xl bg-[#fffbeb] border border-[#fcd34d] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-extrabold text-sm text-[#92400e] inline-flex items-center gap-1.5">
                        <Lightbulb size={16} aria-hidden="true" />
                        Gaps to Review
                      </h4>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#fef3c7] text-[#92400e] tabular-nums">
                        {feynmanResult.missing_points.length}
                      </span>
                    </div>
                    {feynmanResult.missing_points.length > 0 ? (
                      <ul className="space-y-1.5 text-xs sm:text-sm text-[#78350f] list-disc pl-4">
                        {feynmanResult.missing_points.map((pt, i) => (
                          <li key={i} className="leading-snug">
                            {pt}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#92400e]/85">
                        No major gaps flagged — nice work!
                      </p>
                    )}
                  </div>
                </div>

                {feynmanResult.misconception && (
                  <div className="rounded-2xl bg-[#fef2f2] border border-[#fca5a5] px-4 py-3 text-xs sm:text-sm font-semibold text-[#991b1b]">
                    Watch out: {feynmanResult.misconception}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      playClick('click');
                      // Keep the topic; clear the attempt so the student re-explains after reading.
                      setFeynmanDraft('');
                      setFeynmanResult(null);
                      setFeynmanError(null);
                      setReadingDrawerOpen(true);
                    }}
                    title="Open your class readings, then try the explanation again"
                    className={`${tc.btnSecondary} px-3.5 py-2 text-xs inline-flex items-center gap-1.5`}
                  >
                    <BookOpen size={13} aria-hidden="true" />
                    <span>Retry after peeking</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        );
      })()}

      {/* Live CAT Adaptive Quiz Session Card */}
      {catOpen && (
        <section className={`${tc.card} p-5 space-y-4 border-2 border-[#0ea5e9]/40`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap size={18} className="text-[#0284c7]" aria-hidden="true" />
              <div>
                <h3 className={`${tc.heading} text-lg`}>Adaptive Quiz (CAT)</h3>
                <p className={`text-xs ${tc.muted}`}>
                  Question {catProgress.answered + (catQuestion ? 1 : 0)} of {catProgress.max_questions} · Difficulty:{' '}
                  <strong>
                    {(catQuestion?.difficulty ?? catProgress.current_difficulty) === 1
                      ? 'Easy'
                      : (catQuestion?.difficulty ?? catProgress.current_difficulty) === 3
                        ? 'Hard'
                        : 'Medium'}
                  </strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCatOpen(false)}
              className={`${tc.btnSecondary} px-3 py-1 text-xs cursor-pointer`}
            >
              Close
            </button>
          </div>

          {catError && <p className={`${tc.badgeWarn} px-3 py-2 text-xs`}>{catError}</p>}

          {catLastFeedback && (
            <div className={`${catLastFeedback.graded.correct ? 'bg-[#dcfce7] text-[#14532d]' : 'bg-[#fef3c7] text-[#78350f]'} rounded-2xl p-3.5 text-xs space-y-1`}>
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                <span>
                  {catLastFeedback.graded.correct ? '✓ Correct!' : '✕ Not quite yet'} — {catLastFeedback.mastery_update.concept}
                </span>
                <span>
                  Mastery: {Math.round(catLastFeedback.mastery_update.after * 100)}% (
                  {catLastFeedback.mastery_update.delta >= 0 ? '+' : ''}
                  {Math.round(catLastFeedback.mastery_update.delta * 100)}%)
                </span>
              </div>
              {catLastFeedback.graded.feedback && <p>{catLastFeedback.graded.feedback}</p>}
              {catLastFeedback.graded.misconception && (
                <p className="font-semibold">Gap flagged: {catLastFeedback.graded.misconception.detail}</p>
              )}
              {catLastFeedback.adaptation.prerequisite_probe && (
                <p className="font-semibold">
                  Checking prerequisite next: {catLastFeedback.adaptation.prerequisite_probe.title}
                </p>
              )}
            </div>
          )}

          {catQuestion && (
            <div className={`${tc.cardSoft} p-4 space-y-3`}>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className={`${tc.badgeAccent} px-2 py-0.5`}>{catQuestion.concept}</span>
                <span className={`${tc.badge} px-2 py-0.5 uppercase`}>{catQuestion.difficulty_label} · {catQuestion.bloom_level}</span>
              </div>
              <p className="font-bold text-sm sm:text-base">{catQuestion.question}</p>

              {catQuestion.type === 'mcq' && Array.isArray(catQuestion.options) && (
                <div className="space-y-2">
                  {catQuestion.options.map((opt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCatAnswer(idx)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition ${
                        catAnswer === idx ? tc.btnPrimary : tc.btnSecondary
                      }`}
                    >
                      {String.fromCharCode(65 + idx)}. {opt}
                    </button>
                  ))}
                </div>
              )}

              {catQuestion.type === 'truefalse' && (
                <div className="flex gap-2">
                  {[true, false].map((val) => (
                    <button
                      key={String(val)}
                      type="button"
                      onClick={() => setCatAnswer(val)}
                      className={`flex-1 px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                        catAnswer === val ? tc.btnPrimary : tc.btnSecondary
                      }`}
                    >
                      {val ? 'True' : 'False'}
                    </button>
                  ))}
                </div>
              )}

              {catQuestion.type === 'short' && (
                <textarea
                  rows={3}
                  value={typeof catAnswer === 'string' ? catAnswer : ''}
                  onChange={(e) => setCatAnswer(e.target.value)}
                  placeholder="Write your answer in English or Vietnamese…"
                  className={`${tc.input} w-full px-3 py-2 text-sm`}
                />
              )}

              {catHints.length > 0 && (
                <div className="space-y-1 bg-[#e0f2fe] text-[#0c4a6e] rounded-xl p-3 text-xs">
                  {catHints.map((h, i) => (
                    <p key={i} className="font-medium">{h}</p>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={catBusy || catHints.length >= catQuestion.hints_available}
                  onClick={handleRequestCatHint}
                  className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50`}
                >
                  <Lightbulb size={13} aria-hidden="true" />
                  <span>
                    {catHints.length >= catQuestion.hints_available
                      ? 'All hints shown'
                      : `Hint (${catHints.length}/${catQuestion.hints_available})`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={catBusy || catAnswer === null || (typeof catAnswer === 'string' && !catAnswer.trim())}
                  onClick={handleSubmitCatAnswer}
                  className={`${tc.btnPrimary} px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50`}
                >
                  <span>{catBusy ? 'Grading…' : 'Submit answer'}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {catSummary && (
            <div className={`${tc.cardSoft} p-4 space-y-2.5`}>
              <div className="flex items-center justify-between">
                <p className="font-bold text-base">
                  Session Complete: {catSummary.score}/{catSummary.total} ({catSummary.percent}%)
                </p>
                <span className={`${tc.badgeSuccess} px-2.5 py-0.5 text-xs`}>{catSummary.stop_reason}</span>
              </div>
              <p className="text-xs sm:text-sm">{catSummary.next_action.reason}</p>
              <button
                type="button"
                onClick={handleStartAdaptiveCat}
                className={`${tc.btnPrimary} px-4 py-2 text-xs cursor-pointer`}
              >
                Start another adaptive round
              </button>
            </div>
          )}
        </section>
      )}

      {/* A0 Empty State — explicitly explains the ≥ 2 saved notes requirement */}
      {items.length === 0 ? (
        <div className={`${tc.card} p-8 text-center space-y-4`}>
          <h3 className={`${tc.heading} text-2xl`}>
            {hasEnoughNotes ? 'Ready to build a practice set' : 'Save at least 2 notes to unlock quizzes'}
          </h3>
          <p className={`text-sm sm:text-base ${tc.muted} max-w-lg mx-auto leading-relaxed`}>
            {hasEnoughNotes
              ? `Pick any question style above and click “Generate review set” to test yourself on ${activeCourse.title}.`
              : `Practice quizzes need at least 2 saved notes in ${activeCourse.title} (you currently have ${activeCourse.notes.length}) so questions and answer choices stay grounded in your class material.`}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-1">
            {hasEnoughNotes ? (
              <button
                type="button"
                onClick={() => handleGenerate(form, count)}
                className={`${tc.btnPrimary} hit-target px-5 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer`}
              >
                <Sparkles size={15} aria-hidden="true" />
                Generate review set
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setCourseTab('bookmarks')}
                  className={`${tc.btnGreen} hit-target px-4 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer`}
                >
                  <Plus size={15} aria-hidden="true" />
                  Save notes in Bookmarks
                </button>
                <button
                  type="button"
                  onClick={() => setCourseTab('chat')}
                  className={`${tc.btnSecondary} hit-target px-4 py-2.5 text-sm cursor-pointer`}
                >
                  Ask Study Chat
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Grade Summary Banner */}
          {gradeResult && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, transform: 'scale(0.96)' }}
              animate={{ opacity: 1, transform: 'scale(1)' }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className={`${tc.card} p-5 flex flex-wrap items-center justify-between gap-4`}
              role="status"
              aria-live="polite"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-[#dcfce7] text-[#15803d] flex items-center justify-center shrink-0">
                  <Trophy size={22} aria-hidden="true" />
                </div>
                <div>
                  <h3 className={`${tc.heading} text-xl`}>
                    You got {gradeResult.score} out of {gradeResult.total} ({gradeResult.percent}%)!
                  </h3>
                  <p className={`text-sm ${tc.muted}`}>
                    {gradeResult.score === gradeResult.total
                      ? 'Everything clicked—your mastery profile is updated!'
                      : 'Review the explanations below to lock in the tricky ones.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className={`${tc.btnSecondary} hit-target px-4 py-2 inline-flex items-center gap-2 text-sm cursor-pointer`}
              >
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </motion.div>
          )}

          {/* Question Cards (MCQ, True/False, Short Answer, Connect/Match) */}
          {items.map((q, qIdx) => {
            const gradedItem = gradeResult?.graded?.find((g) => g.id === q.id);
            const saved = isBookmarked('quiz', q.id);
            if (!optionRefs.current[q.id]) optionRefs.current[q.id] = [];

            return (
              <fieldset key={q.id} className={`${tc.card} p-5 sm:p-6 space-y-4`}>
                <div className="flex items-start justify-between gap-2">
                  <legend className="text-base sm:text-lg font-bold leading-snug">
                    <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs mr-2 align-middle`}>
                      Q{qIdx + 1} · {q.type.toUpperCase()}
                    </span>
                    {q.question}
                  </legend>
                  <button
                    type="button"
                    aria-pressed={saved}
                    aria-label={saved ? 'Remove quiz bookmark' : 'Bookmark this question'}
                    onClick={() =>
                      toggleBookmark(
                        'quiz',
                        q.id,
                        { title: q.question, preview: q.explanation || q.concept, question: q.question },
                        activeCourse.title
                      )
                    }
                    className={`${saved ? tc.btnPrimary : tc.btnSecondary} px-2.5 py-1 text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer`}
                  >
                    <Bookmark size={12} aria-hidden="true" />
                    <span>{saved ? 'Saved' : 'Save'}</span>
                  </button>
                </div>

                {/* MCQ */}
                {q.type === 'mcq' && q.options && (
                  <div className="space-y-2.5" role="radiogroup" aria-label={`Question ${qIdx + 1} choices`}>
                    {q.options.map((opt, optIdx) => {
                      const isChosen = answers[q.id] === optIdx;
                      const isCorrect = optIdx === q.answerIndex;
                      const isTabbable = answers[q.id] === undefined ? optIdx === 0 : isChosen;

                      let stateClass = tc.cardSoft;
                      if (gradeResult && isCorrect) {
                        stateClass = 'bg-[#dcfce7] border-2 border-[#16a34a] text-[#0b4622] rounded-xl font-semibold';
                      } else if (gradeResult && isChosen && !isCorrect) {
                        stateClass = 'bg-[#fee2e2] border-2 border-[#dc2626] text-[#7f1d1d] rounded-xl font-semibold';
                      } else if (isChosen) {
                        stateClass = 'bg-[#d8f1ff] border-2 border-[#0b7cc8] rounded-2xl font-bold';
                      }

                      return (
                        <button
                          key={optIdx}
                          ref={(el) => {
                            optionRefs.current[q.id][optIdx] = el;
                          }}
                          type="button"
                          role="radio"
                          aria-checked={isChosen}
                          tabIndex={isTabbable ? 0 : -1}
                          onClick={() => {
                            if (gradeResult) return;
                            playClick('click');
                            setAnswers((prev) => ({ ...prev, [q.id]: optIdx }));
                          }}
                          onKeyDown={(e) => handleMcqKeyDown(e, q.id, optIdx, q.options!.length)}
                          className={`${stateClass} w-full p-3.5 text-left text-sm sm:text-base flex items-center justify-between gap-3 cursor-pointer transition`}
                        >
                          <span>{opt}</span>
                          {gradeResult && isCorrect && (
                            <CheckCircle2 size={18} className="text-[#15803d] shrink-0" aria-hidden="true" />
                          )}
                          {gradeResult && isChosen && !isCorrect && (
                            <XCircle size={18} className="text-[#dc2626] shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* TRUE / FALSE */}
                {q.type === 'truefalse' && (
                  <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={`Question ${qIdx + 1} True or False`}>
                    {[true, false].map((val) => {
                      const isChosen = answers[q.id] === val;
                      const isCorrect = q.answerBool === val;
                      let cls = tc.cardSoft;
                      if (gradeResult && isCorrect) cls = 'bg-[#dcfce7] border-2 border-[#16a34a] text-[#0b4622] rounded-xl font-bold';
                      else if (gradeResult && isChosen && !isCorrect) cls = 'bg-[#fee2e2] border-2 border-[#dc2626] text-[#7f1d1d] rounded-xl font-bold';
                      else if (isChosen) cls = tc.btnPrimary;
                      return (
                        <button
                          key={String(val)}
                          type="button"
                          role="radio"
                          aria-checked={isChosen}
                          onClick={() => {
                            if (gradeResult) return;
                            playClick('click');
                            setAnswers((prev) => ({ ...prev, [q.id]: val }));
                          }}
                          className={`${cls} hit-target p-3.5 text-sm font-bold cursor-pointer`}
                        >
                          {val ? 'True' : 'False'}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* SHORT ANSWER */}
                {q.type === 'short' && (
                  <div className="space-y-1.5">
                    <label htmlFor={`short-${q.id}`} className="sr-only">
                      Your short answer
                    </label>
                    <textarea
                      id={`short-${q.id}`}
                      rows={2}
                      disabled={Boolean(gradeResult)}
                      value={typeof answers[q.id] === 'string' ? (answers[q.id] as string) : ''}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Type your answer in plain English…"
                      className={`${tc.input} w-full px-3.5 py-2.5 text-sm resize-none`}
                    />
                  </div>
                )}

                {/* CONNECT / MATCH TERMS */}
                {q.type === 'connect' && q.terms && q.meanings && (
                  <div className="space-y-2.5">
                    {q.terms.map((term, tIdx) => {
                      const currentArr = Array.isArray(answers[q.id])
                        ? (answers[q.id] as number[])
                        : q.terms!.map(() => -1);
                      return (
                        <div key={term} className={`${tc.cardSoft} p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2`}>
                          <span className="font-bold text-sm">{term}</span>
                          <select
                            disabled={Boolean(gradeResult)}
                            aria-label={`Match meaning for ${term}`}
                            value={currentArr[tIdx] ?? -1}
                            onChange={(e) => {
                              const nextArr = [...currentArr];
                              nextArr[tIdx] = Number(e.target.value);
                              setAnswers((prev) => ({ ...prev, [q.id]: nextArr }));
                            }}
                            className={`${tc.input} px-3 py-1.5 text-xs sm:text-sm max-w-xs`}
                          >
                            <option value={-1}>Pick matching definition…</option>
                            {q.meanings!.map((m, mIdx) => (
                              <option key={mIdx} value={mIdx}>
                                {m.length > 72 ? `${m.slice(0, 70)}…` : m}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Per-question graded feedback */}
                {gradeResult && (
                  <div
                    className={`text-sm leading-relaxed p-3 rounded-xl ${
                      gradedItem?.correct ? 'bg-[#dcfce7]/70 text-[#0b4622]' : 'bg-[#fef3c7]/80 text-[#78350f]'
                    }`}
                  >
                    <strong>{gradedItem?.correct ? 'Correct:' : 'Feedback:'}</strong>{' '}
                    {gradedItem?.feedback || q.explanation || gradedItem?.detail}
                  </div>
                )}
              </fieldset>
            );
          })}

          {!gradeResult && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!answeredAll || grading}
                onClick={handleGrade}
                className={`${tc.btnPrimary} hit-target px-6 py-3 text-base cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
              >
                {grading
                  ? 'Grading…'
                  : answeredAll
                  ? 'Check my answers'
                  : `Answer all ${items.length} ${items.length === 1 ? 'question' : 'questions'} to grade`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
