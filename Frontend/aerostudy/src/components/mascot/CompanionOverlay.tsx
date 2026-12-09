import React, { useEffect, useState, useCallback, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { motion } from 'motion/react';
import {
  HelpCircle,
  Bell,
  X,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Zap,
  Map,
  Compass,
  Play,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { MascotCharacter, MASCOT_META } from './MascotCharacters';
import type { HelpTopicId } from '../../data/tutorialSteps';

interface SpotlightRect {
  key: string;
  top: number;
  left: number;
  width: number;
  height: number;
}

interface HelpGroup {
  id: 'getting-started' | 'study-tools' | 'planning-progress';
  title: string;
  items: { id: HelpTopicId; label: string; desc: string }[];
}

const HELP_MENU_GROUPS: HelpGroup[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    items: [
      { id: 'notebook', label: 'Add a course notebook', desc: 'Spotlight the create notebook flow' },
      { id: 'sources', label: 'Upload & manage class sources', desc: 'PDFs, DOCX, TXT, move & view original' },
      { id: 'roadmap-builder', label: 'Build roadmap from files', desc: 'Preview, edit & save lessons + pace status' },
      { id: 'board', label: 'Notebook Board & Roadmap', desc: 'Tools, roadmap & notebook instructions' },
      { id: 'dashboard', label: 'Customize Today Dashboard', desc: 'Show, hide & reorder home cards' },
      { id: 'settings', label: 'Settings & Confidence (1–5)', desc: 'Personalize style, free time & confidence' },
    ],
  },
  {
    id: 'study-tools',
    title: 'Study Tools',
    items: [
      { id: 'chat-notes', label: 'Study Chat & saving notes', desc: 'Suggested prompts & saving key ideas' },
      { id: 'review-recall', label: 'Review & quick recall', desc: 'MCQ, T/F, short answer, pre-lesson & history' },
      { id: 'flashcards-sm2', label: 'SM-2 Flashcard review', desc: 'Again / Hard / Good / Easy + Due today deck' },
      { id: 'bookmarks', label: 'Unified Bookmarks', desc: 'Notes, saved answers, quiz items, cards & sources' },
      { id: 'graph', label: 'Knowledge Graph', desc: 'How topics & saved notes connect' },
      { id: 'recommendations', label: 'Recommended reading', desc: 'Verified external articles & videos per course' },
      { id: 'feedback', label: 'Send feedback & answer ratings', desc: 'Rate replies with thumbs so your companion adapts' },
    ],
  },
  {
    id: 'planning-progress',
    title: 'Planning & Progress',
    items: [
      { id: 'streaks-reminders', label: 'Streaks, heatmap & reminders', desc: '28-day activity & upcoming study alerts' },
      { id: 'calendar', label: 'Weekly Plan', desc: 'Drag-and-drop, deadlines & missed reschedule' },
      { id: 'google-calendar', label: 'Google Calendar sync', desc: 'Connect & push sessions to Google Calendar' },
      { id: 'community', label: 'Community note sharing', desc: 'Share cheat sheets & save classmates’ notes' },
      { id: 'avatar', label: 'Study Avatar picker', desc: 'Pick face, accessory, top & badge color' },
      { id: 'data-export', label: 'Download my data (JSON)', desc: 'Export a portable backup of everything' },
    ],
  },
];

const TOTAL_HELP_ITEMS = HELP_MENU_GROUPS.reduce((sum, g) => sum + g.items.length, 0);

interface CompanionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tucked?: boolean;
  onToggleTuck?: () => void;
}

