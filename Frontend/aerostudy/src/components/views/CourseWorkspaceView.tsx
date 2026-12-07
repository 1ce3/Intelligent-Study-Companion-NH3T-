import React, { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Plus, ArrowLeft, LayoutGrid, Pencil, Trash2, X } from 'lucide-react';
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

const WEBCORE_FOLDER_TABS: { id: CourseTab; label: string; icon: IconName }[] = [
  { id: 'board', label: 'Board', icon: 'today' },
  ...TOOL_TABS,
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
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editGoal, setEditGoal] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);

  const tc = getThemeClasses(activeTheme);

  const openCreate = () => {
    playClick('pop');
    setNewNotebookOpen(true);
    advanceTutorialIfStep('add-notebook-open');
  };

  const openEdit = () => {
    if (!activeCourse) return;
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
    <div role="tabpanel" className="min-w-0 flex-1 pb-16">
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
          className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[79] w-[calc(100vw-2rem)] max-w-md focus:outline-none ${
            activeTheme === 'webcore' ? 'webcore-window' : `${tc.card} p-6`
          }`}
        >
          {activeTheme === 'webcore' && (
            <div className="webcore-titlebar px-4 py-1.5 flex items-center justify-between">
              <span className="webcore-pixel text-xs">NOTEBOOK_SETTINGS.APP</span>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close notebook editor"
                  className="min-w-10 min-h-10 -my-1 -mr-1.5 rounded-sm bg-[#f5efe0] border-2 border-[#1c2030] text-[#1c2030] flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </Dialog.Close>
            </div>
          )}

          <form onSubmit={handleSaveMeta} className={activeTheme === 'webcore' ? 'p-5 space-y-4' : 'space-y-4'}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <Dialog.Title className={`${tc.heading} text-xl`}>Edit notebook</Dialog.Title>
                <Dialog.Description className={`text-xs sm:text-sm ${tc.muted}`}>
                  Rename this notebook, update your goal, or delete it.
                </Dialog.Description>
              </div>
              {activeTheme !== 'webcore' && (
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Close notebook editor"
                    className={`${tc.btnSecondary} w-10 h-10 flex items-center justify-center cursor-pointer`}
                  >
                    <X size={16} />
                  </button>
                </Dialog.Close>
              )}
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
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#b91c1c]">Delete notebook?</span>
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

  // =========================================================================
  // THEME 1: AURA STUDY (Frutiger Aero)
  // =========================================================================
  if (activeTheme === 'aero') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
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
            <span className={`${tc.badge} px-2.5 py-0.5 text-xs shrink-0`}>{activeCourse.code}</span>
            <span className={`${tc.badgeSuccess} px-2.5 py-0.5 text-xs tabular-nums shrink-0`}>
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
          <div className="flex flex-col lg:flex-row gap-5 items-start">
            <aside aria-label="Notebook study tools" className="w-full lg:w-52 shrink-0 lg:sticky lg:top-22">
              <div
                role="tablist"
                aria-label="Switch study tool"
                data-tour="course-module-tabs"
                className="aero-glass p-2 flex flex-wrap lg:flex-col lg:flex-nowrap gap-1.5"
              >
                <button
                  type="button"
                  onClick={() => setCourseTab('board')}
                  className="px-3.5 py-2 rounded-full text-xs sm:text-sm font-bold text-[#0b3c5d] hover:bg-white/75 inline-flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <LayoutGrid size={15} aria-hidden="true" />
                  <span>Board Home</span>
                </button>
                <div className="hidden lg:block h-px bg-[#89cef0]/60 my-1" aria-hidden="true" />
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
                      className={`px-3.5 py-2.5 rounded-full text-xs sm:text-sm font-bold inline-flex items-center justify-between gap-2 shrink-0 cursor-pointer transition ${
                        isActive ? 'aero-btn-primary' : 'text-[#0b3c5d] hover:bg-white/70'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <ThemeIcon theme="aero" name={tab.icon} size={16} />
                        <span>{tab.label}</span>
                      </span>
                      {tab.id === 'bookmarks' && (
                        <span className="text-[11px] opacity-80 tabular-nums">{courseBookmarkCount}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </aside>

            {activePanel}
          </div>
        )}
        {editDialog}
      </div>
    );
  }

  // =========================================================================
  // THEME 2: STUDYOS '99 (Webcore Retro)
  // =========================================================================
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              playClick('click');
              setNav('courses');
            }}
            className={`${tc.btnSecondary} px-3 py-1.5 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer shrink-0`}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>All Binders</span>
          </button>
          <h1 className={`${tc.heading} text-xl sm:text-2xl truncate`} title={activeCourse.title}>
            {activeCourse.title}
          </h1>
          <span className={`${tc.badge} px-2.5 py-0.5 text-xs shrink-0`}>{activeCourse.code}</span>
          <span className={`${tc.badgeSuccess} px-2.5 py-0.5 text-xs tabular-nums shrink-0`}>
            {activeCourse.progress}% ready
          </span>
        </div>

        <button
          type="button"
          onClick={openEdit}
          aria-label={`Edit ${activeCourse.title} binder settings`}
          className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0`}
        >
          <Pencil size={13} aria-hidden="true" />
          <span>Edit binder</span>
        </button>
      </div>

      <div>
        <div
          role="tablist"
          aria-label="Binder sections"
          data-tour="course-module-tabs"
          className="flex flex-wrap items-end gap-1.5 px-1"
        >
          {WEBCORE_FOLDER_TABS.map((tab, idx) => {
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
                onKeyDown={(e) => handleKeyDownForList(e, idx, WEBCORE_FOLDER_TABS)}
                className={`webcore-tab px-3.5 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer -mb-[2px] relative ${
                  isActive ? 'webcore-tab-active pb-2.5 z-10' : 'hover:bg-[#f7f2e4]'
                }`}
              >
                <ThemeIcon theme="webcore" name={tab.icon} size={15} />
                <span>{tab.label}</span>
                {tab.id === 'bookmarks' && (
                  <span className="text-[11px] opacity-75 tabular-nums">({courseBookmarkCount})</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="border-2 border-[#1c2030] rounded-b-xl rounded-tr-xl bg-[#fffdf7] p-4 sm:p-5">
          {activePanel}
        </div>
      </div>
      {editDialog}
    </div>
  );
};
