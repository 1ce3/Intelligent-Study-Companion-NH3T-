import React, { useRef, useState } from 'react';
import {
  Plus,
  Bookmark,
  Trash2,
  MessageSquare,
  FileText,
  Layers,
  CheckCircle2,
  Globe,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { ChatTextSegment, detectContentLang } from '../chat/ChatMessageContent';
import type { BookmarkView } from '../../data/mockStudyData';

type FilterKind = 'all' | 'note' | BookmarkView['kind'];

const FILTERS: { id: FilterKind; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'note', label: 'Notes' },
  { id: 'answer', label: 'Chat Answers' },
  { id: 'quiz', label: 'Quiz Items' },
  { id: 'flashcard', label: 'Cards' },
  { id: 'source', label: 'Sources' },
  { id: 'article', label: 'Readings' },
];

export const NotesPanel: React.FC = () => {
  const {
    activeTheme,
    activeCourse,
    bookmarks,
    removeBookmark,
    addCustomNote,
    deleteNote,
    setCourseTab,
    playClick,
  } = useStudy();

  const [filter, setFilter] = useState<FilterKind>('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const noteTitleRef = useRef<HTMLInputElement | null>(null);

  const toggleExpand = (id: string) => {
    playClick('click');
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const tc = getThemeClasses(activeTheme);
  if (!activeCourse) return null;

  const courseBookmarks = bookmarks.filter(
    (b) => !b.course || b.course.toLowerCase() === activeCourse.title.toLowerCase()
  );

  // Unified items list: Saved Notes + Bookmarks
  const unifiedItems = [
    ...activeCourse.notes.map((n) => ({
      id: `note-${n.id}`,
      rawId: n.id,
      kind: 'note' as const,
      kindLabel: 'Study Note',
      title: n.title,
      body: n.body,
      meta: n.source,
      date: n.savedAt,
      removable: true,
      url: undefined as string | undefined,
    })),
    ...courseBookmarks.map((b) => ({
      id: `bm-${b.id}`,
      rawId: b.id,
      kind: b.kind,
      kindLabel:
        b.kind === 'answer'
          ? 'Chat Answer'
          : b.kind === 'quiz'
          ? 'Quiz Item'
          : b.kind === 'flashcard'
          ? 'Flashcard'
          : b.kind === 'source'
          ? 'Source'
          : 'Reading',
      title: b.title,
      body: b.preview,
      meta: b.course || 'General',
      date: b.createdAt,
      removable: true,
      url: typeof b.snapshot?.url === 'string' ? b.snapshot.url : undefined,
    })),
  ].filter((item) => filter === 'all' || item.kind === filter);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    addCustomNote(title, body);
    setTitle('');
    setBody('');
    // Keep keyboard focus inside the form rather than letting it drop to <body> when submit disables (C-02/C-22)
    window.requestAnimationFrame(() => noteTitleRef.current?.focus());
  };

  const kindIcon = (kind: FilterKind) => {
    if (kind === 'answer') return <MessageSquare size={13} aria-hidden="true" />;
    if (kind === 'quiz') return <CheckCircle2 size={13} aria-hidden="true" />;
    if (kind === 'flashcard') return <Layers size={13} aria-hidden="true" />;
    if (kind === 'source') return <FileText size={13} aria-hidden="true" />;
    if (kind === 'article') return <Globe size={13} aria-hidden="true" />;
    return <Bookmark size={13} aria-hidden="true" />;
  };

  return (
    <div data-tour="bookmarks-workspace" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Unified Bookmarks & Saved Notes Stream */}
      <div className="lg:col-span-7 space-y-4">
        <div className={`${tc.cardSoft} p-3.5 space-y-2.5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={`${tc.heading} text-lg flex items-center gap-2`}>
              <Bookmark size={17} aria-hidden="true" />
              Bookmarks ({activeCourse.notes.length + courseBookmarks.length})
            </h2>
            <span className={`text-xs ${tc.muted}`}>
              Notes, saved answers, quiz items, cards &amp; sources in one place
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter bookmarks by type">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => {
                  playClick('click');
                  setFilter(f.id);
                }}
                className={`px-2.5 py-1 text-xs font-bold cursor-pointer ${
                  filter === f.id ? tc.btnPrimary : tc.btnSecondary
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* A0 Empty State */}
        {unifiedItems.length === 0 ? (
          <div className={`${tc.card} p-7 text-center space-y-3`}>
            <p className="font-bold text-base">
              {filter === 'all'
                ? `No bookmarks in ${activeCourse.title} yet.`
                : `No ${FILTERS.find((x) => x.id === filter)?.label.toLowerCase()} bookmarked yet.`}
            </p>
            <p className={`text-xs sm:text-sm ${tc.muted}`}>
              Bookmark chat answers, quiz questions, flashcards, or jot down a quick note on the right—saved
              notes also power your Practice Quizzes and Knowledge Graph.
            </p>
            <button
              type="button"
              onClick={() => setCourseTab('chat')}
              className={`${tc.btnPrimary} hit-target px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <MessageSquare size={14} aria-hidden="true" />
              Open Study Chat
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {unifiedItems.map((item) => {
              const isLong =
                Boolean(item.body) &&
                (item.body.length > 260 || item.body.split(/\r?\n/).length > 5);
              const isExpanded = Boolean(expandedIds[item.id]);

              return (
                <article key={item.id} className={`${tc.card} p-4 sm:p-5 space-y-2.5`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-[11px] inline-flex items-center gap-1`}>
                      {kindIcon(item.kind)}
                      {item.kindLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className={`${tc.badge} px-2.5 py-0.5 text-[11px]`}>{item.date}</span>
                      {item.removable && (
                        <button
                          type="button"
                          onClick={() => {
                            playClick('click');
                            if (item.kind === 'note') {
                              void deleteNote(item.rawId);
                            } else {
                              removeBookmark(item.rawId);
                            }
                          }}
                          aria-label={
                            item.kind === 'note'
                              ? `Delete note ${item.title}`
                              : `Remove bookmark ${item.title}`
                          }
                          className="min-h-[32px] px-2.5 py-1 rounded-full border border-[#fca5a5] bg-[#fef2f2] hover:bg-[#fee2e2] text-[#b91c1c] text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>{item.kind === 'note' ? 'Delete' : 'Remove'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <h3 className="font-bold text-base sm:text-lg leading-snug" lang={detectContentLang(item.title)}>
                    {item.title}
                  </h3>
                  {item.body && (
                    <div className="space-y-1.5" lang={detectContentLang(item.body)}>
                      <div
                        className={`aero-chat-prose text-sm leading-relaxed min-w-0 break-words relative ${
                          isLong && !isExpanded ? 'max-h-[10.5rem] overflow-hidden' : ''
                        }`}
                      >
                        <ChatTextSegment text={item.body} />
                        {isLong && !isExpanded && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white/95 via-white/75 to-transparent"
                          />
                        )}
                      </div>
                      {isLong && (
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => toggleExpand(item.id)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#0964b0] hover:underline underline-offset-2 py-1 cursor-pointer"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp size={14} aria-hidden="true" />
                              <span>Show less</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown size={14} aria-hidden="true" />
                              <span>Show more</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className={`text-xs font-semibold ${tc.muted}`}>From: {item.meta}</p>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold underline underline-offset-2"
                      >
                        Open link ↗
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick-Jot Study Note Form (feeds Knowledge Graph + Review Generator!) */}
      <form onSubmit={handleSave} className={`${tc.card} p-5 lg:col-span-5 space-y-3.5`}>
        <div>
          <h3 className={`${tc.heading} text-xl`}>Jot down a study note</h3>
          <p className={`text-xs mt-0.5 ${tc.muted}`}>
            Saved notes appear in your Bookmarks, connect in your Knowledge Graph, and unlock Practice Quizzes
            (2+ notes needed).
          </p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="note-title" className="text-xs font-bold block">
            Headline or key concept
          </label>
          <input
            ref={noteTitleRef}
            id="note-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Hypertonic vs. Hypotonic cells"
            className={`${tc.input} w-full px-3.5 py-2.5 text-sm`}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="note-body" className="text-xs font-bold block">
            Key takeaway
          </label>
          <textarea
            id="note-body"
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write it in your own words…"
            className={`${tc.input} w-full px-3.5 py-2.5 text-sm resize-none`}
          />
        </div>
        <button
          type="submit"
          disabled={!title.trim() || !body.trim()}
          className={`${tc.btnGreen} hit-target w-full px-4 py-2.5 inline-flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-45`}
        >
          <Plus size={16} aria-hidden="true" />
          Save to Bookmarks
        </button>
      </form>
    </div>
  );
};
