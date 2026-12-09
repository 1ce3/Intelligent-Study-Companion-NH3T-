import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Plus, ArrowLeft, LayoutGrid, Pencil, Trash2, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { useStudy, type CourseTab } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { ThemeIcon, type IconName } from '../icons/ThemeIcons';
import { NotebookBoardPanel } from './NotebookBoardPanel';
import { StudyChatPanel } from './StudyChatPanel';
import { FlashcardsPanel } from './FlashcardsPanel';
import { QuizPanel } from './QuizPanel';
import { ConceptMapPanel } from './ConceptMapPanel';
import { NotesPanel } from './NotesPanel';

const TOOL_TABS: { id: Exclude<CourseTab, 'board'>; label: string; icon: IconName }[] = [
  { id: 'chat', label: 'Chat', icon: 'chat' },
  { id: 'cards', label: 'Flashcards', icon: 'cards' },
  { id: 'quiz', label: 'Quiz', icon: 'quiz' },
  { id: 'map', label: 'Graph', icon: 'map' },
  { id: 'bookmarks', label: 'Bookmarks', icon: 'notes' },
];

export const CourseWorkspaceView: React.FC = () => {
  const {
    activeTheme,
    activeCourse,
    bookmarks,
    setNav,
    courseTab,
    setCourseTab,
    setNewNotebookOpen,
    updateCourseMeta,
    deleteNotebook,
    advanceTutorialIfStep,
    playClick,
  } = useStudy();

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabStripRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editGoal, setEditGoal] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const editOpenerRef = useRef<HTMLElement | null>(null);

  const updateTabScrollCues = () => {
    const el = tabStripRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  };

  useEffect(() => {
    const el = tabStripRef.current;
    if (!el) return;
    updateTabScrollCues();
    el.addEventListener('scroll', updateTabScrollCues, { passive: true });
    window.addEventListener('resize', updateTabScrollCues);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateTabScrollCues) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', updateTabScrollCues);
      window.removeEventListener('resize', updateTabScrollCues);
      ro?.disconnect();
    };
  }, [courseTab, activeCourse?.id]);

  const scrollTabStrip = (dir: -1 | 1) => {
    const el = tabStripRef.current;
    if (!el) return;
    playClick('click');
    el.scrollBy({ left: dir * 160, behavior: 'smooth' });
  };

  const tc = getThemeClasses(activeTheme);

  const openCreate = () => {
    playClick('pop');
    setNewNotebookOpen(true);
    advanceTutorialIfStep('add-notebook-open');
  };

  const openEdit = () => {
    if (!activeCourse) return;
    if (document.activeElement instanceof HTMLElement) {
      editOpenerRef.current = document.activeElement;
    }
    playClick('pop');
    setEditName(activeCourse.title);
    setEditGoal(activeCourse.goal || '');
    setConfirmDelete(false);
    setEditOpen(true);
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse || !editName.trim()) return;
    setSavingMeta(true);
    const ok = await updateCourseMeta(activeCourse.id, {
      name: editName.trim(),
      goal: editGoal.trim(),
    });
    setSavingMeta(false);
    if (ok) setEditOpen(false);
  };

  const handleKeyDownForList = (e: React.KeyboardEvent, idx: number, list: { id: CourseTab }[]) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % list.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + list.length) % list.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = list.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      setCourseTab(list[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  if (!activeCourse) {
    return (
      <div className={`${tc.card} p-8 sm:p-10 text-center space-y-4 max-w-xl mx-auto`}>
        <div className="inline-flex justify-center">
          <ThemeIcon theme={activeTheme} name="course" size={40} />
        </div>
        <h1 className={`${tc.heading} text-2xl sm:text-3xl`}>Create your first course notebook</h1>
        <p className={`text-sm sm:text-base ${tc.muted}`}>
          Notebooks organize your class questions, bookmarks, flashcards, and Knowledge Graph in one calm place.
        </p>
        <button
          type="button"
          data-tour="new-notebook-btn"
          onClick={openCreate}
          className={`${tc.btnPrimary} hit-target px-5 py-3 text-sm sm:text-base inline-flex items-center gap-2 cursor-pointer`}
        >
          <Plus size={18} aria-hidden="true" />
          New notebook
        </button>
      </div>
    );
  }

  const courseBookmarkCount =
    activeCourse.notes.length +
    bookmarks.filter((b) => !b.course || b.course.toLowerCase() === activeCourse.title.toLowerCase()).length;

  const activePanel = (
    <div role="tabpanel" className="min-w-0 w-full flex-1 pb-16">
      {courseTab === 'board' && <NotebookBoardPanel />}
      {courseTab === 'chat' && <StudyChatPanel />}
      {courseTab === 'cards' && <FlashcardsPanel />}
      {courseTab === 'quiz' && <QuizPanel />}
      {courseTab === 'map' && <ConceptMapPanel />}
      {courseTab === 'bookmarks' && <NotesPanel />}
    </div>
  );

  const editDialog = (
    <Dialog.Root open={editOpen} onOpenChange={setEditOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[78] bg-black/40 backdrop-blur-[2px]" />
        <Dialog.Content
          data-modal-layer="true"
          onCloseAutoFocus={(e) => {
            const opener = editOpenerRef.current;
            if (opener && opener.isConnected) {
              e.preventDefault();
              opener.focus();
            }
          }}
          className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[79] w-[calc(100vw-2rem)] max-w-md focus:outline-none ${tc.card} p-6`}
        >
          <form onSubmit={handleSaveMeta} className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Dialog.Title className={`${tc.heading} text-xl`}>Edit notebook</Dialog.Title>
                <Dialog.Description className={`text-xs sm:text-sm ${tc.muted}`}>
                  Rename this notebook, update your goal, or delete it.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close notebook editor"
                  className={`${tc.btnSecondary} w-10 h-10 flex items-center justify-center cursor-pointer`}
                >
                  <X size={16} />
                </button>
              </Dialog.Close>
            </div>

            <div className="space-y-1">
              <label htmlFor="edit-course-name" className="text-xs font-bold block">
                Course name
              </label>
              <input
                id="edit-course-name"
                type="text"
                maxLength={60}
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className={`${tc.input} w-full px-3.5 py-2.5 text-sm`}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="edit-course-goal" className="text-xs font-bold block">
                Study goal
              </label>
              <input
                id="edit-course-goal"
                type="text"
                maxLength={500}
                value={editGoal}
                onChange={(e) => setEditGoal(e.target.value)}
                placeholder="e.g. Ace Friday's lab quiz"
                className={`${tc.input} w-full px-3.5 py-2.5 text-sm`}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-black/10">
              {confirmDelete ? (
                <div className="w-full space-y-2 p-3 rounded-xl bg-[#fef2f2] border border-[#fecaca]">
                  <p className="text-xs font-bold text-[#991b1b]">
                    Delete &ldquo;{activeCourse.title}&rdquo;?
                  </p>
                  <p className="text-xs text-[#7f1d1d] leading-snug">
                    {/* TODO(logic): StudyContext.tsx:1404 deleteNotebook toast says "(sources kept in General)" — update toast text there to say files stay in Class Readings / All files */}
                    Any uploaded PDFs or files stay safely in your account and can be reassigned to another notebook from Class Readings.
                  </p>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteNotebook(activeCourse.id);
                        setEditOpen(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#dc2626] text-white text-xs font-bold cursor-pointer"
                    >
                      Yes, delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className={`${tc.btnSecondary} px-2.5 py-1.5 text-xs cursor-pointer`}
                    >
                      Keep
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className={`${tc.btnSecondary} px-3 py-2 text-xs text-[#b91c1c] inline-flex items-center gap-1.5 cursor-pointer`}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Delete
                </button>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <Dialog.Close asChild>
                  <button type="button" className={`${tc.btnSecondary} px-4 py-2 text-xs sm:text-sm cursor-pointer`}>
                    Cancel
                  </button>
                </Dialog.Close>
                <button
                  type="submit"
                  disabled={savingMeta || !editName.trim()}
                  className={`${tc.btnPrimary} px-4 py-2 text-xs sm:text-sm cursor-pointer disabled:opacity-45`}
                >
                  {savingMeta ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              playClick('click');
              setNav('courses');
            }}
            className={`${tc.btnSecondary} px-3.5 py-1.5 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer shrink-0`}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>All Courses</span>
          </button>
          <h1 className={`${tc.heading} text-xl sm:text-2xl truncate`} title={activeCourse.title}>
            {activeCourse.title}
          </h1>
          <span className={`${activeCourse.progress > 0 ? tc.badgeSuccess : tc.badge} px-2.5 py-0.5 text-xs tabular-nums shrink-0`}>
            {activeCourse.progress}% ready
          </span>
        </div>

        <button
          type="button"
          onClick={openEdit}
          aria-label={`Edit ${activeCourse.title} notebook settings`}
          className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0`}
        >
          <Pencil size={13} aria-hidden="true" />
          <span>Edit notebook</span>
        </button>
      </div>

      {courseTab === 'board' ? (
        activePanel
      ) : (
        <div className="flex flex-col lg:flex-row gap-4 lg:gap-5 items-start">
          <aside
            aria-label="Notebook study tools"
            className="aero-notebook-sidebar z-20 w-full lg:w-52 shrink-0"
          >
            <div className="relative">
              <div
                ref={tabStripRef}
                data-tour="course-module-tabs"
                className="aero-dock rounded-full lg:rounded-3xl p-1.5 flex flex-nowrap items-center lg:items-stretch lg:flex-col gap-1 overflow-x-auto no-scrollbar"
              >
                <button
                  type="button"
                  onClick={() => setCourseTab('board')}
                  className="px-2.5 sm:px-3 lg:px-3.5 py-1.5 sm:py-2 rounded-full text-xs lg:text-sm font-bold text-[#0b3c5d] hover:bg-white/75 inline-flex items-center gap-1.5 lg:gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <LayoutGrid size={15} aria-hidden="true" />
                  <span>
                    Board<span className="hidden lg:inline"> Home</span>
                  </span>
                </button>
                <div
                  className="w-px h-5 bg-[#89cef0]/65 shrink-0 mx-0.5 lg:hidden"
                  aria-hidden="true"
                />
                <div
                  className="hidden lg:block h-px bg-[#89cef0]/60 my-1"
                  aria-hidden="true"
                />
                <div
                  role="tablist"
                  aria-label="Switch study tool"
                  className="flex flex-nowrap items-center lg:items-stretch lg:flex-col gap-1"
                >
                  {TOOL_TABS.map((tab, idx) => {
                    const isActive = courseTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        ref={(el) => {
                          tabRefs.current[idx] = el;
                        }}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        tabIndex={isActive ? 0 : -1}
                        data-tour={
                          tab.id === 'map'
                            ? 'graph-tab'
                            : tab.id === 'quiz'
                            ? 'quiz-cards-tabs'
                            : tab.id === 'bookmarks'
                            ? 'bookmarks-tab'
                            : undefined
                        }
                        onClick={() => setCourseTab(tab.id)}
                        onKeyDown={(e) => handleKeyDownForList(e, idx, TOOL_TABS)}
                        className={`px-2.5 sm:px-3 lg:px-3.5 py-1.5 sm:py-2 lg:py-2.5 rounded-full text-xs lg:text-sm font-bold inline-flex items-center justify-between gap-1.5 lg:gap-2 whitespace-nowrap shrink-0 cursor-pointer transition ${
                          isActive ? 'aero-btn-primary' : 'text-[#0b3c5d] hover:bg-white/70'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 lg:gap-2">
                          <ThemeIcon theme="aero" name={tab.icon} size={15} />
                          <span>{tab.label}</span>
                        </span>
                        {tab.id === 'bookmarks' && (
                          <span className="text-[11px] opacity-80 tabular-nums">{courseBookmarkCount}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Overflow cues on narrow viewports so Graph & Bookmarks stay discoverable */}
              {canScrollLeft && (
                <div
                  className="lg:hidden pointer-events-none absolute inset-y-0 left-0 w-12 rounded-l-full bg-gradient-to-r from-[#dff4ff] via-[#dff4ff]/90 to-transparent flex items-center pl-1"
                >
                  <button
                    type="button"
                    onClick={() => scrollTabStrip(-1)}
                    aria-label="Scroll study tools left"
                    className="pointer-events-auto w-7 h-7 rounded-full bg-white/95 border border-[#75c5ed] text-[#073a5c] shadow-sm flex items-center justify-center cursor-pointer hover:bg-white"
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                  </button>
                </div>
              )}
              {canScrollRight && (
                <div
                  data-tour="course-tabs-overflow-cue"
                  className="lg:hidden pointer-events-none absolute inset-y-0 right-0 w-12 rounded-r-full bg-gradient-to-l from-[#dff4ff] via-[#dff4ff]/90 to-transparent flex items-center justify-end pr-1"
                >
                  <button
                    type="button"
                    onClick={() => scrollTabStrip(1)}
                    aria-label="Scroll study tools right to see more tabs"
                    className="pointer-events-auto w-7 h-7 rounded-full bg-white/95 border border-[#75c5ed] text-[#073a5c] shadow-sm flex items-center justify-center cursor-pointer hover:bg-white"
                  >
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </aside>

          {activePanel}
        </div>
      )}
      {editDialog}
    </div>
  );
};
