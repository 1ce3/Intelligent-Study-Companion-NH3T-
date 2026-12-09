import React, { useState, useRef } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Sparkles, Compass, Zap, Map, Check } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { MascotCharacter, MASCOT_META } from '../mascot/MascotCharacters';
import type { GuideVariant } from '../../data/tutorialSteps';

// Server only enforces >= 8 chars (server.js WEAK_PASSWORD); the rest is guidance, not a rule.
export function scorePassword(pw: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (pw.length < 8) return { score: 0, label: `Too short: ${8 - pw.length} more character${pw.length === 7 ? '' : 's'} needed` };
  const kinds = [/[a-zA-Z]/, /\d/, /[^a-zA-Z\d]/].filter((re) => re.test(pw)).length;
  const points = kinds + (pw.length >= 12 ? 1 : 0);
  if (points <= 1) return { score: 1, label: 'Weak: add numbers or a symbol' };
  if (points === 2) return { score: 2, label: 'Okay: a symbol or more length makes it stronger' };
  return { score: 3, label: 'Strong password' };
}

export function hasValidEmailDomain(raw: string): boolean {
  const trimmed = raw.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return false;
  const domain = trimmed.slice(atIdx + 1);
  if (!domain || domain.includes(' ')) return false;
  const parts = domain.split('.');
  return parts.length >= 2 && parts.every((p) => p.length >= 1) && parts[parts.length - 1].length >= 2;
}

