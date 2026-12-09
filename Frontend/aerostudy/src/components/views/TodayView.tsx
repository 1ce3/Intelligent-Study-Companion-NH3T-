import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  ArrowRight,
  Clock,
  Plus,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Bell,
  Flame,
  Calendar,
  Upload,
  Compass,
} from 'lucide-react';
import {
  useStudy,
  ALL_DASHBOARD_WIDGETS,
  type DashboardWidgetId,
} from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { ThemeIcon } from '../icons/ThemeIcons';

const WEEKDAYS = [
  { short: 'Mon' },
  { short: 'Tue' },
  { short: 'Wed' },
  { short: 'Thu' },
  { short: 'Fri' },
  { short: 'Sat' },
  { short: 'Sun' },
];

const WIDE_WIDGETS: DashboardWidgetId[] = ['checklist', 'courses'];

export const TodayView: React.FC = () => {
  const {
    activeTheme,
    preferences,
    tasks,
    toggleTask,
    deadlines,
    streak,
    reminders,
    dashboardAnalytics,
    dueFlashcardsCount,
    groups,
    sharedNotes,
    courses,
    setActiveCourseId,
    setNav,
    setNewNotebookOpen,
    advanceTutorialIfStep,
    dashboardWidgets,
    toggleDashboardWidget,
    moveDashboardWidget,
    resetDashboardWidgets,
    reducedMotion,
    playClick,
  } = useStudy();

  const [customizing, setCustomizing] = useState(false);

  const tc = getThemeClasses(activeTheme);
  const fullName = (preferences.profile.display_name || 'Student').trim();
  const courseTitleForCode = (code?: string) => {
    if (!code) return 'General';
    if (code.toUpperCase() === 'GEN') return 'General';
    const hit = courses.find(
      (c) =>
        c.code.toLowerCase() === code.toLowerCase() ||
        c.title.toLowerCase() === code.toLowerCase()
    );
    return hit ? hit.title : code;
  };
  const completedCount = tasks.filter((t) => t.done).length;
  const remainingTasks = tasks.length - completedCount;
  const remainingMinutes = tasks.filter((t) => !t.done).reduce((sum, t) => sum + t.minutes, 0);
  const pct = tasks.length === 0 ? 0 : Math.round((completedCount / tasks.length) * 100);
  const latestShare = sharedNotes[0] ?? null;

  const handleOpenNewNotebook = () => {
    playClick('pop');
    setNewNotebookOpen(true);
    advanceTutorialIfStep('add-notebook-open');
  };

  const openCourseAction = (
    courseId: string,
    tab: 'board' | 'chat' | 'cards' | 'quiz' | 'map' | 'bookmarks'
  ) => {
    setActiveCourseId(courseId);
    setNav('course', tab);
  };

  const stagger = (idx: number) =>
    reducedMotion
      ? {}
      : {
          initial: { opacity: 0, transform: 'translateY(8px)' },
          animate: { opacity: 1, transform: 'translateY(0px)' },
          transition: { duration: 0.22, delay: idx * 0.04, ease: [0.23, 1, 0.32, 1] as const },
        };

  const heatColor = (lvl: number) => {
    if (lvl >= 3) return 'bg-[#0e7c3e]';
    if (lvl === 2) return 'bg-[#22c55e]';
    if (lvl === 1) return 'bg-[#86efac]';
    return 'bg-[#d9eef9]';
  };

  const renderWidget = (widgetId: DashboardWidgetId, orderIdx: number) => {
    const widgetMeta = ALL_DASHBOARD_WIDGETS.find((w) => w.id === widgetId);
    const widgetName = widgetMeta?.label ?? 'widget';

    const controls = customizing ? (
      <div className="flex items-center gap-1.5 ml-auto">
        <button
          type="button"
          onClick={() => moveDashboardWidget(orderIdx, orderIdx - 1)}
          disabled={orderIdx === 0}
          aria-label={`Move ${widgetName} up`}
          className={`${tc.btnSecondary} w-10 h-10 flex items-center justify-center cursor-pointer disabled:opacity-35`}
        >
          <ArrowUp size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => moveDashboardWidget(orderIdx, orderIdx + 1)}
          disabled={orderIdx === dashboardWidgets.length - 1}
          aria-label={`Move ${widgetName} down`}
          className={`${tc.btnSecondary} w-10 h-10 flex items-center justify-center cursor-pointer disabled:opacity-35`}
        >
          <ArrowDown size={16} aria-hidden="true" />
        </button>
      </div>
    ) : null;

    if (widgetId === 'checklist') {
      return (
        <motion.section key="checklist" {...stagger(1)} className={`${tc.card} p-5 sm:p-6 flex flex-col`}>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <ThemeIcon theme={activeTheme} name="today" size={22} />
              <div>
                <h2 className={`${tc.heading} text-xl`}>Today’s gentle checklist</h2>
                <p className={`${tc.muted} text-sm`}>Check items off or jump right in.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`${tc.badgeAccent} px-3 py-1 text-xs tabular-nums`}>
                {completedCount} of {tasks.length} done
              </span>
              {controls}
            </div>
          </div>

          {tasks.length === 0 ? (
            <div className={`${tc.cardSoft} p-5 text-center space-y-2.5`}>
              <p className="font-bold text-sm">Nothing scheduled for today yet.</p>
              <p className={`text-xs ${tc.muted}`}>
                Draft a gentle study schedule in Weekly Plan or open a course notebook to start studying.
              </p>
              <button
                type="button"
                onClick={() => setNav('plan')}
                className={`${tc.btnPrimary} px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <Calendar size={13} aria-hidden="true" />
                Open Weekly Plan
              </button>
            </div>
          ) : (
            <>
              <div
                className={`${tc.progressTrack} h-3 w-full mb-5`}
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Today's study progress"
              >
                <div
                  className={`${tc.progressFill} h-full transition-[width] duration-300`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <ul className="space-y-3 flex-1">
                {tasks.map((task) => (
                  <li
                    key={task.id}
                    className={`${tc.cardSoft} p-3.5 flex items-center justify-between gap-3 transition-opacity ${
                      task.done ? 'opacity-75' : ''
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={task.done}
                        aria-label={`Mark "${task.title}" as ${task.done ? 'not done' : 'done'}`}
                        onClick={() => toggleTask(task.id)}
                        className={`mt-0.5 sm:mt-0 w-9 h-9 shrink-0 flex items-center justify-center cursor-pointer transition-transform active:scale-95 rounded-full border-[1.5px] ${
                          task.done
                            ? 'bg-[#158a47] border-[#0f6834] text-white shadow-sm'
                            : 'bg-white border-[#67bce9] text-transparent'
                        }`}
                      >
                        <Check size={16} strokeWidth={3} aria-hidden="true" />
                      </button>
                      <div className="min-w-0">
                        <p className={`text-base font-semibold leading-snug ${task.done ? 'line-through opacity-75' : ''}`}>
                          {task.title}
                        </p>
                        <div className={`flex flex-wrap items-center gap-2 mt-1 text-xs ${tc.muted}`}>
                          <span className="font-bold">{courseTitleForCode(task.courseCode)}</span>
                          <span aria-hidden="true">•</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock size={12} aria-hidden="true" />
                            {task.minutes} min
                          </span>
                        </div>
                      </div>
                    </div>

                    {courses.length > 0 && (
                      <button
                        type="button"
                        aria-label={`Open ${task.title}`}
                        onClick={() => openCourseAction(task.targetCourseId || courses[0].id, task.targetTab)}
                        className={`${tc.btnSecondary} px-3.5 py-2 text-xs sm:text-sm shrink-0 cursor-pointer`}
                      >
                        Open
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </motion.section>
      );
    }

    // A1 #5 Streaks, 28-Day Engagement Heatmap & Stats
    if (widgetId === 'streak') {
      const doneDaysCount = Math.min(7, streak.current);
      const stats = dashboardAnalytics?.stats || [];
      const rows = dashboardAnalytics?.rows || [];
      const columns = dashboardAnalytics?.columns || [];

      return (
        <motion.section
          key="streak"
          data-tour="streaks-heatmap-card"
          {...stagger(2)}
          className={`${tc.card} p-5 sm:p-6 space-y-4`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ThemeIcon theme={activeTheme} name="streak" size={22} />
              <div>
                <h2 className={`${tc.heading} text-xl`}>Study rhythm &amp; activity</h2>
                <p className={`text-xs ${tc.muted}`}>
                  Best streak: <strong className="tabular-nums">{streak.longest}d</strong>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`${tc.badgeSuccess} px-2.5 py-1 text-xs inline-flex items-center gap-1 tabular-nums`}>
                <Flame size={13} aria-hidden="true" />
                {streak.current === 0 ? 'Start today' : `${streak.current}-day streak`}
              </span>
              {controls}
            </div>
          </div>

          {/* 7-day strip */}
          <div className="grid grid-cols-7 gap-2" aria-label="Weekly streak progress">
            {WEEKDAYS.map((day, i) => {
              const done = i < doneDaysCount;
              return (
                <div key={day.short} className="flex flex-col items-center gap-1.5">
                  <div
                    className={`w-9 h-9 flex items-center justify-center text-xs font-bold rounded-full ${
                      done
                        ? 'bg-gradient-to-b from-[#3fd47c] to-[#158747] text-white shadow-sm border border-white/80'
                        : 'bg-white/75 text-[#38607b] border border-[#96d2f0]'
                    }`}
                  >
                    {done ? (
                      <Check size={15} strokeWidth={2.75} aria-hidden="true" />
                    ) : (
                      <span className="w-2 h-2 rounded-full bg-current opacity-40" aria-hidden="true" />
                    )}
                  </div>
                  <span className={`text-xs font-semibold ${tc.muted}`}>{day.short}</span>
                </div>
              );
            })}
          </div>

          {/* Dashboard Stats */}
          {stats.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {stats.map((st) => (
                <div key={st.id} className={`${tc.cardSoft} p-2.5 text-center`}>
                  <p className="text-base font-extrabold tabular-nums">{st.value}</p>
                  <p className={`text-[11px] font-semibold ${tc.muted}`}>{st.label}</p>
                </div>
              ))}
            </div>
          )}

          {/* 28-Day Engagement Heatmap */}
          {rows.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-black/10">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold">28-day study heatmap</span>
                <span className={`text-[11px] ${tc.muted}`}>Less → More</span>
              </div>
              <div className="space-y-2 overflow-x-auto pb-1">
                {rows.map((row) => (
                  <div key={row.label} className="space-y-1 min-w-[260px]">
                    <p className={`text-[11px] font-bold truncate ${tc.muted}`}>{row.label}</p>
                    <div className="grid grid-cols-14 sm:grid-cols-28 gap-1" aria-label={`28-day activity for ${row.label}`}>
                      {row.levels.map((lvl, idx) => (
                        <span
                          key={idx}
                          title={`Day ${columns[idx] || idx + 1}: level ${lvl}`}
                          className={`h-3.5 rounded-[3px] border ${heatColor(lvl)}`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.section>
      );
    }

    // A1 #5 Study Reminders Widget
    if (widgetId === 'reminders') {
      return (
        <motion.section
          key="reminders"
          data-tour="today-reminders-card"
          {...stagger(2)}
          className={`${tc.card} p-5 sm:p-6 space-y-3`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell size={19} aria-hidden="true" />
              <h2 className={`${tc.heading} text-xl`}>Study reminders</h2>
            </div>
            <div className="flex items-center gap-2">
              <span className={`${tc.badge} px-2.5 py-0.5 text-xs tabular-nums`}>
                Next {preferences.study.reminder_days || 3}d
              </span>
              {controls}
            </div>
          </div>

          {reminders.length === 0 ? (
            <p className={`text-xs sm:text-sm ${tc.muted}`}>
              No urgent reminders in the next {preferences.study.reminder_days || 3} days — you’re on top of things!
            </p>
          ) : (
            <ul className="space-y-2">
              {reminders.map((rem) => {
                const dayLabel =
                  rem.daysUntil <= 0 ? 'Today' : rem.daysUntil === 1 ? 'Tomorrow' : `In ${rem.daysUntil}d`;
                const matchedTime = rem.time || rem.message?.match(/\b\d{1,2}:\d{2}\b/)?.[0] || '';
                const timeBadge = matchedTime ? `${dayLabel} · ${matchedTime}` : dayLabel;
                return (
                  <li
                    key={rem.eventId}
                    className={`${tc.cardSoft} px-3.5 py-2.5 flex flex-wrap items-center gap-2.5`}
                  >
                    <span
                      className={`${rem.urgency === 'high' ? tc.badgeWarn : tc.badgeAccent} px-2.5 py-0.5 text-[11px] font-bold shrink-0 tabular-nums`}
                    >
                      {timeBadge}
                    </span>
                    <p className="font-bold text-sm min-w-0 flex-1 truncate" title={rem.title}>
                      {rem.title}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </motion.section>
      );
    }

    if (widgetId === 'deadlines') {
      return (
        <motion.section key="deadlines" {...stagger(3)} className={`${tc.card} p-5 sm:p-6`}>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5">
              <ThemeIcon theme={activeTheme} name="plan" size={22} />
              <h2 className={`${tc.heading} text-xl`}>Coming up soon</h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNav('plan')}
                className="text-sm font-bold underline underline-offset-4 cursor-pointer"
              >
                Open Weekly Plan
              </button>
              {controls}
            </div>
          </div>

          {deadlines.length === 0 ? (
            <p className={`text-xs sm:text-sm ${tc.muted}`}>
              No upcoming deadlines or tests yet. Add one in Weekly Plan so the scheduler can plan around it.
            </p>
          ) : (
            <div className="space-y-2.5">
              {deadlines.map((item) => (
                <div
                  key={item.id}
                  className={`${tc.cardSoft} px-3.5 py-3 flex items-center justify-between gap-3`}
                >
                  <div>
                    <p className="font-bold text-sm sm:text-base">{item.title}</p>
                    <p className={`text-xs ${tc.muted}`}>{courseTitleForCode(item.courseCode)}</p>
                  </div>
                  <span
                    className={`${
                      item.urgency === 'soon' ? tc.badgeWarn : tc.badge
                    } px-2.5 py-1 text-xs shrink-0 tabular-nums`}
                  >
                    {item.dueLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
        </motion.section>
      );
    }

    // A1 #4 Live due=true Flashcards count
    if (widgetId === 'due-cards') {
      return (
        <motion.section
          key="due-cards"
          {...stagger(3)}
          className={`${tc.card} p-5 flex flex-wrap items-center justify-between gap-4`}
        >
          <div className="flex items-center gap-3">
            <ThemeIcon theme={activeTheme} name="cards" size={26} />
            <div>
              <h2 className={`${tc.heading} text-xl`}>Flashcards ready to flip</h2>
              <p className={`text-sm ${tc.muted}`}>
                {dueFlashcardsCount === 0
                  ? 'No SM-2 flashcards due right now.'
                  : `${dueFlashcardsCount} due ${dueFlashcardsCount === 1 ? 'card' : 'cards'} waiting for spaced review.`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {courses.length > 0 && (
              <button
                type="button"
                onClick={() => openCourseAction(courses[0].id, 'cards')}
                className={`${tc.btnPrimary} px-4 py-2 text-sm cursor-pointer`}
              >
                Review cards
              </button>
            )}
            {controls}
          </div>
        </motion.section>
      );
    }

    // Live Community sharing widget
    if (widgetId === 'group-streak') {
      return (
        <motion.section
          key="group-streak"
          {...stagger(3)}
          className={`${tc.card} p-5 flex flex-wrap items-center justify-between gap-4`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <ThemeIcon theme={activeTheme} name="group" size={26} />
            <div className="min-w-0">
              <h2 className={`${tc.heading} text-xl truncate`}>Community sharing</h2>
              <p className={`text-sm ${tc.muted}`}>
                {latestShare
                  ? `${latestShare.author} shared “${latestShare.title}” · ${sharedNotes.length} shared ${
                      sharedNotes.length === 1 ? 'note' : 'notes'
                    } ready to save`
                  : 'Share a study sheet or browse classmates’ notes to save into Bookmarks.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setNav('group')}
              className={`${tc.btnSecondary} px-4 py-2 text-sm cursor-pointer`}
            >
              Open Community
            </button>
            {controls}
          </div>
        </motion.section>
      );
    }

    // 'courses'
    return (
      <motion.section key="courses" {...stagger(4)} className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className={`${tc.heading} text-xl`}>Your course notebooks</h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setNav('courses')}
              className="hit-target min-h-[44px] px-2.5 py-2 inline-flex items-center text-xs sm:text-sm font-bold underline underline-offset-4 cursor-pointer"
            >
              View all ({courses.length})
            </button>
            {controls}
          </div>
        </div>

        {courses.length === 0 ? (
          <div className={`${tc.card} p-5 sm:p-7 space-y-5`}>
            <div className="text-center space-y-1.5 max-w-xl mx-auto">
              <p className={`${tc.heading} text-lg sm:text-xl`}>
                Choose how you want to start your first notebook
              </p>
              <p className={`text-xs sm:text-sm ${tc.muted}`}>
                Bring your school materials or jump straight into learning any skill—you can mix both anytime.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="rounded-2xl bg-gradient-to-b from-[#eaf7ff] to-[#dff2ff]/80 border border-[#7cc6ec] p-4 flex flex-col justify-between gap-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-9 h-9 rounded-full bg-white/90 border border-[#7cc6ec] text-[#0284c7] flex items-center justify-center shrink-0">
                      <Upload size={17} aria-hidden="true" />
                    </span>
                    <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-[11px]`}>Class course</span>
                  </div>
                  <h3 className="font-extrabold text-sm sm:text-base text-[#053559]">
                    Upload Class Slides/PDF
                  </h3>
                  <p className={`text-xs leading-relaxed ${tc.muted}`}>
                    Drop lecture PDFs, DOCX notes, or a syllabus for 0-token roadmaps, cited chat answers, and active recall.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenNewNotebook}
                  className={`${tc.btnPrimary} hit-target w-full px-4 py-2.5 text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer`}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>Create class notebook</span>
                </button>
              </div>

              <div className="rounded-2xl bg-gradient-to-b from-[#ebfdf2] to-[#dcfce7]/80 border border-[#6ee7a0] p-4 flex flex-col justify-between gap-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-9 h-9 rounded-full bg-white/90 border border-[#6ee7a0] text-[#15803d] flex items-center justify-center shrink-0">
                      <Compass size={17} aria-hidden="true" />
                    </span>
                    <span className={`${tc.badgeSuccess} px-2.5 py-0.5 text-[11px]`}>Zero files</span>
                  </div>
                  <h3 className="font-extrabold text-sm sm:text-base text-[#0c4a26]">
                    Self-Study Any Skill (No Files Needed)
                  </h3>
                  <p className={`text-xs leading-relaxed ${tc.muted}`}>
                    Learn a language, coding, or a new subject from scratch with a structured roadmap, flashcards, and quizzes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenNewNotebook}
                  className={`${tc.btnGreen} hit-target w-full px-4 py-2.5 text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer`}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>Start self-study notebook</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {courses.map((course) => (
              <div key={course.id} className={`${tc.card} p-5 flex flex-col justify-between gap-4`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <ThemeIcon theme={activeTheme} name="course" size={26} />
                    <div className="min-w-0">
                      <h3 className={`${tc.heading} text-xl leading-snug truncate`} title={course.title}>
                        {course.title}
                      </h3>
                      <p className={`${tc.muted} text-sm`}>{course.subtitle}</p>
                    </div>
                  </div>
                  <span className={`${course.progress > 0 ? tc.badgeSuccess : tc.badge} px-2.5 py-1 text-xs tabular-nums`}>
                    {course.progress}% ready
                  </span>
                </div>

                <div>
                  <div className={`${tc.progressTrack} h-2.5 w-full mb-2`}>
                    <div className={`${tc.progressFill} h-full`} style={{ width: `${course.progress}%` }} />
                  </div>
                  <p className={`text-xs ${tc.muted}`}>
                    Up next: <strong className="text-current">{course.nextLesson}</strong>
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    aria-label={`Open ${course.title} notebook`}
                    onClick={() => openCourseAction(course.id, 'board')}
                    className={`${tc.btnPrimary} px-4 py-2 text-sm inline-flex items-center gap-1.5 cursor-pointer`}
                  >
                    <span>Open notebook</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                  <span className={`text-xs font-semibold ${tc.muted} tabular-nums`}>
                    {course.flashcards.length} {course.flashcards.length === 1 ? 'card' : 'cards'} · {course.notes.length}{' '}
                    {course.notes.length === 1 ? 'note' : 'notes'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </motion.section>
    );
  };

  const renderWidgetsLayout = () => {
    if (dashboardWidgets.length === 0) {
      return (
        <section className={`${tc.card} p-8 text-center space-y-3`}>
          <p className="font-bold text-lg">All Today cards are hidden.</p>
          <p className={`text-sm ${tc.muted} max-w-md mx-auto`}>
            Turn cards back on in Customize, or restore the default layout in one click.
          </p>
          <button
            type="button"
            onClick={resetDashboardWidgets}
            className={`${tc.btnPrimary} hit-target px-5 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer`}
          >
            <RotateCcw size={15} aria-hidden="true" />
            Reset to default
          </button>
        </section>
      );
    }

    if (customizing) {
      return (
        <div className="space-y-6">
          {dashboardWidgets.map((wid, idx) => renderWidget(wid, idx))}
        </div>
      );
    }

    const leftWidgets = dashboardWidgets
      .map((wid, idx) => ({ wid, idx }))
      .filter((x) => WIDE_WIDGETS.includes(x.wid));
    const rightWidgets = dashboardWidgets
      .map((wid, idx) => ({ wid, idx }))
      .filter((x) => !WIDE_WIDGETS.includes(x.wid));

    if (leftWidgets.length > 0 && rightWidgets.length > 0) {
      return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            {leftWidgets.map(({ wid, idx }) => renderWidget(wid, idx))}
          </div>
          <div className="lg:col-span-5 space-y-6">
            {rightWidgets.map(({ wid, idx }) => renderWidget(wid, idx))}
          </div>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {dashboardWidgets.map((wid, idx) => (
          <div key={wid} className={WIDE_WIDGETS.includes(wid) ? 'lg:col-span-2' : ''}>
            {renderWidget(wid, idx)}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div data-tour="dashboard-customize-area" className="space-y-4">
        <motion.section {...stagger(0)} className={`${tc.card} p-6 sm:p-7`}>
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`${tc.badgeSuccess} inline-flex items-center gap-1.5 px-3 py-1 text-xs`}>
                  <ThemeIcon theme={activeTheme} name="streak" size={15} />
                  {streak.current === 0 ? 'Day 1 · Fresh start' : `${streak.current}-day study streak`}
                </span>
                {deadlines[0] && (
                  <span className={`${tc.badge} px-3 py-1 text-xs`}>
                    {deadlines[0].title} · {deadlines[0].dueLabel}
                  </span>
                )}
              </div>
              <h1 className={`${tc.heading} text-2xl sm:text-3xl leading-tight`}>
                {courses.length === 0
                  ? `Welcome, ${fullName}! Let’s create your first course notebook.`
                  : `Good evening, ${fullName}. Let’s take today one step at a time.`}
              </h1>
              <p className={`${tc.muted} text-base leading-relaxed`}>
                {courses.length === 0
                  ? 'Start by adding one class notebook—then upload files, explore its Board, and ask Study Chat.'
                  : tasks.length === 0
                  ? 'Nothing planned yet — pick a notebook or plan your week.'
                  : remainingTasks === 0
                  ? 'You finished every checklist item for today! Take a breather or try a quick review.'
                  : `You have ${remainingTasks} short study ${
                      remainingTasks === 1 ? 'step' : 'steps'
                    } left for today—about ${remainingMinutes} ${
                      remainingMinutes === 1 ? 'minute' : 'minutes'
                    } total.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {courses.length === 0 ? (
                <button
                  type="button"
                  data-tour="new-notebook-btn"
                  onClick={handleOpenNewNotebook}
                  className={`${tc.btnPrimary} hit-target inline-flex items-center gap-2 px-5 py-3 text-sm sm:text-base cursor-pointer`}
                >
                  <Plus size={18} aria-hidden="true" />
                  <span>New notebook</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openCourseAction(courses[0].id, 'board')}
                    className={`${tc.btnPrimary} hit-target inline-flex items-center gap-2 px-5 py-3 text-sm sm:text-base cursor-pointer`}
                  >
                    <span>Continue {courses[0].title}</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-tour="new-notebook-btn"
                    onClick={handleOpenNewNotebook}
                    className={`${tc.btnSecondary} hit-target inline-flex items-center gap-1.5 px-3.5 py-3 text-sm cursor-pointer`}
                  >
                    <Plus size={16} aria-hidden="true" />
                    <span>New notebook</span>
                  </button>
                </>
              )}
              <button
                type="button"
                data-tour="dashboard-customize-btn"
                onClick={() => {
                  playClick('pop');
                  setCustomizing((c) => !c);
                }}
                aria-expanded={customizing}
                className={`${tc.btnSecondary} hit-target inline-flex items-center gap-2 px-3.5 py-3 text-sm cursor-pointer`}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                <span>{customizing ? 'Done' : 'Customize'}</span>
              </button>
            </div>
          </div>
        </motion.section>

        {customizing && (
          <section
            data-tour="dashboard-customizer"
            className={`${tc.card} p-5 space-y-4`}
            aria-label="Customize your Home dashboard widgets"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className={`${tc.heading} text-lg`}>Customize your Today cards</h2>
                <p className={`text-xs sm:text-sm ${tc.muted}`}>
                  Turn cards on or off, and use the ↑ / ↓ buttons on any card below to reorder them.
                </p>
              </div>
              <button
                type="button"
                onClick={resetDashboardWidgets}
                className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <RotateCcw size={13} aria-hidden="true" />
                Reset to default
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {ALL_DASHBOARD_WIDGETS.map((w) => {
                const active = dashboardWidgets.includes(w.id);
                return (
                  <button
                    key={w.id}
                    type="button"
                    role="switch"
                    aria-checked={active}
                    aria-label={`Show ${w.label}`}
                    onClick={() => toggleDashboardWidget(w.id)}
                    className={`p-3 !rounded-2xl text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                      active ? tc.btnPrimary : tc.cardSoft
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-xs sm:text-sm">{w.label}</p>
                      <p className={`text-[11px] truncate ${active ? 'opacity-90' : tc.muted}`}>
                        {w.desc}
                      </p>
                    </div>
                    <span className="text-xs font-extrabold shrink-0" aria-hidden="true">
                      {active ? 'ON' : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {renderWidgetsLayout()}
    </div>
  );
};
