import React, { useState, useRef, useEffect } from 'react';
import { Check, RotateCcw, LogOut, Download, User, Globe, Shield, Volume2, VolumeX, Accessibility } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { Api } from '../../api/client';
import { getThemeClasses } from '../../utils/themeTokens';
import { ThemeIcon } from '../icons/ThemeIcons';

const LANGUAGE_OPTIONS = [
  { id: 'auto' as const, label: 'Auto-detect (EN / VI)' },
  { id: 'en' as const, label: 'English' },
  { id: 'vi' as const, label: 'Tiếng Việt' },
];

const CONFIDENCE_LABELS = ['', 'Lost', 'Shaky', 'Okay', 'Good', 'Confident'];

const REPLY_MODES = [
  {
    id: 'coach' as const,
    title: 'Coach step-by-step',
    desc: 'Guides you with short hints & friendly check-in questions.',
  },
  {
    id: 'direct' as const,
    title: 'Explain simply (Direct)',
    desc: 'Gives a clear, straightforward answer with source citations right away.',
  },
];

const EXPLANATION_FLAVORS = [
  { id: 'everyday-analogies' as const, label: 'Everyday analogies first' },
  { id: 'concise-bullets' as const, label: 'Short bullet summaries' },
  { id: 'visual-examples' as const, label: 'Real-world examples' },
];

const AVATAR_FACES = [
  { id: 'smile', label: 'Smile', glyph: '😊' },
  { id: 'focused', label: 'Focused', glyph: '🤓' },
  { id: 'calm', label: 'Calm', glyph: '😌' },
  { id: 'spark', label: 'Curious', glyph: '🤩' },
];
const AVATAR_HEADS = [
  { id: 'none', label: 'None', glyph: '—' },
  { id: 'beanie', label: 'Beanie', glyph: '🧶' },
  { id: 'cap', label: 'Cap', glyph: '🧢' },
  { id: 'headphones', label: 'Headphones', glyph: '🎧' },
];
const AVATAR_TOPS = [
  { id: 'hoodie', label: 'Hoodie', glyph: '🧥' },
  { id: 'sweater', label: 'Sweater', glyph: '👕' },
  { id: 'blazer', label: 'Jacket', glyph: '🥼' },
];
const AVATAR_COLORS = [
  { id: 'sky', bg: '#0284c7' },
  { id: 'emerald', bg: '#15803d' },
  { id: 'amber', bg: '#d97706' },
  { id: 'indigo', bg: '#4f46e5' },
];

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PRESET_SLOTS = [
  { label: 'Morning', range: '08:00-11:00' },
  { label: 'Afternoon', range: '14:00-17:00' },
  { label: 'Evening', range: '19:00-22:00' },
];

