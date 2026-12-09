export type ThemeId = 'aero' | 'webcore';
export type SoundKind = 'click' | 'flip' | 'success' | 'pop';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playThemeSound(theme: ThemeId, kind: SoundKind, enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  const playTone = (
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + delay);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + delay + duration);

    gain.gain.setValueAtTime(0.0001, now + delay);
    gain.gain.exponentialRampToValueAtTime(volume, now + delay + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + delay);
    osc.stop(now + delay + duration + 0.02);
  };

  if (theme === 'aero') {
    // Glossy water-droplet / crystalline chime
    if (kind === 'click') playTone(620, 940, 0.09, 'sine', 0.055);
    if (kind === 'pop') playTone(520, 880, 0.11, 'sine', 0.06);
    if (kind === 'flip') playTone(460, 740, 0.12, 'triangle', 0.05);
    if (kind === 'success') {
      playTone(587.33, 587.33, 0.14, 'sine', 0.06, 0);
      playTone(880, 880, 0.18, 'sine', 0.06, 0.09);
      playTone(1174.66, 1174.66, 0.28, 'sine', 0.055, 0.18);
    }
  } else if (theme === 'webcore') {
    // Cozy retro handheld / classic desktop soft blip
    if (kind === 'click') playTone(440, 320, 0.05, 'square', 0.022);
    if (kind === 'pop') playTone(520, 680, 0.07, 'triangle', 0.04);
    if (kind === 'flip') playTone(380, 560, 0.07, 'square', 0.02);
    if (kind === 'success') {
      playTone(523.25, 523.25, 0.08, 'triangle', 0.05, 0);
      playTone(659.25, 659.25, 0.08, 'triangle', 0.05, 0.08);
      playTone(783.99, 783.99, 0.12, 'triangle', 0.055, 0.16);
      playTone(1046.5, 1046.5, 0.2, 'triangle', 0.055, 0.24);
    }
  } else {
    // Modern whisper-soft tactile tap
    if (kind === 'click') playTone(320, 260, 0.045, 'sine', 0.035);
    if (kind === 'pop') playTone(420, 520, 0.07, 'sine', 0.035);
    if (kind === 'flip') playTone(360, 440, 0.08, 'sine', 0.035);
    if (kind === 'success') {
      playTone(440, 440, 0.11, 'sine', 0.04, 0);
      playTone(659.25, 659.25, 0.18, 'sine', 0.04, 0.09);
    }
  }
}
