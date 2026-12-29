import type {
  CricketSettings,
  DartInput,
  MatchState,
  Multiplier,
  Player,
  X01Settings,
} from '../types/darts';
import { getCheckoutSuggestion } from './checkouts';
import { CRICKET_TARGETS, DARTBOARD_ORDER, normalizeMultiplier } from './constants';

export const BOT_MIN_AVERAGE = 30;
export const BOT_MAX_AVERAGE = 95;
export const BOT_DEFAULT_AVERAGE = 55;

export type BotDynamics = 'constant' | 'normal' | 'wild';

export interface BotDynamicsOption {
  id: BotDynamics;
  label: string;
  shortLabel: string;
  code: 'const' | 'norm' | 'wild';
  spreadPct: number;
  description: string;
}

export const BOT_DYNAMICS_OPTIONS: readonly BotDynamicsOption[] = [
  {
    id: 'constant',
    label: 'Konstant',
    shortLabel: 'Konstant',
    code: 'const',
    spreadPct: 0,
    description: 'Fixe Gauß-Streuung entsprechend dem Ziel-Average.',
  },
  {
    id: 'normal',
    label: 'Normal',
    shortLabel: 'Normal',
    code: 'norm',
    spreadPct: 0.1,
    description: 'Leichte Form-Schwankung (±10 %) pro Leg.',
  },
  {
    id: 'wild',
    label: 'Wild',
    shortLabel: 'Wild',
    code: 'wild',
    spreadPct: 0.2,
    description: 'Starke Tagesform-Schwankung (±20 %) pro Leg.',
  },
];

export interface BotPreset {
  label: string;
  average: number;
}

export const BOT_PRESETS: readonly BotPreset[] = [
  { label: 'Anfänger', average: 30 },
  { label: 'Freizeit', average: 45 },
  { label: 'Verein', average: 60 },
  { label: 'Stark', average: 75 },
  { label: 'Profi', average: 90 },
];

// Regulation steel-tip dartboard dimensions in millimeters (center = 0,0)
export const DARTBOARD_MM = {
  bullseyeRadius: 6.35, // 50 (D25)
  outerBullRadius: 15.9, // 25 (S25)
  tripleInnerRadius: 99.0,
  tripleOuterRadius: 107.0,
  doubleInnerRadius: 162.0,
  doubleOuterRadius: 170.0,
} as const;

const BOT_AVATAR_COLORS = ['#06b6d4', '#a855f7', '#f59e0b'] as const;
const BOT_ID_REGEX = /^bot-avg(\d{2,3})-(?:(const|norm|wild)-)?/;

// Calibrated piecewise-linear table: 3-dart target average (when aiming T20) -> 2D Gaussian sigma (mm)
const SIGMA_CALIBRATION_TABLE: ReadonlyArray<readonly [avg: number, sigmaMm: number]> = [
  [30, 58.0],
  [40, 39.0],
  [50, 28.0],
  [60, 21.5],
  [70, 16.5],
  [80, 13.0],
  [90, 10.4],
  [95, 9.2],
];

// Unfinishable 3-dart X01 scores (bogey numbers) where T19 is a safer setup than T20
const BOGEY_SCORES = new Set([169, 168, 166, 165, 163, 162, 159, 99]);

export function clampBotAverage(avg: number): number {
  if (!Number.isFinite(avg)) return BOT_DEFAULT_AVERAGE;
  return Math.min(BOT_MAX_AVERAGE, Math.max(BOT_MIN_AVERAGE, Math.round(avg)));
}

export function isBotPlayerId(playerId: string | null | undefined): boolean {
  if (!playerId) return false;
  return BOT_ID_REGEX.test(playerId);
}

export function getBotTargetAverage(playerId: string | null | undefined): number | null {
  if (!playerId) return null;
  const match = BOT_ID_REGEX.exec(playerId);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed)) return null;
  return clampBotAverage(parsed);
}

/**
 * Extracts the bot's form-dynamics mode from its ID.
 * Legacy IDs without a dynamics code default safely to `constant`.
 */
export function getBotDynamics(playerId: string | null | undefined): BotDynamics {
  if (!playerId) return 'constant';
  const match = BOT_ID_REGEX.exec(playerId);
  const code = match?.[2];
  if (code === 'norm') return 'normal';
  if (code === 'wild') return 'wild';
  return 'constant';
}

export function getBotDynamicsLabel(dynamics: BotDynamics): string {
  return BOT_DYNAMICS_OPTIONS.find((o) => o.id === dynamics)?.label ?? 'Konstant';
}