export const SettingsView: React.FC = () => {
  const {
    activeTheme,
    user,
    preferences,
    prefsSaveStatus,
    updatePreferences,
    avatar,
    updateAvatar,
    exportMyData,
    courses,
    startTutorial,
    signOut,
    reducedMotion,
    setReducedMotion,
    largeText,
    setLargeText,
    soundEnabled,
    setSoundEnabled,
  } = useStudy();

  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [quota, setQuota] = useState<{ token_limit: number; tokens_used: number; remaining_tokens: number; percent_used: number } | null>(null);
  const [adminJson, setAdminJson] = useState('');

  useEffect(() => {
    Api.quota().then(setQuota).catch(() => {});
  }, []);
  const [adminStatus, setAdminStatus] = useState<string | null>(null);
  const [secretName, setSecretName] = useState('');
  const [secretValue, setSecretValue] = useState('');
  const [secretList, setSecretList] = useState<{ name: string; last4: string }[]>([]);

  useEffect(() => {
    if (!user?.is_admin) return;
    Api.adminSettings()
      .then((s) => setAdminJson(JSON.stringify(s, null, 2)))
      .catch(() => {});
    Api.adminSecrets()
      .then((r) => setSecretList(r.items || []))
      .catch(() => {});
  }, [user?.is_admin]);

  const handleSaveAdminSettings = async () => {
    setAdminStatus(null);
    try {
      const parsed = JSON.parse(adminJson);
      await Api.saveAdminSettings(parsed);
      setAdminStatus('Saved runtime settings!');
    } catch (err) {
      setAdminStatus(err instanceof Error ? err.message : 'Invalid JSON or save failed');
    }
  };

  const handleSaveAdminSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretName.trim() || !secretValue.trim()) return;
    setAdminStatus(null);
    try {
      await Api.saveAdminSecret(secretName.trim(), secretValue.trim());
      setSecretValue('');
      const r = await Api.adminSecrets();
      setSecretList(r.items || []);
      setAdminStatus(`Saved secret "${secretName.trim()}"`);
    } catch (err) {
      setAdminStatus(err instanceof Error ? err.message : 'Could not save secret');
    }
  };

  const modeRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const flavorRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const languageRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const confidenceRefs = useRef<Record<string, Array<HTMLButtonElement | null>>>({});

  const tc = getThemeClasses(activeTheme);

  const handleModeKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % REPLY_MODES.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
      nextIdx = (idx - 1 + REPLY_MODES.length) % REPLY_MODES.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = REPLY_MODES.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      updatePreferences({ study: { ...preferences.study, default_mode: REPLY_MODES[nextIdx].id } });
      modeRefs.current[nextIdx]?.focus();
    }
  };

  const handleFlavorKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % EXPLANATION_FLAVORS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
      nextIdx = (idx - 1 + EXPLANATION_FLAVORS.length) % EXPLANATION_FLAVORS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = EXPLANATION_FLAVORS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      updatePreferences({
        study: { ...preferences.study, explanation_style: EXPLANATION_FLAVORS[nextIdx].id },
      });
      flavorRefs.current[nextIdx]?.focus();
    }
  };

  const handleLanguageKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % LANGUAGE_OPTIONS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
      nextIdx = (idx - 1 + LANGUAGE_OPTIONS.length) % LANGUAGE_OPTIONS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = LANGUAGE_OPTIONS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      updatePreferences({
        profile: { ...preferences.profile, language: LANGUAGE_OPTIONS[nextIdx].id },
      });
      languageRefs.current[nextIdx]?.focus();
    }
  };

  const handleConfidenceKeyDown = (e: React.KeyboardEvent, courseTitle: string, currentVal: number) => {
    let nextVal: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') nextVal = Math.min(5, currentVal + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') nextVal = Math.max(1, currentVal - 1);
    else if (e.key === 'Home') nextVal = 1;
    else if (e.key === 'End') nextVal = 5;
    if (nextVal !== null && nextVal !== currentVal) {
      e.preventDefault();
      updatePreferences({ confidence: { ...preferences.confidence, [courseTitle]: nextVal } });
      confidenceRefs.current[courseTitle]?.[nextVal - 1]?.focus();
    }
  };

  const toggleAvailabilitySlot = (dayIdx: number, range: string) => {
    const current = Array.isArray(preferences.study.availability) && preferences.study.availability.length === 7
      ? preferences.study.availability.map((d) => [...d])
      : Array.from({ length: 7 }, () => [] as string[]);
    const daySlots = current[dayIdx] || [];
    if (daySlots.includes(range)) {
      current[dayIdx] = daySlots.filter((r) => r !== range);
    } else if (daySlots.length < 4) {
      current[dayIdx] = [...daySlots, range];
    }
    updatePreferences({ study: { ...preferences.study, availability: current } });
  };

  const activeColorBg =
    AVATAR_COLORS.find((c) => c.id === preferences.profile.avatar_color)?.bg || '#0284c7';

  return (
    <div className="space-y-6 w-full">
      {/* Header + Auto-Save Stamp */}
      <div className={`${tc.card} p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4`}>
        <div className="flex items-start gap-3">
          <ThemeIcon theme={activeTheme} name="settings" size={26} />
          <div>
            <h1 className={`${tc.heading} text-2xl sm:text-3xl`}>Personalize How You Learn</h1>
            <p className={`text-sm sm:text-base ${tc.muted}`}>
              Every change auto-saves right away—no save button to remember.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2" aria-live="polite">
          {prefsSaveStatus === 'saving' && <span className={`${tc.badge} px-3 py-1 text-xs`}>Saving…</span>}
          {prefsSaveStatus === 'saved' && (
            <span className={`${tc.badgeSuccess} px-3 py-1 text-xs inline-flex items-center gap-1`}>
              <Check size={13} aria-hidden="true" />
              Saved
            </span>
          )}
        </div>
      </div>

      {/* Main Personalization Card */}
      <section data-tour="settings-personalize" className={`${tc.card} p-5 sm:p-6 space-y-6`}>
        <div className="space-y-1">
          <h2 className={`${tc.heading} text-xl`}>How your study companion teaches you</h2>
          <p className={`text-sm ${tc.muted}`}>Shape how explanations sound in every course chat.</p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold">Default reply style</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Default reply style">
            {REPLY_MODES.map((opt, idx) => {
              const active = preferences.study.default_mode === opt.id;
              return (
                <button
                  key={opt.id}
                  ref={(el) => {
                    modeRefs.current[idx] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => updatePreferences({ study: { ...preferences.study, default_mode: opt.id } })}
                  onKeyDown={(e) => handleModeKeyDown(e, idx)}
                  className={`p-4 !rounded-2xl text-left cursor-pointer transition ${
                    active ? tc.btnPrimary : tc.cardSoft
                  }`}
                >
                  <p className="font-bold text-sm sm:text-base">{opt.title}</p>
                  <p className={`text-xs mt-1 ${active ? 'opacity-90' : tc.muted}`}>{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold">Favorite explanation flavor</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Explanation flavor">
            {EXPLANATION_FLAVORS.map((opt, idx) => {
              const active = preferences.study.explanation_style === opt.id;
              return (
                <button
                  key={opt.id}
                  ref={(el) => {
                    flavorRefs.current[idx] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() =>
                    updatePreferences({ study: { ...preferences.study, explanation_style: opt.id } })
                  }
                  onKeyDown={(e) => handleFlavorKeyDown(e, idx)}
                  className={`hit-target px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer ${
                    active ? tc.btnPrimary : tc.btnSecondary
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold inline-flex items-center gap-1.5">
            <Globe size={15} aria-hidden="true" />
            <span>Study &amp; AI response language</span>
          </p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Study language">
            {LANGUAGE_OPTIONS.map((opt, idx) => {
              const currentLang = preferences.profile.language || 'auto';
              const active = currentLang === opt.id;
              return (
                <button
                  key={opt.id}
                  ref={(el) => {
                    languageRefs.current[idx] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() =>
                    updatePreferences({ profile: { ...preferences.profile, language: opt.id } })
                  }
                  onKeyDown={(e) => handleLanguageKeyDown(e, idx)}
                  className={`hit-target px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer ${
                    active ? tc.btnPrimary : tc.btnSecondary
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="study-instructions" className="text-sm font-bold block">
            Personal study tips for your companion
          </label>
          <textarea
            id="study-instructions"
            rows={3}
            value={preferences.instructions}
            onChange={(e) => updatePreferences({ instructions: e.target.value })}
            placeholder="e.g. Keep answers under 150 words. Use real-life examples before formulas."
            className={`${tc.input} w-full px-3.5 py-2.5 text-sm resize-none`}
          />
        </div>
      </section>

      {/* Course Confidence Ratings & Study Pacing (A3 full backend rules!) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section data-tour="settings-confidence-card" className={`${tc.card} p-5 space-y-4`}>
          <div>
            <h2 className={`${tc.heading} text-xl`}>Confidence in each course</h2>
            <p className={`text-xs sm:text-sm ${tc.muted}`}>
              Synced with each notebook&apos;s Board Home — lower ratings tell your Weekly Plan to schedule gentler, earlier review blocks.
            </p>
          </div>

          {courses.length === 0 ? (
            <p className={`text-sm ${tc.muted}`}>Add a notebook first to rate your confidence.</p>
          ) : (
            <div className="space-y-3.5">
              {courses.map((c) => {
                const level = preferences.confidence[c.title] ?? 3;
                if (!confidenceRefs.current[c.title]) confidenceRefs.current[c.title] = [];
                return (
                  <div key={c.id} className={`${tc.cardSoft} p-3.5 space-y-2`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm">{c.title}</span>
                      <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs`}>
                        {level}/5 · {CONFIDENCE_LABELS[level]}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={`Confidence in ${c.title}`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          ref={(el) => {
                            confidenceRefs.current[c.title][n - 1] = el;
                          }}
                          type="button"
                          role="radio"
                          aria-checked={level === n}
                          aria-label={`${n} – ${CONFIDENCE_LABELS[n]}`}
                          title={`${n} – ${CONFIDENCE_LABELS[n]}`}
                          tabIndex={level === n ? 0 : -1}
                          onClick={() =>
                            updatePreferences({ confidence: { ...preferences.confidence, [c.title]: n } })
                          }
                          onKeyDown={(e) => handleConfidenceKeyDown(e, c.title, n)}
                          className={`py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
                            n <= level ? tc.btnGreen : tc.btnSecondary
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Pacing, Daily Limit, Horizon & Reminder Window (A3) */}
        <section className={`${tc.card} p-5 space-y-4`}>
          <div>
            <h2 className={`${tc.heading} text-xl`}>Pacing &amp; reminders</h2>
            <p className={`text-xs sm:text-sm ${tc.muted}`}>
              Keep study sessions comfortable and prevent burnout.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <p className="text-xs font-bold">Session length</p>
              <div className="flex gap-1.5" role="group" aria-label="Preferred session length">
                {[45, 90].map((mins) => {
                  const active = preferences.study.session_minutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updatePreferences({ study: { ...preferences.study, session_minutes: mins } })}
                      className={`flex-1 py-2 text-xs font-bold cursor-pointer ${
                        active ? tc.btnPrimary : tc.btnSecondary
                      }`}
                    >
                      {mins} min
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-bold">Plan length</p>
              <div className="flex gap-1.5" role="group" aria-label="Plan horizon length">
                {[7, 14].map((days) => {
                  const active = preferences.study.horizon_days === days;
                  return (
                    <button
                      key={days}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updatePreferences({ study: { ...preferences.study, horizon_days: days } })}
                      className={`flex-1 py-2 text-xs font-bold cursor-pointer ${
                        active ? tc.btnPrimary : tc.btnSecondary
                      }`}
                    >
                      {days} days
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="daily-limit" className="text-xs font-bold block">
                Daily limit
              </label>
              <select
                id="daily-limit"
                value={preferences.study.max_minutes_per_day}
                onChange={(e) =>
                  updatePreferences({
                    study: { ...preferences.study, max_minutes_per_day: Number(e.target.value) },
                  })
                }
                className={`${tc.input} w-full px-3 py-2 text-xs sm:text-sm`}
              >
                {[90, 135, 180, 225, 270, 315, 360].map((m) => (
                  <option key={m} value={m}>
                    {m} min ({(m / 60).toFixed(m % 60 ? 2 : 0)}h)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="reminder-window" className="text-xs font-bold block">
                Reminder window
              </label>
              <select
                id="reminder-window"
                value={preferences.study.reminder_days}
                onChange={(e) =>
                  updatePreferences({
                    study: { ...preferences.study, reminder_days: Number(e.target.value) },
                  })
                }
                className={`${tc.input} w-full px-3 py-2 text-xs sm:text-sm`}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <option key={d} value={d}>
                    {d} {d === 1 ? 'day' : 'days'} ahead
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={`${tc.cardSoft} p-3.5 flex items-center justify-between gap-3`}>
            <div>
              <p className="font-bold text-sm">Automatic spaced review blocks</p>
              <p className={`text-xs ${tc.muted}`}>
                Remind you 1 day and 3 days after learning a tough topic.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.study.spaced_review}
              aria-label="Automatic spaced review blocks"
              onClick={() =>
                updatePreferences({
                  study: { ...preferences.study, spaced_review: !preferences.study.spaced_review },
                })
              }
              className={`px-3.5 py-1.5 text-xs font-bold cursor-pointer shrink-0 ${
                preferences.study.spaced_review ? tc.btnGreen : tc.btnSecondary
              }`}
            >
              {preferences.study.spaced_review ? 'On' : 'Off'}
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="text-xs font-bold block">
              Display name
            </label>
            <input
              id="profile-name"
              type="text"
              value={preferences.profile.display_name}
              onChange={(e) =>
                updatePreferences({ profile: { ...preferences.profile, display_name: e.target.value } })
              }
              className={`${tc.input} w-full px-3.5 py-2 text-sm`}
            />
          </div>
        </section>
      </div>

      {/* A3 Weekly Free-Time Windows (study.availability) */}
      <section className={`${tc.card} p-5 sm:p-6 space-y-3`}>
        <div>
          <h2 className={`${tc.heading} text-xl`}>Weekly free-time windows</h2>
          <p className={`text-xs sm:text-sm ${tc.muted}`}>
            Pick when your Weekly Plan is allowed to schedule study sessions (up to 4 windows per day).
          </p>
        </div>
        <div className="space-y-2">
          {DAY_NAMES.map((day, dIdx) => {
            const slots = preferences.study.availability?.[dIdx] || [];
            return (
              <div
                key={day}
                className={`${tc.cardSoft} px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2`}
              >
                <span className="font-bold text-xs sm:text-sm w-12">{day}</span>
                <div className="flex flex-wrap gap-2 flex-1">
                  {PRESET_SLOTS.map((p) => {
                    const active = slots.includes(p.range);
                    return (
                      <button
                        key={p.range}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleAvailabilitySlot(dIdx, p.range)}
                        className={`hit-target min-h-[44px] px-3.5 py-2 text-xs font-bold cursor-pointer ${
                          active ? tc.btnPrimary : tc.btnSecondary
                        }`}
                      >
                        {p.label} ({p.range})
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* A2 Avatar Picker + Data Export */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section data-tour="settings-avatar-card" className={`${tc.card} p-5 lg:col-span-7 space-y-4`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-14 h-14 rounded-2xl text-white flex flex-col items-center justify-center shadow-md border-2 border-white shrink-0"
                style={{ backgroundColor: activeColorBg }}
                aria-label="Your current avatar preview"
              >
                <span className="text-xs leading-none">
                  {AVATAR_HEADS.find((h) => h.id === avatar.head)?.glyph !== '—'
                    ? AVATAR_HEADS.find((h) => h.id === avatar.head)?.glyph
                    : ''}
                </span>
                <span className="text-xl leading-none">
                  {AVATAR_FACES.find((f) => f.id === avatar.face)?.glyph || '😊'}
                </span>
                <span className="text-xs leading-none">
                  {AVATAR_TOPS.find((t) => t.id === avatar.top)?.glyph || ''}
                </span>
              </div>
              <div className="min-w-0">
                <h2 className={`${tc.heading} text-xl flex items-center gap-1.5`}>
                  <User size={17} className="shrink-0" aria-hidden="true" />
                  <span>Study Avatar</span>
                </h2>
                <p className={`text-xs ${tc.muted}`}>Customize your face, accessory, top &amp; badge color.</p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Avatar background color">
              {AVATAR_COLORS.map((col) => {
                const selected = preferences.profile.avatar_color === col.id;
                return (
                  <button
                    key={col.id}
                    type="button"
                    aria-label={`Set avatar color to ${col.id}`}
                    aria-pressed={selected}
                    onClick={() =>
                      updatePreferences({ profile: { ...preferences.profile, avatar_color: col.id } })
                    }
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                  >
                    <span
                      className={`w-7 h-7 rounded-full border-2 block transition-transform ${
                        selected ? 'border-[#18181b] scale-110 shadow-sm' : 'border-white'
                      }`}
                      style={{ backgroundColor: col.bg }}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold w-14">Face:</span>
              {AVATAR_FACES.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={avatar.face === f.id}
                  onClick={() => updateAvatar({ ...avatar, face: f.id })}
                  className={`px-2.5 py-1.5 font-bold cursor-pointer ${
                    avatar.face === f.id ? tc.btnPrimary : tc.btnSecondary
                  }`}
                >
                  {f.glyph} {f.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold w-14">Head:</span>
              {AVATAR_HEADS.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  aria-pressed={(avatar.head ?? 'none') === h.id}
                  onClick={() => updateAvatar({ ...avatar, head: h.id === 'none' ? null : h.id })}
                  className={`px-2.5 py-1.5 font-bold cursor-pointer ${
                    (avatar.head ?? 'none') === h.id ? tc.btnPrimary : tc.btnSecondary
                  }`}
                >
                  {h.glyph} {h.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold w-14">Top:</span>
              {AVATAR_TOPS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={avatar.top === t.id}
                  onClick={() => updateAvatar({ ...avatar, top: t.id })}
                  className={`px-2.5 py-1.5 font-bold cursor-pointer ${
                    avatar.top === t.id ? tc.btnPrimary : tc.btnSecondary
                  }`}
                >
                  {t.glyph} {t.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* A2 Data Export Card */}
        <section
          data-tour="settings-export-card"
          className={`${tc.card} p-5 lg:col-span-5 flex flex-col justify-between gap-4`}
        >
          <div className="space-y-1.5">
            <h2 className={`${tc.heading} text-xl`}>Your data belongs to you</h2>
            <p className={`text-xs sm:text-sm ${tc.muted}`}>
              Download a full JSON copy of your notebooks, notes, events, sources, chat history, and preferences anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={exportMyData}
            className={`${tc.btnPrimary} hit-target w-full px-4 py-2.5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer`}
          >
            <Download size={16} aria-hidden="true" />
            <span>Download my data (JSON)</span>
          </button>
        </section>
      </div>

      {/* AI Token Quota Meter (C-08: show Unlimited when limit >= 1e9 while keeping progressbar contract) */}
      {quota && (() => {
        const isUnlimited = quota.token_limit >= 1_000_000_000;
        return (
          <section className={`${tc.card} p-5 space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className={`${tc.heading} text-lg`}>AI Usage Allowance</h2>
                <p className={`text-xs ${tc.muted}`}>
                  Roadmaps, quizzes, flashcards, and weekly planning keep working automatically anytime.
                </p>
              </div>
              <span className={`${!isUnlimited && quota.percent_used >= 90 ? tc.badgeWarn : tc.badgeAccent} px-3 py-1 text-xs tabular-nums`}>
                {isUnlimited
                  ? 'Unlimited'
                  : `${quota.remaining_tokens.toLocaleString()} remaining (${100 - quota.percent_used}%)`}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="AI Token Quota used"
              aria-valuemin={0}
              aria-valuemax={quota.token_limit}
              aria-valuenow={quota.tokens_used}
              className={`${tc.progressTrack} h-2.5 w-full`}
            >
              <div
                className={`${tc.progressFill} h-full transition-[width] duration-300`}
                style={{ width: isUnlimited ? '0%' : `${Math.min(100, quota.percent_used)}%` }}
              />
            </div>
            <p className={`text-xs tabular-nums ${tc.muted}`}>
              {isUnlimited
                ? `Unlimited · ${quota.tokens_used.toLocaleString()} used so far`
                : `Used ${quota.tokens_used.toLocaleString()} of ${quota.token_limit.toLocaleString()} tokens`}
            </p>
          </section>
        );
      })()}

      {/* Comfort & Accessibility */}
      <section className={`${tc.card} p-5 space-y-3`}>
        <div className="flex items-center gap-2">
          <Accessibility size={18} aria-hidden="true" />
          <h2 className={`${tc.heading} text-lg`}>Comfort &amp; accessibility</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={reducedMotion}
            onClick={() => setReducedMotion(!reducedMotion)}
            className={`${tc.cardSoft} px-4 py-3 flex items-center justify-between text-xs sm:text-sm font-bold cursor-pointer`}
          >
            <span>Reduced motion</span>
            <span className={reducedMotion ? 'text-[#15803d]' : tc.muted}>{reducedMotion ? 'ON' : 'OFF'}</span>
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={largeText}
            onClick={() => setLargeText(!largeText)}
            className={`${tc.cardSoft} px-4 py-3 flex items-center justify-between text-xs sm:text-sm font-bold cursor-pointer`}
          >
            <span>Larger text (+15%)</span>
            <span className={largeText ? 'text-[#15803d]' : tc.muted}>{largeText ? 'ON' : 'OFF'}</span>
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={soundEnabled}
            onClick={() => setSoundEnabled(!soundEnabled)}
            className={`${tc.cardSoft} px-4 py-3 flex items-center justify-between text-xs sm:text-sm font-bold cursor-pointer`}
          >
            <span className="inline-flex items-center gap-1.5">
              {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>Sound chimes</span>
            </span>
            <span className={soundEnabled ? 'text-[#15803d]' : tc.muted}>{soundEnabled ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </section>

      {/* Admin Panel (visible only to admin accounts) */}
      {user?.is_admin && (
        <section className={`${tc.card} p-5 space-y-4`}>
          <div className="flex items-center gap-2">
            <Shield size={18} aria-hidden="true" />
            <div>
              <h2 className={`${tc.heading} text-lg`}>Admin — AI Providers &amp; Vault</h2>
              <p className={`text-xs ${tc.muted}`}>
                Live runtime config stored in PostgreSQL &amp; Vault (applies on next chat turn, no restart needed).
              </p>
            </div>
          </div>
          {adminStatus && <p className={`${tc.badgeAccent} px-3 py-1.5 text-xs inline-block`}>{adminStatus}</p>}
          <div className="space-y-2">
            <label htmlFor="admin-settings-json" className="text-xs font-bold block">
              Runtime Settings JSON (llm_providers, llm_routes, quota_defaults)
            </label>
            <textarea
              id="admin-settings-json"
              rows={7}
              value={adminJson}
              onChange={(e) => setAdminJson(e.target.value)}
              className={`${tc.input} w-full px-3 py-2 text-xs font-mono`}
            />
            <button
              type="button"
              onClick={handleSaveAdminSettings}
              className={`${tc.btnPrimary} px-4 py-2 text-xs cursor-pointer`}
            >
              Save runtime settings
            </button>
          </div>
          <form onSubmit={handleSaveAdminSecret} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-black/10">
            <input
              type="text"
              value={secretName}
              onChange={(e) => setSecretName(e.target.value)}
              placeholder="Secret name (e.g. provider:groq:api_key)"
              className={`${tc.input} px-3 py-2 text-xs`}
            />
            <input
              type="password"
              value={secretValue}
              onChange={(e) => setSecretValue(e.target.value)}
              placeholder="Secret API key value"
              className={`${tc.input} px-3 py-2 text-xs`}
            />
            <button type="submit" className={`${tc.btnGreen} px-4 py-2 text-xs cursor-pointer`}>
              Save Vault secret
            </button>
          </form>
          {secretList.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-xs">
              {secretList.map((s) => (
                <span key={s.name} className={`${tc.badge} px-2.5 py-0.5`}>
                  {s.name} (••••{s.last4})
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Replay Walkthrough */}
      <section className={`${tc.cardSoft} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <h2 className={`${tc.heading} text-lg`}>Replay the walkthrough</h2>
          <p className={`text-xs ${tc.muted}`}>
            Take a quick or detailed spotlight tour of Aura Study anytime.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => startTutorial('quick')}
            className={`${tc.btnPrimary} hit-target px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer`}
          >
            <RotateCcw size={14} aria-hidden="true" />
            Quick Guide
          </button>
          <button
            type="button"
            onClick={() => startTutorial('detailed')}
            className={`${tc.btnSecondary} hit-target px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer`}
          >
            <RotateCcw size={14} aria-hidden="true" />
            Detailed Guide
          </button>
        </div>
      </section>

      {/* Account & Sign Out */}
      <section data-tour="settings-account-card" className={`${tc.card} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}>
        <div className="min-w-0">
          <h2 className={`${tc.heading} text-lg`}>Account</h2>
          <p className={`text-xs sm:text-sm ${tc.muted} truncate`}>
            Signed in as <strong>{preferences.profile.display_name || user?.display_name || 'Student'}</strong>
            {user?.email ? ` (${user.email})` : ''}
          </p>
        </div>

        {confirmSignOut ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold">Sign out of your account?</span>
            <button
              type="button"
              onClick={() => setConfirmSignOut(false)}
              className={`${tc.btnSecondary} hit-target px-3.5 py-2 text-xs cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmSignOut(false);
                signOut();
              }}
              className={`${tc.btnPrimary} hit-target px-4 py-2 text-xs cursor-pointer`}
            >
              Yes, sign out
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmSignOut(true)}
            className={`${tc.btnSecondary} hit-target px-4 py-2 text-xs sm:text-sm text-[#b91c1c] inline-flex items-center gap-1.5 cursor-pointer`}
          >
            <LogOut size={14} aria-hidden="true" />
            Sign out
          </button>
        )}
      </section>
    </div>
  );
};
