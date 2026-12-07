import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Plus,
  ArrowRight,
  Search,
  BookOpen,
  MessageSquare,
  Layers,
  CheckCircle2,
  GitBranch,
  FileText,
  FolderOpen,
} from 'lucide-react';
import { useStudy, type CourseTab } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { ThemeIcon } from '../icons/ThemeIcons';

const SPINE_COLORS = ['#2454c8', '#1d7a52', '#c2410c', '#7c3aed', '#0284c7'];
const FOLDER_TAB_COLORS = ['#ffe156', '#c7f9db', '#dbe7ff', '#ffd6e7', '#ffe6c7'];

export const CoursesOverviewView: React.FC = () => {
  const {
    activeTheme,
    courses,
    setActiveCourseId,
    setCourseTab,
    setNav,
    setNewNotebookOpen,
    advanceTutorialIfStep,
    reducedMotion,
    playClick,
  } = useStudy();

  const [query, setQuery] = useState('');
  const tc = getThemeClasses(activeTheme);

  const filteredCourses = courses.filter((c) => {
    if (!query.trim()) return true;
    const hay = `${c.title} ${c.code} ${c.subtitle} ${c.nextLesson}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

  const handleOpenNew = () => {
    playClick('pop');
    setNewNotebookOpen(true);
    advanceTutorialIfStep('add-notebook-open');
  };

  const openNotebook = (courseId: string, tab: CourseTab = 'board') => {
    setActiveCourseId(courseId);
    setNav('course', tab);
  };

  const anim = (idx: number) =>
    reducedMotion
      ? {}
      : {
          initial: { opacity: 0, transform: 'translateY(8px)' },
          animate: { opacity: 1, transform: 'translateY(0px)' },
          transition: { duration: 0.2, delay: idx * 0.04, ease: [0.23, 1, 0.32, 1] as const },
        };

  // Empty state shared across all 3 themes
  if (courses.length === 0) {
    return (
      <div className={`${tc.card} p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto`}>
        <div className="inline-flex justify-center">
          <ThemeIcon theme={activeTheme} name="course" size={44} />
        </div>
        <h1 className={`${tc.heading} text-2xl sm:text-3xl`}>Your Course Notebooks</h1>
        <p className={`text-sm sm:text-base ${tc.muted} leading-relaxed`}>
          Each course gets its own dedicated notebook with Study Chat, Flashcards, Practice Quizzes,
          Knowledge Graph, and saved notes. Create your first one to begin.
        </p>
        <button
          type="button"
          data-tour="new-notebook-btn"
          onClick={handleOpenNew}
          className={`${tc.btnPrimary} hit-target px-5 py-3 text-sm sm:text-base inline-flex items-center gap-2 cursor-pointer`}
        >
          <Plus size={18} aria-hidden="true" />
          <span>New notebook</span>
        </button>
      </div>
    );
  }

  // =========================================================================
  // THEME 1: AURA STUDY (Frutiger Aero)
  // Wide Glossy Binder Shelf Cards + 1-Click Direct Tool Shortcut Pills
  // =========================================================================
  if (activeTheme === 'aero') {
    return (
      <div className="space-y-6">
        <section className={`${tc.card} p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4`}>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ThemeIcon theme="aero" name="course" size={24} />
              <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs tabular-nums`}>
                {courses.length} {courses.length === 1 ? 'notebook' : 'notebooks'}
              </span>
            </div>
            <h1 className={`${tc.heading} text-2xl sm:text-3xl`}>Course Notebooks Shelf</h1>
            <p className={`${tc.muted} text-sm sm:text-base`}>
              Open any notebook’s full board—or jump straight into Chat, Flashcards, Quiz, or Graph
              from the shelf.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {courses.length >= 2 && (
              <div className="relative">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#2d6282] pointer-events-none"
                  aria-hidden="true"
                />
                <label htmlFor="aero-course-search" className="sr-only">
                  Filter course notebooks
                </label>
                <input
                  id="aero-course-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a class…"
                  className={`${tc.input} pl-9 pr-3.5 py-2 text-sm w-44 sm:w-52`}
                />
              </div>
            )}
            <button
              type="button"
              data-tour="new-notebook-btn"
              onClick={handleOpenNew}
              className={`${tc.btnGreen} hit-target px-5 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Plus size={16} aria-hidden="true" />
              <span>New notebook</span>
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-5">
          {filteredCourses.map((course, idx) => (
            <motion.article
              key={course.id}
              {...anim(idx)}
              className={`${tc.card} p-5 sm:p-6 flex flex-col justify-between gap-4`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs`}>{course.code}</span>
                    <span className={`${tc.badge} px-2.5 py-0.5 text-xs tabular-nums`}>
                      {course.flashcards.length} {course.flashcards.length === 1 ? 'card' : 'cards'} ·{' '}
                      {course.notes.length} {course.notes.length === 1 ? 'note' : 'notes'}
                    </span>
                  </div>
                  <h2 className={`${tc.heading} text-xl sm:text-2xl truncate`} title={course.title}>{course.title}</h2>
                  <p className={`${tc.muted} text-sm`}>{course.subtitle}</p>
                </div>

                {/* Glossy Readiness Orb */}
                <div
                  className="w-14 h-14 rounded-full shrink-0 flex flex-col items-center justify-center border-2 border-white shadow-md text-white font-extrabold tabular-nums"
                  style={{
                    background:
                      'linear-gradient(180deg, #4cd889 0%, #15994f 58%, #0e783d 100%)',
                  }}
                  aria-label={`${course.progress}% ready`}
                >
                  <span className="text-sm leading-none">{course.progress}%</span>
                  <span className="text-[9px] font-bold opacity-90 uppercase">ready</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className={`${tc.progressTrack} h-2.5 w-full`}>
                  <div className={`${tc.progressFill} h-full`} style={{ width: `${course.progress}%` }} />
                </div>
                <p className={`text-xs ${tc.muted}`}>
                  Up next: <strong className="text-current">{course.nextLesson}</strong>
                </p>
              </div>

              {/* Direct Quick-Jump Pills + Primary Open Board CTA */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#89cef0]/50">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openNotebook(course.id, 'chat')}
                    className={`${tc.btnSecondary} px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
                  >
                    <MessageSquare size={12} aria-hidden="true" />
                    Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => openNotebook(course.id, 'cards')}
                    className={`${tc.btnSecondary} px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
                  >
                    <Layers size={12} aria-hidden="true" />
                    Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => openNotebook(course.id, 'quiz')}
                    className={`${tc.btnSecondary} px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
                  >
                    <CheckCircle2 size={12} aria-hidden="true" />
                    Quiz
                  </button>
                  <button
                    type="button"
                    onClick={() => openNotebook(course.id, 'map')}
                    className={`${tc.btnSecondary} px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
                  >
                    <GitBranch size={12} aria-hidden="true" />
                    Graph
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => openNotebook(course.id, 'board')}
                  aria-label={`Open ${course.title} notebook`}
                  className={`${tc.btnPrimary} px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer`}
                >
                  <span>Open notebook</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // THEME 2: STUDYOS '99 (Webcore Retro)
  // Desktop File-Folder Binder Grid with Colored Folder Tabs + "+ New Binder" Tile
  // =========================================================================
  {
    return (
      <div className="space-y-5">
        <section className={`${tc.cardSoft} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-[#ffe156] border-2 border-[#1c2030] shadow-[2px_2px_0_#1c2030] flex items-center justify-center shrink-0">
              <FolderOpen size={22} className="text-[#1c2030]" aria-hidden="true" />
            </div>
            <div>
              <h1 className={`${tc.heading} text-xl sm:text-2xl`}>My Course Binders</h1>
              <p className={`text-xs sm:text-sm ${tc.muted}`}>
                Pick a class binder to open its tabs, roadmap, chat, and study notes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {courses.length >= 2 && (
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#475066] pointer-events-none"
                  aria-hidden="true"
                />
                <label htmlFor="webcore-course-search" className="sr-only">
                  Filter course binders
                </label>
                <input
                  id="webcore-course-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter binders…"
                  className={`${tc.input} pl-8 pr-3 py-1.5 text-xs sm:text-sm w-40 sm:w-48`}
                />
              </div>
            )}
            <button
              type="button"
              data-tour="new-notebook-btn"
              onClick={handleOpenNew}
              className={`${tc.btnPrimary} hit-target px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Plus size={15} aria-hidden="true" />
              <span>New notebook</span>
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCourses.map((course, idx) => {
            const tabColor = FOLDER_TAB_COLORS[idx % FOLDER_TAB_COLORS.length];
            return (
              <motion.article key={course.id} {...anim(idx)} className="flex flex-col">
                {/* Raised Classic File-Folder Tab Lip */}
                <div className="flex items-end pl-2">
                  <span
                    className="px-3 py-1 rounded-t-lg border-2 border-b-0 border-[#1c2030] webcore-pixel text-[10px] text-[#1c2030] font-bold"
                    style={{ backgroundColor: tabColor }}
                  >
                    {course.code}
                  </span>
                </div>

                {/* Folder Body */}
                <div className="webcore-window-soft rounded-xl rounded-tl-none p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4 bg-[#fffdf7]">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className={`${tc.heading} text-lg sm:text-xl leading-snug`}>
                        {course.title}
                      </h2>
                      <span className={`${tc.badgeSuccess} px-2 py-0.5 text-[11px] tabular-nums shrink-0`}>
                        {course.progress}%
                      </span>
                    </div>
                    <p className={`text-xs ${tc.muted}`}>{course.subtitle}</p>

                    <div className={`${tc.progressTrack} h-2.5 w-full mt-2`}>
                      <div className={`${tc.progressFill} h-full`} style={{ width: `${course.progress}%` }} />
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                      <span className="px-2 py-0.5 rounded-md bg-[#f5efe0] border border-[#1c2030]">
                        {course.flashcards.length} {course.flashcards.length === 1 ? 'card' : 'cards'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#f5efe0] border border-[#1c2030]">
                        {course.quiz.length} quiz {course.quiz.length === 1 ? 'Q' : 'Qs'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#f5efe0] border border-[#1c2030]">
                        {course.notes.length} {course.notes.length === 1 ? 'note' : 'notes'}
                      </span>
                    </div>

                    <p className={`text-xs ${tc.muted} truncate`}>
                      Next: <strong className="text-[#1c2030]">{course.nextLesson}</strong>
                    </p>

                    <button
                      type="button"
                      onClick={() => openNotebook(course.id, 'board')}
                      aria-label={`Open ${course.title} binder`}
                      className={`${tc.btnPrimary} w-full hit-target px-4 py-2 text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer`}
                    >
                      <span>Open binder</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}

          {/* Tactile "+ Create New Binder" Dashed Desktop Tile */}
          <button
            type="button"
            onClick={handleOpenNew}
            className="mt-6 min-h-[220px] rounded-xl border-2 border-dashed border-[#1c2030]/60 bg-[#f6f1e4]/70 hover:bg-[#fff7cc] p-6 flex flex-col items-center justify-center gap-2.5 text-center cursor-pointer transition"
          >
            <span className="w-11 h-11 rounded-lg bg-[#ffe156] border-2 border-[#1c2030] shadow-[2px_2px_0_#1c2030] flex items-center justify-center">
              <Plus size={20} aria-hidden="true" />
            </span>
            <span className="font-extrabold text-sm">Add another class binder</span>
            <span className={`text-xs ${tc.muted}`}>
              Keep readings, flashcards &amp; notes separated per class
            </span>
          </button>
        </div>
      </div>
    );
  }

};
