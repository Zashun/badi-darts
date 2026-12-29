import { describe, expect, it } from 'vitest';
import {
  averageToSigmaMm,
  chooseBotTarget,
  coordinatesToHit,
  createBotPlayer,
  getAimCoordinatesMm,
  getBotDynamics,
  getBotTargetAverage,
  getBotThrowDelayMs,
  getLegFormMultiplier,
  isBotPlayerId,
  sampleGaussian2D,
  simulateBotThrow,
} from '../bot';
import { calculateScoreValue } from '../constants';
import { computeMatchState } from '../engine';
import type { MatchPlayerRecord, MatchRecord } from '../../types/darts';

/** Deterministic PRNG (Mulberry32) for repeatable Monte-Carlo tests. */
function makeSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeBotMatchState(
  mode: MatchRecord['mode'],
  settings: MatchRecord['settings'],
  botAvg = 60,
  dynamics: 'constant' | 'normal' | 'wild' = 'constant'
) {
  const bot = createBotPlayer(botAvg, 0, dynamics);
  const human = {
    id: 'human-1',
    name: 'Alice',
    avatar_color: '#10b981',
    created_at: '2026-01-01T10:00:00.000Z',
  };
  const match: MatchRecord = {
    id: 'bot-match-1',
    join_code: 'BOT123',
    mode,
    is_single_device: true,
    settings,
    status: 'playing',
    current_turn_player_id: bot.id,
    winner_id: null,
    created_at: '2026-01-01T10:00:00.000Z',
  };
  const matchPlayers: MatchPlayerRecord[] = [
    { id: 'mp-1', match_id: match.id, player_id: bot.id, turn_order: 0, is_host: false, player: bot },
    { id: 'mp-2', match_id: match.id, player_id: human.id, turn_order: 1, is_host: true, player: human },
  ];
  return { bot, match, matchPlayers, state: computeMatchState(match, matchPlayers, []) };
}

