import type { ThemeId } from './sound';

export interface ThemeClasses {
  card: string;
  cardSoft: string;
  btnPrimary: string;
  btnGreen: string;
  btnSecondary: string;
  heading: string;
  muted: string;
  badge: string;
  badgeAccent: string;
  badgeSuccess: string;
  badgeWarn: string;
  conceptTrigger: string;
  citationPill: string;
  progressTrack: string;
  progressFill: string;
  input: string;
  popover: string;
}

export function getThemeClasses(theme: ThemeId): ThemeClasses {
  if (theme === 'aero') {
    return {
      card: 'aero-glass',
      cardSoft: 'aero-glass-subtle',
      btnPrimary: 'aero-btn-primary',
      btnGreen: 'aero-btn-green',
      btnSecondary: 'aero-btn-secondary',
      heading: 'aero-heading font-bold text-[#072236]',
      muted: 'text-[#28506b]',
      badge: 'rounded-full bg-[#e3f4ff] text-[#054573] border border-[#8fd1f4] font-bold',
      badgeAccent: 'rounded-full bg-[#d8f1ff] text-[#04416d] border border-[#5cb9eb] font-bold',
      badgeSuccess: 'rounded-full bg-[#dcfce7] text-[#115e32] border border-[#6ee7a0] font-bold',
      badgeWarn: 'rounded-full bg-[#fef3c7] text-[#854d0e] border border-[#f5c451] font-bold',
      conceptTrigger: 'aero-concept-trigger',
      citationPill:
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold bg-[#fff8dc] text-[#7c4a03] border border-[#eab308] hover:bg-[#fef0b8] transition-colors cursor-pointer align-baseline',
      progressTrack: 'aero-progress-track',
      progressFill: 'aero-progress-fill',
      input:
        'rounded-2xl bg-white/95 border-[1.5px] border-[#7cc6ec] text-[#072236] placeholder:text-[#4e748d] focus:border-[#0070c9] transition-colors',
      popover: 'aero-glass shadow-xl',
    };
  }

  return {
    card: 'webcore-window-soft',
    cardSoft: 'bg-[#f4eee0] border-2 border-[#1c2030] rounded-lg',
    btnPrimary: 'webcore-btn-primary',
    btnGreen: 'webcore-btn-green',
    btnSecondary: 'webcore-btn-secondary',
    heading: 'font-bold text-[#1c2030]',
    muted: 'text-[#434960]',
    badge: 'rounded-md bg-[#eef2ff] text-[#1f3b8f] border-2 border-[#1c2030] font-bold',
    badgeAccent: 'rounded-md bg-[#ffe156] text-[#1c2030] border-2 border-[#1c2030] font-bold',
    badgeSuccess: 'rounded-md bg-[#c7f9db] text-[#12512f] border-2 border-[#1c2030] font-bold',
    badgeWarn: 'rounded-md bg-[#ffe2e8] text-[#9c1c39] border-2 border-[#1c2030] font-bold',
    conceptTrigger: 'webcore-concept-trigger',
    citationPill:
      'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold bg-[#ffe156] text-[#1c2030] border-2 border-[#1c2030] hover:bg-[#ffd624] transition-colors cursor-pointer align-baseline',
    progressTrack: 'webcore-progress-track',
    progressFill: 'webcore-progress-fill',
    input:
      'rounded-lg bg-[#fffdf7] border-2 border-[#1c2030] text-[#1c2030] placeholder:text-[#5c637a] focus:bg-white transition-colors',
    popover: 'webcore-window bg-[#fffdf7]',
  };
}