const CompanionSheetDialog: React.FC<CompanionSheetProps> = ({
  open,
  onOpenChange,
  tucked,
  onToggleTuck,
}) => {
  const {
    activeTheme,
    savedTutorial,
    startTutorial,
    resumeTutorial,
    startHelpSpotlight,
    tutorialActive,
    endTutorial,
    setNav,
    courses,
    dueFlashcardsCount,
    reminders,
    reducedMotion,
    playClick,
  } = useStudy();

  const [openGroups, setOpenGroups] = useState<Record<HelpGroup['id'], boolean>>({
    'getting-started': true,
    'study-tools': false,
    'planning-progress': false,
  });
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      if (document.activeElement instanceof HTMLElement && !document.activeElement.closest('[data-modal-layer="true"]')) {
        openerRef.current = document.activeElement;
      }
    }
  }, [open]);

  const tc = getThemeClasses(activeTheme);
  const meta = MASCOT_META.aero;

  const closeSheet = () => onOpenChange(false);

  const toggleGroup = (id: HelpGroup['id']) => {
    playClick('click');
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const topReminder = courses.length > 0 ? reminders[0] : undefined;
  const topReminderBadge = topReminder
    ? (() => {
        const dayLabel =
          topReminder.daysUntil <= 0
            ? 'Today'
            : topReminder.daysUntil === 1
            ? 'Tomorrow'
            : `In ${topReminder.daysUntil}d`;
        const matchedTime = topReminder.time || topReminder.message?.match(/\b\d{1,2}:\d{2}\b/)?.[0] || '';
        return matchedTime ? `${dayLabel} · ${matchedTime}` : dayLabel;
      })()
    : null;

  const liveReminderText =
    courses.length === 0
      ? 'Ready to add your first course notebook?'
      : dueFlashcardsCount > 0
      ? `${dueFlashcardsCount} SM-2 flashcards are due for a quick review!`
      : 'Everything looks calm—tap any topic below for a guided spotlight.';

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (next) playClick('pop');
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[78] bg-[#062238]/25 backdrop-blur-[1.5px]" />
        <Dialog.Content
          data-modal-layer="true"
          data-companion-sheet="true"
          onCloseAutoFocus={(e) => {
            const opener = openerRef.current;
            if (opener && opener.isConnected) {
              e.preventDefault();
              opener.focus();
              return;
            }
            const fallback = document.querySelector<HTMLElement>('[data-companion-trigger="true"]');
            if (fallback) {
              e.preventDefault();
              fallback.focus();
            }
          }}
          className="fixed right-0 top-0 bottom-0 z-[79] w-full max-w-sm flex flex-col bg-[#effaff]/96 backdrop-blur-xl border-l-2 border-[#75c5ed] shadow-2xl text-[#0a2538] focus:outline-none"
        >
          {/* Fixed Sheet Header with Visible × Close */}
          <div className="shrink-0 px-4 py-3.5 border-b border-[#8fd1f4]/60 flex items-center justify-between gap-2 bg-white/60">
            <div className="flex items-center gap-2.5 min-w-0">
              <MascotCharacter
                theme="aero"
                mood="talking"
                size={42}
                reducedMotion={reducedMotion}
              />
              <div className="min-w-0">
                <Dialog.Title className="aero-heading font-bold text-base leading-tight truncate">
                  {meta.name}
                </Dialog.Title>
                <Dialog.Description className={`text-xs ${tc.muted} truncate`}>
                  {meta.role}
                </Dialog.Description>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleTuck && (
                <button
                  type="button"
                  onClick={() => {
                    playClick('click');
                    onToggleTuck();
                  }}
                  className={`${tc.btnSecondary} px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1 cursor-pointer`}
                  title={tucked ? 'Show floating Aqua Buddy badge' : 'Tuck Aqua Buddy to right edge'}
                >
                  {tucked ? (
                    <>
                      <ChevronLeft size={12} aria-hidden="true" />
                      <span>Pin badge</span>
                    </>
                  ) : (
                    <>
                      <span>Tuck</span>
                      <ChevronRight size={12} aria-hidden="true" />
                    </>
                  )}
                </button>
              )}
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={`Close ${meta.name} panel`}
                  className={`${tc.btnSecondary} w-9 h-9 flex items-center justify-center shrink-0 cursor-pointer`}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
          </div>

          {/* Single Scrolling Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3.5">
            {tutorialActive && (
              <div className="rounded-2xl bg-[#fef3c7] border border-[#f59e0b]/60 p-3 space-y-2 text-xs text-[#78350f]">
                <p className="font-bold">A guided tour is currently active.</p>
                <p>Finish or leave the guide first to browse help freely.</p>
                <button
                  type="button"
                  onClick={() => {
                    playClick('click');
                    endTutorial(false);
                  }}
                  className={`${tc.btnPrimary} px-3 py-1.5 text-xs cursor-pointer`}
                >
                  Leave &amp; save guide
                </button>
              </div>
            )}

            {savedTutorial && !tutorialActive && (
              <button
                type="button"
                onClick={() => {
                  closeSheet();
                  resumeTutorial();
                }}
                className={`${tc.btnPrimary} w-full px-3 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer`}
              >
                <Play size={13} aria-hidden="true" />
                Resume {savedTutorial.variant === 'quick' ? 'Quick' : 'Detailed'} Guide (Step{' '}
                {savedTutorial.stepIndex + 1})
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  closeSheet();
                  startTutorial('quick');
                }}
                className={`${tc.btnPrimary} px-3 py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer`}
              >
                <Zap size={13} aria-hidden="true" />
                Quick Guide
              </button>
              <button
                type="button"
                onClick={() => {
                  closeSheet();
                  startTutorial('detailed');
                }}
                className={`${tc.btnGreen} px-3 py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer`}
              >
                <Map size={13} aria-hidden="true" />
                Detailed Guide
              </button>
            </div>

            <div className={`${tc.cardSoft} p-3 space-y-2`}>
              <p className="text-xs font-bold flex items-center gap-1.5">
                <Bell size={13} aria-hidden="true" />
                Gentle reminder
              </p>
              {topReminder && topReminderBadge ? (
                <div className="flex flex-wrap items-center gap-2 text-xs leading-snug">
                  <span
                    className={`${
                      topReminder.urgency === 'high' ? tc.badgeWarn : tc.badgeAccent
                    } px-2 py-0.5 text-[11px] font-bold shrink-0 tabular-nums`}
                  >
                    {topReminderBadge}
                  </span>
                  <strong className="font-bold min-w-0 break-words">{topReminder.title}</strong>
                </div>
              ) : (
                <p className="text-xs leading-snug">{liveReminderText}</p>
              )}
              <button
                type="button"
                onClick={() => {
                  closeSheet();
                  if (courses.length === 0) startHelpSpotlight('notebook');
                  else if (dueFlashcardsCount > 0) setNav('course', 'cards');
                  else setNav('plan');
                }}
                className={`${tc.btnSecondary} px-3 py-1.5 text-xs cursor-pointer`}
              >
                {courses.length === 0
                  ? 'Show me how'
                  : dueFlashcardsCount > 0
                  ? 'Jump to due flashcards'
                  : 'Open Weekly Plan'}
              </button>
            </div>

            {/* Collapsible 3-Group Spotlight Help Menu (19 features) */}
            <div className="space-y-2">
              <p className="text-xs font-bold flex items-center gap-1.5">
                <HelpCircle size={13} aria-hidden="true" />
                Point out a feature ({TOTAL_HELP_ITEMS}):
              </p>
              <div className="space-y-2">
                {HELP_MENU_GROUPS.map((group) => {
                  const isOpen = openGroups[group.id];
                  return (
                    <div
                      key={group.id}
                      className="rounded-2xl bg-white/75 border border-[#9ad4f2]/70 overflow-hidden"
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleGroup(group.id)}
                        className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-extrabold text-[#072236] hover:bg-white/90 cursor-pointer transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span>{group.title}</span>
                          <span className={`${tc.badge} px-1.5 py-0 text-[10px] tabular-nums`}>
                            {group.items.length}
                          </span>
                        </span>
                        <ChevronDown
                          size={14}
                          aria-hidden="true"
                          className={`text-[#28506b] shrink-0 ${
                            reducedMotion ? '' : 'transition-transform duration-150'
                          } ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </button>

                      {isOpen && (
                        <div className="px-2 pb-2 space-y-1.5 border-t border-[#9ad4f2]/40 pt-1.5">
                          {group.items.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                closeSheet();
                                startHelpSpotlight(item.id);
                              }}
                              className="w-full px-2.5 py-2 rounded-xl bg-white/85 hover:bg-[#e4f5ff] border border-[#bde2f7]/70 text-left transition-colors cursor-pointer"
                            >
                              <p className="text-xs font-bold leading-snug">{item.label}</p>
                              <p className={`text-[11px] leading-snug ${tc.muted}`}>{item.desc}</p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

/** Compact mobile top-bar Aqua Buddy launcher (< 768px) — prevents bottom-right overlap on narrow screens */
export const CompanionHeaderTrigger: React.FC = () => {
  const {
    user,
    tutorialActive,
    savedTutorial,
    mascotMood,
    courses,
    dueFlashcardsCount,
    reminders,
    reducedMotion,
    playClick,
  } = useStudy();

  const [menuOpen, setMenuOpen] = useState(false);

  if (!user) return null;

  const meta = MASCOT_META.aero;
  const hasAttention = Boolean(
    savedTutorial || reminders.length > 0 || dueFlashcardsCount > 0 || courses.length === 0
  );

  return (
    <div className="md:hidden shrink-0 relative group">
      <button
        type="button"
        data-companion-trigger="true"
        aria-expanded={menuOpen}
        aria-label={
          tutorialActive
            ? `${meta.name} — Finish or leave the guide first`
            : `Open ${meta.name} companion help and reminders`
        }
        title={
          tutorialActive
            ? 'Finish or leave the guide first'
            : `${meta.name} guides & reminders`
        }
        onClick={() => {
          playClick('pop');
          setMenuOpen(true);
        }}
        className={`aero-companion-header-btn relative w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95 ${
          tutorialActive ? 'ring-2 ring-[#f59e0b]' : ''
        }`}
      >
        {hasAttention && (
          <span
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#f59e0b] border-2 border-white"
            aria-hidden="true"
          />
        )}
        <MascotCharacter
          theme="aero"
          mood={mascotMood}
          size={28}
          reducedMotion={reducedMotion}
        />
      </button>
      {tutorialActive && (
        <span
          role="tooltip"
          className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity absolute right-0 top-11 z-[75] whitespace-nowrap rounded-xl bg-[#072236] text-white text-[11px] font-bold px-2.5 py-1 shadow-lg"
        >
          Finish or leave the guide first
        </span>
      )}

      <CompanionSheetDialog
        open={menuOpen}
        onOpenChange={setMenuOpen}
      />
    </div>
  );
};

export const CompanionOverlay: React.FC = () => {
  const {
    activeTheme,
    user,
    tutorialActive,
    currentTutorialStep,
    tutorialStepIndex,
    tutorialSteps,
    savedTutorial,
    tutorialLeaveReason,
    mascotMood,
    recoverCurrentStep,
    nextTutorialStep,
    prevTutorialStep,
    endTutorial,
    readingDrawerOpen,
    newNotebookOpen,
    courses,
    dueFlashcardsCount,
    reminders,
    reducedMotion,
    playClick,
    companionTucked: tucked,
    setCompanionTucked: setTucked,
  } = useStudy();

  const [rects, setRects] = useState<SpotlightRect[]>([]);
  const [avoidRects, setAvoidRects] = useState<SpotlightRect[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasOpenModal, setHasOpenModal] = useState(false);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [autoTucked, setAutoTucked] = useState(false);
  const [confirmLeaveTour, setConfirmLeaveTour] = useState(false);
  const [nudgeActive, setNudgeActive] = useState(false);
  const [popoverHeight, setPopoverHeight] = useState(250);

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const nudgeTimerRef = useRef<number | null>(null);

  const tc = getThemeClasses(activeTheme);
  const meta = MASCOT_META.aero;

  const findActiveElements = useCallback((): { key: string; el: HTMLElement }[] => {
    if (!currentTutorialStep) return [];
    const targetNames =
      currentTutorialStep.targets && currentTutorialStep.targets.length > 0
        ? currentTutorialStep.targets
        : [currentTutorialStep.target];

    const found: { key: string; el: HTMLElement }[] = [];
    for (const name of targetNames) {
      const el = document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
      if (el) {
        const b = el.getBoundingClientRect();
        if (b.width > 0 && b.height > 0) found.push({ key: name, el });
      }
    }

    if (found.length === 0 && currentTutorialStep.fallbackTarget) {
      const fb = document.querySelector<HTMLElement>(
        `[data-tour="${currentTutorialStep.fallbackTarget}"]`
      );
      if (fb) {
        const b = fb.getBoundingClientRect();
        if (b.width > 0 && b.height > 0) found.push({ key: currentTutorialStep.fallbackTarget, el: fb });
      }
    }
    return found;
  }, [currentTutorialStep]);

  const measureTargets = useCallback(() => {
    if (!tutorialActive || !currentTutorialStep) {
      setRects([]);
      setAvoidRects([]);
      return;
    }
    const elements = findActiveElements();
    if (elements.length === 0) {
      setRects([]);
      setAvoidRects([]);
      return;
    }
    const pad = 8;
    const toRect = (key: string, b: DOMRect): SpotlightRect | null => {
      const top = Math.max(4, b.top - pad);
      const left = Math.max(4, b.left - pad);
      const right = Math.min(window.innerWidth - 4, b.right + pad);
      const bottom = Math.min(window.innerHeight - 4, b.bottom + pad);
      const width = right - left;
      const height = bottom - top;
      if (width <= 2 || height <= 2) return null;
      return { key, top, left, width, height };
    };
    const spotlights = elements
      .map(({ key, el }) => toRect(key, el.getBoundingClientRect()))
      .filter((r): r is SpotlightRect => r !== null);
    const avoids = elements
      .map(({ key, el }) => {
        const avoidContainer = el.closest<HTMLElement>('[data-tour-avoid="true"]');
        return toRect(key, (avoidContainer ?? el).getBoundingClientRect());
      })
      .filter((r): r is SpotlightRect => r !== null);
    setRects(spotlights);
    setAvoidRects(avoids);
  }, [currentTutorialStep, findActiveElements, tutorialActive]);

  // Measure popover real height for safe viewport clamping
  useEffect(() => {
    const node = popoverRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect?.height;
      if (h && h > 80) setPopoverHeight(Math.ceil(h));
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [tutorialActive, currentTutorialStep?.id, confirmLeaveTour]);

  // Move focus cleanly on step change
  useEffect(() => {
    setConfirmLeaveTour(false);
    setNudgeActive(false);
    if (!tutorialActive || !currentTutorialStep) return;

    const focusTimer = window.setTimeout(() => {
      const modalOpen = Boolean(
        document.querySelector('[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"]')
      );
      if (!modalOpen && stepHeadingRef.current) {
        stepHeadingRef.current.focus({ preventScroll: true });
      }
    }, 110);

    return () => window.clearTimeout(focusTimer);
  }, [tutorialActive, currentTutorialStep?.id]);

  const triggerDimmedNudge = useCallback(() => {
    playClick('click');
    setNudgeActive(false);
    window.requestAnimationFrame(() => setNudgeActive(true));
    if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
    nudgeTimerRef.current = window.setTimeout(() => setNudgeActive(false), 1200);
  }, [playClick]);

  // Multi-target observer + dimmed backdrop click guard + Esc layering
  useEffect(() => {
    if (!tutorialActive || !currentTutorialStep) {
      setRects([]);
      setAvoidRects([]);
      return;
    }

    let observer: ResizeObserver | null = null;
    const observed = new Set<HTMLElement>();

    const attachObservers = () => {
      if (typeof ResizeObserver === 'undefined') return;
      if (!observer) observer = new ResizeObserver(() => measureTargets());
      for (const { el } of findActiveElements()) {
        if (!observed.has(el)) {
          observer.observe(el);
          observed.add(el);
        }
      }
    };

    const initialFind = window.setTimeout(() => {
      const els = findActiveElements();
      const first = els[0]?.el;
      if (first) {
        const b = first.getBoundingClientRect();
        if (b.top < 96 || b.bottom > window.innerHeight - 130) {
          first.scrollIntoView({ behavior: 'auto', block: 'center' });
        }
        attachObservers();
      }
      window.requestAnimationFrame(measureTargets);
    }, 60);

    const interval = window.setInterval(() => {
      attachObservers();
      measureTargets();
    }, 220);

    window.addEventListener('resize', measureTargets);
    window.addEventListener('scroll', measureTargets, true);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const hasOpenLayer = Boolean(
        document.querySelector(
          '[role="dialog"][data-state="open"], [data-radix-popper-content-wrapper], [data-modal-layer="true"]'
        )
      );
      if (hasOpenLayer) return;
      e.preventDefault();
      setConfirmLeaveTour((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(initialFind);
      window.clearInterval(interval);
      observer?.disconnect();
      window.removeEventListener('resize', measureTargets);
      window.removeEventListener('scroll', measureTargets, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [currentTutorialStep, findActiveElements, measureTargets, tutorialActive]);

  // Capture clicks outside ALL spotlight cutouts (multi-target safe, never blocks popover/TesterBar/modals!)
  useEffect(() => {
    if (!tutorialActive || !currentTutorialStep || rects.length === 0) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        popoverRef.current?.contains(target) ||
        target.closest('[data-tester-bar="true"]') ||
        target.closest('[data-radix-popper-content-wrapper]') ||
        target.closest('[data-modal-layer="true"]') ||
        target.closest('[data-sonner-toaster]') ||
        target.closest('header') ||
        target.closest('[data-companion-trigger="true"]')
      ) {
        return;
      }
      const x = e.clientX;
      const y = e.clientY;
      const insideAny = rects.some(
        (r) => x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height
      );
      if (!insideAny) {
        e.preventDefault();
        e.stopPropagation();
        triggerDimmedNudge();
      }
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [currentTutorialStep, rects, triggerDimmedNudge, tutorialActive]);

  useEffect(() => {
    return () => {
      if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
    };
  }, []);

  // Track open mobile nav drawer so tour cards never cover an open navigation menu (A-18)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const checkNav = () => {
      setNavMenuOpen(Boolean(document.querySelector('[data-mobile-nav-open="true"]')));
    };
    checkNav();
    const mo = new MutationObserver(checkNav);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  // Auto-tuck floating desktop pill whenever an interactive control sits behind the bottom-right corner (D-03, B-23)
  useEffect(() => {
    if (typeof window === 'undefined' || tutorialActive || tucked) {
      setAutoTucked(false);
      return;
    }
    const checkOverlap = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 768) {
        setAutoTucked(false);
        return;
      }
      const pillW = vw >= 1024 ? 215 : 108;
      const pillH = 60;
      const pillRight = vw - (vw >= 1024 ? 20 : 16);
      const pillLeft = pillRight - pillW;
      const pillBottom = vh - (vw >= 1024 ? 20 : 16);
      const pillTop = pillBottom - pillH;

      const main = document.getElementById('main-content');
      if (!main) {
        setAutoTucked(false);
        return;
      }
      const controls = main.querySelectorAll<HTMLElement>(
        'button, a[href], input, textarea, select, [role="button"]'
      );
      let overlaps = false;
      for (let i = 0; i < controls.length; i++) {
        const el = controls[i];
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.bottom < pillTop || r.top > pillBottom || r.right < pillLeft || r.left > pillRight) {
          continue;
        }
        overlaps = true;
        break;
      }
      setAutoTucked(overlaps);
    };

    const rafCheck = () => window.requestAnimationFrame(checkOverlap);
    rafCheck();
    window.addEventListener('scroll', rafCheck, { passive: true });
    window.addEventListener('resize', rafCheck);
    const mo = new MutationObserver(rafCheck);
    const main = document.getElementById('main-content');
    if (main) mo.observe(main, { childList: true, subtree: true });
    return () => {
      window.removeEventListener('scroll', rafCheck);
      window.removeEventListener('resize', rafCheck);
      mo.disconnect();
    };
  }, [tutorialActive, tucked]);

  // Auto-yield floating desktop badge when any modal dialog or drawer is open
  useEffect(() => {
    if (typeof document === 'undefined' || tutorialActive) {
      setHasOpenModal(false);
      return;
    }
    const checkOpenDialog = () => {
      const dialogs = document.querySelectorAll('[role="dialog"][data-state="open"]');
      let modalOpen = false;
      dialogs.forEach((el) => {
        // Ignore Radix Popovers and Aqua Buddy's own right-edge sheet
        if (
          !el.closest('[data-radix-popper-content-wrapper]') &&
          !el.hasAttribute('data-companion-sheet')
        ) {
          modalOpen = true;
        }
      });
      setHasOpenModal(modalOpen);
    };
    checkOpenDialog();
    const mo = new MutationObserver(checkOpenDialog);
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-state', 'role'],
    });
    return () => mo.disconnect();
  }, [tutorialActive]);

  const shouldYield = readingDrawerOpen || newNotebookOpen || hasOpenModal;

  useEffect(() => {
    if (shouldYield && menuOpen) {
      setMenuOpen(false);
    }
  }, [shouldYield, menuOpen]);

  if (!user) return null;

  const getTesterBarHeight = (): number => {
    if (typeof window === 'undefined') return 0;
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--tester-bar-h').trim();
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };

  const computeBubblePlacement = (): {
    style: React.CSSProperties;
    pointDir: 'left' | 'right' | 'up';
  } => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const testerBarH = getTesterBarHeight();
    const bottomSafe = testerBarH + 18;
    const topSafe = 16;
    const maxBottomTop = Math.max(topSafe, vh - popoverHeight - bottomSafe);
    const cardW = Math.min(395, vw - 24);

    const clampTop = (t: number) => Math.min(Math.max(topSafe, t), maxBottomTop);
    const clampLeft = (l: number) => Math.min(Math.max(12, l), Math.max(12, vw - cardW - 12));

    const boxes = avoidRects.length > 0 ? avoidRects : rects;
    if (boxes.length === 0) {
      return {
        style: { top: maxBottomTop, left: clampLeft(vw - cardW - 20), width: cardW },
        pointDir: 'left',
      };
    }

    // Union bounding box across all simultaneous cutouts for collision-free placement
    const minLeft = Math.min(...boxes.map((b) => b.left));
    const minTop = Math.min(...boxes.map((b) => b.top));
    const maxRight = Math.max(...boxes.map((b) => b.left + b.width));
    const maxBottom = Math.max(...boxes.map((b) => b.top + b.height));
    const union = { top: minTop, left: minLeft, width: maxRight - minLeft, height: maxBottom - minTop };

    const spaceRight = vw - (union.left + union.width);
    const spaceLeft = union.left;
    const spaceBelow = vh - bottomSafe - (union.top + union.height);
    const spaceAbove = union.top - topSafe;

    if (spaceRight >= cardW + 24) {
      return {
        style: { top: clampTop(union.top + 8), left: union.left + union.width + 18, width: cardW },
        pointDir: 'left',
      };
    }
    if (spaceLeft >= cardW + 24) {
      return {
        style: { top: clampTop(union.top + 8), left: Math.max(12, union.left - cardW - 18), width: cardW },
        pointDir: 'right',
      };
    }
    if (spaceBelow >= popoverHeight + 16) {
      return {
        style: { top: clampTop(union.top + union.height + 14), left: clampLeft(union.left), width: cardW },
        pointDir: 'up',
      };
    }
    if (spaceAbove >= popoverHeight + 16) {
      return {
        style: { top: clampTop(union.top - popoverHeight - 14), left: clampLeft(union.left), width: cardW },
        pointDir: 'up',
      };
    }

    // Tight viewport fallback: place card in the vertical half opposite the highlighted target so it never covers it (A-20)
    const targetCenterY = union.top + union.height / 2;
    const placeBelowFallback = targetCenterY < vh / 2;
    const fallbackTop = placeBelowFallback
      ? Math.min(maxBottomTop, Math.max(topSafe, union.top + union.height + 12))
      : topSafe;

    return {
      style: { top: fallbackTop, left: clampLeft(vw - cardW - 16), width: cardW },
      pointDir: placeBelowFallback ? 'up' : 'left',
    };
  };

  const missingTargetMessage =
    tutorialLeaveReason === 'cancelled'
      ? 'You closed the form — click Show me to reopen it, or Skip step:'
      : tutorialLeaveReason === 'skipped'
      ? 'Need to jump back to that screen? Click Show me or continue:'
      : 'That button isn’t on this view yet — click Show me to go there:';

  if (tutorialActive && currentTutorialStep && !navMenuOpen) {
    const { style: bubbleStyle, pointDir } = computeBubblePlacement();
    const isLast = tutorialStepIndex === tutorialSteps.length - 1;
    const missingTarget = rects.length === 0;

    return (
      <div
        className="fixed inset-0 z-[65] pointer-events-none"
        role="region"
        aria-label="Interactive guided tutorial"
      >
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          Step {tutorialStepIndex + 1} of {tutorialSteps.length}: {currentTutorialStep.title}.{' '}
          {currentTutorialStep.body}
        </div>

        {/* Upgraded Multi-Target SVG Mask Dimmer (WP1.10) */}
        {rects.length > 0 ? (
          <>
            <svg
              className="fixed inset-0 w-full h-full pointer-events-none"
              aria-hidden="true"
            >
              <defs>
                <mask id="study-spotlight-multi-mask">
                  <rect x="0" y="0" width="100%" height="100%" fill="white" />
                  {rects
                    .filter((r) => r.width > 0 && r.height > 0)
                    .map((r) => (
                      <rect
                        key={r.key}
                        x={Math.max(0, r.left)}
                        y={Math.max(0, r.top)}
                        width={Math.max(1, r.width)}
                        height={Math.max(1, r.height)}
                        rx={20}
                        ry={20}
                        fill="black"
                      />
                    ))}
                </mask>
              </defs>
              <rect
                x="0"
                y="0"
                width="100%"
                height="100%"
                fill="rgba(8, 16, 32, 0.58)"
                mask="url(#study-spotlight-multi-mask)"
              />
            </svg>

            {rects.map((r) => (
              <div
                key={r.key}
                className={`fixed pointer-events-none transition-all duration-200 ${
                  nudgeActive ? 'spotlight-nudge' : ''
                } rounded-3xl border-[3px] border-[#66d9ff] shadow-[0_0_0_4px_rgba(255,255,255,0.65),0_0_32px_rgba(56,189,248,0.85)]`}
                style={{ top: r.top, left: r.left, width: r.width, height: r.height }}
                aria-hidden="true"
              />
            ))}
          </>
        ) : (
          <div className="fixed inset-0 bg-[#081020]/45 backdrop-blur-[1px] pointer-events-none" aria-hidden="true" />
        )}

        <motion.div
          ref={popoverRef}
          key={currentTutorialStep.id}
          initial={reducedMotion ? false : { opacity: 0, transform: 'scale(0.96) translateY(6px)' }}
          animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          style={bubbleStyle}
          className={`fixed z-[74] pointer-events-auto max-h-[calc(100vh-110px)] overflow-y-auto ${
            nudgeActive ? 'spotlight-nudge' : ''
          }`}
        >
          <div className="aero-glass p-4 sm:p-5 shadow-2xl">
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="shrink-0 -mt-1">
                  <MascotCharacter
                    theme="aero"
                    mood={mascotMood}
                    size={72}
                    reducedMotion={reducedMotion}
                    pointDir={pointDir}
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-[11px]`}>
                      {meta.name} · Step {tutorialStepIndex + 1} of {tutorialSteps.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => endTutorial(false)}
                      aria-label="Close guided tour"
                      className="w-8 h-8 rounded-full hover:bg-black/8 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <h3
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="font-bold text-sm sm:text-base leading-snug focus:outline-none"
                  >
                    {currentTutorialStep.title}
                  </h3>
                  <p className="text-xs sm:text-sm leading-relaxed opacity-90">
                    {currentTutorialStep.body}
                  </p>
                </div>
              </div>

              {confirmLeaveTour ? (
                <div className={`${tc.cardSoft} p-3 flex flex-wrap items-center justify-between gap-2`}>
                  <span className="text-xs font-bold">
                    Leave the guide? You can resume at Step {tutorialStepIndex + 1} later.
                  </span>
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => setConfirmLeaveTour(false)}
                      className={`${tc.btnPrimary} px-3 py-1.5 text-xs cursor-pointer`}
                    >
                      Keep going
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmLeaveTour(false);
                        endTutorial(false);
                      }}
                      className={`${tc.btnSecondary} px-3 py-1.5 text-xs cursor-pointer`}
                    >
                      Leave &amp; save
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/10">
                  <span className={`text-xs font-bold ${nudgeActive ? 'text-[#b45309]' : tc.muted}`}>
                    {nudgeActive
                      ? 'Click inside a glowing box, or use Skip step / Back below.'
                      : missingTarget
                      ? missingTargetMessage
                      : currentTutorialStep.hint}
                  </span>

                  <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                    {tutorialStepIndex > 0 && (
                      <button
                        type="button"
                        onClick={prevTutorialStep}
                        aria-label="Previous step"
                        className={`${tc.btnSecondary} px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
                      >
                        <ChevronLeft size={13} />
                        Back
                      </button>
                    )}

                    {missingTarget && (
                      <button
                        type="button"
                        onClick={recoverCurrentStep}
                        className={`${tc.btnPrimary} px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
                      >
                        <Compass size={13} />
                        Show me
                      </button>
                    )}

                    {currentTutorialStep.kind === 'info' ? (
                      <button
                        type="button"
                        onClick={() => nextTutorialStep(false)}
                        className={`${isLast ? tc.btnGreen : tc.btnPrimary} px-3.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
                      >
                        <span>{currentTutorialStep.nextLabel ?? 'Next'}</span>
                        {!isLast && <ArrowRight size={13} />}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => nextTutorialStep(true)}
                        className={`${tc.btnSecondary} px-3 py-1.5 text-xs cursor-pointer`}
                      >
                        Skip step →
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  // Tablet & Desktop Persistent Companion Mascot (>= 768px; mobile is docked in AeroShell header)
  const hasAttention = Boolean(
    savedTutorial || reminders.length > 0 || dueFlashcardsCount > 0 || courses.length === 0
  );

  const yieldClasses = shouldYield
    ? `opacity-0 pointer-events-none ${reducedMotion ? '' : 'translate-y-2'}`
    : 'opacity-100 translate-y-0';

  const effectiveTucked = tucked || autoTucked;

  return (
    <>
      <div
        aria-hidden={shouldYield || undefined}
        data-companion-auto-tucked={autoTucked ? 'true' : undefined}
        className={`fixed z-40 hidden md:flex items-center aero-companion-transition ${
          effectiveTucked ? 'right-0 bottom-3' : 'right-4 lg:right-5 bottom-4 lg:bottom-5'
        } ${yieldClasses}`}
      >
        {effectiveTucked ? (
          <button
            type="button"
            data-companion-trigger="true"
            tabIndex={shouldYield ? -1 : undefined}
            aria-expanded={menuOpen && !shouldYield}
            aria-label={`Open ${meta.name} companion help and reminders (tucked)`}
            title={`${meta.name} — Click to open guides & reminders`}
            onClick={() => {
              playClick('pop');
              setMenuOpen(true);
            }}
            className="aero-companion-edge-tab group relative w-9 flex flex-col items-center justify-center gap-0.5 py-2 pl-1.5 pr-1 cursor-pointer transition-transform active:scale-96"
          >
            {hasAttention && (
              <span
                className="absolute -top-1 left-1 w-2.5 h-2.5 rounded-full bg-[#f59e0b] border-2 border-white"
                aria-hidden="true"
              />
            )}
            <ChevronLeft
              size={12}
              className="text-[#09507d] shrink-0"
              aria-hidden="true"
            />
            <MascotCharacter
              theme="aero"
              mood={mascotMood}
              size={24}
              reducedMotion={reducedMotion}
            />
          </button>
        ) : (
          <div className="aero-dock rounded-full p-1 flex items-center gap-0.5">
            <button
              type="button"
              data-companion-trigger="true"
              tabIndex={shouldYield ? -1 : undefined}
              aria-expanded={menuOpen && !shouldYield}
              aria-label={`Open ${meta.name} companion help and reminders`}
              onClick={() => {
                playClick('pop');
                setMenuOpen(true);
              }}
              className="group relative flex items-center gap-2 p-0.5 lg:pr-2.5 rounded-full cursor-pointer transition-transform active:scale-96"
            >
              {hasAttention && (
                <span
                  className="absolute -top-0.5 -right-0.5 lg:right-auto lg:left-7 w-3 h-3 rounded-full bg-[#f59e0b] border-2 border-white z-20"
                  title="Study companion help & reminders"
                  aria-hidden="true"
                />
              )}
              <MascotCharacter
                theme="aero"
                mood={mascotMood}
                size={38}
                reducedMotion={reducedMotion}
              />
              <div className="text-left hidden lg:block">
                <p className="text-xs font-extrabold leading-tight">{meta.name}</p>
                <p className={`text-[11px] leading-tight ${tc.muted}`}>
                  {savedTutorial ? `Resume · Step ${savedTutorial.stepIndex + 1}` : 'Guides & Help'}
                </p>
              </div>
            </button>

            <span className="w-px h-5 bg-[#6ec2ee]/50 shrink-0" aria-hidden="true" />

            <button
              type="button"
              tabIndex={shouldYield ? -1 : undefined}
              onClick={() => {
                playClick('click');
                setMenuOpen(false);
                setTucked(true);
                window.requestAnimationFrame(() => {
                  document.querySelector<HTMLElement>('[data-companion-trigger="true"]')?.focus();
                });
              }}
              aria-label={`Tuck ${meta.name} to right edge`}
              title="Tuck to right edge"
              className="w-7 h-7 rounded-full hover:bg-white/75 text-[#175072] flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <CompanionSheetDialog
        open={menuOpen && !shouldYield}
        onOpenChange={setMenuOpen}
        tucked={tucked}
        onToggleTuck={() => setTucked(!tucked)}
      />
    </>
  );
};
