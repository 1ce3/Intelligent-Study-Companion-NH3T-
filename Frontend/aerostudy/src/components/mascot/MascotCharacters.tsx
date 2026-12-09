import React, { useId } from 'react';
import { motion } from 'motion/react';
import type { ThemeId } from '../../utils/sound';
import type { MascotMood } from '../../data/tutorialSteps';

interface MascotProps {
  theme: ThemeId;
  mood?: MascotMood;
  size?: number;
  reducedMotion?: boolean;
  pointDir?: 'left' | 'right' | 'up';
}

export const MASCOT_META: Record<
  ThemeId,
  { name: string; role: string; greeting: string }
> = {
  aero: {
    name: 'Aqua Buddy',
    role: 'Your sunlit study guide',
    greeting: 'Hey there! Ready to glide through your courses together?',
  },
  webcore: {
    name: 'Clippy',
    role: 'Your classic desk assistant',
    greeting: 'It looks like you’re starting a new semester! Need a quick tour?',
  },
};

const AeroBuddySvg: React.FC<{
  mood: MascotMood;
  size: number;
  reducedMotion: boolean;
  pointDir: 'left' | 'right' | 'up';
}> = ({ mood, size, reducedMotion, pointDir }) => {
  const uid = useId();
  const headGradId = `aeroHeadGrad-${uid}`;
  const bodyGradId = `aeroBodyGrad-${uid}`;
  const glossId = `aeroGloss-${uid}`;
  const bottomGlowId = `aeroBottomGlow-${uid}`;

  const isTalking = mood === 'talking';
  const isPointing = mood === 'pointing';
  const isCelebrating = mood === 'celebrating';
  const isReminding = mood === 'reminding';

  const bodyAnimate = reducedMotion
    ? {}
    : isCelebrating
    ? { transform: ['translateY(0px) scale(1)', 'translateY(-10px) scale(1.06)', 'translateY(0px) scale(1)'] }
    : isTalking
    ? { transform: ['translateY(0px) scaleY(1)', 'translateY(-4px) scaleY(1.03)', 'translateY(0px) scaleY(0.98)', 'translateY(0px) scaleY(1)'] }
    : isPointing
    ? {
        transform:
          pointDir === 'left'
            ? ['translateY(0px) rotate(-6deg)', 'translateY(-4px) rotate(-9deg)', 'translateY(0px) rotate(-6deg)']
            : ['translateY(0px) rotate(6deg)', 'translateY(-4px) rotate(9deg)', 'translateY(0px) rotate(6deg)'],
      }
    : { transform: ['translateY(0px)', 'translateY(-5px)', 'translateY(0px)'] };

  return (
    <motion.div
      animate={bodyAnimate}
      transition={{
        duration: isCelebrating ? 0.65 : isTalking ? 0.75 : 2.8,
        repeat: Infinity,
        ease: 'easeInOut',
      }}
      style={{ width: size, height: size }}
      className="relative select-none"
      aria-hidden="true"
    >
      {/* Glowing aqua halo */}
      <div
        className="absolute inset-1 rounded-full opacity-55 blur-md pointer-events-none"
        style={{
          background:
            isCelebrating || isReminding
              ? 'radial-gradient(circle, rgba(66,211,120,0.65) 0%, rgba(56,189,248,0.45) 55%, transparent 75%)'
              : 'radial-gradient(circle, rgba(56,189,248,0.6) 0%, rgba(14,165,233,0.2) 60%, transparent 78%)',
        }}
      />
      <svg viewBox="0 0 120 120" width={size} height={size} fill="none" className="relative z-10 overflow-visible">
        <defs>
          <radialGradient id={headGradId} cx="38%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#F0FBFF" />
            <stop offset="30%" stopColor="#9EDBFF" />
            <stop offset="72%" stopColor="#468BE6" />
            <stop offset="100%" stopColor="#2654A8" />
          </radialGradient>
          <radialGradient id={bodyGradId} cx="38%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#E6F8FF" />
            <stop offset="28%" stopColor="#8CCDFD" />
            <stop offset="70%" stopColor="#3D7FE0" />
            <stop offset="100%" stopColor="#214B9E" />
          </radialGradient>
          <linearGradient id={glossId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.06" />
          </linearGradient>
          <radialGradient id={bottomGlowId} cx="50%" cy="85%" r="50%">
            <stop offset="0%" stopColor="#C4F4FF" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#C4F4FF" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Left Arm */}
        <motion.g
          animate={
            reducedMotion
              ? { rotate: 0 }
              : isPointing && pointDir === 'left'
              ? { rotate: [0, 18, 8] }
              : isCelebrating || isReminding
              ? { rotate: [0, 20, 0] }
              : { rotate: 0 }
          }
          transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
          style={{ transformOrigin: '36px 68px' }}
        >
          <path
            d="M36 59C21 66 15 80 18 90C20 96 29 97 37 89"
            fill={`url(#${bodyGradId})`}
            stroke="#1B3C73"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <ellipse cx="26" cy="76" rx="5" ry="9" transform="rotate(20 26 76)" fill={`url(#${glossId})`} opacity="0.8" />
        </motion.g>

        {/* Right Arm */}
        <motion.g
          animate={
            reducedMotion
              ? { rotate: 0 }
              : isPointing && pointDir !== 'left'
              ? { rotate: [0, -20, -10] }
              : isCelebrating || isTalking
              ? { rotate: [0, -16, 0] }
              : { rotate: 0 }
          }
          transition={{ duration: 0.85, repeat: Infinity, ease: 'easeInOut' }}
          style={{ transformOrigin: '84px 68px' }}
        >
          <path
            d="M84 59C99 66 105 80 102 90C100 96 91 97 83 89"
            fill={`url(#${bodyGradId})`}
            stroke="#1B3C73"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <ellipse cx="94" cy="76" rx="5" ry="9" transform="rotate(-20 94 76)" fill={`url(#${glossId})`} opacity="0.72" />
        </motion.g>

        {/* Plump Glossy Torso (faithful to Image 1) */}
        <path
          d="M60 51C40 51 28 67 28 86C28 103 42 111 60 111C78 111 92 103 92 86C92 67 80 51 60 51Z"
          fill={`url(#${bodyGradId})`}
          stroke="#1B3C73"
          strokeWidth="5.2"
        />
        <ellipse cx="60" cy="98" rx="23" ry="11" fill={`url(#${bottomGlowId})`} />
        <ellipse cx="52" cy="71" rx="18" ry="13" transform="rotate(-18 52 71)" fill={`url(#${glossId})`} />

        {/* Glossy Round Head */}
        <motion.g
          animate={
            reducedMotion
              ? { rotate: 0 }
              : isTalking
              ? { rotate: [0, -4, 4, 0] }
              : { rotate: 0 }
          }
          transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
          style={{ transformOrigin: '60px 44px' }}
        >
          <circle cx="60" cy="30" r="21.5" fill={`url(#${headGradId})`} stroke="#1B3C73" strokeWidth="5.2" />
          <ellipse cx="60" cy="40" rx="14" ry="7" fill={`url(#${bottomGlowId})`} />
          <ellipse cx="55" cy="21" rx="13" ry="8.5" transform="rotate(-14 55 21)" fill={`url(#${glossId})`} />
        </motion.g>

        {/* Talking / Celebrating Sparkles */}
        {(isTalking || isCelebrating || isReminding) && (
          <motion.g
            animate={reducedMotion ? { opacity: 1 } : { opacity: [0.4, 1, 0.4], scale: [0.92, 1.08, 0.92] }}
            transition={{ duration: 1.1, repeat: Infinity }}
            style={{ transformOrigin: '100px 22px' }}
          >
            <path d="M102 12L104.5 18.5L111 21L104.5 23.5L102 30L99.5 23.5L93 21L99.5 18.5L102 12Z" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.2" />
          </motion.g>
        )}
      </svg>
    </motion.div>
  );
};

const ClippySvg: React.FC<{
  mood: MascotMood;
  size: number;
  reducedMotion: boolean;
  pointDir: 'left' | 'right' | 'up';
}> = ({ mood, size, reducedMotion, pointDir }) => {
  const isTalking = mood === 'talking';
  const isPointing = mood === 'pointing';
  const isCelebrating = mood === 'celebrating';
  const isReminding = mood === 'reminding';

  const pupilOffsetX = isPointing ? (pointDir === 'left' ? -3.5 : 3.5) : 0;
  const pupilOffsetY = isPointing && pointDir === 'up' ? -3 : 0;

  return (
    <motion.div
      animate={
        reducedMotion
          ? {}
          : isCelebrating
          ? { transform: ['translateY(0px) rotate(0deg)', 'translateY(-10px) rotate(-6deg)', 'translateY(0px) rotate(6deg)', 'translateY(0px) rotate(0deg)'] }
          : isTalking
          ? { transform: ['translateY(0px) rotate(0deg)', 'translateY(-3px) rotate(-2deg)', 'translateY(0px) rotate(2deg)', 'translateY(0px) rotate(0deg)'] }
          : { transform: ['translateY(0px)', 'translateY(-2px)', 'translateY(0px)'] }
      }
      transition={{ duration: isCelebrating ? 0.7 : isTalking ? 0.8 : 3.2, repeat: Infinity, ease: 'easeInOut' }}
      style={{ width: size, height: size }}
      className="relative select-none"
      aria-hidden="true"
    >
      <svg viewBox="0 0 120 120" width={size} height={size} fill="none" className="overflow-visible">
        <defs>
          <linearGradient id="clippyPad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F5F3A8" />
            <stop offset="100%" stopColor="#DCE094" />
          </linearGradient>
          <linearGradient id="clippyWire" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#6E74A6" />
            <stop offset="45%" stopColor="#C8CDF0" />
            <stop offset="100%" stopColor="#595F8E" />
          </linearGradient>
          <radialGradient id="clippyEye" cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="75%" stopColor="#EFF2FA" />
            <stop offset="100%" stopColor="#B8C0D9" />
          </radialGradient>
        </defs>

        {/* Curled Yellow Lined Legal Pad (faithful to Image 2) */}
        <path
          d="M14 96C28 76 44 50 56 36L112 36C98 54 90 80 80 106L14 96Z"
          fill="url(#clippyPad)"
          stroke="#9DA368"
          strokeWidth="1.6"
        />
        {/* Pad ruled lines */}
        <line x1="48" y1="47" x2="104" y2="47" stroke="#A7B580" strokeWidth="1.2" />
        <line x1="41" y1="58" x2="98" y2="58" stroke="#A7B580" strokeWidth="1.2" />
        <line x1="34" y1="69" x2="93" y2="69" stroke="#A7B580" strokeWidth="1.2" />
        <line x1="27" y1="80" x2="88" y2="80" stroke="#A7B580" strokeWidth="1.2" />
        <line x1="20" y1="91" x2="83" y2="91" stroke="#A7B580" strokeWidth="1.2" />
        {/* Soft cast shadow on pad */}
        <ellipse cx="64" cy="78" rx="16" ry="20" fill="rgba(48,54,84,0.16)" transform="rotate(12 64 78)" />

        {/* Classic 3D Bent Paperclip Body */}
        <path
          d="M74 58L71 84C70 98 46 99 44 84L42 30C41 13 68 12 69 29L68 72C67 82 52 82 52 72L52 44"
          stroke="#3E436B"
          strokeWidth="9.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M74 58L71 84C70 98 46 99 44 84L42 30C41 13 68 12 69 29L68 72C67 82 52 82 52 72L52 44"
          stroke="url(#clippyWire)"
          strokeWidth="6.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Expressive Googly Eyes */}
        <g>
          <ellipse cx="44" cy="40" rx="11.5" ry="10.5" fill="url(#clippyEye)" stroke="#49507A" strokeWidth="1.6" />
          <ellipse cx="69" cy="43" rx="11.5" ry="10.5" fill="url(#clippyEye)" stroke="#49507A" strokeWidth="1.6" />

          {/* Pupils (glance toward target when pointing) */}
          <motion.g
            animate={
              reducedMotion
                ? { x: pupilOffsetX, y: pupilOffsetY }
                : isPointing
                ? { x: pupilOffsetX, y: pupilOffsetY }
                : { x: [0, 2, -2, 0], y: [0, -1, 0, 0] }
            }
            transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
          >
            <circle cx="44" cy="41" r="5" fill="#141824" />
            <circle cx="42.5" cy="39" r="1.6" fill="#FFFFFF" />
            <circle cx="69" cy="44" r="5" fill="#141824" />
            <circle cx="67.5" cy="42" r="1.6" fill="#FFFFFF" />
          </motion.g>

          {/* Animated Arched Eyebrows */}
          <motion.path
            d="M32 29C37 22 48 22 54 27"
            stroke="#161925"
            strokeWidth="4.2"
            strokeLinecap="round"
            animate={
              reducedMotion
                ? { y: 0 }
                : isTalking || isPointing || isCelebrating
                ? { y: [0, -4, 0] }
                : { y: [0, -1.5, 0] }
            }
            transition={{ duration: isTalking ? 0.55 : 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M61 30C68 25 78 27 83 34"
            stroke="#161925"
            strokeWidth="4.2"
            strokeLinecap="round"
            animate={
              reducedMotion
                ? { y: 0 }
                : isTalking || isPointing || isCelebrating
                ? { y: [0, -5, 0] }
                : { y: [0, -1, 0] }
            }
            transition={{ duration: isTalking ? 0.55 : 2.6, delay: 0.14, repeat: Infinity, ease: 'easeInOut' }}
          />
        </g>

        {/* Retro Reminder Badge */}
        {isReminding && (
          <g>
            <rect x="86" y="10" width="20" height="20" rx="4" fill="#FFE156" stroke="#1C2030" strokeWidth="2.2" />
            <text x="96" y="25" textAnchor="middle" fill="#1C2030" fontSize="14" fontWeight="900">
              !
            </text>
          </g>
        )}
      </svg>
    </motion.div>
  );
};

export const MascotCharacter: React.FC<MascotProps> = ({
  theme,
  mood = 'idle',
  size = 84,
  reducedMotion = false,
  pointDir = 'left',
}) => {
  if (theme === 'aero') {
    return <AeroBuddySvg mood={mood} size={size} reducedMotion={reducedMotion} pointDir={pointDir} />;
  }
  return <ClippySvg mood={mood} size={size} reducedMotion={reducedMotion} pointDir={pointDir} />;
};
