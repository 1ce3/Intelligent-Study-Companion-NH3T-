import React, { useId } from 'react';
import type { ThemeId } from '../../utils/sound';

export type IconName =
  | 'today'
  | 'course'
  | 'plan'
  | 'group'
  | 'settings'
  | 'chat'
  | 'cards'
  | 'quiz'
  | 'map'
  | 'notes'
  | 'sparkle'
  | 'streak'
  | 'reading';

interface ThemeIconProps {
  theme: ThemeId;
  name: IconName;
  size?: number;
  className?: string;
}

const AERO_PALETTE: Record<IconName, [string, string]> = {
  today: ['#F59E0B', '#D97706'],
  course: ['#0EA5E9', '#0369A1'],
  plan: ['#22C55E', '#15803D'],
  group: ['#3B82F6', '#1D4ED8'],
  settings: ['#64748B', '#334155'],
  chat: ['#0EA5E9', '#0369A1'],
  cards: ['#8B5CF6', '#5B21B6'],
  quiz: ['#22C55E', '#15803D'],
  map: ['#14B8A6', '#0F766E'],
  notes: ['#F59E0B', '#B45309'],
  sparkle: ['#0EA5E9', '#15803D'],
  streak: ['#F97316', '#C2410C'],
  reading: ['#0EA5E9', '#0369A1'],
};

/**
 * Renders glossy dual-tone Aero crystal/orb SVG icons with unique per-instance gradient IDs
 * so icons inside hidden responsive navs never shadow visible icons on mobile/tablet (A-08, C-14).
 */
export const ThemeIcon: React.FC<ThemeIconProps> = ({
  name,
  size = 20,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `aero-${name}-${uid}`;
  const [topColor, botColor] = AERO_PALETTE[name];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={topColor} />
          <stop offset="100%" stopColor={botColor} />
        </linearGradient>
      </defs>
      <circle
        cx="12"
        cy="12"
        r="10.5"
        fill={`url(#${gradId})`}
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.2"
      />
      <ellipse cx="12" cy="6.6" rx="6.2" ry="2.8" fill="rgba(255,255,255,0.34)" />
      {name === 'today' && <circle cx="12" cy="12.5" r="3.6" fill="#FFFFFF" />}
      {name === 'course' && (
        <path
          d="M7.5 9.2C7.5 8.5 8.1 8 8.8 8H15.2C15.9 8 16.5 8.5 16.5 9.2V15.8C16.5 16.2 16 16.5 15.6 16.2L12 14.2L8.4 16.2C8 16.5 7.5 16.2 7.5 15.8V9.2Z"
          fill="#FFFFFF"
        />
      )}
      {name === 'plan' && (
        <path
          d="M8 9.5H16V15.5C16 16.1 15.6 16.5 15 16.5H9C8.4 16.5 8 16.1 8 15.5V9.5ZM9.5 7.5V9.5M14.5 7.5V9.5"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      )}
      {name === 'group' && (
        <path
          d="M9.5 11.2A2 2 0 1 0 9.5 7.2A2 2 0 1 0 9.5 11.2ZM15 11.7A1.7 1.7 0 1 0 15 8.3A1.7 1.7 0 1 0 15 11.7ZM6.5 16C6.8 14 8.1 13 9.7 13C11.3 13 12.6 14 12.9 16M13.3 15.8C13.6 14.3 14.5 13.6 15.8 13.6C16.9 13.6 17.7 14.3 18 15.8"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
      {name === 'chat' && (
        <path
          d="M7.5 10C7.5 8.9 8.4 8 9.5 8H14.5C15.6 8 16.5 8.9 16.5 10V13C16.5 14.1 15.6 15 14.5 15H11L8.5 17V15C7.9 14.7 7.5 13.9 7.5 13V10Z"
          fill="#FFFFFF"
        />
      )}
      {name === 'cards' && (
        <path
          d="M8 10.5H15.5V16H8V10.5ZM10 8H17V13.5"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {name === 'quiz' && (
        <path
          d="M8.5 12.5L11 15L16 9.5"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {name === 'map' && (
        <path
          d="M8.5 9.5L12 12.5L15.8 9.5M12 12.5V16.2"
          stroke="#FFFFFF"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      )}
      {(name === 'notes' || name === 'reading') && (
        <path
          d="M8.5 9H15.5M8.5 12.2H15.5M8.5 15.4H13"
          stroke="#FFFFFF"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      )}
      {name === 'sparkle' && (
        <path
          d="M12 7L13.4 10.6L17 12L13.4 13.4L12 17L10.6 13.4L7 12L10.6 10.6L12 7Z"
          fill="#FFFFFF"
        />
      )}
      {name === 'streak' && (
        <path
          d="M12.5 7C14.8 9.5 16 11.4 16 13.3C16 15.4 14.2 17 12 17C9.8 17 8 15.4 8 13.3C8 11.8 9 10.4 10.2 9.4C10.2 10.8 11 11.5 11.8 11.5C11.4 9.7 11.8 8.2 12.5 7Z"
          fill="#FFFFFF"
        />
      )}
      {name === 'settings' && (
        <path
          d="M8.5 9.5H15.5M8.5 14.5H15.5M10.5 8V11M13.5 13V16"
          stroke="#FFFFFF"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
};
