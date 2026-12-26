export type SoundType =
  | 'tap'
  | 'place'
  | 'clear'
  | 'combo'
  | 'flip'
  | 'match'
  | 'error'
  | 'win';

export type HapticType = 'light' | 'medium' | 'success' | 'error';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  startDelay = 0,
  endFreq?: number,
) {
  const now = ctx.currentTime + startDelay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSound(type: SoundType, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (type) {
      case 'tap':
        playTone(ctx, 520, 0.045, 'triangle', 0.05, 0, 380);
        break;
      case 'place':
        playTone(ctx, 260, 0.065, 'sine', 0.08, 0, 170);
        break;
      case 'flip':
        playTone(ctx, 640, 0.055, 'triangle', 0.045, 0, 780);
        break;
      case 'match':
        playTone(ctx, 523.25, 0.09, 'sine', 0.07, 0);
        playTone(ctx, 659.25, 0.14, 'sine', 0.07, 0.06);
        break;
      case 'clear':
        playTone(ctx, 440, 0.11, 'triangle', 0.08, 0, 660);
        playTone(ctx, 660, 0.14, 'sine', 0.06, 0.05, 880);
        break;
      case 'combo':
        playTone(ctx, 523.25, 0.09, 'triangle', 0.08, 0);
        playTone(ctx, 659.25, 0.1, 'triangle', 0.08, 0.055);
        playTone(ctx, 783.99, 0.16, 'sine', 0.085, 0.11);
        break;
      case 'error':
        playTone(ctx, 190, 0.09, 'sawtooth', 0.035, 0, 130);
        break;
      case 'win':
        playTone(ctx, 523.25, 0.12, 'sine', 0.08, 0);
        playTone(ctx, 659.25, 0.12, 'sine', 0.08, 0.09);
        playTone(ctx, 783.99, 0.14, 'sine', 0.08, 0.18);
        playTone(ctx, 1046.5, 0.28, 'sine', 0.09, 0.28);
        break;
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export function triggerHaptic(type: HapticType, enabled: boolean): void {
  if (!enabled) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    switch (type) {
      case 'light':
        navigator.vibrate(10);
        break;
      case 'medium':
        navigator.vibrate(20);
        break;
      case 'success':
        navigator.vibrate([14, 40, 20]);
        break;
      case 'error':
        navigator.vibrate([25, 30, 25]);
        break;
    }
  } catch {
    // Ignore unsupported vibration
  }
}
