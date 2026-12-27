import type { DartInput } from '../types/darts';
import { getCheckoutSuggestion } from './checkouts';
import { calculateScoreValue, normalizeMultiplier } from './constants';

export type TrainingModeId = 'bobs27' | 'checkout' | 'hundred_darts';

export interface TrainingSessionSummary {
  id: string;
  mode: TrainingModeId;
  score: number;
  label: string;
  detail: string;
  pbKey?: string;
  createdAt: string;
}

export interface TrainingStorageData {
  personalBests: {
    bobs27: number | null;
    checkout: number | null; // best success percentage (0..100)
    hundredDarts: Record<string, number>; // key: `${target}-${totalDarts}`
  };
  seenHelp: Partial<Record<TrainingModeId, boolean>>;
  recentSessions: TrainingSessionSummary[];
}

const TRAINING_STORAGE_KEY = 'badi_darts_training_v1';
const MAX_RECENT_SESSIONS = 20;

export function createEmptyTrainingData(): TrainingStorageData {
  return {
    personalBests: {
      bobs27: null,
      checkout: null,
      hundredDarts: {},
    },
    seenHelp: {},
    recentSessions: [],
  };
}

export function loadTrainingData(): TrainingStorageData {
  if (typeof window === 'undefined') return createEmptyTrainingData();
  try {
    const raw = window.localStorage.getItem(TRAINING_STORAGE_KEY);
    if (!raw) return createEmptyTrainingData();
    const parsed = JSON.parse(raw) as Partial<TrainingStorageData>;
    return {
      personalBests: {
        bobs27:
          typeof parsed.personalBests?.bobs27 === 'number'
            ? parsed.personalBests.bobs27
            : null,
        checkout:
          typeof parsed.personalBests?.checkout === 'number'
            ? parsed.personalBests.checkout
            : null,
        hundredDarts:
          parsed.personalBests?.hundredDarts &&
          typeof parsed.personalBests.hundredDarts === 'object'
            ? parsed.personalBests.hundredDarts
            : {},
      },
      seenHelp: parsed.seenHelp && typeof parsed.seenHelp === 'object' ? parsed.seenHelp : {},
      recentSessions: Array.isArray(parsed.recentSessions) ? parsed.recentSessions : [],
    };
  } catch {
    return createEmptyTrainingData();
  }
}

