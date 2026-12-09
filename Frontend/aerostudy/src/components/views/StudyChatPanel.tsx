import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import * as Popover from '@radix-ui/react-popover';
import { motion } from 'motion/react';
import {
  Send,
  ThumbsUp,
  ThumbsDown,
  BookmarkPlus,
  Bookmark,
  Compass,
  BookOpenCheck,
  X,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Circle,
  MessageSquarePlus,
  History,
  Folder,
  Sparkles,
  Square,
  RotateCcw,
  Brain,
  Layers,
  GraduationCap,
  Info,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { Api } from '../../api/client';
import { getThemeClasses } from '../../utils/themeTokens';
import { ChatRichMessage, ChatTextSegment, detectContentLang } from '../chat/ChatMessageContent';
import type {
  ChatInlineFlashcards,
  ChatInlineQuiz,
  ChatQuickCheck,
  ChatSegment,
  ChatVisual,
} from '../../data/mockStudyData';
import { ThemeIcon } from '../icons/ThemeIcons';
import { SpeakButton } from '../common/SpeakButton';

const ConceptChipPopover: React.FC<{
  conceptKey: string;
  label: string;
  inline?: boolean;
  tourTarget?: string;
}> = ({ conceptKey, label, inline = true, tourTarget }) => {
  const {
    activeTheme,
    concepts,
    saveConceptToNotes,
    walkThroughConcept,
    rateConcept,
    playClick,
    advanceTutorialIfStep,
    tutorialActive,
  } = useStudy();
  const [open, setOpen] = useState(false);
  const [rated, setRated] = useState<'helpful' | null>(null);
  const lastToggleAtRef = useRef(0);
  const tc = getThemeClasses(activeTheme);
  const def = concepts[conceptKey];

  if (!def) return <span>{label}</span>;

  const handleOpenChange = (next: boolean) => {
    const now = Date.now();
    if (!next && now - lastToggleAtRef.current < 350) return;
    lastToggleAtRef.current = now;
    setOpen(next);
    if (next) {
      playClick('pop');
      advanceTutorialIfStep('inspect-concept');
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          data-tour={tourTarget}
          className={
            inline
              ? tc.conceptTrigger
              : `${tc.badgeAccent} px-3 py-1.5 text-xs sm:text-sm cursor-pointer hover:brightness-95 transition`
          }
          aria-expanded={open}
        >
          {label}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={8}
          collisionPadding={16}
          data-tour-avoid="true"
          aria-label={`${def.term} key idea explanation`}
          onInteractOutside={(e) => {
            if (tutorialActive) e.preventDefault();
          }}
          className={`radix-popover-content z-[68] w-80 max-w-[calc(100vw-2rem)] p-4 space-y-3 ${tc.popover}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className={`${tc.badgeAccent} px-2 py-0.5 text-[11px]`}>Key idea</span>
              <h4 className="font-bold text-lg mt-1">{def.term}</h4>
            </div>
            <Popover.Close asChild>
              <button
                type="button"
                aria-label={`Close ${def.term} explanation`}
                className="w-8 h-8 rounded-full hover:bg-black/8 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </Popover.Close>
          </div>
          <p className="text-sm leading-relaxed">{def.summary}</p>
          {def.example && (
            <div className={`${tc.cardSoft} p-2.5 text-xs leading-relaxed`}>
              <strong>Everyday example:</strong> {def.example}
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              data-tour="save-note-btn"
              onClick={() => {
                saveConceptToNotes(conceptKey);
                setOpen(false);
              }}
              className={`${tc.btnGreen} flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs cursor-pointer`}
            >
              <BookmarkPlus size={14} aria-hidden="true" />
              Save to Bookmarks
            </button>
            <button
              type="button"
              onClick={() => {
                walkThroughConcept(conceptKey);
                setOpen(false);
              }}
              className={`${tc.btnPrimary} flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs cursor-pointer`}
            >
              <Compass size={14} aria-hidden="true" />
              Walk me through it
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/10">
            <button
              type="button"
              aria-pressed={rated === 'helpful'}
              onClick={() => {
                playClick('click');
                setRated('helpful');
                void rateConcept(conceptKey, 'helpful');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition ${
                rated === 'helpful' ? tc.badgeSuccess : `${tc.btnSecondary}`
              }`}
            >
              <ThumbsUp size={12} aria-hidden="true" />
              <span>{rated === 'helpful' ? 'Marked helpful' : 'Helpful'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playClick('click');
                setOpen(false);
                void rateConcept(conceptKey, 'not_a_concept');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-[#991b1b] bg-[#fee2e2]/85 hover:bg-[#fee2e2] border border-[#fca5a5] cursor-pointer transition"
            >
              <ThumbsDown size={12} aria-hidden="true" />
              <span>Not a concept (hide)</span>
            </button>
          </div>
          <Popover.Arrow className="fill-current opacity-20" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
};

// A3 In-Lesson Quick Check Widget
const InlineQuickCheckWidget: React.FC<{ check: ChatQuickCheck }> = ({ check }) => {
  const { activeTheme, runQuickCheck } = useStudy();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [textAnswer, setTextAnswer] = useState('');
  const [result, setResult] = useState<{ correct: boolean; feedback: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const tc = getThemeClasses(activeTheme);

  const handleSubmit = async () => {
    setBusy(true);
    const res = await runQuickCheck({
      note_id: check.noteId,
      node_id: check.nodeId,
      course: check.courseTag,
      concept: check.concept,
      question: check.question,
      expected_answer: check.expectedAnswer,
      ...(check.questionType === 'mcq'
        ? { selected_index: selectedIdx ?? undefined, answer_index: check.answerIndex }
        : { student_answer: textAnswer }),
    });
    setBusy(false);
    if (res) setResult({ correct: res.correct, feedback: res.feedback });
  };

  return (
    <div className={`${tc.card} p-3.5 space-y-2.5`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`${tc.badgeAccent} px-2 py-0.5 text-[11px]`}>Quick check · {check.concept}</span>
      </div>
      <p className="text-sm font-bold">{check.question}</p>
      {check.questionType === 'mcq' && check.options ? (
        <div className="space-y-1.5">
          {check.options.map((opt, idx) => (
            <button
              key={idx}
              type="button"
              disabled={Boolean(result)}
              onClick={() => setSelectedIdx(idx)}
              className={`w-full text-left px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer transition ${
                selectedIdx === idx ? tc.btnPrimary : tc.cardSoft
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      ) : (
        <input
          type="text"
          disabled={Boolean(result)}
          value={textAnswer}
          onChange={(e) => setTextAnswer(e.target.value)}
          placeholder="Type your answer…"
          className={`${tc.input} w-full px-3 py-2 text-xs`}
        />
      )}
      {!result ? (
        <button
          type="button"
          disabled={busy || (check.questionType === 'mcq' ? selectedIdx === null : !textAnswer.trim())}
          onClick={handleSubmit}
          className={`${tc.btnGreen} px-3.5 py-1.5 text-xs cursor-pointer disabled:opacity-45`}
        >
          {busy ? 'Checking…' : 'Check answer'}
        </button>
      ) : (
        <p
          className={`text-xs font-semibold p-2.5 rounded-lg ${
            result.correct ? 'bg-[#dcfce7] text-[#115e32]' : 'bg-[#fef3c7] text-[#78350f]'
          }`}
        >
          {result.correct ? '✓ ' : '• '}
          {result.feedback}
        </p>
      )}
    </div>
  );
};

// A3 Visual Widget (bar/line/pie/timeline/flow/sanitized svg)
const InlineVisualWidget: React.FC<{ visual: ChatVisual }> = ({ visual }) => {
  const { activeTheme } = useStudy();
  const tc = getThemeClasses(activeTheme);

  return (
    <div className={`${tc.card} p-3.5 space-y-2`}>
      <p className="font-bold text-xs sm:text-sm">{visual.title}</p>
      {visual.kind === 'svg' && visual.svg ? (
        <div
          className="overflow-x-auto max-h-64 rounded-lg bg-white p-2 border border-black/10"
          dangerouslySetInnerHTML={{ __html: visual.svg }}
        />
      ) : visual.kind === 'timeline' && visual.items ? (
        <ol className="space-y-1.5 pl-3 border-l-2 border-current/25">
          {visual.items.map((it, idx) => (
            <li key={idx} className="text-xs">
              <strong>{it.label}:</strong> {it.detail}
            </li>
          ))}
        </ol>
      ) : visual.kind === 'flow' && visual.nodes ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {visual.nodes.map((n, i) => (
            <React.Fragment key={n.id}>
              <span className={`${tc.badgeAccent} px-2.5 py-1`}>{n.label}</span>
              {i < visual.nodes!.length - 1 && <span aria-hidden="true">→</span>}
            </React.Fragment>
          ))}
        </div>
      ) : visual.labels && visual.series?.[0] ? (
        <div className="space-y-1.5">
          {visual.labels.map((lbl, idx) => {
            const val = visual.series![0].values[idx] ?? 0;
            const max = Math.max(1, ...visual.series![0].values);
            return (
              <div key={lbl} className="space-y-0.5 text-xs">
                <div className="flex justify-between font-semibold">
                  <span>{lbl}</span>
                  <span className="tabular-nums">{val}</span>
                </div>
                <div className={`${tc.progressTrack} h-2 w-full`}>
                  <div className={`${tc.progressFill} h-full`} style={{ width: `${Math.round((val / max) * 100)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
      {visual.caption && <p className={`text-[11px] ${tc.muted}`}>{visual.caption}</p>}
    </div>
  );
};

// A3 Inline Practice Quiz Widget (writes graded results back into BKT mastery + roadmap priorities)
const InlineChatQuizWidget: React.FC<{ quiz: ChatInlineQuiz }> = ({ quiz }) => {
  const { activeTheme, activeCourse, refreshCourseAndProgress } = useStudy();
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [savedScore, setSavedScore] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const tc = getThemeClasses(activeTheme);
  const visibleQuestions = quiz.questions.slice(0, 3);
  const allPicked = visibleQuestions.length > 0 && visibleQuestions.every((_, i) => picks[i] !== undefined);

  const handleSaveMastery = async () => {
    if (!activeCourse || !allPicked || saving || savedScore) return;
    setSaving(true);
    try {
      const payloadQs = visibleQuestions.map((q, idx) => ({
        id: q.id || `q_${idx + 1}`,
        concept: quiz.topic || activeCourse.title,
        type: 'mcq',
        difficulty: 2,
        question: q.question,
        options: q.options,
        answer_index: q.answerIndex,
        explanation: q.explanation || '',
      }));
      const answers = visibleQuestions.map((_, i) => picks[i]);
      const res = await Api.gradeChatQuiz(activeCourse.title, quiz.topic || activeCourse.title, payloadQs, answers);
      setSavedScore(`${res.score}/${res.total} (${res.percent}%) — Mastery updated!`);
      void refreshCourseAndProgress(activeCourse.id);
    } catch {
      setSavedScore('Recorded locally');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`${tc.card} p-3.5 space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold flex items-center gap-1.5">
          <Sparkles size={13} aria-hidden="true" />
          Inline practice quiz: {quiz.topic}
        </p>
        {savedScore && <span className={`${tc.badgeSuccess} px-2 py-0.5 text-[11px]`}>{savedScore}</span>}
      </div>
      {visibleQuestions.map((q, qi) => {
        const chosen = picks[qi];
        return (
          <div key={qi} className="space-y-1.5">
            <p className="text-xs font-bold">
              {qi + 1}. {q.question}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {q.options.map((opt, oi) => {
                const isPicked = chosen === oi;
                const isRight = oi === q.answerIndex;
                const cls =
                  chosen !== undefined && isRight
                    ? 'bg-[#dcfce7] text-[#115e32] border border-[#16a34a] rounded-lg'
                    : isPicked && !isRight
                    ? 'bg-[#fee2e2] text-[#7f1d1d] border border-[#dc2626] rounded-lg'
                    : tc.cardSoft;
                return (
                  <button
                    key={oi}
                    type="button"
                    disabled={Boolean(savedScore)}
                    onClick={() => setPicks((prev) => ({ ...prev, [qi]: oi }))}
                    className={`${cls} px-2.5 py-1.5 text-left text-xs font-semibold cursor-pointer`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {chosen !== undefined && q.explanation && (
              <p className={`text-[11px] ${tc.muted}`}>{q.explanation}</p>
            )}
          </div>
        );
      })}
      {allPicked && !savedScore && (
        <button
          type="button"
          disabled={saving}
          onClick={handleSaveMastery}
          className={`${tc.btnGreen} px-3.5 py-1.5 text-xs cursor-pointer disabled:opacity-50`}
        >
          {saving ? 'Updating mastery…' : 'Save score to mastery profile'}
        </button>
      )}
    </div>
  );
};

// A3 Inline Flashcards Deck Widget
const InlineChatFlashcardsWidget: React.FC<{ deck: ChatInlineFlashcards }> = ({ deck }) => {
  const { activeTheme, setCourseTab } = useStudy();
  const [flippedIdx, setFlippedIdx] = useState<Record<number, boolean>>({});
  const tc = getThemeClasses(activeTheme);
  return (
    <div className={`${tc.card} p-3.5 space-y-2.5`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold">New flashcards: {deck.topic} ({deck.cards.length})</p>
        <button
          type="button"
          onClick={() => setCourseTab('cards')}
          className="text-xs font-bold underline cursor-pointer"
        >
          Open deck →
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {deck.cards.slice(0, 4).map((c, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => setFlippedIdx((p) => ({ ...p, [idx]: !p[idx] }))}
            className={`${tc.cardSoft} p-2.5 text-left text-xs cursor-pointer`}
          >
            <p className="text-[10px] font-bold opacity-65 uppercase">
              {flippedIdx[idx] ? 'Answer' : 'Question (tap to flip)'}
            </p>
            <p className="font-semibold mt-0.5">{flippedIdx[idx] ? c.back : c.front}</p>
          </button>
        ))}
      </div>
    </div>
  );
};

export const StudyChatPanel: React.FC = () => {
  const {
    activeTheme,
    activeCourse,
    chatMode,
    setChatMode,
    models,
    selectedModel,
    setSelectedModel,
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
    startFeynmanCheck,
    rateMessage,
    rateConcept,
    openCitation,
    setReadingDrawerOpen,
    addCustomNote,
    toggleBookmark,
    isBookmarked,
    reducedMotion,
    playClick,
  } = useStudy();

  const [draft, setDraft] = useState('');
  const [expandedStudentMsgs, setExpandedStudentMsgs] = useState<Record<string, boolean>>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [folderDraft, setFolderDraft] = useState('');
  const [selectionPill, setSelectionPill] = useState<{
    text: string;
    top: number;
    left: number;
    placeAbove: boolean;
  } | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const selectionPillRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const tc = getThemeClasses(activeTheme);
  const enabledFileCount = activeCourse ? activeCourse.files.filter((f) => f.enabled).length : 0;

  const prevMsgCountRef = useRef(activeCourse?.messages.length ?? 0);

  useEffect(() => {
    const container = messagesContainerRef.current;
    const msgCount = activeCourse?.messages.length ?? 0;
    const addedOrTyping = msgCount > prevMsgCountRef.current || isTyping;
    prevMsgCountRef.current = msgCount;
    if (!container) return;

    // On desktop/tablet where the pane is internally scrollable, scroll ONLY inside the pane
    // so the outer page never slips the course title half-under the sticky header (B-09).
    const style = window.getComputedStyle(container);
    const isInternalScroll =
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      container.scrollHeight > container.clientHeight + 2;

    if (isInternalScroll) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    } else if (addedOrTyping) {
      endRef.current?.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }, [activeCourse?.messages.length, isTyping, reducedMotion]);

  // Item #16: Manual text-selection floating pill inside assistant bubbles
  const clearSelectionPill = (clearNative = false) => {
    setSelectionPill(null);
    if (clearNative && typeof window !== 'undefined') {
      window.getSelection()?.removeAllRanges();
    }
  };

  const evaluateAssistantSelection = () => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelectionPill(null);
      return;
    }
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 2 || text.length > 500) {
      setSelectionPill(null);
      return;
    }
    const findBubble = (node: Node | null): HTMLElement | null => {
      let el: Node | null = node;
      while (el) {
        if (el instanceof HTMLElement && el.dataset.assistantBubble === 'true') return el;
        el = el.parentNode;
      }
      return null;
    };
    const anchorBubble = findBubble(sel.anchorNode);
    const focusBubble = findBubble(sel.focusNode);
    if (!anchorBubble || !focusBubble) {
      setSelectionPill(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSelectionPill(null);
      return;
    }
    const vw = window.innerWidth;
    const centerX = rect.left + rect.width / 2;
    const halfMargin = Math.min(220, vw / 2 - 8);
    const clampedLeft = vw < 520 ? vw / 2 : Math.max(halfMargin, Math.min(vw - halfMargin, centerX));
    const placeAbove = rect.top > 136;
    const top = placeAbove
      ? Math.max(120, rect.top - 10)
      : Math.min(window.innerHeight - 96, Math.max(76, rect.bottom + 10));
    setSelectionPill({ text, top, left: clampedLeft, placeAbove });
  };

  useEffect(() => {
    if (!selectionPill) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearSelectionPill(true);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (selectionPillRef.current && target && selectionPillRef.current.contains(target)) {
        return;
      }
      setSelectionPill(null);
    };
    const onViewportChange = () => setSelectionPill(null);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, { passive: true });
    const container = messagesContainerRef.current;
    container?.addEventListener('scroll', onViewportChange, { passive: true });
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange);
      container?.removeEventListener('scroll', onViewportChange);
    };
  }, [selectionPill]);

  if (!activeCourse) return null;

  const latestCompanionId = [...activeCourse.messages]
    .reverse()
    .find((m) => m.sender === 'companion')?.id;
  const hasReasoningModel = models.some((m) => m.id === 'reasoning');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || isTyping) return;
    sendMessage(draft);
    setDraft('');
  };

  const renderConceptLeaf = (conceptKey: string, label: string, reactKey: string) => (
    <ConceptChipPopover key={reactKey} conceptKey={conceptKey} label={label} inline />
  );

  const renderCitationLeaf = (seg: ChatSegment, reactKey: string) => (
    <button
      key={reactKey}
      type="button"
      onClick={() => seg.citationId && openCitation(seg.citationId)}
      className={tc.citationPill}
      title="Open highlighted passage in your class reading"
    >
      <BookOpenCheck size={12} aria-hidden="true" />
      <span>{seg.content}</span>
    </button>
  );

  return (
    <div className="space-y-4 min-w-0 w-full">
      {/* Grounding info bar + A3 Chat History / New Chat */}
      <div className={`${tc.cardSoft} px-4 py-3 space-y-2.5`}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-sm">
            <ThemeIcon theme={activeTheme} name="reading" size={20} />
            <span>
              Answering from{' '}
              <strong>
                {enabledFileCount} active handout{enabledFileCount === 1 ? '' : 's'}
              </strong>
              . Tap any highlighted term for a quick explanation.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              aria-expanded={historyOpen}
              className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
            >
              <History size={13} aria-hidden="true" />
              <span>Chats ({chatSessions.length})</span>
            </button>
            <button
              type="button"
              onClick={startNewChatSession}
              className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
            >
              <MessageSquarePlus size={13} aria-hidden="true" />
              <span>New chat</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playClick('click');
                setReadingDrawerOpen(true);
              }}
              className={`${tc.btnSecondary} px-3 py-1.5 text-xs cursor-pointer`}
            >
              Readings ({activeCourse.files.length})
            </button>
          </div>
        </div>

        {/* A3 Collapsible Chat History & Folder Tagging */}
        {historyOpen && (
          <div className="pt-2.5 border-t border-black/10 space-y-2">
            {chatSessions.length === 0 ? (
              <p className={`text-xs ${tc.muted}`}>No saved chat history yet—ask your first question below.</p>
            ) : (
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {chatSessions.map((session) => {
                  const isCurrent = session.id === activeSessionId;
                  return (
                    <div
                      key={session.id}
                      className={`px-3 py-2 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs ${
                        isCurrent ? tc.btnPrimary : 'bg-white/75 border border-black/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectChatSession(session.id)}
                        className="text-left font-bold truncate flex-1 cursor-pointer"
                      >
                        {session.title || session.id}
                        {session.folder && (
                          <span className="ml-2 opacity-80 font-normal">[{session.folder}]</span>
                        )}
                      </button>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          aria-label={`Folder for ${session.title}`}
                          placeholder="Folder…"
                          value={isCurrent ? folderDraft : session.folder || ''}
                          onChange={(e) => setFolderDraft(e.target.value)}
                          onBlur={(e) => {
                            if (e.target.value !== (session.folder || '')) {
                              updateChatFolder(session.id, e.target.value.trim() || null);
                            }
                          }}
                          className="w-24 px-2 py-0.5 rounded bg-white text-[#18181b] text-[11px] border border-black/20"
                        />
                        <Folder size={12} aria-hidden="true" className="opacity-70" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* A3 Session Checklist & Goal Reached Banner */}
      {activeChecklist && activeChecklist.items.length > 0 && (
        <section className={`${tc.card} p-4 space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-sm">Session Checklist: {activeChecklist.goalTitle}</p>
            <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs tabular-nums`}>
              {activeChecklist.items.filter((i) => i.done).length}/{activeChecklist.items.length} done
            </span>
          </div>
          <ul className="space-y-1.5">
            {activeChecklist.items.map((step) => (
              <li key={step.id} className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <button
                  type="button"
                  onClick={() => updateChecklistStep(step.id, { done: !step.done })}
                  className="inline-flex items-center gap-2 text-left cursor-pointer"
                >
                  {step.done ? (
                    <CheckCircle2 size={16} className="text-[#15803d] shrink-0" />
                  ) : (
                    <Circle size={16} className="opacity-45 shrink-0" />
                  )}
                  <span className={step.done ? 'line-through opacity-75' : 'font-medium'}>{step.title}</span>
                </button>
                {step.pendingConfirm && !step.done && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateChecklistStep(step.id, { action: 'confirm' })}
                      className={`${tc.btnGreen} px-2 py-0.5 text-[11px] cursor-pointer`}
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => updateChecklistStep(step.id, { action: 'reject' })}
                      className={`${tc.btnSecondary} px-2 py-0.5 text-[11px] cursor-pointer`}
                    >
                      Not yet
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>

          {activeChecklist.goalReached && !activeChecklist.confirmed && (
            <div className="p-3 rounded-xl bg-[#dcfce7] text-[#115e32] flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <span>{activeChecklist.bannerMessage || 'Session goal reached! Save lesson summary?'}</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => confirmSessionGoal(true)}
                  className={`${tc.btnGreen} px-3 py-1 text-xs cursor-pointer`}
                >
                  Confirm &amp; save
                </button>
                <button
                  type="button"
                  onClick={() => confirmSessionGoal(false)}
                  className={`${tc.btnSecondary} px-3 py-1 text-xs cursor-pointer`}
                >
                  Keep studying
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Chat Messages Container (single page scroll below 768px or <= 540px height) */}
      <div
        ref={messagesContainerRef}
        onMouseUp={() => window.setTimeout(evaluateAssistantSelection, 10)}
        onKeyUp={() => window.setTimeout(evaluateAssistantSelection, 10)}
        onTouchEnd={() => window.setTimeout(evaluateAssistantSelection, 20)}
        className={`${tc.card} aero-chat-messages-pane p-4 sm:p-6 space-y-5`}
        aria-live="polite"
        aria-label="Study conversation"
      >
        {activeCourse.messages.length === 0 && !isTyping && (
          <div className="py-8 text-center space-y-3 max-w-lg mx-auto">
            <div className="inline-flex items-center justify-center">
              <ThemeIcon theme={activeTheme} name="sparkle" size={32} />
            </div>
            <h3 className={`${tc.heading} text-xl`}>Ready to explore {activeCourse.title}!</h3>
            <p className={`text-sm ${tc.muted}`}>
              Tap one of the suggested starter prompts below—or type any question in plain English.
            </p>
          </div>
        )}

        {activeCourse.messages.map((msg) => {
          const isStudent = msg.sender === 'student';
          const plainText = msg.segments.map((s) => s.content).join('');
          const bookmarked = isBookmarked('answer', msg.id);
          const isMissingPlaceholder =
            !isStudent &&
            (msg.id.endsWith('-missing') ||
              /^No answer was saved for this question yet\b/i.test(plainText.trim()));
          const isLongStudentMsg = isStudent && plainText.length > 500;
          const isStudentExpanded = Boolean(expandedStudentMsgs[msg.id]);

          return (
            <motion.div
              key={msg.id}
              initial={reducedMotion ? false : { opacity: 0, transform: 'translateY(8px)' }}
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className={`flex flex-col ${isStudent ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-full sm:max-w-[85ch] min-w-0 ${
                  isStudent
                    ? 'aero-student-bubble rounded-3xl rounded-br-md px-4 py-3 text-white bg-gradient-to-b from-[#1e96e0] to-[#0569b8] shadow-md'
                    : `${tc.cardSoft} px-4 sm:px-5 py-4 space-y-3 w-full`
                }`}
              >
                {!isStudent && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                      <ThemeIcon theme={activeTheme} name="sparkle" size={16} />
                      {msg.mode === 'coach' ? 'Step-by-Step Coach' : 'Direct Explanation'}
                    </span>

                    <div className="flex items-center gap-2">
                      {/* A3 Hallucination / Grounding badge */}
                      {msg.hallucinationCheck && (
                        <span
                          title={msg.hallucinationCheck.summary}
                          className={`px-2 py-0.5 text-[11px] inline-flex items-center gap-1 ${
                            msg.hallucinationCheck.status === 'verified'
                              ? tc.badgeSuccess
                              : msg.hallucinationCheck.status === 'warning'
                              ? tc.badgeWarn
                              : tc.badge
                          }`}
                        >
                          {msg.hallucinationCheck.status === 'warning' ? (
                            <AlertTriangle size={11} aria-hidden="true" />
                          ) : (
                            <ShieldCheck size={11} aria-hidden="true" />
                          )}
                          {msg.hallucinationCheck.status === 'verified'
                            ? 'Source-verified'
                            : msg.hallucinationCheck.status === 'warning'
                            ? 'Check sources'
                            : 'Partially grounded'}
                        </span>
                      )}
                      {msg.timestamp && <span className={tc.muted}>{msg.timestamp}</span>}
                    </div>
                  </div>
                )}

                <div className={isLongStudentMsg && !isStudentExpanded ? 'relative max-h-44 overflow-hidden' : undefined}>
                  <div
                    data-assistant-bubble={!isStudent ? 'true' : undefined}
                    lang={detectContentLang(plainText)}
                    className="aero-chat-prose text-sm sm:text-base leading-relaxed min-w-0 break-words"
                  >
                    <ChatRichMessage
                      segments={msg.segments}
                      renderConcept={renderConceptLeaf}
                      renderCitation={renderCitationLeaf}
                    />
                  </div>
                  {isLongStudentMsg && !isStudentExpanded && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0569b8] via-[#0569b8]/85 to-transparent"
                    />
                  )}
                </div>

                {isLongStudentMsg && (
                  <button
                    type="button"
                    aria-expanded={isStudentExpanded}
                    onClick={() =>
                      setExpandedStudentMsgs((prev) => ({ ...prev, [msg.id]: !isStudentExpanded }))
                    }
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-white/95 underline underline-offset-4 hover:text-white cursor-pointer"
                  >
                    {isStudentExpanded ? (
                      <>
                        <ChevronUp size={13} aria-hidden="true" />
                        <span>Show less</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown size={13} aria-hidden="true" />
                        <span>Show more</span>
                      </>
                    )}
                  </button>
                )}

                {/* A3 Visuals */}
                {msg.visuals && msg.visuals.length > 0 && (
                  <div className="space-y-2">
                    {msg.visuals.map((v, vi) => (
                      <InlineVisualWidget key={vi} visual={v} />
                    ))}
                  </div>
                )}

                {/* A3 In-Lesson Quick Check */}
                {msg.quickCheck && <InlineQuickCheckWidget check={msg.quickCheck} />}

                {/* A3 Inline Quiz */}
                {msg.inlineQuiz && <InlineChatQuizWidget quiz={msg.inlineQuiz} />}

                {/* A3 Inline Flashcards */}
                {msg.inlineFlashcards && <InlineChatFlashcardsWidget deck={msg.inlineFlashcards} />}

                {/* Inline Study Roadmap Widget */}
                {msg.inlineRoadmap && msg.inlineRoadmap.nodes.length > 0 && (
                  <div className={`${tc.cardSoft} p-3.5 space-y-2 border border-[#0284c7]/30`}>
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span>Study Roadmap: {msg.inlineRoadmap.topic}</span>
                      <span className={`${tc.badgeAccent} px-2 py-0.5 text-[10px]`}>
                        {msg.inlineRoadmap.nodes.length} lessons
                      </span>
                    </div>
                    <ol className="space-y-1 text-xs list-decimal list-inside">
                      {msg.inlineRoadmap.nodes.slice(0, 8).map((n, ni) => (
                        <li key={ni} className="truncate">
                          {n.week_number ? <strong className="mr-1">W{n.week_number}:</strong> : null}
                          {n.title}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {/* Inline Knowledge Dot-Map Widget */}
                {msg.inlineDotMap && msg.inlineDotMap.nodes.length > 0 && (
                  <div className={`${tc.cardSoft} p-3.5 space-y-2 border border-[#16a34a]/30`}>
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span>Concept Map: {msg.inlineDotMap.topic}</span>
                      <span className={`${tc.badgeSuccess} px-2 py-0.5 text-[10px]`}>
                        {msg.inlineDotMap.nodes.length} nodes · {msg.inlineDotMap.edges.length} links
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.inlineDotMap.nodes.slice(0, 12).map((n) => (
                        <span key={n.id} className={`${tc.badge} px-2.5 py-0.5 text-[11px]`}>
                          {n.title}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Socratic Ladder Quick Actions (Coach Mode, latest reply) */}
                {!isStudent && !isMissingPlaceholder && msg.mode === 'coach' && msg.id === latestCompanionId && !isTyping && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1" role="group" aria-label="Socratic coaching actions">
                    <button
                      type="button"
                      onClick={() => sendMessage('Give me a hint for the next step without spoiling the full answer.', 'coach')}
                      className={`${tc.btnSecondary} px-2.5 py-1 text-xs cursor-pointer`}
                    >
                      💡 Give me a hint
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft('My attempt: ')}
                      className={`${tc.btnSecondary} px-2.5 py-1 text-xs cursor-pointer`}
                    >
                      ✅ Check my try
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMessage('Reveal full solution step by step now.', 'direct')}
                      className={`${tc.btnSecondary} px-2.5 py-1 text-xs cursor-pointer`}
                    >
                      🔓 Reveal full solution
                    </button>
                  </div>
                )}

                {/* A3 Lesson Completed Banner */}
                {msg.lessonCompleted && (
                  <div className="p-3 rounded-xl bg-[#dcfce7] text-[#115e32] text-xs space-y-1">
                    <p className="font-bold">✓ Lesson completed: {msg.lessonCompleted.lessonTitle}</p>
                    {msg.lessonCompleted.nextConcept && (
                      <p>
                        Up next: <strong>{msg.lessonCompleted.nextConcept}</strong> —{' '}
                        {msg.lessonCompleted.nextWhy}
                      </p>
                    )}
                  </div>
                )}

                {msg.followUpQuestion && (
                  <div className="aero-chat-prose p-3 rounded-xl text-sm font-medium bg-[#e7f7ef] border border-[#7adca4] text-[#0c4a26]">
                    <ChatTextSegment text={msg.followUpQuestion} />
                  </div>
                )}

                {msg.concepts && msg.concepts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1" aria-label="Tap a key term to explore">
                    <span className={`text-xs font-bold ${tc.muted}`}>Key ideas:</span>
                    {msg.concepts.map((key, cIdx) => (
                      <span
                        key={key}
                        className="inline-flex items-center gap-0.5 rounded-full bg-white/70 border border-[#72c6f4]/55 pr-1"
                      >
                        <ConceptChipPopover
                          conceptKey={key}
                          label={key}
                          inline={false}
                          tourTarget={msg.id === latestCompanionId && cIdx === 0 ? 'first-concept-chip' : undefined}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            playClick('click');
                            void rateConcept(key, 'not_a_concept');
                          }}
                          aria-label={`Not a concept — hide "${key}"`}
                          title="Not a concept (hide)"
                          className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#52606d] hover:text-[#991b1b] hover:bg-[#fee2e2] cursor-pointer transition"
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Item #18 & D-07: Chat flow controls under latest finished assistant reply (interrupted placeholders show ONLY Retry) */}
                {!isStudent && (msg.id === latestCompanionId || isMissingPlaceholder) && !isTyping && (
                  <div
                    role="group"
                    aria-label="Follow-up study actions"
                    data-tour="chat-flow-controls"
                    className="flex flex-wrap items-center gap-2 pt-2 border-t border-black/10"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        playClick('click');
                        retryLastReply();
                      }}
                      className={`${tc.btnSecondary} inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer`}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                    {!isMissingPlaceholder && hasReasoningModel && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick('click');
                          retryLastReply('reasoning');
                        }}
                        className={`${tc.btnSecondary} inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer`}
                      >
                        <Brain size={13} aria-hidden="true" />
                        <span>Try Reasoning</span>
                      </button>
                    )}
                    {!isMissingPlaceholder && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick('click');
                          sendMessage('Make 3 flashcards from your last answer.');
                        }}
                        className={`${tc.btnPrimary} inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer`}
                      >
                        <Layers size={13} aria-hidden="true" />
                        <span>Make 3 Flashcards</span>
                      </button>
                    )}
                    {!isMissingPlaceholder && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick('pop');
                          const topic = msg.concepts?.[0] || activeChecklist?.goalTitle || activeCourse.title;
                          startFeynmanCheck(topic);
                        }}
                        className={`${tc.btnGreen} inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer`}
                      >
                        <GraduationCap size={13} aria-hidden="true" />
                        <span>Feynman Check</span>
                      </button>
                    )}
                  </div>
                )}

                {!isStudent && !isMissingPlaceholder && (
                  <div
                    className="flex flex-wrap items-center gap-2 pt-1"
                    data-tour={msg.id === latestCompanionId ? 'chat-feedback-actions' : undefined}
                  >
                    <SpeakButton text={plainText} label="Listen" />

                    <button
                      type="button"
                      data-tour={msg.id === latestCompanionId ? 'message-save-note-btn' : undefined}
                      onClick={() => {
                        const firstSnippet = plainText
                          .replace(/```[\s\S]*?```/g, ' ')
                          .replace(/^[#>*\-\s]+/gm, '')
                          .replace(/[*_`]/g, '')
                          .replace(/\s+/g, ' ')
                          .trim();
                        const fallbackTitle =
                          firstSnippet.length > 52
                            ? `${firstSnippet.slice(0, 50).replace(/\s+\S*$/, '').trim()}…`
                            : firstSnippet || `${activeCourse.title} Note`;
                        const title = msg.concepts?.[0] || fallbackTitle;
                        // Whole answer, Markdown kept: the Bookmarks card renders it (server caps notes at 10k chars)
                        addCustomNote(title, plainText.slice(0, 10000), 'Saved from Study Chat');
                      }}
                      className={`${tc.btnSecondary} inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer`}
                    >
                      <BookmarkPlus size={13} aria-hidden="true" />
                      <span>Save note</span>
                    </button>

                    <button
                      type="button"
                      data-tour={msg.id === latestCompanionId ? 'bookmark-answer-btn' : undefined}
                      aria-pressed={bookmarked}
                      onClick={() =>
                        toggleBookmark(
                          'answer',
                          msg.id,
                          {
                            title: msg.concepts?.[0] || `${activeCourse.title} Companion Answer`,
                            preview: plainText.slice(0, 320),
                          },
                          activeCourse.title
                        )
                      }
                      className={`${
                        bookmarked ? tc.btnPrimary : tc.btnSecondary
                      } inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer`}
                    >
                      <Bookmark size={13} aria-hidden="true" />
                      <span>{bookmarked ? 'Bookmarked' : 'Bookmark'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => rateMessage(msg.id, 'up')}
                      aria-label="Mark explanation as helpful"
                      aria-pressed={msg.helpful === 'up'}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        msg.helpful === 'up' ? tc.badgeSuccess : 'hover:bg-black/5 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <ThumbsUp size={13} aria-hidden="true" />
                      <span>Helpful</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => rateMessage(msg.id, 'down')}
                      aria-label="Ask for simpler explanation next time"
                      aria-pressed={msg.helpful === 'down'}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        msg.helpful === 'down' ? tc.badgeWarn : 'hover:bg-black/5 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <ThumbsDown size={13} aria-hidden="true" />
                      <span>Make simpler</span>
                    </button>
                    {msg.routeInfo && (
                      <span
                        tabIndex={0}
                        title={`Model details: ${msg.routeInfo.route} · ${msg.routeInfo.model}${msg.routeInfo.fallback_used ? ' (fallback)' : ''}`}
                        aria-label={`Model details: ${msg.routeInfo.route}, ${msg.routeInfo.model}`}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ml-auto cursor-help ${tc.muted} hover:bg-black/5`}
                      >
                        <Info size={12} aria-hidden="true" />
                        <span>Details</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
              {isStudent && msg.timestamp && (
                <span className={`text-xs mt-1 px-1 ${tc.muted}`}>You · {msg.timestamp}</span>
              )}
            </motion.div>
          );
        })}

        {isTyping && (
          <div className={`${tc.cardSoft} inline-flex flex-wrap items-center gap-3 px-4 py-3 text-sm font-medium`}>
            <ThemeIcon theme={activeTheme} name="sparkle" size={16} />
            <span>{enabledFileCount > 0 ? 'Checking your class notes…' : 'Thinking…'}</span>
            <button
              type="button"
              onClick={() => {
                playClick('click');
                stopGenerating();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#fee2e2] text-[#991b1b] border border-[#fca5a5] hover:bg-[#fecaca] cursor-pointer transition"
            >
              <Square size={11} className="fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Item #16: Floating manual text-selection action pill for assistant replies (portaled to body to avoid fixed-position ancestor traps) */}
      {selectionPill &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={selectionPillRef}
            role="toolbar"
            aria-label="Actions for selected text"
            data-selection-popover="true"
            style={{
              top: `${selectionPill.top}px`,
              left: `${selectionPill.left}px`,
              transform: selectionPill.placeAbove ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
            }}
            className={`fixed z-[75] ${tc.popover} w-max max-w-[calc(100vw-1rem)] px-2.5 py-1.5 flex flex-wrap items-center justify-center gap-1.5 shadow-xl`}
          >
            <button
              type="button"
              onClick={() => {
                const sel = selectionPill.text;
                playClick('click');
                clearSelectionPill(true);
                sendMessage(`Explain "${sel}" simply with an example.`);
              }}
              className={`${tc.btnPrimary} px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1 cursor-pointer`}
            >
              <Sparkles size={12} aria-hidden="true" />
              <span>Explain</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const sel = selectionPill.text;
                playClick('pop');
                addCustomNote(sel.slice(0, 60), sel, 'Chat selection');
                clearSelectionPill(true);
              }}
              className={`${tc.btnGreen} px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1 cursor-pointer`}
            >
              <BookmarkPlus size={12} aria-hidden="true" />
              <span>Save to Bookmarks</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const sel = selectionPill.text;
                playClick('click');
                clearSelectionPill(true);
                sendMessage(`Make one flashcard for "${sel}".`);
              }}
              className={`${tc.btnSecondary} px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1 cursor-pointer`}
            >
              <span>Make Flashcard</span>
            </button>
            <button
              type="button"
              onClick={() => clearSelectionPill(true)}
              aria-label="Close selection toolbar"
              className="w-7 h-7 rounded-full hover:bg-black/8 inline-flex items-center justify-center cursor-pointer"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>,
          document.body,
        )}

      {/* Starter prompts */}
      <div className="flex flex-wrap gap-2" aria-label="Quick question ideas">
        {activeCourse.starterPrompts.map((prompt, pIdx) => (
          <button
            key={prompt}
            type="button"
            disabled={isTyping}
            data-tour={pIdx === 0 ? 'suggested-prompt-0' : undefined}
            onClick={() => sendMessage(prompt)}
            className={`${tc.btnSecondary} px-3.5 py-2 text-xs sm:text-sm text-left max-w-full whitespace-normal cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Composer (direct child of StudyChatPanel so sticky bottom dock works across full mobile scroll) */}
      <form
        data-tour="chat-ask-area"
        onSubmit={handleSubmit}
        className={`${tc.card} aero-mobile-composer-dock p-3 sm:p-4 space-y-2.5 sm:space-y-3`}
      >
          <label htmlFor="study-chat-input" className="sr-only">
            Ask a question about {activeCourse.title}
          </label>
          <div className="flex gap-2.5 items-end">
            <textarea
              id="study-chat-input"
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder={`Ask anything about ${activeCourse.title}…`}
              className={`${tc.input} flex-1 min-w-0 px-3.5 py-2.5 text-base resize-none focus:outline-none`}
            />
            {isTyping ? (
              <button
                type="button"
                onClick={() => {
                  playClick('click');
                  stopGenerating();
                }}
                className="hit-target px-5 py-3 rounded-full inline-flex items-center gap-2 text-sm sm:text-base font-bold bg-[#fee2e2] text-[#991b1b] border border-[#f87171] hover:bg-[#fecaca] shadow-sm cursor-pointer transition"
              >
                <Square size={14} className="fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim()}
                className={`${tc.btnPrimary} hit-target px-5 py-3 inline-flex items-center gap-2 text-sm sm:text-base cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                <span>Ask</span>
                <Send size={16} aria-hidden="true" />
              </button>
            )}
          </div>

          {draft.length > 2000 && (
            <div className="flex items-center justify-between gap-2 px-1 text-xs font-semibold tabular-nums" aria-live="polite">
              <span className={draft.length > 4500 ? 'text-[#b45309]' : tc.muted}>
                {draft.length > 4500
                  ? 'Very long message — shorter questions get faster, clearer answers.'
                  : 'Long message'}
              </span>
              <span className={draft.length > 4500 ? 'text-[#b45309] font-bold' : tc.muted}>
                {draft.length.toLocaleString()} characters
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="How should Study Companion reply?">
              <span className={`text-xs font-bold ${tc.muted}`}>Reply style:</span>
              <button
                type="button"
                onClick={() => {
                  playClick('click');
                  setChatMode('direct');
                }}
                aria-pressed={chatMode === 'direct'}
                className={`px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                  chatMode === 'direct' ? tc.btnPrimary : tc.btnSecondary
                }`}
              >
                Explain simply
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick('click');
                  setChatMode('coach');
                }}
                aria-pressed={chatMode === 'coach'}
                className={`px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                  chatMode === 'coach' ? tc.btnPrimary : tc.btnSecondary
                }`}
              >
                Coach step-by-step
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold">
                <span className={tc.muted}>Model:</span>
                <select
                  aria-label="Choose AI model route"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className={`${tc.input} px-2.5 py-1 text-xs font-semibold`}
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <p className={`text-xs ${tc.muted} hidden sm:block`}>
                {chatMode === 'coach'
                  ? 'Guides you with short hints & check-ins'
                  : 'Clear, straight explanation right away'}
              </p>
            </div>
          </div>
        </form>
    </div>
  );
};
