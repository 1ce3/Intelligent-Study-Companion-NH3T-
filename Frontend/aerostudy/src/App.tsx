import React from 'react';
import { MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { ArrowLeft, Compass } from 'lucide-react';
import { StudyProvider, useStudy } from './context/StudyContext';
import { AeroShell } from './shells/AeroShell';
import { SignInView } from './components/views/SignInView';
import { GuestChatView } from './components/views/GuestChatView';
import { TodayView } from './components/views/TodayView';
import { CoursesOverviewView } from './components/views/CoursesOverviewView';
import { CourseWorkspaceView } from './components/views/CourseWorkspaceView';
import { WeeklyPlanView } from './components/views/WeeklyPlanView';
import { StudyGroupView } from './components/views/StudyGroupView';
import { SettingsView } from './components/views/SettingsView';

const ActiveStudyContent: React.FC = () => {
  const { nav, user, authChecked, guestMode } = useStudy();
  if (!authChecked) return <p role="status" className="p-10 text-center text-sm opacity-70">Loading your study space…</p>;
  if (!user) return guestMode ? <GuestChatView /> : <SignInView />;
  if (nav === 'courses') return <CoursesOverviewView />;
  if (nav === 'course') return <CourseWorkspaceView />;
  if (nav === 'plan') return <WeeklyPlanView />;
  if (nav === 'group') return <StudyGroupView />;
  if (nav === 'settings') return <SettingsView />;
  return <TodayView />;
};

const NotFoundView: React.FC = () => {
  const { setMode, activeTheme } = useStudy();
  return (
    <div className="theme-aero min-h-screen flex items-center justify-center p-6">
      <div className="aero-glass max-w-md w-full p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#e3f4ff] text-[#0070c9] flex items-center justify-center mx-auto">
          <Compass size={24} aria-hidden="true" />
        </div>
        <h1 className="aero-heading font-bold text-3xl text-[#072236]">Page not found</h1>
        <p className="text-sm text-[#28506b] leading-relaxed">
          That link doesn’t match a Study Companion page. Head back to Today.
        </p>
        <button
          type="button"
          onClick={() => setMode(activeTheme)}
          className="aero-btn-primary hit-target w-full px-5 py-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Back to Today
        </button>
      </div>
    </div>
  );
};

const PrototypeRouter: React.FC = () => {
  const { notFoundRoute, reducedMotion } = useStudy();

  if (notFoundRoute) {
    return (
      <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
        <NotFoundView />
        <Toaster position="bottom-right" offset={24} richColors closeButton />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <AeroShell>
        <ActiveStudyContent />
      </AeroShell>
      <Toaster position="bottom-right" offset={24} richColors closeButton />
    </MotionConfig>
  );
};

export const App: React.FC = () => {
  return (
    <StudyProvider>
      <PrototypeRouter />
    </StudyProvider>
  );
};

export default App;
