import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { motion } from 'motion/react';
import {
  Sparkles,
  Check,
  RotateCcw,
  CalendarCheck2,
  GripVertical,
  Plus,
  Pencil,
  Trash2,
  X,
  Sun,
  Sunset,
  Moon,
  ArrowLeftRight,
  Calendar,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { ThemeIcon } from '../icons/ThemeIcons';
import { formatTime12h, type PlanBlock, type TimeSlotBand } from '../../data/mockStudyData';
import { ymd } from '../../api/adapters';
import type { BeEvent } from '../../api/client';

const DAYS: PlanBlock['day'][] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIME_BANDS: { id: TimeSlotBand; label: string; range: string; Icon: React.FC<{ size?: number }> }[] = [
  { id: 'morning', label: 'Morning', range: '8 AM – 12 PM', Icon: Sun },
  { id: 'afternoon', label: 'Afternoon', range: '12 PM – 5 PM', Icon: Sunset },
  { id: 'evening', label: 'Evening', range: '5 PM – 10 PM', Icon: Moon },
];
const DURATIONS = ['15 min', '30 min', '45 min', '60 min', '90 min'];

function slotFromTime24(time24: string): TimeSlotBand {
  const hour = Number(time24.split(':')[0]);
  if (!Number.isFinite(hour)) return 'evening';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

export const WeeklyPlanView: React.FC = () => {
  const {
    activeTheme,
    courses,
    planBlocks,
    missedEvents,
    draftUnplaced,
    draftFutureItems,
    planDraftState,
    startPlanDraft,
    toggleDraftBlock,
    approvePlanDraft,
    discardPlanDraft,
    movePlanBlock,
    updatePlanBlock,
    addPlanBlock,
    deletePlanBlock,
    deadlines,
    googleCalConnected,
    connectGoogleCalendar,
    syncGoogleCalendar,
    reducedMotion,
    playClick,
  } = useStudy();

  const [courseFilter, setCourseFilter] = useState<string>('ALL');
  const [selectedNotebookIds, setSelectedNotebookIds] = useState<string[]>([]);
  const [plannerNote, setPlannerNote] = useState('');
  const [mobileDay, setMobileDay] = useState<PlanBlock['day']>(() => {
    const idx = (new Date().getDay() + 6) % 7;
    return DAYS[idx] || 'Wed';
  });
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [hoverZone, setHoverZone] = useState<string | null>(null);
  const [editingBlock, setEditingBlock] = useState<PlanBlock | null>(null);
  const [addingNew, setAddingNew] = useState(false);

  // Form fields for Edit / Add Event Modal (A3 supports study | deadline | test | activity + exactDate!)
  const [formTitle, setFormTitle] = useState('');
  const [formKind, setFormKind] = useState<BeEvent['kind']>('study');
  const [formCourse, setFormCourse] = useState('BIO 101');
  const [formDay, setFormDay] = useState<PlanBlock['day']>('Wed');
  const [formExactDate, setFormExactDate] = useState(() => ymd(new Date()));
  const [formSlot, setFormSlot] = useState<TimeSlotBand>('evening');
  const [formTime24, setFormTime24] = useState('19:00');
  const [formDuration, setFormDuration] = useState('45 min');
  const [formCompleted, setFormCompleted] = useState(false);
  const [formError, setFormError] = useState('');

  const tc = getThemeClasses(activeTheme);
  const includedDraftCount = planBlocks.filter((b) => b.kind === 'draft' && b.included).length;

  const filteredBlocks =
    courseFilter === 'ALL' ? planBlocks : planBlocks.filter((b) => b.courseCode === courseFilter);

  const openEditModal = (block: PlanBlock) => {
    playClick('pop');
    setAddingNew(false);
    setEditingBlock(block);
    setFormTitle(block.title);
    setFormKind(block.eventKind ?? 'study');
    setFormCourse(block.courseCode);
    setFormDay(block.day);
    setFormExactDate(block.date || ymd(new Date()));
    setFormSlot(block.slot);
    setFormTime24(block.time24);
    setFormDuration(block.duration);
    setFormCompleted(Boolean(block.completed));
    setFormError('');
  };

  const openAddModal = (
    day: PlanBlock['day'] = mobileDay,
    slot: TimeSlotBand = 'evening',
    kind: BeEvent['kind'] = 'study'
  ) => {
    playClick('pop');
    setEditingBlock(null);
    setAddingNew(true);
    setFormTitle('');
    setFormKind(kind);
    setFormCourse(courses[0]?.code ?? 'GEN');
    setFormDay(day);
    setFormExactDate(ymd(new Date()));
    setFormSlot(slot);
    setFormTime24(slot === 'morning' ? '10:00' : slot === 'afternoon' ? '14:30' : '19:00');
    setFormDuration('45 min');
    setFormCompleted(false);
    setFormError('');
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setFormError('Please enter an event title.');
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(formTime24)) {
      setFormError('Please pick a valid start time.');
      return;
    }
    setFormError('');
    if (addingNew) {
      addPlanBlock({
        day: formDay,
        slot: formSlot,
        time24: formTime24,
        title: formTitle.trim(),
        courseCode: formCourse,
        duration: formDuration,
        kind: 'confirmed',
        eventKind: formKind,
        exactDate: formKind === 'deadline' || formKind === 'test' ? formExactDate : undefined,
        completed: formCompleted,
      });
    } else if (editingBlock) {
      updatePlanBlock(editingBlock.id, {
        day: formDay,
        slot: formSlot,
        time24: formTime24,
        title: formTitle.trim(),
        courseCode: formCourse,
        duration: formDuration,
        completed: formCompleted,
      });
    }
    setEditingBlock(null);
    setAddingNew(false);
  };

  const handleDrop = (day: PlanBlock['day'], slot: TimeSlotBand, e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || draggingId;
    setDraggingId(null);
    setHoverZone(null);
    if (id) movePlanBlock(id, day, slot);
  };

  const toggleNotebookSelection = (id: string) => {
    playClick('click');
    setSelectedNotebookIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleStartDraft = () => {
    startPlanDraft({
      ...(selectedNotebookIds.length > 0 ? { notebook_ids: selectedNotebookIds } : {}),
      ...(plannerNote.trim() ? { note: plannerNote.trim() } : {}),
    });
  };

  const uniqueCourseCodes = Array.from(
    new Set([...courses.map((c) => c.code), ...planBlocks.map((b) => b.courseCode)])
  );

  return (
    <div data-tour="calendar-workspace" className="space-y-6">
      {/* Header & Human-in-the-Loop Controls */}
      <section data-tour="calendar-controls" className={`${tc.card} p-5 sm:p-6 space-y-4`}>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <ThemeIcon theme={activeTheme} name="plan" size={22} />
              <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs`}>
                Drag &amp; drop or click to edit
              </span>
            </div>
            <h1 className={`${tc.heading} text-2xl sm:text-3xl`}>Weekly Plan</h1>
            <p className={`${tc.muted} text-sm sm:text-base`}>
              Draft sessions around deadlines, add tests or deadlines, drag cards across days, or sync with Google Calendar.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openAddModal(mobileDay, 'evening', 'study')}
              className={`${tc.btnSecondary} hit-target px-3.5 py-2.5 inline-flex items-center gap-1.5 text-xs sm:text-sm cursor-pointer`}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Add event</span>
            </button>

            <button
              type="button"
              onClick={() => openAddModal(mobileDay, 'afternoon', 'deadline')}
              className={`${tc.btnSecondary} hit-target px-3.5 py-2.5 inline-flex items-center gap-1.5 text-xs sm:text-sm cursor-pointer`}
            >
              <Calendar size={15} aria-hidden="true" />
              <span>Add deadline / test</span>
            </button>

            {(planDraftState === 'idle' || planDraftState === 'approved') && (
              <button
                type="button"
                onClick={handleStartDraft}
                className={`${tc.btnPrimary} hit-target px-4 py-2.5 inline-flex items-center gap-2 text-xs sm:text-sm cursor-pointer`}
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>{planDraftState === 'approved' ? 'Plan again' : 'Plan my week around deadlines'}</span>
              </button>
            )}

            {planDraftState === 'generating' && (
              <div className={`${tc.badgeAccent} px-4 py-2.5 text-sm inline-flex items-center gap-2`}>
                <Sparkles size={16} aria-hidden="true" />
                <span>Drafting sessions…</span>
              </div>
            )}

            {planDraftState === 'reviewing' && (
              <>
                <button
                  type="button"
                  disabled={includedDraftCount === 0}
                  onClick={approvePlanDraft}
                  className={`${tc.btnGreen} hit-target px-4 py-2.5 inline-flex items-center gap-2 text-xs sm:text-sm cursor-pointer disabled:opacity-45`}
                >
                  <Check size={16} aria-hidden="true" />
                  <span>
                    Approve &amp; add {includedDraftCount} {includedDraftCount === 1 ? 'session' : 'sessions'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={discardPlanDraft}
                  className={`${tc.btnSecondary} hit-target px-3.5 py-2.5 text-xs sm:text-sm cursor-pointer`}
                >
                  Discard draft
                </button>
              </>
            )}

            {planDraftState === 'approved' && (
              <span className={`${tc.badgeSuccess} px-3 py-2 text-xs inline-flex items-center gap-1.5`}>
                <CalendarCheck2 size={15} aria-hidden="true" />
                Week planned!
              </span>
            )}
          </div>
        </div>

        {/* A3 Notebook Selection + Planner Note + A2 Google Calendar Sync Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-black/10">
          <div className="flex flex-wrap items-center gap-2">
            {courses.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Notebooks to include in draft">
                <span className={`text-xs font-bold ${tc.muted}`}>Plan for:</span>
                {courses.map((c) => {
                  const picked = selectedNotebookIds.length === 0 || selectedNotebookIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={picked}
                      onClick={() => toggleNotebookSelection(c.id)}
                      className={`px-2.5 py-1 text-xs font-bold cursor-pointer ${
                        picked ? tc.btnPrimary : tc.btnSecondary
                      }`}
                    >
                      {c.code}
                    </button>
                  );
                })}
              </div>
            )}
            <input
              type="text"
              aria-label="Optional planner note"
              value={plannerNote}
              onChange={(e) => setPlannerNote(e.target.value)}
              placeholder="Optional note (e.g. away Friday)…"
              className={`${tc.input} px-3 py-1 text-xs w-48 sm:w-56`}
            />
          </div>

          {/* A2 Google Calendar Controls */}
          <div data-tour="google-calendar-controls" className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={connectGoogleCalendar}
              className={`${googleCalConnected ? tc.btnGreen : tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Calendar size={13} aria-hidden="true" />
              <span>{googleCalConnected ? 'Google Calendar connected' : 'Connect Google Calendar'}</span>
            </button>
            <button
              type="button"
              onClick={syncGoogleCalendar}
              className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* Course Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/10">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter calendar by course">
            <span className={`text-xs font-bold mr-1 ${tc.muted}`}>Filter view:</span>
            <button
              type="button"
              onClick={() => setCourseFilter('ALL')}
              aria-pressed={courseFilter === 'ALL'}
              className={`px-3 py-1 text-xs font-bold cursor-pointer ${
                courseFilter === 'ALL' ? tc.btnPrimary : tc.btnSecondary
              }`}
            >
              All courses
            </button>
            {uniqueCourseCodes.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setCourseFilter(code)}
                aria-pressed={courseFilter === code}
                className={`px-3 py-1 text-xs font-bold cursor-pointer ${
                  courseFilter === code ? tc.btnPrimary : tc.btnSecondary
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* A3 Reschedule Missed Sessions Banner */}
      {missedEvents.length > 0 && (
        <section className={`${tc.card} p-4 flex flex-wrap items-center justify-between gap-3 border-l-4 border-[#d97706]`}>
          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <AlertTriangle size={17} className="text-[#d97706] shrink-0" aria-hidden="true" />
            <span>
              You have <strong>{missedEvents.length}</strong> missed study{' '}
              {missedEvents.length === 1 ? 'session' : 'sessions'} that can be rescheduled into free slots.
            </span>
          </div>
          <button
            type="button"
            onClick={() => startPlanDraft({ reschedule_event_ids: missedEvents.map((e) => e.id) })}
            className={`${tc.btnPrimary} px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
          >
            <RotateCcw size={13} aria-hidden="true" />
            Reschedule missed
          </button>
        </section>
      )}

      {/* A3 Draft Unplaced Items & Beyond-7-Days Notice */}
      {planDraftState === 'reviewing' && (draftUnplaced.length > 0 || draftFutureItems.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {draftUnplaced.length > 0 && (
            <section className={`${tc.card} p-4 space-y-2`}>
              <p className="text-xs font-bold text-[#9a3412] flex items-center gap-1.5">
                <AlertTriangle size={14} aria-hidden="true" />
                Could not fit ({draftUnplaced.length})
              </p>
              <ul className="space-y-1 text-xs">
                {draftUnplaced.map((u, i) => (
                  <li key={i}>
                    <strong>{u.title}</strong> — <span className={tc.muted}>{u.reason}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {draftFutureItems.length > 0 && (
            <section className={`${tc.card} p-4 space-y-2`}>
              <p className="text-xs font-bold">Planned beyond this 7-day grid ({draftFutureItems.length})</p>
              <ul className="space-y-1 text-xs">
                {draftFutureItems.map((it) => (
                  <li key={it.tmp_id}>
                    <strong>{it.title}</strong> ({it.date} · {formatTime12h(it.time)})
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* MOBILE DAY-LIST VIEW (< 768px) */}
      <section className="md:hidden space-y-4" aria-label="Mobile daily schedule">
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Choose day of week">
          {DAYS.map((day) => {
            const count = filteredBlocks.filter((b) => b.day === day).length;
            const active = mobileDay === day;
            return (
              <button
                key={day}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobileDay(day)}
                className={`px-3 py-2 text-xs font-bold shrink-0 cursor-pointer flex flex-col items-center min-w-[54px] ${
                  active ? tc.btnPrimary : tc.btnSecondary
                }`}
              >
                <span>{day}</span>
                <span className="text-[10px] opacity-80 tabular-nums">
                  {count} {count === 1 ? 'item' : 'items'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          {TIME_BANDS.map(({ id: slotId, label, range, Icon }) => {
            const blocks = filteredBlocks.filter((b) => b.day === mobileDay && b.slot === slotId);
            return (
              <div key={slotId} className={`${tc.card} p-4 space-y-3`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon size={16} />
                    <h2 className="font-bold text-sm">{label}</h2>
                    <span className={`text-xs ${tc.muted}`}>{range}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAddModal(mobileDay, slotId)}
                    aria-label={`Add study session on ${mobileDay} ${label}`}
                    className={`${tc.btnSecondary} px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer`}
                  >
                    <Plus size={12} aria-hidden="true" />
                    Add
                  </button>
                </div>

                {blocks.length === 0 ? (
                  <p className={`text-xs ${tc.muted} py-1`}>No sessions scheduled yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {blocks.map((block) => {
                      const isDraft = block.kind === 'draft';
                      return (
                        <div key={block.id} className={`${tc.cardSoft} p-3 space-y-2`}>
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(block)}
                              className="text-left flex-1 min-w-0 cursor-pointer"
                            >
                              <p className="text-xs font-bold opacity-75 tabular-nums">
                                {formatTime12h(block.time24)} · {block.duration} · {block.courseCode}
                              </p>
                              <p className={`font-bold text-sm mt-0.5 ${block.completed ? 'line-through opacity-70' : ''}`}>
                                {block.title}
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(block)}
                              aria-label={`Edit ${block.title}`}
                              className={`${tc.btnSecondary} w-9 h-9 flex items-center justify-center shrink-0 cursor-pointer`}
                            >
                              <Pencil size={14} />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/10">
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
                              <ArrowLeftRight size={12} aria-hidden="true" />
                              <span className="sr-only">Move {block.title} to another day</span>
                              <select
                                aria-label={`Move ${block.title} to another day`}
                                value={block.day}
                                onChange={(e) =>
                                  movePlanBlock(block.id, e.target.value as PlanBlock['day'], block.slot)
                                }
                                className={`${tc.input} px-2 py-1 text-xs`}
                              >
                                {DAYS.map((d) => (
                                  <option key={d} value={d}>
                                    Move: {d}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {isDraft && (
                              <button
                                type="button"
                                onClick={() => toggleDraftBlock(block.id)}
                                className="text-xs font-bold underline cursor-pointer"
                              >
                                {block.included ? 'Skip' : 'Keep'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* DESKTOP / TABLET MODULAR TIMETABLE (>= 768px) */}
      <section data-tour="calendar-grid" className="hidden md:block overflow-x-auto pb-2">
        <div className="min-w-[880px] space-y-3">
          <div className="grid grid-cols-[112px_repeat(7,minmax(0,1fr))] gap-2.5 items-center">
            <div className={`text-xs font-bold px-2 ${tc.muted}`}>Time band</div>
            {DAYS.map((day) => {
              const isToday = day === DAYS[(new Date().getDay() + 6) % 7];
              return (
                <div key={day} className={`${tc.cardSoft} px-3 py-2 flex items-center justify-between gap-1`}>
                  <span className="font-bold text-sm">{day}</span>
                  {isToday && <span className={`${tc.badgeAccent} px-2 py-0.5 text-[10px]`}>Today</span>}
                </div>
              );
            })}
          </div>

          {TIME_BANDS.map(({ id: slotId, label, range, Icon }) => (
            <div key={slotId} className="grid grid-cols-[112px_repeat(7,minmax(0,1fr))] gap-2.5 items-stretch">
              <div className={`${tc.cardSoft} p-3 flex flex-col justify-center gap-1`}>
                <span className="inline-flex items-center gap-1.5 font-bold text-xs sm:text-sm">
                  <Icon size={15} />
                  {label}
                </span>
                <span className={`text-[11px] ${tc.muted}`}>{range}</span>
              </div>

              {DAYS.map((day) => {
                const zoneKey = `${day}-${slotId}`;
                const isOver = hoverZone === zoneKey;
                const blocks = filteredBlocks.filter((b) => b.day === day && b.slot === slotId);

                return (
                  <div
                    key={zoneKey}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (hoverZone !== zoneKey) setHoverZone(zoneKey);
                    }}
                    onDragLeave={() => {
                      if (hoverZone === zoneKey) setHoverZone(null);
                    }}
                    onDrop={(e) => handleDrop(day, slotId, e)}
                    className={`min-h-[126px] p-2 flex flex-col gap-2 transition-colors ${
                      activeTheme === 'webcore'
                        ? `rounded-lg border-2 ${
                            isOver ? 'bg-[#fff3a6] border-dashed border-[#274bb3]' : 'bg-[#fffdf7] border-[#1c2030]/35'
                          }`
                        : `rounded-2xl border ${
                            isOver ? 'bg-[#d8f3ff] border-2 border-dashed border-[#0070c9]' : 'bg-white/75 border-[#9ad4f2]/70'
                          }`
                    }`}
                  >
                    {blocks.map((block) => {
                      const isDraft = block.kind === 'draft';
                      const isExcluded = isDraft && !block.included;
                      const formattedTime = formatTime12h(block.time24);
                      return (
                        <motion.div
                          key={block.id}
                          layout={!reducedMotion}
                          draggable
                          onDragStart={(e) => {
                            const de = e as unknown as React.DragEvent;
                            de.dataTransfer?.setData('text/plain', block.id);
                            setDraggingId(block.id);
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setHoverZone(null);
                          }}
                          className={`group relative rounded-xl p-2.5 text-left transition cursor-grab active:cursor-grabbing ${
                            draggingId === block.id ? 'opacity-50 scale-[0.98]' : ''
                          } ${isExcluded ? 'opacity-45' : ''} ${
                            isDraft
                              ? activeTheme === 'webcore'
                                ? 'bg-[#fff7cc] border-2 border-dashed border-[#1c2030]'
                                : 'bg-[#e3f7ec] border-2 border-dashed border-[#189b52]'
                              : block.completed
                              ? activeTheme === 'webcore'
                                ? 'bg-[#d4fae4] border-2 border-[#1c2030]'
                                : 'bg-[#e8f7ef] border border-[#86efac]'
                              : activeTheme === 'webcore'
                              ? 'bg-[#eef2ff] border-2 border-[#1c2030] shadow-[2px_2px_0_#1c2030]'
                              : 'bg-gradient-to-b from-white to-[#e6f6ff] border border-[#72c3ec] shadow-xs'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => openEditModal(block)}
                            aria-label={`Edit ${block.title} on ${block.day} at ${formattedTime}`}
                            className="w-full text-left space-y-1 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <GripVertical size={12} className="opacity-55 shrink-0" aria-hidden="true" />
                                {formattedTime}
                              </span>
                              <Pencil size={11} className="opacity-50 group-hover:opacity-100 shrink-0" aria-hidden="true" />
                            </div>
                            <p className={`font-bold text-xs leading-snug ${block.completed ? 'line-through opacity-75' : ''}`}>
                              {block.title}
                            </p>
                            <div className="flex items-center justify-between gap-1 text-[10px] font-semibold opacity-80">
                              <span>{block.courseCode}</span>
                              <span>{block.duration}</span>
                            </div>
                          </button>

                          {isDraft && (
                            <div className="pt-1.5 mt-1 border-t border-black/10 flex justify-end">
                              <button
                                type="button"
                                onClick={() => toggleDraftBlock(block.id)}
                                className="text-[11px] font-bold underline cursor-pointer"
                              >
                                {block.included ? 'Skip' : 'Keep'}
                              </button>
                            </div>
                          )}
                        </motion.div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => openAddModal(day, slotId)}
                      aria-label={`Add study session on ${day} ${label}`}
                      className="mt-auto w-full py-1.5 rounded-lg text-[11px] font-semibold opacity-45 hover:opacity-100 hover:bg-black/5 transition cursor-pointer inline-flex items-center justify-center gap-1"
                    >
                      <Plus size={11} aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      {/* Deadlines Reference Strip */}
      <section className={`${tc.cardSoft} p-4 flex flex-wrap items-center justify-between gap-3`}>
        <span className="text-sm font-bold">Upcoming deadlines &amp; tests factored into your week:</span>
        {deadlines.length === 0 ? (
          <span className={`text-xs ${tc.muted}`}>None added yet — click “Add deadline / test” above.</span>
        ) : (
          <div className="flex flex-wrap gap-2">
            {deadlines.map((d) => (
              <span key={d.id} className={`${tc.badge} px-3 py-1 text-xs`}>
                {d.title} ({d.dueLabel})
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Edit / Add Calendar Event Modal (A3 supports study | deadline | test | activity) */}
      <Dialog.Root
        open={Boolean(editingBlock) || addingNew}
        onOpenChange={(open) => {
          if (!open) {
            setEditingBlock(null);
            setAddingNew(false);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[78] bg-black/40 backdrop-blur-[2px]" />
          <Dialog.Content
            data-modal-layer="true"
            className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[79] w-[calc(100vw-2rem)] max-w-md max-h-[90vh] overflow-y-auto overscroll-contain focus:outline-none ${
              activeTheme === 'webcore' ? 'webcore-window' : `${tc.card} p-6`
            }`}
          >
            {activeTheme === 'webcore' && (
              <div className="webcore-titlebar px-4 py-1.5 flex items-center justify-between">
                <span className="webcore-pixel text-xs">
                  {addingNew ? 'NEW_EVENT.APP' : 'EDIT_EVENT.APP'}
                </span>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Close session editor"
                    className="min-w-10 min-h-10 -my-1 -mr-1.5 rounded-sm bg-[#f5efe0] border-2 border-[#1c2030] text-[#1c2030] flex items-center justify-center cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </Dialog.Close>
              </div>
            )}

            <form onSubmit={handleSaveModal} noValidate className={activeTheme === 'webcore' ? 'p-5 space-y-4' : 'space-y-4'}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Dialog.Title className={`${tc.heading} text-2xl`}>
                    {addingNew ? 'Add calendar event' : 'Edit study session'}
                  </Dialog.Title>
                  <Dialog.Description className={`text-xs sm:text-sm ${tc.muted}`}>
                    Add a study block, deadline, test, or activity.
                  </Dialog.Description>
                </div>
                {activeTheme !== 'webcore' && (
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      aria-label="Close session editor"
                      className={`${tc.btnSecondary} w-10 h-10 flex items-center justify-center shrink-0 cursor-pointer`}
                    >
                      <X size={16} />
                    </button>
                  </Dialog.Close>
                )}
              </div>

              {addingNew && (
                <div className="space-y-1">
                  <label htmlFor="session-kind" className="text-xs font-bold block">
                    Event type
                  </label>
                  <select
                    id="session-kind"
                    value={formKind}
                    onChange={(e) => setFormKind(e.target.value as BeEvent['kind'])}
                    className={`${tc.input} w-full px-3 py-2 text-sm`}
                  >
                    <option value="study">Study session</option>
                    <option value="deadline">Assignment / Deadline</option>
                    <option value="test">Quiz / Exam</option>
                    <option value="activity">Class / Activity</option>
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="session-title" className="text-xs font-bold block">
                  Title
                </label>
                <input
                  id="session-title"
                  type="text"
                  value={formTitle}
                  onChange={(e) => {
                    setFormTitle(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder={formKind === 'test' ? 'e.g. BIO 101 Midterm Exam' : 'e.g. Osmosis Flashcards Review'}
                  className={`${tc.input} w-full px-3.5 py-2.5 text-sm`}
                />
              </div>

              {addingNew && (formKind === 'deadline' || formKind === 'test') ? (
                <div className="space-y-1">
                  <label htmlFor="session-date" className="text-xs font-bold block">
                    Date
                  </label>
                  <input
                    id="session-date"
                    type="date"
                    value={formExactDate}
                    onChange={(e) => setFormExactDate(e.target.value)}
                    className={`${tc.input} w-full px-3 py-2 text-sm`}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="session-day" className="text-xs font-bold block">
                      Day
                    </label>
                    <select
                      id="session-day"
                      value={formDay}
                      onChange={(e) => setFormDay(e.target.value as PlanBlock['day'])}
                      className={`${tc.input} w-full px-3 py-2 text-sm`}
                    >
                      {DAYS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="session-slot" className="text-xs font-bold block">
                      Time band
                    </label>
                    <select
                      id="session-slot"
                      value={formSlot}
                      onChange={(e) => {
                        const nextSlot = e.target.value as TimeSlotBand;
                        setFormSlot(nextSlot);
                        if (slotFromTime24(formTime24) !== nextSlot) {
                          setFormTime24(
                            nextSlot === 'morning' ? '10:00' : nextSlot === 'afternoon' ? '14:30' : '19:00'
                          );
                        }
                      }}
                      className={`${tc.input} w-full px-3 py-2 text-sm`}
                    >
                      <option value="morning">Morning (8 AM – 12 PM)</option>
                      <option value="afternoon">Afternoon (12 PM – 5 PM)</option>
                      <option value="evening">Evening (5 PM – 10 PM)</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="session-time" className="text-xs font-bold block">
                    Start time
                  </label>
                  <input
                    id="session-time"
                    type="time"
                    value={formTime24}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormTime24(val);
                      if (/^\d{2}:\d{2}$/.test(val)) setFormSlot(slotFromTime24(val));
                      if (formError) setFormError('');
                    }}
                    className={`${tc.input} w-full px-3 py-2 text-sm tabular-nums`}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="session-duration" className="text-xs font-bold block">
                    Duration
                  </label>
                  <select
                    id="session-duration"
                    value={formDuration}
                    onChange={(e) => setFormDuration(e.target.value)}
                    className={`${tc.input} w-full px-3 py-2 text-sm`}
                  >
                    {DURATIONS.map((dur) => (
                      <option key={dur} value={dur}>
                        {dur}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div className="space-y-1">
                  <label htmlFor="session-course" className="text-xs font-bold block">
                    Course
                  </label>
                  <select
                    id="session-course"
                    value={formCourse}
                    onChange={(e) => setFormCourse(e.target.value)}
                    className={`${tc.input} w-full px-3 py-2 text-sm`}
                  >
                    <option value="GEN">General</option>
                    {uniqueCourseCodes.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs font-bold py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formCompleted}
                    onChange={(e) => setFormCompleted(e.target.checked)}
                    className="w-4 h-4"
                  />
                  <span>Mark completed</span>
                </label>
              </div>

              {formError && (
                <p role="alert" className="text-xs font-bold text-[#b91c1c]">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/10">
                {editingBlock ? (
                  <button
                    type="button"
                    onClick={() => {
                      deletePlanBlock(editingBlock.id);
                      setEditingBlock(null);
                    }}
                    className={`${tc.btnSecondary} px-3.5 py-2 text-xs inline-flex items-center gap-1.5 text-[#b91c1c] cursor-pointer`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Delete
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex gap-2">
                  <Dialog.Close asChild>
                    <button type="button" className={`${tc.btnSecondary} hit-target px-4 py-2 text-xs sm:text-sm cursor-pointer`}>
                      Cancel
                    </button>
                  </Dialog.Close>
                  <button type="submit" className={`${tc.btnPrimary} hit-target px-5 py-2 text-xs sm:text-sm cursor-pointer`}>
                    {addingNew ? 'Add to calendar' : 'Save changes'}
                  </button>
                </div>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
};
