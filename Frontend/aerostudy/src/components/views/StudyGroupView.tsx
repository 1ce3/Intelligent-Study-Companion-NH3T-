import React, { useState, useMemo } from 'react';
import {
  BookmarkPlus,
  Check,
  Share2,
  Trash2,
  Search,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { ThemeIcon } from '../icons/ThemeIcons';

export const StudyGroupView: React.FC = () => {
  const {
    activeTheme,
    courses,
    sharedNotes,
    saveSharedNote,
    shareOwnNote,
    deleteOwnShare,
  } = useStudy();

  const [shareTitle, setShareTitle] = useState('');
  const [shareCourse, setShareCourse] = useState(courses[0]?.title || '');
  const [shareBody, setShareBody] = useState('');
  const [busy, setBusy] = useState(false);

  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const tc = getThemeClasses(activeTheme);

  const courseTags = useMemo(() => {
    const seen = new Set<string>();
    for (const item of sharedNotes) {
      if (item.courseCode) seen.add(item.courseCode);
    }
    return Array.from(seen);
  }, [sharedNotes]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sharedNotes.filter((item) => {
      if (courseFilter !== 'all' && item.courseCode !== courseFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.preview.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        item.courseCode.toLowerCase().includes(q)
      );
    });
  }, [courseFilter, searchQuery, sharedNotes]);

  const handleShareNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (shareTitle.trim().length < 3 || !shareBody.trim() || busy) return;
    setBusy(true);
    const ok = await shareOwnNote({
      title: shareTitle,
      course: shareCourse || courses[0]?.title || '',
      groupId: null,
      description: shareBody,
    });
    setBusy(false);
    if (ok) {
      setShareTitle('');
      setShareBody('');
    }
  };

  return (
    <div data-tour="community-workspace" className="space-y-6">
      {/* Clean Community Header */}
      <section className={`${tc.card} p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4`}>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <ThemeIcon theme={activeTheme} name="group" size={24} />
            <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs tabular-nums`}>
              {sharedNotes.length} shared {sharedNotes.length === 1 ? 'note' : 'notes'}
            </span>
          </div>
          <h1 className={`${tc.heading} text-2xl sm:text-3xl`}>Community</h1>
          <p className={`${tc.muted} text-sm sm:text-base`}>
            Share concise cheat sheets and study notes with classmates—and save theirs straight into your Bookmarks.
          </p>
        </div>
      </section>

      {/* Share Your Own Study Note */}
      <form onSubmit={handleShareNote} className={`${tc.card} p-5 sm:p-6 space-y-3.5`}>
        <h2 className={`${tc.heading} text-lg sm:text-xl flex items-center gap-2`}>
          <Share2 size={17} aria-hidden="true" />
          Share a study note with the community
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            minLength={3}
            maxLength={80}
            aria-label="Shared note title"
            value={shareTitle}
            onChange={(e) => setShareTitle(e.target.value)}
            placeholder="Title (e.g. Osmosis Quick Cheat Sheet)"
            className={`${tc.input} px-3.5 py-2.5 text-sm`}
          />
          <select
            aria-label="Course for shared note"
            value={shareCourse}
            onChange={(e) => setShareCourse(e.target.value)}
            className={`${tc.input} px-3.5 py-2.5 text-sm`}
          >
            <option value="">General</option>
            {courses.map((c) => (
              <option key={c.id} value={c.title}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
        <textarea
          rows={3}
          maxLength={500}
          aria-label="Shared note summary"
          value={shareBody}
          onChange={(e) => setShareBody(e.target.value)}
          placeholder="Write a clear summary, mnemonic, or exam tip classmates can save in 1 click…"
          className={`${tc.input} w-full px-3.5 py-2.5 text-sm resize-none`}
        />
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs ${tc.muted}`}>Visible to everyone in Community</span>
          <button
            type="submit"
            disabled={shareTitle.trim().length < 3 || !shareBody.trim() || busy}
            className={`${tc.btnPrimary} hit-target px-5 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45`}
          >
            <Share2 size={14} aria-hidden="true" />
            <span>{busy ? 'Sharing…' : 'Share note'}</span>
          </button>
        </div>
      </form>

      {/* Shared Classmate Study Sheets with Filter & Search */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <h2 className={`${tc.heading} text-xl`}>
            Shared study notes ({filteredNotes.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            {courseTags.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by course">
                <button
                  type="button"
                  onClick={() => setCourseFilter('all')}
                  aria-pressed={courseFilter === 'all'}
                  className={`${
                    courseFilter === 'all' ? tc.btnPrimary : tc.btnSecondary
                  } px-3 py-1 text-xs cursor-pointer`}
                >
                  All
                </button>
                {courseTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setCourseFilter(tag)}
                    aria-pressed={courseFilter === tag}
                    className={`${
                      courseFilter === tag ? tc.btnPrimary : tc.btnSecondary
                    } px-3 py-1 text-xs cursor-pointer`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}

            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 opacity-60 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Search shared notes"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes…"
                className={`${tc.input} pl-8 pr-7 py-1.5 text-xs w-44 sm:w-52`}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 opacity-65 hover:opacity-100 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        </div>

        {filteredNotes.length === 0 ? (
          <div className={`${tc.card} p-8 text-center text-sm ${tc.muted}`}>
            {sharedNotes.length === 0
              ? 'No shared study notes yet—be the first to share one above!'
              : 'No shared notes match that filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
            {filteredNotes.map((item) => (
              <article key={item.id} className={`${tc.card} p-5 flex flex-col justify-between gap-4`}>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs`}>{item.courseCode}</span>
                    <div className="flex items-center gap-1.5">
                      <span className={`text-xs font-semibold ${tc.muted}`}>By {item.author}</span>
                      {item.isOwn && (
                        <button
                          type="button"
                          onClick={() => deleteOwnShare(item.id)}
                          aria-label={`Delete your shared note ${item.title}`}
                          title="Delete shared note"
                          className="p-1 rounded hover:bg-black/8 text-[#b91c1c] cursor-pointer"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  <h3 className="font-bold text-lg leading-snug">{item.title}</h3>
                  <p className={`text-sm leading-relaxed ${tc.muted}`}>{item.preview}</p>
                </div>

                <button
                  type="button"
                  disabled={item.added}
                  onClick={() => saveSharedNote(item.id)}
                  className={`${
                    item.added ? tc.btnSecondary : tc.btnGreen
                  } hit-target w-full px-4 py-2.5 inline-flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-75`}
                >
                  {item.added ? (
                    <>
                      <Check size={16} aria-hidden="true" />
                      <span>Saved to Bookmarks</span>
                    </>
                  ) : (
                    <>
                      <BookmarkPlus size={16} aria-hidden="true" />
                      <span>Add to my Bookmarks</span>
                    </>
                  )}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
