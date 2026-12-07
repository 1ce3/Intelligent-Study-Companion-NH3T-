import React from 'react';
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

/**
 * Renders an authentic icon matching each aesthetic:
 * - Aero: glossy dual-tone crystal/orb SVGs
 * - Webcore: crisp nostalgic pixel-art inspired SVGs
 */
export const ThemeIcon: React.FC<ThemeIconProps> = ({
  theme,
  name,
  size = 20,
  className = '',
}) => {
  if (theme === 'aero') {
    const gradId = `aero-${name}-grad`;
    const palette: Record<IconName, [string, string]> = {
      today: ['#FDE047', '#F59E0B'],
      course: ['#38BDF8', '#0284C7'],
      plan: ['#4ADE80', '#16A34A'],
      group: ['#60A5FA', '#2563EB'],
      settings: ['#94A3B8', '#475569'],
      chat: ['#38BDF8', '#0369A1'],
      cards: ['#A78BFA', '#6D28D9'],
      quiz: ['#4ADE80', '#15803D'],
      map: ['#2DD4BF', '#0F766E'],
      notes: ['#FBBF24', '#D97706'],
      sparkle: ['#38BDF8', '#16A34A'],
      streak: ['#FB923C', '#EA580C'],
      reading: ['#38BDF8', '#0284C7'],
    };
    const [topColor, botColor] = palette[name];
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
        <circle cx="12" cy="12" r="10.5" fill={`url(#${gradId})`} stroke="rgba(255,255,255,0.85)" strokeWidth="1.2" />
        <ellipse cx="12" cy="7.2" rx="6.8" ry="3.6" fill="rgba(255,255,255,0.42)" />
        {name === 'today' && <circle cx="12" cy="12.5" r="3.6" fill="#FFFFFF" />}
        {name === 'course' && (
          <path d="M7.5 9.2C7.5 8.5 8.1 8 8.8 8H15.2C15.9 8 16.5 8.5 16.5 9.2V15.8C16.5 16.2 16 16.5 15.6 16.2L12 14.2L8.4 16.2C8 16.5 7.5 16.2 7.5 15.8V9.2Z" fill="#FFFFFF" />
        )}
        {name === 'plan' && (
          <path d="M8 9.5H16V15.5C16 16.1 15.6 16.5 15 16.5H9C8.4 16.5 8 16.1 8 15.5V9.5ZM9.5 7.5V9.5M14.5 7.5V9.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        )}
        {name === 'group' && (
          <path d="M9.5 11.2A2 2 0 1 0 9.5 7.2A2 2 0 1 0 9.5 11.2ZM15 11.7A1.7 1.7 0 1 0 15 8.3A1.7 1.7 0 1 0 15 11.7ZM6.5 16C6.8 14 8.1 13 9.7 13C11.3 13 12.6 14 12.9 16M13.3 15.8C13.6 14.3 14.5 13.6 15.8 13.6C16.9 13.6 17.7 14.3 18 15.8" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
        )}
        {name === 'chat' && (
          <path d="M7.5 10C7.5 8.9 8.4 8 9.5 8H14.5C15.6 8 16.5 8.9 16.5 10V13C16.5 14.1 15.6 15 14.5 15H11L8.5 17V15C7.9 14.7 7.5 13.9 7.5 13V10Z" fill="#FFFFFF" />
        )}
        {name === 'cards' && (
          <path d="M8 10.5H15.5V16H8V10.5ZM10 8H17V13.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {name === 'quiz' && (
          <path d="M8.5 12.5L11 15L16 9.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {name === 'map' && (
          <path d="M8.5 9.5L12 12.5L15.8 9.5M12 12.5V16.2" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
        )}
        {(name === 'notes' || name === 'reading') && (
          <path d="M8.5 9H15.5M8.5 12.2H15.5M8.5 15.4H13" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
        )}
        {name === 'sparkle' && (
          <path d="M12 7L13.4 10.6L17 12L13.4 13.4L12 17L10.6 13.4L7 12L10.6 10.6L12 7Z" fill="#FFFFFF" />
        )}
        {name === 'streak' && (
          <path d="M12.5 7C14.8 9.5 16 11.4 16 13.3C16 15.4 14.2 17 12 17C9.8 17 8 15.4 8 13.3C8 11.8 9 10.4 10.2 9.4C10.2 10.8 11 11.5 11.8 11.5C11.4 9.7 11.8 8.2 12.5 7Z" fill="#FFFFFF" />
        )}
        {name === 'settings' && (
          <path d="M8.5 9.5H15.5M8.5 14.5H15.5M10.5 8V11M13.5 13V16" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
        )}
      </svg>
    );
  }

  // Webcore: crisp nostalgic 16x16 pixel-grid SVG icons
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      shapeRendering="crispEdges"
      className={`shrink-0 ${className}`}
    >
      {name === 'today' && (
        <>
          <rect x="6" y="1" width="4" height="2" fill="#E89A0C" />
          <rect x="6" y="13" width="4" height="2" fill="#E89A0C" />
          <rect x="1" y="6" width="2" height="4" fill="#E89A0C" />
          <rect x="13" y="6" width="2" height="4" fill="#E89A0C" />
          <rect x="4" y="4" width="8" height="8" fill="#FFE156" stroke="#1C2030" strokeWidth="1.5" />
        </>
      )}
      {name === 'course' && (
        <>
          <rect x="2" y="2" width="12" height="12" fill="#6BA4FF" stroke="#1C2030" strokeWidth="1.5" />
          <rect x="4" y="2" width="2" height="12" fill="#274BB3" />
          <rect x="7" y="5" width="5" height="2" fill="#FFFDF7" />
        </>
      )}
      {name === 'plan' && (
        <>
          <rect x="2" y="3" width="12" height="11" fill="#FFFDF7" stroke="#1C2030" strokeWidth="1.5" />
          <rect x="2" y="3" width="12" height="3" fill="#D9385A" />
          <rect x="5" y="8" width="2" height="2" fill="#274BB3" />
          <rect x="9" y="8" width="2" height="2" fill="#1F824C" />
        </>
      )}
      {name === 'group' && (
        <>
          <rect x="3" y="3" width="4" height="4" fill="#FFE156" stroke="#1C2030" strokeWidth="1.4" />
          <rect x="9" y="3" width="4" height="4" fill="#7CE3A8" stroke="#1C2030" strokeWidth="1.4" />
          <rect x="2" y="9" width="6" height="4" fill="#6BA4FF" stroke="#1C2030" strokeWidth="1.4" />
          <rect x="8" y="9" width="6" height="4" fill="#FFA8C5" stroke="#1C2030" strokeWidth="1.4" />
        </>
      )}
      {name === 'chat' && (
        <>
          <rect x="2" y="2" width="12" height="9" fill="#FFFDF7" stroke="#1C2030" strokeWidth="1.5" />
          <rect x="4" y="11" width="3" height="3" fill="#1C2030" />
          <rect x="5" y="5" width="6" height="2" fill="#274BB3" />
        </>
      )}
      {name === 'cards' && (
        <>
          <rect x="4" y="2" width="10" height="8" fill="#FFE156" stroke="#1C2030" strokeWidth="1.5" />
          <rect x="2" y="5" width="10" height="8" fill="#FFFDF7" stroke="#1C2030" strokeWidth="1.5" />
          <rect x="4" y="8" width="6" height="2" fill="#274BB3" />
        </>
      )}
      {name === 'quiz' && (
        <>
          <rect x="2" y="2" width="12" height="12" fill="#7CE3A8" stroke="#1C2030" strokeWidth="1.5" />
          <path d="M5 8L7 10L11 5" stroke="#1C2030" strokeWidth="2" />
        </>
      )}
      {name === 'map' && (
        <>
          <line x1="4" y1="4" x2="12" y2="12" stroke="#1C2030" strokeWidth="1.5" />
          <line x1="12" y1="4" x2="4" y2="12" stroke="#1C2030" strokeWidth="1.5" />
          <rect x="2" y="2" width="4" height="4" fill="#6BA4FF" stroke="#1C2030" strokeWidth="1.2" />
          <rect x="10" y="2" width="4" height="4" fill="#FFE156" stroke="#1C2030" strokeWidth="1.2" />
          <rect x="6" y="10" width="4" height="4" fill="#7CE3A8" stroke="#1C2030" strokeWidth="1.2" />
        </>
      )}
      {(name === 'notes' || name === 'reading') && (
        <>
          <rect x="3" y="2" width="10" height="12" fill="#FFF6BF" stroke="#1C2030" strokeWidth="1.5" />
          <rect x="5" y="5" width="6" height="1.5" fill="#1C2030" />
          <rect x="5" y="8" width="6" height="1.5" fill="#1C2030" />
          <rect x="5" y="11" width="4" height="1.5" fill="#1C2030" />
        </>
      )}
      {name === 'sparkle' && (
        <>
          <rect x="7" y="1" width="2" height="14" fill="#274BB3" />
          <rect x="1" y="7" width="14" height="2" fill="#274BB3" />
          <rect x="5" y="5" width="6" height="6" fill="#FFE156" />
        </>
      )}
      {name === 'streak' && (
        <>
          <rect x="6" y="2" width="4" height="4" fill="#FF7A38" />
          <rect x="4" y="6" width="8" height="6" fill="#FF9E2C" stroke="#1C2030" strokeWidth="1.4" />
          <rect x="6" y="8" width="4" height="3" fill="#FFE156" />
        </>
      )}
      {name === 'settings' && (
        <>
          <rect x="2" y="4" width="12" height="2" fill="#1C2030" />
          <rect x="5" y="2" width="3" height="6" fill="#6BA4FF" stroke="#1C2030" strokeWidth="1.2" />
          <rect x="2" y="10" width="12" height="2" fill="#1C2030" />
          <rect x="9" y="8" width="3" height="6" fill="#FFE156" stroke="#1C2030" strokeWidth="1.2" />
        </>
      )}
    </svg>
  );
};