export const SignInView: React.FC = () => {
  const { activeTheme, signIn, enterGuestMode, reducedMotion } = useStudy();
  const [accountMode, setAccountMode] = useState<'signup' | 'login'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selectedGuide, setSelectedGuide] = useState<GuideVariant>('quick');
  const [submitting, setSubmitting] = useState(false);

  const quickRadioRef = useRef<HTMLButtonElement | null>(null);
  const detailedRadioRef = useRef<HTMLButtonElement | null>(null);

  const tc = getThemeClasses(activeTheme);
  const mascot = MASCOT_META.aero;

  const passwordStrength = password ? scorePassword(password) : null;
  const trimmedEmail = email.trim();
  const emailHasDomainIssue = trimmedEmail.includes('@') && !hasValidEmailDomain(trimmedEmail);

  const switchMode = (next: 'signup' | 'login') => {
    setAccountMode(next);
    setError(null);
  };

  const handleStart = async (choice: GuideVariant | 'skip') => {
    if (!hasValidEmailDomain(email)) {
      setError('Please enter a real email address with a domain (for example, you@gmail.com).');
      return;
    }
    setSubmitting(true);
    setError(null);
    const problem =
      accountMode === 'signup'
        ? await signIn({ kind: 'signup', name: name.trim(), email: email.trim(), password }, choice)
        : await signIn({ kind: 'login', email: email.trim(), password }, choice);
    setError(problem);
    setSubmitting(false);
  };

  const handleRadioKeyDown = (e: React.KeyboardEvent, current: GuideVariant) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next: GuideVariant = current === 'quick' ? 'detailed' : 'quick';
      setSelectedGuide(next);
      (next === 'quick' ? quickRadioRef : detailedRadioRef).current?.focus();
    }
  };

  const selectedCardStyle = 'bg-[#e6f6ff] border-2 border-[#0070c9] shadow-sm';

  return (
    <div className="min-h-[82vh] flex items-center justify-center px-3 sm:px-4 py-3 sm:py-8">
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, transform: 'scale(0.98) translateY(8px)' }}
        animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
        transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
        className={`w-full max-w-xl ${tc.card} p-4 sm:p-8`}
      >
        <div className="space-y-3.5 sm:space-y-5">
          {/* Mascot Greeting Header — student-facing only, no developer badges (WP7.3) */}
          <div className="space-y-2">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="shrink-0">
                <MascotCharacter
                  theme="aero"
                  mood="talking"
                  size={60}
                  reducedMotion={reducedMotion}
                />
              </div>
              <div className="space-y-0.5 min-w-0">
                <span className={`${tc.badgeAccent} inline-block px-2.5 py-0.5 text-[11px]`}>
                  Meet {mascot.name}
                </span>
                <h1 className={`${tc.heading} text-xl sm:text-2xl leading-tight`}>
                  Welcome to your study space
                </h1>
              </div>
            </div>
            <p className="text-xs sm:text-sm font-medium leading-snug text-[#073454]">
              AI study chat, course notebooks, flashcards, quizzes &amp; weekly study plans — all in one place.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleStart(selectedGuide);
            }}
            className="space-y-3 sm:space-y-4"
          >
            <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Account">
              {(['signup', 'login'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={accountMode === m}
                  onClick={() => switchMode(m)}
                  className={`hit-target px-3 py-2 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap ${
                    accountMode === m ? tc.btnPrimary : tc.btnSecondary
                  }`}
                >
                  {m === 'signup' ? 'New account' : 'Sign in'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              {accountMode === 'signup' && (
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="signin-name" className="text-xs font-bold block">
                    Display name
                  </label>
                  <input
                    id="signin-name"
                    name="name"
                    autoComplete="name"
                    type="text"
                    required
                    maxLength={40}
                    value={name}
                    placeholder="e.g. Alex Rivera"
                    aria-describedby="signin-name-hint"
                    onChange={(e) => setName(e.target.value)}
                    className={`${tc.input} w-full px-3.5 py-2 text-base`}
                  />
                  <p id="signin-name-hint" className={`text-[11px] leading-snug ${tc.muted}`}>
                    Shown on your Today greeting and Study Groups.
                  </p>
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="signin-email" className="text-xs font-bold block">
                  Email
                </label>
                <input
                  id="signin-email"
                  name="email"
                  autoComplete="email"
                  type="email"
                  required
                  aria-invalid={emailHasDomainIssue || undefined}
                  aria-describedby={emailHasDomainIssue ? 'signin-email-hint' : undefined}
                  value={email}
                  placeholder="you@gmail.com"
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  className={`${tc.input} w-full px-3.5 py-2 text-base`}
                />
                {emailHasDomainIssue && (
                  <p id="signin-email-hint" role="status" className="text-[11px] font-semibold text-[#b45309] leading-snug">
                    Use a real email domain, e.g. you@gmail.com
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="signin-password" className="text-xs font-bold block">
                  Password
                </label>
                <input
                  id="signin-password"
                  name="password"
                  autoComplete={accountMode === 'signup' ? 'new-password' : 'current-password'}
                  type="password"
                  required
                  minLength={accountMode === 'signup' ? 8 : undefined}
                  aria-describedby={accountMode === 'signup' ? 'signin-password-hint' : undefined}
                  value={password}
                  placeholder={accountMode === 'signup' ? 'At least 8 characters' : 'Your password'}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${tc.input} w-full px-3.5 py-2 text-base`}
                />
                {accountMode === 'signup' && (
                  <div id="signin-password-hint" className="space-y-1 pt-0.5">
                    <p className={`text-[11px] leading-snug ${tc.muted}`}>
                      8+ characters — mix letters, numbers &amp; a symbol.
                    </p>
                    {password.length > 0 && (
                      <div className="space-y-1" aria-live="polite">
                        <div className="grid grid-cols-3 gap-1" aria-hidden="true">
                          {[1, 2, 3].map((step) => {
                            const score = passwordStrength?.score ?? 0;
                            const activeColor =
                              score >= 3
                                ? 'bg-[#16984f]'
                                : score === 2
                                ? 'bg-[#d97706]'
                                : score === 1
                                ? 'bg-[#dc2626]'
                                : 'bg-[#bae6fd]';
                            return (
                              <span
                                key={step}
                                className={`h-1.5 rounded-full transition-colors ${
                                  score >= step ? activeColor : 'bg-[#0e6096]/15'
                                }`}
                              />
                            );
                          })}
                        </div>
                        {passwordStrength?.label && (
                          <p className={`text-[11px] font-bold ${tc.muted}`}>{passwordStrength.label}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {error && (
              <p role="alert" className={`${tc.badgeWarn} px-3 py-2 text-sm`}>
                {error}
              </p>
            )}

            {/* Primary CTA placed directly under form fields so it stays above the 812px fold on mobile (A-02) */}
            <div className="pt-0.5 space-y-2">
              <button
                type="submit"
                disabled={submitting}
                className={`${tc.btnGreen} hit-target w-full px-4 py-2.5 sm:py-3 text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer`}
              >
                <Sparkles size={16} className="shrink-0" aria-hidden="true" />
                <span>
                  {accountMode === 'signup'
                    ? `Create account · ${selectedGuide === 'quick' ? 'Quick Guide' : 'Detailed Guide'}`
                    : 'Sign in to Today'}
                </span>
                <ArrowRight size={16} className="shrink-0" aria-hidden="true" />
              </button>

              {accountMode === 'signup' && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleStart('skip')}
                  className={`${tc.btnSecondary} hit-target w-full px-4 py-2.5 text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer`}
                >
                  <span>Create account without tour</span>
                </button>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={enterGuestMode}
                className={`${tc.btnSecondary} hit-target w-full px-4 py-2.5 text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer`}
              >
                <Compass size={15} aria-hidden="true" />
                <span>Try General AI chat as guest</span>
              </button>
            </div>

            {/* Walkthrough selector shown below primary CTA on New Account signup so submit stays reachable above the fold */}
            {accountMode === 'signup' && (
              <fieldset className="space-y-2 pt-2 border-t border-black/10">
                <legend className="text-xs font-bold">
                  Optional: choose your guided walkthrough with {mascot.name}
                </legend>
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                  role="radiogroup"
                  aria-label="Choose your guided walkthrough"
                >
                  <button
                    ref={quickRadioRef}
                    type="button"
                    role="radio"
                    aria-checked={selectedGuide === 'quick'}
                    tabIndex={selectedGuide === 'quick' ? 0 : -1}
                    onClick={() => setSelectedGuide('quick')}
                    onKeyDown={(e) => handleRadioKeyDown(e, 'quick')}
                    className={`p-3.5 !rounded-2xl text-left space-y-1 cursor-pointer transition ${
                      selectedGuide === 'quick' ? selectedCardStyle : tc.cardSoft
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-sm">
                        <Zap size={15} aria-hidden="true" />
                        Quick Guide
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold">
                        <span>~2 min</span>
                        {selectedGuide === 'quick' && (
                          <span className="w-4 h-4 rounded-full bg-[#2454c8] text-white inline-flex items-center justify-center">
                            <Check size={11} strokeWidth={3} aria-hidden="true" />
                          </span>
                        )}
                      </span>
                    </div>
                    <p className={`text-xs leading-snug ${tc.muted}`}>
                      Add a notebook, Notebook Board, Study Chat, saving notes, Quizzes, Knowledge
                      Graph &amp; Confidence Settings.
                    </p>
                  </button>

                  <button
                    ref={detailedRadioRef}
                    type="button"
                    role="radio"
                    aria-checked={selectedGuide === 'detailed'}
                    tabIndex={selectedGuide === 'detailed' ? 0 : -1}
                    onClick={() => setSelectedGuide('detailed')}
                    onKeyDown={(e) => handleRadioKeyDown(e, 'detailed')}
                    className={`p-3.5 !rounded-2xl text-left space-y-1 cursor-pointer transition ${
                      selectedGuide === 'detailed' ? selectedCardStyle : tc.cardSoft
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-sm">
                        <Map size={15} aria-hidden="true" />
                        Detailed Guide
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold">
                        <span>~4 min</span>
                        {selectedGuide === 'detailed' && (
                          <span className="w-4 h-4 rounded-full bg-[#2454c8] text-white inline-flex items-center justify-center">
                            <Check size={11} strokeWidth={3} aria-hidden="true" />
                          </span>
                        )}
                      </span>
                    </div>
                    <p className={`text-xs leading-snug ${tc.muted}`}>
                      Everything in Quick PLUS Weekly Plan scheduling, Custom Dashboard cards &amp;
                      Study Group.
                    </p>
                  </button>
                </div>
              </fieldset>
            )}
          </form>
        </div>
      </motion.div>
    </div>
  );
};
