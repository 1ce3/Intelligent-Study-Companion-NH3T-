import React, { useState, useMemo, useRef } from 'react';
import {
  BookmarkPlus,
  Check,
  Share2,
  Trash2,
  Search,
  X,
  Users,
  Trophy,
  Copy,
  Flame,
  Plus,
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
    groups,
    leaderboard,
    createStudyGroup,
    joinStudyGroup,
  } = useStudy();

  const [tab, setTab] = useState<'notes' | 'groups'>('notes');
  const [shareTitle, setShareTitle] = useState('');
  const [shareCourse, setShareCourse] = useState(courses[0]?.title || '');
  const [shareBody, setShareBody] = useState('');
  const [busy, setBusy] = useState(false);

  const [newGroupName, setNewGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [groupBusy, setGroupBusy] = useState(false);

  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const communityTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const COMMUNITY_TABS: Array<'notes' | 'groups'> = ['notes', 'groups'];

  const handleCommunityTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % COMMUNITY_TABS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
      nextIdx = (idx - 1 + COMMUNITY_TABS.length) % COMMUNITY_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = COMMUNITY_TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      setTab(COMMUNITY_TABS[nextIdx]);
      communityTabRefs.current[nextIdx]?.focus();
    }
  };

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

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim() || groupBusy) return;
    setGroupBusy(true);
    const ok = await createStudyGroup(newGroupName.trim(), true);
    setGroupBusy(false);
    if (ok) setNewGroupName('');
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || groupBusy) return;
    setGroupBusy(true);
    const ok = await joinStudyGroup(joinCode.trim());
    setGroupBusy(false);
    if (ok) setJoinCode('');
  };

  return (
    <div data-tour="community-workspace" className="space-y-6">
      {/* Clean Community Header + Tabs */}
      <section className={`${tc.card} p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4`}>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <ThemeIcon theme={activeTheme} name="group" size={24} />
            <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs tabular-nums`}>
              {sharedNotes.length} shared {sharedNotes.length === 1 ? 'note' : 'notes'} · {groups.length} {groups.length === 1 ? 'group' : 'groups'}
            </span>
          </div>
          <h1 className={`${tc.heading} text-2xl sm:text-3xl`}>Community</h1>
          <p className={`${tc.muted} text-sm sm:text-base`}>
            Share concise cheat sheets, form Study Groups with invite codes, and climb the group streak leaderboard.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0" role="tablist" aria-label="Community sections">
          <button
            ref={(el) => {
              communityTabRefs.current[0] = el;
            }}
            type="button"
            role="tab"
            aria-selected={tab === 'notes'}
            tabIndex={tab === 'notes' ? 0 : -1}
            onClick={() => setTab('notes')}
            onKeyDown={(e) => handleCommunityTabKeyDown(e, 0)}
            className={`px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer ${tab === 'notes' ? tc.btnPrimary : tc.btnSecondary}`}
          >
            Shared Notes
          </button>
          <button
            ref={(el) => {
              communityTabRefs.current[1] = el;
            }}
            type="button"
            role="tab"
            aria-selected={tab === 'groups'}
            tabIndex={tab === 'groups' ? 0 : -1}
            onClick={() => setTab('groups')}
            onKeyDown={(e) => handleCommunityTabKeyDown(e, 1)}
            className={`px-4 py-2 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer ${tab === 'groups' ? tc.btnPrimary : tc.btnSecondary}`}
          >
            <Users size={14} aria-hidden="true" />
            <span>Study Groups ({groups.length})</span>
          </button>
        </div>
      </section>

      {tab === 'groups' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Create & Join Study Group + My Groups */}
          <div className="lg:col-span-7 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <form onSubmit={handleCreateGroup} className={`${tc.card} p-5 space-y-3`}>
                <h2 className={`${tc.heading} text-base flex items-center gap-1.5`}>
                  <Plus size={15} aria-hidden="true" />
                  Create a study group
                </h2>
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Group name (e.g. DSA Finals Squad)"
                  className={`${tc.input} w-full px-3 py-2 text-sm`}
                />
                <button
                  type="submit"
                  disabled={!newGroupName.trim() || groupBusy}
                  className={`${tc.btnGreen} w-full px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50`}
                >
                  {groupBusy ? 'Creating…' : 'Create group'}
                </button>
              </form>

              <form onSubmit={handleJoinGroup} className={`${tc.card} p-5 space-y-3`}>
                <h2 className={`${tc.heading} text-base flex items-center gap-1.5`}>
                  <Users size={15} aria-hidden="true" />
                  Join via invite code
                </h2>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Paste invite code…"
                  className={`${tc.input} w-full px-3 py-2 text-sm`}
                />
                <button
                  type="submit"
                  disabled={!joinCode.trim() || groupBusy}
                  className={`${tc.btnPrimary} w-full px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50`}
                >
                  {groupBusy ? 'Joining…' : 'Join group'}
                </button>
              </form>
            </div>

            <section className={`${tc.card} p-5 space-y-3`}>
              <h2 className={`${tc.heading} text-lg`}>Your study groups ({groups.length})</h2>
              {groups.length === 0 ? (
                <p className={`text-sm ${tc.muted}`}>
                  You haven’t joined a study group yet. Create one above and share its invite code with classmates!
                </p>
              ) : (
                <div className="space-y-2.5">
                  {groups.map((g) => (
                    <div key={g.id} className={`${tc.cardSoft} p-3.5 flex flex-wrap items-center justify-between gap-3`}>
                      <div>
                        <p className="font-bold text-sm">{g.name}</p>
                        <p className={`text-xs ${tc.muted}`}>
                          {g.memberCount} {g.memberCount === 1 ? 'member' : 'members'} · Streak: {g.currentStreak}d (best {g.longestStreak}d)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(g.inviteCode).catch(() => {});
                          setCopiedCode(g.inviteCode);
                          window.setTimeout(() => setCopiedCode(null), 1800);
                        }}
                        className={`${tc.btnSecondary} px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
                      >
                        {copiedCode === g.inviteCode ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copiedCode === g.inviteCode ? 'Copied!' : `Code: ${g.inviteCode}`}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Group Streak Leaderboard */}
          <section className={`${tc.card} p-5 lg:col-span-5 space-y-3`}>
            <h2 className={`${tc.heading} text-lg flex items-center gap-2`}>
              <Trophy size={18} className="text-[#d97706]" aria-hidden="true" />
              Group Streak Leaderboard
            </h2>
            {leaderboard.length === 0 ? (
              <p className={`text-xs sm:text-sm ${tc.muted}`}>
                No public groups on the leaderboard yet. Create a study group and complete daily goals together!
              </p>
            ) : (
              <ol className="space-y-2">
                {leaderboard.map((entry, idx) => (
                  <li key={entry.id} className={`${tc.cardSoft} p-3 flex items-center justify-between gap-2 text-xs sm:text-sm`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`${idx === 0 ? tc.badgeWarn : tc.badge} w-6 h-6 rounded-full inline-flex items-center justify-center font-bold text-xs shrink-0`}>
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold truncate">{entry.name}</p>
                        <p className={`text-[11px] ${tc.muted}`}>
                          {entry.memberCount} {entry.memberCount === 1 ? 'member' : 'members'}
                        </p>
                      </div>
                    </div>
                    <span className={`${tc.badgeSuccess} px-2.5 py-1 text-xs inline-flex items-center gap-1 shrink-0 tabular-nums`}>
                      <Flame size={12} aria-hidden="true" />
                      {entry.currentStreak}d
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}

      {tab === 'notes' && (
        <>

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
        </>
      )}
    </div>
  );
};
