import { getAppSettings } from './settings';

export type SoundKind = 'hit' | 'bonus' | 'ton80' | 'bust' | 'checkout' | 'undo' | 'miss';

let audioCtx: AudioContext | null = null;
let masterBus: GainNode | null = null;

function getAudioBus(): { ctx: AudioContext; destination: AudioNode } | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
    const gain = audioCtx.createGain();
    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-10, audioCtx.currentTime);
    compressor.knee.setValueAtTime(12, audioCtx.currentTime);
    compressor.ratio.setValueAtTime(8, audioCtx.currentTime);
    compressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
    compressor.release.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.setValueAtTime(1.0, audioCtx.currentTime);
    gain.connect(compressor);
    compressor.connect(audioCtx.destination);
    masterBus = gain;
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return { ctx: audioCtx, destination: masterBus ?? audioCtx.destination };
}

/**
 * Unlocks the shared Web Audio API AudioContext inside a user gesture handler.
 */
export function unlockAudioBus(): void {
  getAudioBus();
}

const decodedClipCache = new Map<string, AudioBuffer>();
const activeVoiceSources = new Set<AudioBufferSourceNode>();

export function stopAllVoiceAudio(): void {
  for (const src of activeVoiceSources) {
    try {
      src.stop();
    } catch {
      // Ignore already stopped source
    }
  }
  activeVoiceSources.clear();
}

/**
 * Plays raw audio bytes (MP3/WAV) through the compressor-limited master bus
 * so studio voice announcements benefit from the full 0–200% tablet loudness boost.
 */
export async function playAudioBytes(
  bytes: ArrayBuffer,
  cacheKey?: string
): Promise<boolean> {
  const { volume } = getAppSettings();
  if (volume <= 0.01) return false;
  const bus = getAudioBus();
  if (!bus) return false;
  const { ctx, destination } = bus;

  try {
    let buffer = cacheKey ? decodedClipCache.get(cacheKey) : undefined;
    if (!buffer) {
      buffer = await ctx.decodeAudioData(bytes.slice(0));
      if (cacheKey) decodedClipCache.set(cacheKey, buffer);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    // 1.0 = native loudnorm level, up to 2.0 boost through DynamicsCompressorNode limiter
    gain.gain.setValueAtTime(Math.min(2.2, Math.max(0, volume)), ctx.currentTime);
    src.connect(gain);
    gain.connect(destination);

    activeVoiceSources.add(src);
    await new Promise<void>((resolve) => {
      src.onended = () => {
        activeVoiceSources.delete(src);
        resolve();
      };
      src.start(0);
    });
    return true;
  } catch {
    return false;
  }
}

export function getDecodedCachedClip(cacheKey: string): AudioBuffer | undefined {
  return decodedClipCache.get(cacheKey);
}

export async function playDecodedClip(buffer: AudioBuffer): Promise<boolean> {
  const { volume } = getAppSettings();
  if (volume <= 0.01) return false;
  const bus = getAudioBus();
  if (!bus) return false;
  const { ctx, destination } = bus;

  try {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.min(2.2, Math.max(0, volume)), ctx.currentTime);
    src.connect(gain);
    gain.connect(destination);

    activeVoiceSources.add(src);
    await new Promise<void>((resolve) => {
      src.onended = () => {
        activeVoiceSources.delete(src);
        resolve();
      };
      src.start(0);
    });
    return true;
  } catch {
    return false;
  }
}

function playTone(
  ctx: AudioContext,
  destination: AudioNode,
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
  gain.connect(destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Lightweight zero-asset Web Audio API dart sound effects with compressor-limited boost.
 */
export function playSoundEffect(kind: SoundKind): void {
  const { soundEffectsEnabled, volume } = getAppSettings();
  if (!soundEffectsEnabled || volume <= 0.01) return;

  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, destination } = bus;

  // Base gain 0.62 at 100%, scaling cleanly up to 1.24 at 200% boost into the compressor limiter
  const v = Math.min(2, Math.max(0, volume)) * 0.62;

  try {
    switch (kind) {
      case 'hit':
        playTone(ctx, destination, 180, 0.075, v * 0.9, 'triangle', 0, 75);
        break;
      case 'miss':
        playTone(ctx, destination, 120, 0.08, v * 0.55, 'sine', 0, 60);
        break;
      case 'bonus':
        playTone(ctx, destination, 523.25, 0.09, v * 0.85, 'sine', 0);
        playTone(ctx, destination, 783.99, 0.14, v * 0.9, 'sine', 0.06);
        break;
      case 'ton80':
        playTone(ctx, destination, 523.25, 0.12, v, 'triangle', 0);
        playTone(ctx, destination, 659.25, 0.12, v, 'triangle', 0.09);
        playTone(ctx, destination, 783.99, 0.14, v, 'triangle', 0.18);
        playTone(ctx, destination, 1046.5, 0.28, v * 1.1, 'triangle', 0.27);
        break;
      case 'checkout':
        playTone(ctx, destination, 587.33, 0.11, v, 'sine', 0);
        playTone(ctx, destination, 880, 0.12, v, 'sine', 0.09);
        playTone(ctx, destination, 1174.66, 0.3, v * 1.15, 'sine', 0.18);
        break;
      case 'bust':
        playTone(ctx, destination, 220, 0.16, v, 'sawtooth', 0, 140);
        playTone(ctx, destination, 145, 0.22, v * 0.9, 'sawtooth', 0.13, 95);
        break;
      case 'undo':
        playTone(ctx, destination, 340, 0.07, v * 0.65, 'sine', 0, 240);
        break;
    }
  } catch {
    // Ignore audio errors silently
  }
}