/**
 * Deterministic per-leg sigma multiplier for reproducible, Undo- & reload-safe form curves.
 * Maps a string hash of (matchId, botPlayerId, legNumber) into `[1 - spread, 1 + spread]`.
 */
export function getLegFormMultiplier(
  matchId: string,
  botPlayerId: string,
  legNumber: number,
  dynamics: BotDynamics
): number {
  const spread = BOT_DYNAMICS_OPTIONS.find((o) => o.id === dynamics)?.spreadPct ?? 0;
  if (spread <= 0) return 1.0;

  const key = `${matchId}:${botPlayerId}:${legNumber}`;
  let hash = 2166136261; // FNV-1a offset basis
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unit = (hash >>> 0) / 4294967295; // 0.0 .. 1.0
  const centered = unit * 2 - 1; // -1.0 .. +1.0
  return 1 + centered * spread;
}

export function getBotDifficultyLabel(avg: number): string {
  const clamped = clampBotAverage(avg);
  if (clamped < 38) return 'Anfänger';
  if (clamped < 53) return 'Freizeit';
  if (clamped < 68) return 'Verein';
  if (clamped < 83) return 'Stark';
  return 'Profi';
}

function makeShortId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10).padEnd(8, '0');
}

/**
 * Creates a valid Player object for a Dart-Bot whose identity, target average,
 * and optional form dynamics are encoded directly into `player.id`
 * (zero Firestore schema or rules changes required).
 */
export function createBotPlayer(
  targetAverage: number,
  existingBotCount = 0,
  dynamics: BotDynamics = 'normal'
): Player {
  const avg = clampBotAverage(targetAverage);
  const code = BOT_DYNAMICS_OPTIONS.find((o) => o.id === dynamics)?.code ?? 'norm';
  const id = `bot-avg${avg}-${code}-${makeShortId()}`;
  const name = existingBotCount > 0 ? `Bot Ø ${avg} #${existingBotCount + 1}` : `Bot Ø ${avg}`;
  const avatar_color = BOT_AVATAR_COLORS[existingBotCount % BOT_AVATAR_COLORS.length];

  return {
    id,
    name,
    avatar_color,
    created_at: new Date().toISOString(),
  };
}

/**
 * Converts a target 3-dart average (30..95) into a 2D Gaussian standard deviation in mm.
 */
export function averageToSigmaMm(targetAverage: number): number {
  const avg = clampBotAverage(targetAverage);
  const first = SIGMA_CALIBRATION_TABLE[0];
  if (avg <= first[0]) return first[1];

  for (let i = 1; i < SIGMA_CALIBRATION_TABLE.length; i++) {
    const [hiAvg, hiSigma] = SIGMA_CALIBRATION_TABLE[i];
    const [loAvg, loSigma] = SIGMA_CALIBRATION_TABLE[i - 1];
    if (avg <= hiAvg) {
      const t = (avg - loAvg) / (hiAvg - loAvg);
      return loSigma + t * (hiSigma - loSigma);
    }
  }

  return SIGMA_CALIBRATION_TABLE[SIGMA_CALIBRATION_TABLE.length - 1][1];
}

/**
 * Returns the physical center (x, y) coordinates in mm for aiming at a target bed.
 * Board center is (0, 0), 12 o'clock (20) is along negative y.
 */
export function getAimCoordinatesMm(target: DartInput): { x: number; y: number } {
  if (target.segment <= 0) {
    // Miss outside the board
    return { x: 0, y: -(DARTBOARD_MM.doubleOuterRadius + 25) };
  }

  const normMult = normalizeMultiplier(target.segment, target.multiplier);

  if (target.segment === 25) {
    if (normMult === 2) {
      return { x: 0, y: 0 };
    }
    const r = (DARTBOARD_MM.bullseyeRadius + DARTBOARD_MM.outerBullRadius) / 2;
    return { x: 0, y: -r };
  }

  const idx = DARTBOARD_ORDER.indexOf(target.segment as (typeof DARTBOARD_ORDER)[number]);
  if (idx === -1) return { x: 0, y: 0 };

  const angleRad = ((idx * 18 - 90) * Math.PI) / 180;
  let r: number;
  if (normMult === 3) {
    r = (DARTBOARD_MM.tripleInnerRadius + DARTBOARD_MM.tripleOuterRadius) / 2;
  } else if (normMult === 2) {
    r = (DARTBOARD_MM.doubleInnerRadius + DARTBOARD_MM.doubleOuterRadius) / 2;
  } else {
    // Aim at the center of the spacious outer single bed
    r = (DARTBOARD_MM.tripleOuterRadius + DARTBOARD_MM.doubleInnerRadius) / 2;
  }

  return {
    x: Math.cos(angleRad) * r,
    y: Math.sin(angleRad) * r,
  };
}

