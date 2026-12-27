import { getAppSettings } from './settings';

export type SoundKind = 'hit' | 'bonus' | 'ton80' | 'bust' | 'checkout' | 'undo' | 'miss';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
  delay = 0,
  endFreq?: number
) {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Lightweight zero-asset Web Audio API dart sound effects.
 */
export function playSoundEffect(kind: SoundKind): void {
  const { soundEffectsEnabled, volume } = getAppSettings();
  if (!soundEffectsEnabled || volume <= 0.01) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const v = Math.min(1, Math.max(0, volume)) * 0.25;

  try {
    switch (kind) {
      case 'hit':
        playTone(ctx, 180, 0.075, v * 0.9, 'triangle', 0, 75);
        break;
      case 'miss':
        playTone(ctx, 120, 0.08, v * 0.55, 'sine', 0, 60);
        break;
      case 'bonus':
        playTone(ctx, 523.25, 0.09, v * 0.85, 'sine', 0);
        playTone(ctx, 783.99, 0.14, v * 0.9, 'sine', 0.06);
        break;
      case 'ton80':
        playTone(ctx, 523.25, 0.12, v, 'triangle', 0);
        playTone(ctx, 659.25, 0.12, v, 'triangle', 0.09);
        playTone(ctx, 783.99, 0.14, v, 'triangle', 0.18);
        playTone(ctx, 1046.5, 0.28, v * 1.1, 'triangle', 0.27);
        break;
      case 'checkout':
        playTone(ctx, 587.33, 0.11, v, 'sine', 0);
        playTone(ctx, 880, 0.12, v, 'sine', 0.09);
        playTone(ctx, 1174.66, 0.3, v * 1.15, 'sine', 0.18);
        break;
      case 'bust':
        playTone(ctx, 220, 0.16, v, 'sawtooth', 0, 140);
        playTone(ctx, 145, 0.22, v * 0.9, 'sawtooth', 0.13, 95);
        break;
      case 'undo':
        playTone(ctx, 340, 0.07, v * 0.65, 'sine', 0, 240);
        break;
    }
  } catch {
    // Ignore audio errors silently
  }
}