function writeTrainingData(data: TrainingStorageData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TRAINING_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function markTrainingHelpSeen(mode: TrainingModeId): TrainingStorageData {
  const data = loadTrainingData();
  data.seenHelp = { ...data.seenHelp, [mode]: true };
  writeTrainingData(data);
  return data;
}

export function saveTrainingSession(
  summary: Omit<TrainingSessionSummary, 'id' | 'createdAt'>
): { data: TrainingStorageData; isNewPb: boolean } {
  const data = loadTrainingData();
  let isNewPb = false;

  if (summary.mode === 'bobs27') {
    if (data.personalBests.bobs27 === null || summary.score > data.personalBests.bobs27) {
      data.personalBests.bobs27 = summary.score;
      isNewPb = true;
    }
  } else if (summary.mode === 'checkout') {
    if (data.personalBests.checkout === null || summary.score > data.personalBests.checkout) {
      data.personalBests.checkout = summary.score;
      isNewPb = true;
    }
  } else {
    const key = summary.pbKey ?? '20-100';
    const prev = data.personalBests.hundredDarts[key];
    if (prev === undefined || summary.score > prev) {
      data.personalBests.hundredDarts = {
        ...data.personalBests.hundredDarts,
        [key]: summary.score,
      };
      isNewPb = true;
    }
  }

  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  data.recentSessions = [
    {
      ...summary,
      id,
      createdAt: new Date().toISOString(),
    },
    ...data.recentSessions,
  ].slice(0, MAX_RECENT_SESSIONS);

  writeTrainingData(data);
  return { data, isNewPb };
}

export function getBestHundredDartsScore(data: TrainingStorageData): number | null {
  const vals = Object.values(data.personalBests.hundredDarts);
  if (vals.length === 0) return null;
  return Math.max(...vals);
}

// =============================================================================
// Mode 1: Bob's 27 (Doubles Training)
// =============================================================================

export interface Bobs27Config {
  startScore: number;
  gameOverAtZero: boolean;
  includeBull: boolean;
}

export interface Bobs27RoundRecord {
  target: number; // 1..20 or 25 (Bull)
  label: string; // 'D1'..'D20' or 'BULL'
  doubleValue: number; // 2..40 or 50
  hits: 0 | 1 | 2 | 3;
  delta: number;
  scoreAfter: number;
}

export interface Bobs27State {
  targets: number[];
  score: number;
  currentTargetIndex: number;
  currentTarget: number | null;
  currentLabel: string | null;
  currentDoubleValue: number;
  totalTargets: number;
  isFinished: boolean;
  isGameOver: boolean;
  isCompleted: boolean;
  totalHits: number;
  totalDarts: number;
  hitRate: number; // 0..100
  maxScore: number;
  history: Bobs27RoundRecord[];
}

export const DEFAULT_BOBS27_CONFIG: Bobs27Config = {
  startScore: 27,
  gameOverAtZero: true,
  includeBull: false,
};

export function formatBobs27Target(target: number): string {
  return target === 25 ? 'BULL' : `D${target}`;
}

export function computeBobs27State(
  config: Bobs27Config,
  roundHits: ReadonlyArray<0 | 1 | 2 | 3>
): Bobs27State {
  const targets: number[] = [];
  for (let i = 1; i <= 20; i++) targets.push(i);
  if (config.includeBull) targets.push(25);

  let score = config.startScore;
  let maxScore = score;
  let totalHits = 0;
  let isGameOver = false;
  const history: Bobs27RoundRecord[] = [];

  for (let i = 0; i < roundHits.length && i < targets.length; i++) {
    const target = targets[i];
    const doubleValue = target === 25 ? 50 : target * 2;
    const hits = roundHits[i];
    const delta = hits > 0 ? hits * doubleValue : -doubleValue;
    score += delta;
    if (score > maxScore) maxScore = score;
    totalHits += hits;

    history.push({
      target,
      label: formatBobs27Target(target),
      doubleValue,
      hits,
      delta,
      scoreAfter: score,
    });

    if (config.gameOverAtZero && score <= 0) {
      isGameOver = true;
      break;
    }
  }

  const isCompleted = !isGameOver && history.length >= targets.length;
  const isFinished = isGameOver || isCompleted;
  const currentTargetIndex = history.length;
  const currentTarget = isFinished ? null : targets[currentTargetIndex] ?? null;
  const totalDarts = history.length * 3;
  const hitRate = totalDarts > 0 ? Math.round((totalHits / totalDarts) * 1000) / 10 : 0;

  return {
    targets,
    score,
    currentTargetIndex,
    currentTarget,
    currentLabel: currentTarget !== null ? formatBobs27Target(currentTarget) : null,
    currentDoubleValue: currentTarget !== null ? (currentTarget === 25 ? 50 : currentTarget * 2) : 0,
    totalTargets: targets.length,
    isFinished,
    isGameOver,
    isCompleted,
    totalHits,
    totalDarts,
    hitRate,
    maxScore,
    history,
  };
}

// =============================================================================
// Mode 2: Checkout-Trainer (Finish Training)
// =============================================================================

export type CheckoutRange = 'easy' | 'medium' | 'hard';
export type CheckoutHintMode = 'always' | 'after_miss' | 'off';

export interface CheckoutTrainerConfig {
  range: CheckoutRange;
  dartsPerAttempt: 3 | 6;
  totalRounds: 5 | 10 | 20;
  hintMode: CheckoutHintMode;
}

export const DEFAULT_CHECKOUT_CONFIG: CheckoutTrainerConfig = {
  range: 'easy',
  dartsPerAttempt: 3,
  totalRounds: 10,
  hintMode: 'always',
};

export const CHECKOUT_RANGE_BOUNDS: Record<CheckoutRange, { min: number; max: number; label: string }> = {
  easy: { min: 41, max: 80, label: 'Leicht (41–80)' },
  medium: { min: 81, max: 120, label: 'Mittel (81–120)' },
  hard: { min: 121, max: 170, label: 'Schwer (121–170)' },
};

/**
 * Returns every Double-Out finishable score inside the chosen range (excludes bogey numbers).
 */
export function getCheckableScoresForRange(range: CheckoutRange): number[] {
  const { min, max } = CHECKOUT_RANGE_BOUNDS[range];
  const valid: number[] = [];
  for (let s = min; s <= max; s++) {
    if (getCheckoutSuggestion(s, 3, 'double') !== null) {
      valid.push(s);
    }
  }
  return valid;
}

export function pickRandomCheckoutTarget(
  range: CheckoutRange,
  excludeScore?: number,
  rng: () => number = Math.random
): number {
  const candidates = getCheckableScoresForRange(range);
  const pool =
    excludeScore !== undefined && candidates.length > 1
      ? candidates.filter((s) => s !== excludeScore)
      : candidates;
  const idx = Math.floor(rng() * pool.length) % pool.length;
  return pool[idx];
}

export interface CheckoutAttemptState {
  startTarget: number;
  remaining: number;
  status: 'playing' | 'success' | 'failed';
  dartsUsedInAttempt: number; // actual thrown darts (for display)
  effectiveDartsUsed: number; // includes bust-skipped remainder of visit
  dartsLeft: number;
  visitNumber: number; // 1 or 2
  dartInVisit: 1 | 2 | 3;
  hadMissOrBust: boolean;
  lastDartWasBust: boolean;
  liveHint: string[] | null;
}

/**
 * Event-sourced evaluator for a single Checkout-Trainer attempt (Double Out, 3 or 6 darts).
 * On a Bust in visit 1 of a 6-dart attempt, score reverts to visit start and visit 2 starts fresh.
 */
export function evaluateCheckoutAttempt(
  startTarget: number,
  dartsPerAttempt: 3 | 6,
  attemptDarts: ReadonlyArray<DartInput>
): CheckoutAttemptState {
  let remaining = startTarget;
  let visitStartRemaining = startTarget;
  let effectiveDartsUsed = 0;
  let actualDarts = 0;
  let status: CheckoutAttemptState['status'] = 'playing';
  let hadMissOrBust = false;
  let lastDartWasBust = false;

  for (const dart of attemptDarts) {
    if (status !== 'playing') break;
    if (effectiveDartsUsed >= dartsPerAttempt) {
      status = 'failed';
      break;
    }

    const posInVisit = effectiveDartsUsed % 3;
    if (posInVisit === 0) {
      visitStartRemaining = remaining;
    }

    const normMult = normalizeMultiplier(dart.segment, dart.multiplier);
    const val = calculateScoreValue(dart.segment, normMult);
    actualDarts += 1;
    effectiveDartsUsed += 1;
    lastDartWasBust = false;

    if (dart.segment === 0) {
      hadMissOrBust = true;
    }

    const nextRem = remaining - val;
    if (nextRem === 0 && normMult === 2) {
      remaining = 0;
      status = 'success';
      break;
    }

    if (nextRem < 0 || nextRem === 1 || (nextRem === 0 && normMult !== 2)) {
      // Bust: revert visit score and end the current 3-dart visit
      remaining = visitStartRemaining;
      hadMissOrBust = true;
      lastDartWasBust = true;
      const remainderInVisit = (3 - (effectiveDartsUsed % 3)) % 3;
      effectiveDartsUsed += remainderInVisit;
      if (effectiveDartsUsed >= dartsPerAttempt) {
        status = 'failed';
        break;
      }
      continue;
    }

    remaining = nextRem;
    if (effectiveDartsUsed >= dartsPerAttempt) {
      status = 'failed';
      break;
    }
  }

  const dartsLeft = Math.max(0, dartsPerAttempt - effectiveDartsUsed);
  const posInVisit = effectiveDartsUsed % 3;
  const dartsLeftInVisit = Math.min(3 - posInVisit, dartsLeft || 3) as 1 | 2 | 3;
  const visitNumber = Math.floor(effectiveDartsUsed / 3) + 1;
  const dartInVisit = (posInVisit + 1) as 1 | 2 | 3;
  const liveHint =
    status === 'playing'
      ? getCheckoutSuggestion(remaining, dartsLeftInVisit, 'double') ??
        getCheckoutSuggestion(remaining, 3, 'double')
      : null;

  return {
    startTarget,
    remaining,
    status,
    dartsUsedInAttempt: actualDarts,
    effectiveDartsUsed,
    dartsLeft,
    visitNumber,
    dartInVisit,
    hadMissOrBust,
    lastDartWasBust,
    liveHint,
  };
}

// =============================================================================
// Mode 3: 100 Darts at X (Consistency Training)
// =============================================================================

export type HundredDartsTarget = 20 | 19 | 18 | 25;
export type HundredDartsHit = 'miss' | 'single' | 'double' | 'triple';

export interface HundredDartsConfig {
  target: HundredDartsTarget;
  totalDarts: 30 | 50 | 100;
}

export const DEFAULT_HUNDRED_DARTS_CONFIG: HundredDartsConfig = {
  target: 20,
  totalDarts: 100,
};

export interface HundredDartsState {
  score: number;
  dartsThrown: number;
  dartsRemaining: number;
  isFinished: boolean;
  hitCount: number;
  hitRate: number; // 0..100
  projectedScore: number; // projected to config.totalDarts
  counts: {
    miss: number;
    single: number;
    double: number;
    triple: number;
  };
}

export function getHundredDartsPbKey(config: HundredDartsConfig): string {
  return `${config.target}-${config.totalDarts}`;
}

export function computeHundredDartsState(
  config: HundredDartsConfig,
  throws: ReadonlyArray<HundredDartsHit>
): HundredDartsState {
  const capped = throws.slice(0, config.totalDarts);
  let score = 0;
  let hitCount = 0;
  const counts = { miss: 0, single: 0, double: 0, triple: 0 };

  for (const h of capped) {
    // Bull has no triple bed
    const effective: HundredDartsHit =
      config.target === 25 && h === 'triple' ? 'double' : h;
    counts[effective] += 1;
    if (effective === 'single') {
      score += 1;
      hitCount += 1;
    } else if (effective === 'double') {
      score += 2;
      hitCount += 1;
    } else if (effective === 'triple') {
      score += 3;
      hitCount += 1;
    }
  }

  const dartsThrown = capped.length;
  const dartsRemaining = Math.max(0, config.totalDarts - dartsThrown);
  const isFinished = dartsRemaining === 0;
  const hitRate = dartsThrown > 0 ? Math.round((hitCount / dartsThrown) * 1000) / 10 : 0;
  const projectedScore =
    dartsThrown > 0 ? Math.round((score / dartsThrown) * config.totalDarts) : 0;

  return {
    score,
    dartsThrown,
    dartsRemaining,
    isFinished,
    hitCount,
    hitRate,
    projectedScore,
    counts,
  };
}
