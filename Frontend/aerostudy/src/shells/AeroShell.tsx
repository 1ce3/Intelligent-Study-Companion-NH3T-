import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Plus, Menu, X } from 'lucide-react';
import { useStudy, type NavDestination } from '../context/StudyContext';
import { ThemeIcon, type IconName } from '../components/icons/ThemeIcons';
import { ReadingDrawer } from '../components/views/ReadingDrawer';
import { NewNotebookModal } from '../components/views/NewNotebookModal';
import {
  CompanionOverlay,
  CompanionHeaderTrigger,
} from '../components/mascot/CompanionOverlay';

const NAV_ITEMS: { id: NavDestination; label: string; icon: IconName }[] = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'courses', label: 'Courses', icon: 'course' },
  { id: 'plan', label: 'Weekly Plan', icon: 'plan' },
  { id: 'group', label: 'Community', icon: 'group' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export const AeroShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    nav,
    setNav,
    activeCourse,
    setNewNotebookOpen,
    advanceTutorialIfStep,
    reducedMotion,
    user,
    preferences,
    playClick,
    streak,
  } = useStudy();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevRouteKeyRef = useRef<string | null>(null);

  // Item #26 (C-13): Escape closes the mobile/zoomed navigation menu and returns focus to its toggle
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileMenuOpen(false);
        mobileMenuBtnRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  // Item #26 (C-22): Move focus to the new page's h1 (tabIndex=-1) after a route change
  const routeKey = `${nav}:${nav === 'course' ? activeCourse?.id || '' : ''}`;
  useEffect(() => {
    if (!user) {
      prevRouteKeyRef.current = null;
      return;
    }
    if (prevRouteKeyRef.current === null) {
      prevRouteKeyRef.current = routeKey;
      return;
    }
    if (prevRouteKeyRef.current === routeKey) return;
    prevRouteKeyRef.current = routeKey;
    const raf = window.requestAnimationFrame(() => {
      const h1 = document.querySelector<HTMLElement>('#main-content h1');
      if (h1) {
        if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
        h1.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [routeKey, user]);

  const displayName = preferences.profile.display_name || user?.display_name || 'Student';
  const initials = displayName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const handleOpenNew = () => {
    playClick('pop');
    setMobileMenuOpen(false);
    setNewNotebookOpen(true);
    advanceTutorialIfStep('add-notebook-open');
  };

  const isNavActive = (itemId: NavDestination) =>
    nav === itemId || (itemId === 'courses' && nav === 'course');

  return (
    <div className="theme-aero relative min-h-screen overflow-x-clip aero-shell-safe-bottom">
      {/* The app routes on the URL hash, so move focus in JS instead of navigating to #main-content (404). */}
      <a
        href="#main-content"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          const main = document.getElementById('main-content');
          main?.focus();
          main?.scrollIntoView();
        }}
      >
        Skip to main content
      </a>

      {/* Living Sunlit Eco-Glass Bokeh Atmosphere */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div
          className="ambient-motion aero-orb-a absolute -top-24 -left-16 w-[440px] h-[440px] rounded-full opacity-75"
          style={{
            background:
              'radial-gradient(circle at 35% 35%, rgba(255,255,255,0.95) 0%, rgba(125,211,252,0.45) 45%, rgba(125,211,252,0) 72%)',
          }}
        />
        <div
          className="ambient-motion aero-orb-b absolute top-16 -right-24 w-[480px] h-[480px] rounded-full opacity-70"
          style={{
            background:
              'radial-gradient(circle at 40% 35%, rgba(255,255,255,0.9) 0%, rgba(110,231,183,0.42) 48%, rgba(110,231,183,0) 74%)',
          }}
        />
      </div>

      {!user ? (
        <main id="main-content" tabIndex={-1} className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-6 outline-none">
          {children}
        </main>
      ) : (
        <div className="relative z-10 min-h-screen flex flex-col">
          {/* REVISED TOP FROSTED GLASS HEADER (Full-bleed top seal — zero peeking gap, <= 64px, non-sticky at <= 480px height) */}
          <header className="aero-top-header z-30 w-full px-2 sm:px-5 lg:px-6 py-1.5 bg-[#e6f6ff]/92 backdrop-blur-md border-b border-[#98d4f2]/55">
            <div className="w-full max-w-[1880px] mx-auto aero-dock rounded-full px-2 sm:px-4 py-1 sm:py-1.5 flex items-center justify-between gap-1.5 sm:gap-2">
              {/* Brand + Mobile Menu Button */}
              <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                <button
                  ref={mobileMenuBtnRef}
                  type="button"
                  onClick={() => {
                    playClick('click');
                    setMobileMenuOpen((v) => !v);
                  }}
                  aria-expanded={mobileMenuOpen}
                  aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                  className="lg:hidden w-9 h-9 rounded-full bg-white/80 text-[#062a42] flex items-center justify-center cursor-pointer"
                >
                  {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
                </button>

                <button
                  type="button"
                  onClick={() => setNav('today')}
                  className="flex items-center gap-1.5 sm:gap-2 cursor-pointer"
                >
                  <div
                    className="w-7 h-7 sm:w-9 sm:h-9 rounded-full flex items-center justify-center border border-white shadow-md shrink-0"
                    style={{
                      background:
                        'linear-gradient(180deg, #56ccff 0%, #0984db 55%, #0067b8 100%)',
                    }}
                    aria-hidden="true"
                  >
                    <ThemeIcon theme="aero" name="sparkle" size={19} />
                  </div>
                  <div className="text-left leading-tight">
                    <p className="aero-heading font-extrabold text-sm sm:text-base text-[#062a42]">
                      Aura Study
                    </p>
                    <p className="hidden lg:block text-[10px] font-bold text-[#1d5b7c]">
                      Intelligent Study Companion
                    </p>
                  </div>
                </button>
              </div>

              {/* Center Single-Row Navigation Pills (Desktop >= 1024px) */}
              <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1">
                {NAV_ITEMS.map((item) => {
                  const active = isNavActive(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-tour={item.id === 'settings' ? 'nav-settings' : undefined}
                      onClick={() => setNav(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`hit-target px-3.5 py-2 rounded-full text-xs lg:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition whitespace-nowrap ${
                        active ? 'aero-btn-primary' : 'text-[#083858] hover:bg-white/75'
                      }`}
                    >
                      <ThemeIcon theme="aero" name={item.icon} size={17} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Right Quick-Create + Mobile Aqua Buddy + Student Avatar */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  data-tour="sidebar-new-notebook-btn"
                  onClick={handleOpenNew}
                  className="aero-btn-green px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>New</span>
                </button>
                <CompanionHeaderTrigger />
                <div
                  title={`${displayName} · ${streak.current}-day streak`}
                  className="hidden sm:flex w-9 h-9 rounded-full bg-gradient-to-b from-[#45d980] to-[#138544] border border-white text-white font-extrabold text-xs items-center justify-center shadow-sm shrink-0"
                >
                  {initials}
                </div>
              </div>
            </div>

            {/* Mobile & Tablet Glass Dropdown (< 1024px) */}
            {mobileMenuOpen && (
              <nav
                aria-label="Mobile navigation"
                className="lg:hidden mt-2 aero-glass p-3 space-y-1.5 shadow-xl"
              >
                {NAV_ITEMS.map((item) => {
                  const active = isNavActive(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setNav(item.id);
                        setMobileMenuOpen(false);
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full hit-target px-3.5 py-2.5 rounded-full text-sm font-bold flex items-center gap-2.5 cursor-pointer ${
                        active ? 'aero-btn-primary' : 'text-[#083858] hover:bg-white/75'
                      }`}
                    >
                      <ThemeIcon theme="aero" name={item.icon} size={18} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            )}
          </header>

          {/* Full-Width Open Sunlit Workspace Canvas */}
          <main
            id="main-content"
            tabIndex={-1}
            className="outline-none flex-1 min-w-0 w-full max-w-[1880px] mx-auto px-3 sm:px-5 lg:px-6 pt-4 sm:pt-5"
          >
            <motion.div
              key={nav}
              initial={reducedMotion ? false : { opacity: 0, transform: 'translateY(6px)' }}
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            >
              {children}
            </motion.div>
          </main>
        </div>
      )}

      <ReadingDrawer />
      <NewNotebookModal />
      <CompanionOverlay />
    </div>
  );
};
