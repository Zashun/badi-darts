import type { Multiplier } from '../types/darts';

/**
 * Standard clockwise dartboard order starting at 20 (12 o'clock).
 */
export const DARTBOARD_ORDER = [
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
] as const;

export const CRICKET_TARGETS = [20, 19, 18, 17, 16, 15, 25] as const;

export const GERMAN_NUMBERS: Record<number, string> = {
  0: 'Null',
  1: 'Eins',
  2: 'Zwei',
  3: 'Drei',
  4: 'Vier',
  5: 'Fünf',
  6: 'Sechs',
  7: 'Sieben',
  8: 'Acht',
  9: 'Neun',
  10: 'Zehn',
  11: 'Elf',
  12: 'Zwölf',
  13: 'Dreizehn',
  14: 'Vierzehn',
  15: 'Fünfzehn',
  16: 'Sechzehn',
  17: 'Siebzehn',
  18: 'Achtzehn',
  19: 'Neunzehn',
  20: 'Zwanzig',
  25: 'Bull',
};

export const AVATAR_COLORS = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#f43f5e', // rose
  '#f59e0b', // amber
  '#a855f7', // purple
  '#06b6d4', // cyan
  '#f97316', // orange
  '#84cc16', // lime
] as const;

/**
 * SVG Dartboard geometry in 400x400 viewBox.
 */
export const BOARD_SIZE = 400;
export const BOARD_CENTER = 200;
export const BOARD_RADII = {
  bullseye: 10,
  outerBull: 23,
  innerSingleOuter: 90,
  tripleOuter: 106,
  outerSingleOuter: 144,
  doubleOuter: 160,
  numberRing: 179,
  outerRim: 194,
} as const;

export function normalizeMultiplier(segment: number, multiplier: Multiplier): Multiplier {
  if (segment === 0) return 1;
  if (segment === 25) return multiplier === 2 ? 2 : 1;
  return multiplier;
}

export function calculateScoreValue(segment: number, multiplier: Multiplier): number {
  if (segment <= 0) return 0;
  const norm = normalizeMultiplier(segment, multiplier);
  return segment * norm;
}

export function formatDartLabel(segment: number, multiplier: Multiplier): string {
  if (segment === 0) return 'MISS';
  const norm = normalizeMultiplier(segment, multiplier);
  if (segment === 25) return norm === 2 ? 'BULL' : '25';
  if (norm === 3) return `T${segment}`;
  if (norm === 2) return `D${segment}`;
  return `${segment}`;
}

export function getGermanDartSpeech(segment: number, multiplier: Multiplier): string {
  if (segment === 0) return 'Daneben';
  const norm = normalizeMultiplier(segment, multiplier);
  if (segment === 25) return norm === 2 ? 'Bullseye' : 'Bull';
  const numWord = GERMAN_NUMBERS[segment] ?? String(segment);
  if (norm === 3) return `Triple ${numWord}`;
  if (norm === 2) return `Doppel ${numWord}`;
  return numWord;
}

/**
 * Small deterministic jitter from a seed (e.g., throw id) so stacked darts in
 * the same segment remain visually distinguishable without random flickering.
 */
function deterministicOffset(seed: string | undefined, scale: number): { dx: number; dy: number } {
  if (!seed) return { dx: 0, dy: 0 };
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const a = ((hash & 0xff) / 255 - 0.5) * 2;
  const b = (((hash >> 8) & 0xff) / 255 - 0.5) * 2;
  return { dx: a * scale, dy: b * scale };
}

/**
 * Computes exact {x, y} coordinates inside the 400x400 SVG Dartboard viewBox.
 */
export function getBoardCoordinates(
  segment: number,
  multiplier: Multiplier,
  seed?: string
): { x: number; y: number } {
  const cx = BOARD_CENTER;
  const cy = BOARD_CENTER;

  if (segment === 0) {
    const jitter = deterministicOffset(seed, 10);
    const angle = ((jitter.dx + 12) * 1.35) % (Math.PI * 2);
    const r = 188;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  }

  const norm = normalizeMultiplier(segment, multiplier);

  if (segment === 25) {
    if (norm === 2) {
      const jitter = deterministicOffset(seed, 2.5);
      return { x: cx + jitter.dx, y: cy + jitter.dy };
    }
    const jitter = deterministicOffset(seed, 6);
    const angle = (jitter.dx + jitter.dy) * 0.8 + Math.PI / 4;
    const r = (BOARD_RADII.bullseye + BOARD_RADII.outerBull) / 2;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  }

  const index = DARTBOARD_ORDER.indexOf(segment as (typeof DARTBOARD_ORDER)[number]);
  if (index === -1) return { x: cx, y: cy };

  // Sector 0 (20) is centered at -90 deg (12 o'clock)
  const sectorAngleDeg = index * 18 - 90;
  const jitter = deterministicOffset(seed, 3);
  const angleRad = ((sectorAngleDeg + jitter.dx * 1.3) * Math.PI) / 180;

  let r: number;
  if (norm === 2) {
    r = (BOARD_RADII.outerSingleOuter + BOARD_RADII.doubleOuter) / 2;
  } else if (norm === 3) {
    r = (BOARD_RADII.innerSingleOuter + BOARD_RADII.tripleOuter) / 2;
  } else {
    // Place single hits nicely in the outer single bed for clean readability
    r = (BOARD_RADII.tripleOuter + BOARD_RADII.outerSingleOuter) / 2 + jitter.dy * 1.5;
  }

  return {
    x: cx + Math.cos(angleRad) * r,
    y: cy + Math.sin(angleRad) * r,
  };
}