describe('Dart-Bot Identity & Firestore Compatibility', () => {
  it('encodes bot identity and target average within Firestore schema bounds', () => {
    const bot = createBotPlayer(65, 0);
    expect(isBotPlayerId(bot.id)).toBe(true);
    expect(isBotPlayerId('human-123')).toBe(false);
    expect(getBotTargetAverage(bot.id)).toBe(65);
    expect(bot.id.length).toBeGreaterThanOrEqual(1);
    expect(bot.id.length).toBeLessThanOrEqual(64);
    expect(bot.name.length).toBeLessThanOrEqual(40);
    expect(bot.avatar_color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(bot.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const bot2 = createBotPlayer(120, 1);
    expect(getBotTargetAverage(bot2.id)).toBe(95); // clamped
    expect(bot2.name).toContain('#2');
  });

  it('produces 3s turn-switch delay on dart 1 and 1300–1650 ms on darts 2 & 3', () => {
    for (let i = 0; i < 30; i++) {
      const d1 = getBotThrowDelayMs(1);
      const d2 = getBotThrowDelayMs(2);
      const d3 = getBotThrowDelayMs(3);
      expect(d1).toBe(3000);
      expect(d2).toBeGreaterThanOrEqual(1300);
      expect(d2).toBeLessThanOrEqual(1650);
      expect(d3).toBeGreaterThanOrEqual(1300);
      expect(d3).toBeLessThanOrEqual(1650);
    }
  });
});

describe('Dartboard Coordinate Mapping (mm)', () => {
  it('maps exact physical coordinates to Bull, T20, neighbors 1/5, D20, and Miss', () => {
    expect(coordinatesToHit(0, 0)).toEqual({ segment: 25, multiplier: 2 }); // Bullseye
    expect(coordinatesToHit(0, -11)).toEqual({ segment: 25, multiplier: 1 }); // Outer Bull
    expect(coordinatesToHit(0, -103)).toEqual({ segment: 20, multiplier: 3 }); // T20
    expect(coordinatesToHit(20, -103)).toEqual({ segment: 1, multiplier: 3 }); // right neighbor of 20
    expect(coordinatesToHit(-20, -103)).toEqual({ segment: 5, multiplier: 3 }); // left neighbor of 20
    expect(coordinatesToHit(0, -134.5)).toEqual({ segment: 20, multiplier: 1 }); // Outer Single 20
    expect(coordinatesToHit(0, -166)).toEqual({ segment: 20, multiplier: 2 }); // D20
    expect(coordinatesToHit(0, -180)).toEqual({ segment: 0, multiplier: 1 }); // Miss outside rim
  });

  it('round-trips aim coordinates back to the exact intended segment and multiplier', () => {
    const targets = [
      { segment: 20, multiplier: 3 as const },
      { segment: 19, multiplier: 3 as const },
      { segment: 16, multiplier: 2 as const },
      { segment: 25, multiplier: 2 as const },
      { segment: 25, multiplier: 1 as const },
      { segment: 7, multiplier: 1 as const },
    ];
    for (const target of targets) {
      const aim = getAimCoordinatesMm(target);
      expect(coordinatesToHit(aim.x, aim.y)).toEqual(target);
    }
  });
});

describe('Bot Targeting & Gaussian Calibration', () => {
  it('chooses T20 for high X01 scores, D20 for Double-In, and checkout targets <= 170', () => {
    const scoring = makeBotMatchState('x01', {
      startScore: 501,
      inMode: 'single',
      outMode: 'double',
      legsToWin: 1,
    });
    expect(chooseBotTarget(scoring.state, scoring.bot.id)).toEqual({ segment: 20, multiplier: 3 });

    const doubleIn = makeBotMatchState('x01', {
      startScore: 301,
      inMode: 'double',
      outMode: 'double',
      legsToWin: 1,
    });
    expect(chooseBotTarget(doubleIn.state, doubleIn.bot.id)).toEqual({ segment: 20, multiplier: 2 });

    const finish40 = makeBotMatchState('x01', {
      startScore: 501,
      inMode: 'single',
      outMode: 'double',
      legsToWin: 1,
    });
    const f40State = {
      ...finish40.state,
      players: finish40.state.players.map((p) =>
        p.player.id === finish40.bot.id && p.x01 ? { ...p, x01: { ...p.x01, remaining: 40 } } : p
      ),
    };
    expect(chooseBotTarget(f40State, finish40.bot.id)).toEqual({ segment: 20, multiplier: 2 });

    const finish82 = {
      ...finish40.state,
      currentDartIndex: 2 as const,
      players: finish40.state.players.map((p) =>
        p.player.id === finish40.bot.id && p.x01 ? { ...p, x01: { ...p.x01, remaining: 82 } } : p
      ),
    };
    expect(chooseBotTarget(finish82, finish40.bot.id)).toEqual({ segment: 25, multiplier: 2 });
  });

  it('chooses appropriate targets for Cricket and Around the Clock', () => {
    const cricket = makeBotMatchState('cricket', { variant: 'standard' });
    expect(chooseBotTarget(cricket.state, cricket.bot.id)).toEqual({ segment: 20, multiplier: 3 });

    const atc = makeBotMatchState('around_the_clock', { includeBull: true });
    expect(chooseBotTarget(atc.state, atc.bot.id)).toEqual({ segment: 1, multiplier: 1 });
  });

  it('produces realistic neighbor hits (1/5 around 20) and calibrated 3-dart averages', () => {
    const simulateT20Avg = (targetAvg: number) => {
      const rng = makeSeededRng(1000 + targetAvg);
      const { bot, state } = makeBotMatchState('x01', {
        startScore: 501,
        inMode: 'single',
        outMode: 'double',
        legsToWin: 1,
      }, targetAvg);

      let total = 0;
      const counts = new Map<number, number>();
      const darts = 6000;
      for (let i = 0; i < darts; i++) {
        const res = simulateBotThrow(state, bot.id, rng);
        total += calculateScoreValue(res.hit.segment, res.hit.multiplier);
        counts.set(res.hit.segment, (counts.get(res.hit.segment) ?? 0) + 1);
      }
      return { avg3Dart: (total / darts) * 3, counts };
    };

    const low = simulateT20Avg(30);
    const mid = simulateT20Avg(60);
    const pro = simulateT20Avg(90);

    // Strictly monotonic difficulty scaling & realistic neighborhood scatter around 20
    expect(pro.avg3Dart).toBeGreaterThan(mid.avg3Dart + 15);
    expect(mid.avg3Dart).toBeGreaterThan(low.avg3Dart + 15);
    expect(mid.counts.get(20) ?? 0).toBeGreaterThan(0);
    expect(mid.counts.get(1) ?? 0).toBeGreaterThan(0);
    expect(mid.counts.get(5) ?? 0).toBeGreaterThan(0);
    expect(low.counts.get(0) ?? 0).toBeGreaterThan(0); // beginners occasionally miss the board

    // Verify sigma decreases cleanly with higher target average
    expect(averageToSigmaMm(95)).toBeLessThan(averageToSigmaMm(60));
    expect(averageToSigmaMm(60)).toBeLessThan(averageToSigmaMm(30));

    // Confirm calibrated averages stay within realistic range of target
    expect(low.avg3Dart).toBeGreaterThan(18);
    expect(low.avg3Dart).toBeLessThan(48);
    expect(mid.avg3Dart).toBeGreaterThan(48);
    expect(mid.avg3Dart).toBeLessThan(76);
    expect(pro.avg3Dart).toBeGreaterThan(75);
    expect(pro.avg3Dart).toBeLessThan(112);
  });

  it('generates finite Gaussian offsets even for edge RNG values', () => {
    const sample = sampleGaussian2D(20, () => 0);
    expect(Number.isFinite(sample.dx)).toBe(true);
    expect(Number.isFinite(sample.dy)).toBe(true);
  });

  it('encodes form dynamics into bot IDs and stays backward-compatible with legacy IDs', () => {
    const bConst = createBotPlayer(60, 0, 'constant');
    const bNorm = createBotPlayer(60, 1, 'normal');
    const bWild = createBotPlayer(60, 2, 'wild');

    expect(isBotPlayerId(bConst.id)).toBe(true);
    expect(getBotTargetAverage(bConst.id)).toBe(60);
    expect(getBotDynamics(bConst.id)).toBe('constant');

    expect(isBotPlayerId(bNorm.id)).toBe(true);
    expect(getBotTargetAverage(bNorm.id)).toBe(60);
    expect(getBotDynamics(bNorm.id)).toBe('normal');

    expect(isBotPlayerId(bWild.id)).toBe(true);
    expect(getBotTargetAverage(bWild.id)).toBe(60);
    expect(getBotDynamics(bWild.id)).toBe('wild');

    expect(bConst.id.length).toBeLessThanOrEqual(64);
    expect(bNorm.id.length).toBeLessThanOrEqual(64);
    expect(bWild.id.length).toBeLessThanOrEqual(64);

    // Legacy ID without dynamics code defaults safely to constant
    expect(isBotPlayerId('bot-avg55-deadbeef')).toBe(true);
    expect(getBotTargetAverage('bot-avg55-deadbeef')).toBe(55);
    expect(getBotDynamics('bot-avg55-deadbeef')).toBe('constant');
  });

  it('applies deterministic per-leg form multipliers within documented bounds', () => {
    const bConst = createBotPlayer(60, 0, 'constant');
    const bNorm = createBotPlayer(60, 0, 'normal');
    const bWild = createBotPlayer(60, 0, 'wild');

    for (let leg = 1; leg <= 15; leg++) {
      expect(getLegFormMultiplier('m1', bConst.id, leg, 'constant')).toBe(1.0);

      const mNorm = getLegFormMultiplier('m1', bNorm.id, leg, 'normal');
      expect(mNorm).toBeGreaterThanOrEqual(0.9);
      expect(mNorm).toBeLessThanOrEqual(1.1);
      // Deterministic (Undo/reload safe)
      expect(getLegFormMultiplier('m1', bNorm.id, leg, 'normal')).toBe(mNorm);

      const mWild = getLegFormMultiplier('m1', bWild.id, leg, 'wild');
      expect(mWild).toBeGreaterThanOrEqual(0.8);
      expect(mWild).toBeLessThanOrEqual(1.2);
    }

    const wildValues = new Set(
      Array.from({ length: 10 }, (_, idx) =>
        getLegFormMultiplier('m1', bWild.id, idx + 1, 'wild').toFixed(4)
      )
    );
    expect(wildValues.size).toBeGreaterThan(3);
  });
});