/**
 * Maps physical dartboard (x, y) coordinates in mm to the hit segment and multiplier
 * using the real clockwise `DARTBOARD_ORDER` (so misses near T20 land in 1 or 5).
 */
export function coordinatesToHit(xMm: number, yMm: number): DartInput {
  const r = Math.hypot(xMm, yMm);

  if (r <= DARTBOARD_MM.bullseyeRadius) {
    return { segment: 25, multiplier: 2 };
  }
  if (r <= DARTBOARD_MM.outerBullRadius) {
    return { segment: 25, multiplier: 1 };
  }
  if (r > DARTBOARD_MM.doubleOuterRadius) {
    return { segment: 0, multiplier: 1 };
  }

  const deg = (Math.atan2(yMm, xMm) * 180) / Math.PI;
  const shifted = (((deg + 90 + 9) % 360) + 360) % 360;
  const sectorIdx = Math.floor(shifted / 18) % 20;
  const segment = DARTBOARD_ORDER[sectorIdx];

  let multiplier: Multiplier = 1;
  if (r >= DARTBOARD_MM.tripleInnerRadius && r <= DARTBOARD_MM.tripleOuterRadius) {
    multiplier = 3;
  } else if (r >= DARTBOARD_MM.doubleInnerRadius && r <= DARTBOARD_MM.doubleOuterRadius) {
    multiplier = 2;
  }

  return { segment, multiplier };
}

/**
 * Box-Muller 2D Gaussian sample with isotropic standard deviation `sigmaMm`.
 */
export function sampleGaussian2D(
  sigmaMm: number,
  rng: () => number = Math.random
): { dx: number; dy: number } {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const radius = Math.sqrt(-2.0 * Math.log(u1)) * sigmaMm;
  const theta = 2.0 * Math.PI * u2;
  return {
    dx: radius * Math.cos(theta),
    dy: radius * Math.sin(theta),
  };
}

/**
 * Parses dart labels from checkout tables (e.g. 'T20', 'D16', 'BULL', '25', '18').
 */
export function parseDartLabel(label: string): DartInput | null {
  const upper = label.trim().toUpperCase();
  if (!upper) return null;
  if (upper === 'BULL' || upper === 'DBULL' || upper === 'D25') {
    return { segment: 25, multiplier: 2 };
  }
  if (upper === '25' || upper === 'S25') {
    return { segment: 25, multiplier: 1 };
  }
  if (upper === 'MISS' || upper === '0') {
    return { segment: 0, multiplier: 1 };
  }
  if (upper.startsWith('T')) {
    const seg = Number.parseInt(upper.slice(1), 10);
    if (seg >= 1 && seg <= 20) return { segment: seg, multiplier: 3 };
    return null;
  }
  if (upper.startsWith('D')) {
    const seg = Number.parseInt(upper.slice(1), 10);
    if (seg >= 1 && seg <= 20) return { segment: seg, multiplier: 2 };
    return null;
  }
  const seg = Number.parseInt(upper, 10);
  if (seg >= 1 && seg <= 20) return { segment: seg, multiplier: 1 };
  return null;
}

/**
 * Chooses the optimal target bed for the bot based on game mode and current match state.
 */
