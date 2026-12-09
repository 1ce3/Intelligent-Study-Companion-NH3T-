import React, { useState, useEffect } from 'react';
import {
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  Sparkles,
  CalendarClock,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { Api, type BeRecallCheckResult } from '../../api/client';
import { getThemeClasses } from '../../utils/themeTokens';
import type { Flashcard } from '../../data/mockStudyData';
import { SpeakButton } from '../common/SpeakButton';

function formatNextReview(iso?: string | null): string {
  if (!iso) return 'Due now';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Due now';
  if (ts <= Date.now()) return 'Due today';
  const diffDays = Math.ceil((ts - Date.now()) / 86_400_000);
  if (diffDays === 1) return 'Next review: Tomorrow';
  return `Next review: ${new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

export const FlashcardsPanel: React.FC = () => {
  const {
    activeTheme,
    activeCourse,
    reviewFlashcardSm2,
    loadDueFlashcards,
    generateReview,
    toggleBookmark,
    isBookmarked,
    setCourseTab,
    sendMessage,
    playClick,
    celebrate,
  } = useStudy();

  const [deckMode, setDeckMode] = useState<'all' | 'due'>('all');
  const [dueCards, setDueCards] = useState<Flashcard[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [generatingDeck, setGeneratingDeck] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [typedMode, setTypedMode] = useState(false);
  const [typedDraft, setTypedDraft] = useState('');
  const [typedCheck, setTypedCheck] = useState<BeRecallCheckResult | null>(null);
  const [checkingTyped, setCheckingTyped] = useState(false);

  const activeCourseIdRef = React.useRef<string | null>(activeCourse?.id ?? null);
  activeCourseIdRef.current = activeCourse?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    setIndex(0);
    setFlipped(false);
    setGenError(null);
    if (activeCourse) {
      loadDueFlashcards(activeCourse.title).then((due) => {
        if (!cancelled) setDueCards(due);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [activeCourse?.id, activeCourse?.flashcards.length, loadDueFlashcards]);

  if (!activeCourse) return null;
  const tc = getThemeClasses(activeTheme);

  const handleGenerateFromFiles = async () => {
    if (generatingDeck) return;
    const targetCourseId = activeCourse.id;
    const targetCourseTitle = activeCourse.title;
    setGenError(null);
    setGeneratingDeck(true);
    try {
      const res = await generateReview('flashcards', 8);
      if (activeCourseIdRef.current !== targetCourseId) return;
      if (res.error) {
        setGenError(res.error);
      } else {
        const refreshed = await loadDueFlashcards(targetCourseTitle);
        if (activeCourseIdRef.current !== targetCourseId) return;
        setDueCards(refreshed);
        setIndex(0);
        setFlipped(false);
      }
    } finally {
      if (activeCourseIdRef.current === targetCourseId) {
        setGeneratingDeck(false);
      }
    }
  };

  const allCards = activeCourse.flashcards;
  const cards = deckMode === 'due' ? dueCards : allCards;
  const safeIndex = index < cards.length ? index : 0;
  const card = cards[safeIndex];
  const masteredCount = allCards.filter((c) => c.status === 'got-it').length;

  // A0 Empty State when notebook has zero flashcards
  if (allCards.length === 0) {
    return (
      <div data-tour="flashcards-workspace" className={`${tc.card} max-w-xl mx-auto p-8 text-center space-y-4`}>
        <h2 className={`${tc.heading} text-2xl`}>No flashcards in {activeCourse.title} yet</h2>
        <p className={`text-sm sm:text-base ${tc.muted} leading-relaxed`}>
          Generate spaced-repetition flashcards directly from your uploaded files &amp; notes, or ask Study Chat for custom cards.
        </p>
        {genError && (
          <p role="alert" className="text-xs font-semibold text-[#b91c1c]">
            {genError}
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={generatingDeck}
            onClick={() => void handleGenerateFromFiles()}
            className={`${tc.btnPrimary} hit-target px-5 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer`}
          >
            <Sparkles size={15} aria-hidden="true" />
            {generatingDeck ? 'Generating cards…' : 'Generate from my files'}
          </button>
          <button
            type="button"
            onClick={() => {
              setCourseTab('chat');
              sendMessage(`Make flashcards for ${activeCourse.title}`);
            }}
            className={`${tc.btnSecondary} hit-target px-5 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer`}
          >
            Ask Study Chat
          </button>
        </div>
      </div>
    );
  }

  const handleFlip = () => {
    playClick('flip');
    setFlipped((f) => !f);
  };

  const handleCheckTypedAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!card || !typedDraft.trim() || checkingTyped) return;
    setCheckingTyped(true);
    try {
      const res = await Api.checkRecallAnswer(typedDraft.trim(), card.back);
      setTypedCheck(res);
      setFlipped(true);
    } catch {
      setFlipped(true);
    } finally {
      setCheckingTyped(false);
    }
  };

  const step = (dir: -1 | 1) => {
    if (!cards.length) return;
    playClick('click');
    setFlipped(false);
    setTypedDraft('');
    setTypedCheck(null);
    setIndex((prev) => (prev + dir + cards.length) % cards.length);
  };

  const grade = async (rating: 'again' | 'hard' | 'good' | 'easy') => {
    if (!flipped || !card || ratingBusy) return;
    setRatingBusy(true);
    await reviewFlashcardSm2(card.id, rating);
    const refreshedDue = await loadDueFlashcards(activeCourse.title);
    setDueCards(refreshedDue);
    setRatingBusy(false);

    if ((rating === 'good' || rating === 'easy') && masteredCount + 1 >= allCards.length) {
      celebrate();
    }
    setFlipped(false);
    setTypedDraft('');
    setTypedCheck(null);
    window.setTimeout(() => {
      if (deckMode === 'due') {
        setIndex(0);
      } else {
        setIndex((prev) => (prev + 1) % Math.max(1, cards.length));
      }
    }, 120);
  };

  return (
    <div data-tour="flashcards-workspace" className="max-w-4xl mx-auto space-y-5">
      {/* Deck switcher (All vs Due Today) & progress */}
      <div className={`${tc.cardSoft} px-4 py-3 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-center gap-1.5" role="group" aria-label="Filter flashcard deck">
          <button
            type="button"
            aria-pressed={deckMode === 'due'}
            onClick={() => {
              playClick('click');
              setDeckMode('due');
              setIndex(0);
              setFlipped(false);
            }}
            className={`px-3 py-1.5 text-xs font-bold cursor-pointer ${
              deckMode === 'due' ? tc.btnPrimary : tc.btnSecondary
            }`}
          >
            Due today ({dueCards.length})
          </button>
          <button
            type="button"
            aria-pressed={deckMode === 'all'}
            onClick={() => {
              playClick('click');
              setDeckMode('all');
              setIndex(0);
              setFlipped(false);
            }}
            className={`px-3 py-1.5 text-xs font-bold cursor-pointer ${
              deckMode === 'all' ? tc.btnPrimary : tc.btnSecondary
            }`}
          >
            All cards ({allCards.length})
          </button>
          <button
            type="button"
            aria-pressed={typedMode}
            onClick={() => {
              playClick('click');
              setTypedMode((v) => !v);
              setTypedDraft('');
              setTypedCheck(null);
            }}
            className={`px-3 py-1.5 text-xs font-bold cursor-pointer ${
              typedMode ? tc.btnGreen : tc.btnSecondary
            }`}
          >
            {typedMode ? 'Typed recall: ON' : 'Type answer'}
          </button>
          <button
            type="button"
            disabled={generatingDeck}
            onClick={() => void handleGenerateFromFiles()}
            className={`${tc.btnSecondary} px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer`}
            title="Generate additional flashcards from your uploaded readings and notes"
          >
            <Sparkles size={12} aria-hidden="true" />
            {generatingDeck ? 'Generating…' : '+ From files'}
          </button>
        </div>

        <div className="flex items-center gap-3 flex-1 max-w-[220px]">
          <div className={`${tc.progressTrack} h-2.5 flex-1`}>
            <div
              className={`${tc.progressFill} h-full transition-[width] duration-300`}
              style={{ width: `${Math.round((masteredCount / allCards.length) * 100)}%` }}
            />
          </div>
          <span className="text-xs font-bold tabular-nums shrink-0">
            {masteredCount}/{allCards.length} solid
          </span>
        </div>
      </div>

      {genError && (
        <div role="alert" className="px-4 py-2.5 rounded-2xl bg-[#fee2e2] border border-[#fca5a5] text-xs font-semibold text-[#991b1b]">
          {genError}
        </div>
      )}

      {/* Due deck empty state */}
      {!card ? (
        <div className={`${tc.card} p-8 text-center space-y-3`}>
          <h3 className={`${tc.heading} text-xl`}>All caught up on due cards!</h3>
          <p className={`text-sm ${tc.muted}`}>
            Your spaced review queue is clear for today. Switch to All cards to review ahead.
          </p>
          <button
            type="button"
            onClick={() => setDeckMode('all')}
            className={`${tc.btnPrimary} hit-target px-4 py-2 text-sm cursor-pointer`}
          >
            Practice all {allCards.length} cards
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between px-1 text-xs font-bold">
            <span className="tabular-nums">
              Card {safeIndex + 1} of {cards.length}
            </span>
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1 ${tc.muted}`}>
                <CalendarClock size={13} aria-hidden="true" />
                {formatNextReview(card.nextReviewAt)}
              </span>
              <button
                type="button"
                aria-pressed={isBookmarked('flashcard', card.id)}
                onClick={() =>
                  toggleBookmark(
                    'flashcard',
                    card.id,
                    { title: card.front, preview: card.back, front: card.front, back: card.back },
                    activeCourse.title
                  )
                }
                className={`${
                  isBookmarked('flashcard', card.id) ? tc.btnPrimary : tc.btnSecondary
                } px-2.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer`}
              >
                <Bookmark size={12} aria-hidden="true" />
                <span>{isBookmarked('flashcard', card.id) ? 'Bookmarked' : 'Bookmark'}</span>
              </button>
            </div>
          </div>

          {/* Typed Active Recall Input (0-token /api/recall/check-answer) */}
          {typedMode && !flipped && (
            <form onSubmit={handleCheckTypedAnswer} className={`${tc.cardSoft} p-3.5 flex flex-wrap gap-2 items-center`}>
              <input
                type="text"
                value={typedDraft}
                onChange={(e) => setTypedDraft(e.target.value)}
                placeholder="Type what you remember before flipping…"
                aria-label="Type your flashcard recall answer"
                className={`${tc.input} flex-1 min-w-[200px] px-3 py-2 text-sm`}
              />
              <button
                type="submit"
                disabled={!typedDraft.trim() || checkingTyped}
                className={`${tc.btnPrimary} px-4 py-2 text-xs cursor-pointer disabled:opacity-50`}
              >
                {checkingTyped ? 'Checking…' : 'Check & flip'}
              </button>
            </form>
          )}
          {typedMode && typedCheck && flipped && (
            <div
              className={`rounded-2xl px-4 py-2.5 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
                typedCheck.is_correct ? 'bg-[#dcfce7] text-[#14532d]' : 'bg-[#fef3c7] text-[#78350f]'
              }`}
            >
              <span>
                {typedCheck.is_correct ? '✓ Strong recall match!' : 'Close — compare your answer with the card above.'}{' '}
                {typedCheck.feedback || ''}
              </span>
              <span className="tabular-nums opacity-80">
                Match: {Math.round((typedCheck.similarity || 0) * 100)}%
              </span>
            </div>
          )}

          {/* 3D Flip Card */}
          <div className="flip-scene">
            <div
              role="button"
              tabIndex={0}
              aria-pressed={flipped}
              aria-label={
                flipped
                  ? `Answer: ${card.back}. Press Space or click to flip back to question.`
                  : `Question: ${card.front}. Press Space or click to reveal answer.`
              }
              onClick={handleFlip}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  handleFlip();
                }
              }}
              className={`flip-card-inner cursor-pointer select-none ${flipped ? 'is-flipped' : ''}`}
            >
              {/* Front Face */}
              <div
                aria-hidden={flipped}
                className={`flip-card-face ${tc.card} p-6 sm:p-8 flex flex-col justify-between`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`${tc.badgeAccent} px-3 py-1 text-xs`}>Question</span>
                    <SpeakButton
                      text={card.front}
                      resetKey={`${card.id}-front-${flipped}`}
                      stopPropagation
                    />
                  </div>
                  <span
                    className={`${
                      card.status === 'got-it'
                        ? tc.badgeSuccess
                        : card.status === 'learning'
                        ? tc.badgeWarn
                        : tc.badge
                    } px-3 py-1 text-xs`}
                  >
                    {card.status === 'got-it'
                      ? 'Solid'
                      : card.status === 'learning'
                      ? 'Practicing'
                      : 'New card'}
                  </span>
                </div>

                <div className="my-6 text-center space-y-3">
                  <h3 className={`${tc.heading} text-xl sm:text-2xl leading-snug`}>{card.front}</h3>
                  {card.hint && <p className={`${tc.muted} text-sm`}>Hint: {card.hint}</p>}
                </div>

                <div className="flex items-center justify-between text-xs font-semibold opacity-80">
                  <span>{card.sourceLabel}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <RotateCw size={14} aria-hidden="true" />
                    Click or press Space to flip
                  </span>
                </div>
              </div>

              {/* Back Face */}
              <div
                aria-hidden={!flipped}
                className={`flip-card-face flip-card-back ${tc.card} p-6 sm:p-8 flex flex-col justify-between ring-2 ring-[#2cb67d]/50`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`${tc.badgeSuccess} px-3 py-1 text-xs`}>Answer</span>
                    <SpeakButton
                      text={card.back}
                      resetKey={`${card.id}-back-${flipped}`}
                      stopPropagation
                    />
                  </div>
                  <span className={`text-xs font-semibold ${tc.muted}`}>
                    {card.intervalDays ? `Interval: ${card.intervalDays}d` : card.sourceLabel}
                  </span>
                </div>

                <div className="my-6 text-center">
                  <p className="text-lg sm:text-xl font-bold leading-relaxed">{card.back}</p>
                </div>

                <div className="text-center text-xs font-semibold opacity-75">
                  Rate how easily you remembered it to schedule your next review.
                </div>
              </div>
            </div>
          </div>

          {/* Spaced-review 4-Button Rating Bar + Prev/Next */}
          <div className="space-y-3">
            {!flipped && (
              <p className={`text-center text-xs font-semibold ${tc.muted}`}>
                Flip the card first to rate how well you knew it.
              </p>
            )}

            <div className="grid grid-cols-4 gap-2" role="group" aria-label="Rate flashcard recall">
              <button
                type="button"
                disabled={!flipped || ratingBusy}
                onClick={() => grade('again')}
                className={`${tc.btnSecondary} hit-target py-2.5 px-2 text-xs sm:text-sm font-bold text-[#b91c1c] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                Again
              </button>
              <button
                type="button"
                disabled={!flipped || ratingBusy}
                onClick={() => grade('hard')}
                className={`${tc.btnSecondary} hit-target py-2.5 px-2 text-xs sm:text-sm font-bold text-[#9a3412] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                Hard
              </button>
              <button
                type="button"
                disabled={!flipped || ratingBusy}
                onClick={() => grade('good')}
                className={`${tc.btnPrimary} hit-target py-2.5 px-2 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                Good
              </button>
              <button
                type="button"
                disabled={!flipped || ratingBusy}
                onClick={() => grade('easy')}
                className={`${tc.btnGreen} hit-target py-2.5 px-2 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                Easy
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => step(-1)}
                aria-label="Previous flashcard"
                className={`${tc.btnSecondary} hit-target px-4 py-2 inline-flex items-center gap-1.5 text-sm cursor-pointer`}
              >
                <ChevronLeft size={16} aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                aria-label="Next flashcard"
                className={`${tc.btnSecondary} hit-target px-4 py-2 inline-flex items-center gap-1.5 text-sm cursor-pointer`}
              >
                <span>Next</span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
