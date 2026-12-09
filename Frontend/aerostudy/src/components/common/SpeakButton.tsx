import React, { useEffect, useRef, useState } from 'react';
import { Volume2, Square } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';

const VIETNAMESE_RE = /[ăâđêôơưĂÂĐÊÔƠƯàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/;
const JAPANESE_RE = /[ぁ-んァ-ヶ一-龯]/;

export function detectSpeechLang(text: string): 'vi-VN' | 'ja-JP' | 'en-US' {
  if (VIETNAMESE_RE.test(text)) return 'vi-VN';
  if (JAPANESE_RE.test(text)) return 'ja-JP';
  return 'en-US';
}

function cleanSpeechText(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SpeakButtonProps {
  text: string;
  label?: string;
  stopPropagation?: boolean;
  resetKey?: string | number;
  className?: string;
}

export const SpeakButton: React.FC<SpeakButtonProps> = ({
  text,
  label = 'Listen',
  stopPropagation = false,
  resetKey,
  className = '',
}) => {
  const { activeTheme, playClick } = useStudy();
  const [speaking, setSpeaking] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const tc = getThemeClasses(activeTheme);

  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  useEffect(() => {
    if (!speaking) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    utteranceRef.current = null;
    setSpeaking(false);
  }, [resetKey]);

  useEffect(() => {
    return () => {
      if (utteranceRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  if (!isSupported) return null;

  const cleaned = cleanSpeechText(text);
  if (!cleaned) return null;

  const handleToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) e.stopPropagation();
    playClick('click');

    if (speaking) {
      window.speechSynthesis.cancel();
      utteranceRef.current = null;
      setSpeaking(false);
      return;
    }

    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      const utter = new window.SpeechSynthesisUtterance(cleaned);
      utter.lang = detectSpeechLang(cleaned);
      utter.onend = () => {
        if (utteranceRef.current === utter) {
          utteranceRef.current = null;
          setSpeaking(false);
        }
      };
      utter.onerror = () => {
        if (utteranceRef.current === utter) {
          utteranceRef.current = null;
          setSpeaking(false);
        }
      };
      utteranceRef.current = utter;
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
    } catch {
      utteranceRef.current = null;
      setSpeaking(false);
    }
  };

  return (
    <button
      type="button"
      data-speak-button="true"
      aria-pressed={speaking}
      aria-label={speaking ? 'Stop reading aloud' : `${label} (${detectSpeechLang(cleaned)})`}
      title={speaking ? 'Stop reading aloud' : `${label} aloud (${detectSpeechLang(cleaned)})`}
      onClick={handleToggle}
      onKeyDown={(e) => {
        if (stopPropagation && (e.key === ' ' || e.key === 'Enter')) {
          e.stopPropagation();
        }
      }}
      className={`${
        speaking ? tc.btnPrimary : tc.btnSecondary
      } inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold cursor-pointer ${className}`}
    >
      {speaking ? (
        <Square size={12} className="fill-current shrink-0" aria-hidden="true" />
      ) : (
        <Volume2 size={13} className="shrink-0" aria-hidden="true" />
      )}
      <span>{speaking ? 'Stop' : label}</span>
    </button>
  );
};