export function chooseBotTarget(state: MatchState, botPlayerId: string): DartInput {
  const botPlayer = state.players.find((p) => p.player.id === botPlayerId);
  if (!botPlayer) return { segment: 20, multiplier: 3 };

  if (state.match.mode === 'x01' && botPlayer.x01) {
    const x01Settings = state.match.settings as X01Settings;
    const { remaining, hasOpened } = botPlayer.x01;

    if (!hasOpened && x01Settings.inMode === 'double') {
      return { segment: 20, multiplier: 2 };
    }

    const dartsLeft = (4 - state.currentDartIndex) as 1 | 2 | 3;

    if (remaining <= 170) {
      const route = getCheckoutSuggestion(remaining, dartsLeft, x01Settings.outMode);
      if (route && route.length > 0) {
        const parsed = parseDartLabel(route[0]);
        if (parsed) return parsed;
      }

      // Setup shot when no immediate finish in remaining darts
      if (x01Settings.outMode !== 'single') {
        if (remaining > 40 && remaining <= 60) {
          return { segment: remaining - 40, multiplier: 1 };
        }
        if (remaining > 32 && remaining < 40) {
          return { segment: remaining - 32, multiplier: 1 };
        }
      }

      if (remaining >= 99) {
        if (BOGEY_SCORES.has(remaining)) {
          return { segment: 19, multiplier: 3 };
        }
        return { segment: 20, multiplier: 3 };
      }

      return { segment: 20, multiplier: 1 };
    }

    return { segment: 20, multiplier: 3 };
  }

  if (state.match.mode === 'cricket' && botPlayer.cricket) {
    const variant = (state.match.settings as CricketSettings).variant ?? 'standard';
    const myMarks = botPlayer.cricket.marks;
    const myPoints = botPlayer.cricket.points;
    const opponents = state.players.filter((p) => p.player.id !== botPlayerId && p.cricket);

    const isOpenByOpponent = (target: number) =>
      opponents.some((opp) => (opp.cricket?.marks[target] ?? 0) < 3);
    const isClosedByOpponent = (target: number) =>
      opponents.some((opp) => (opp.cricket?.marks[target] ?? 0) >= 3);

    const targetAim = (t: number): DartInput =>
      t === 25 ? { segment: 25, multiplier: 2 } : { segment: t, multiplier: 3 };

    if (variant === 'cut_throat') {
      // Close numbers opponents have already closed so they stop dumping penalty points
      const urgentClose = CRICKET_TARGETS.find(
        (t) => (myMarks[t] ?? 0) < 3 && isClosedByOpponent(t)
      );
      if (urgentClose !== undefined) return targetAim(urgentClose);

      const nextClose = CRICKET_TARGETS.find((t) => (myMarks[t] ?? 0) < 3);
      if (nextClose !== undefined) return targetAim(nextClose);

      const scoringTarget = CRICKET_TARGETS.find((t) => isOpenByOpponent(t));
      if (scoringTarget !== undefined) return targetAim(scoringTarget);

      return { segment: 20, multiplier: 3 };
    }

    // Standard Cricket: if trailing on points, score on a closed number still open for opponents
    const trailing = opponents.some((opp) => (opp.cricket?.points ?? 0) > myPoints);
    if (trailing) {
      const scoringTarget = CRICKET_TARGETS.find(
        (t) => (myMarks[t] ?? 0) >= 3 && isOpenByOpponent(t)
      );
      if (scoringTarget !== undefined) return targetAim(scoringTarget);
    }

    const nextClose = CRICKET_TARGETS.find((t) => (myMarks[t] ?? 0) < 3);
    if (nextClose !== undefined) return targetAim(nextClose);

    const scoringTarget = CRICKET_TARGETS.find((t) => isOpenByOpponent(t));
    if (scoringTarget !== undefined) return targetAim(scoringTarget);

    return { segment: 20, multiplier: 3 };
  }

  // Around the Clock
  const target = botPlayer.atc?.currentTarget ?? 20;
  return { segment: target, multiplier: target === 25 ? 2 : 1 };
}

export interface SimulatedBotThrow {
  target: DartInput;
  hit: DartInput;
  xMm: number;
  yMm: number;
  sigmaMm: number;
  dynamics: BotDynamics;
  formMultiplier: number;
}

/**
 * Simulates a single physical dart throw toward the bot's chosen target
 * using 2D Gaussian dispersion around the target's (x, y) coordinates,
 * modulated by the deterministic per-leg form curve.
 */
export function simulateBotThrow(
  state: MatchState,
  botPlayerId: string,
  rng: () => number = Math.random
): SimulatedBotThrow {
  const target = chooseBotTarget(state, botPlayerId);
  const avg = getBotTargetAverage(botPlayerId) ?? BOT_DEFAULT_AVERAGE;
  const dynamics = getBotDynamics(botPlayerId);
  const formMultiplier = getLegFormMultiplier(state.match.id, botPlayerId, state.currentLeg, dynamics);
  const sigmaMm = averageToSigmaMm(avg) * formMultiplier;
  const aim = getAimCoordinatesMm(target);
  const { dx, dy } = sampleGaussian2D(sigmaMm, rng);
  const xMm = aim.x + dx;
  const yMm = aim.y + dy;
  const hit = coordinatesToHit(xMm, yMm);

  return { target, hit, xMm, yMm, sigmaMm, dynamics, formMultiplier };
}

export const BOT_TURN_SWITCH_DELAY_MS = 3000;

/**
 * Realistic delay between bot darts:
 * - Dart 1 (turn switch): 3000 ms so the previous player's last dart & visit total stay readable.
 * - Darts 2 & 3: ~1300–1650 ms so every SVG flight animation & voice callout finishes cleanly.
 */
export function getBotThrowDelayMs(dartIndex: 1 | 2 | 3): number {
  if (dartIndex === 1) return BOT_TURN_SWITCH_DELAY_MS;
  return 1300 + Math.floor(Math.random() * 351);
}
