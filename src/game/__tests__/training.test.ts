import { describe, expect, it } from 'vitest';
import { getCheckoutSuggestion } from '../checkouts';
import {
  computeBobs27State,
  computeHundredDartsState,
  evaluateCheckoutAttempt,
  getCheckableScoresForRange,
} from '../training';

describe("Bob's 27 Training Logic", () => {
  it('adds hits * doubleValue and subtracts doubleValue on 0 hits', () => {
    const state = computeBobs27State(
      { startScore: 27, gameOverAtZero: true, includeBull: false },
      [1, 0, 2] // D1 (+2 -> 29), D2 (-4 -> 25), D3 (+12 -> 37)
    );

    expect(state.score).toBe(37);
    expect(state.currentLabel).toBe('D4');
    expect(state.totalHits).toBe(3);
    expect(state.totalDarts).toBe(9);
    expect(state.isGameOver).toBe(false);
    expect(state.isFinished).toBe(false);
  });

  it('triggers Game Over when score <= 0 and gameOverAtZero is enabled', () => {
    const gameOver = computeBobs27State(
      { startScore: 27, gameOverAtZero: true, includeBull: false },
      [0, 0, 0, 0, 0, 0] // -(2+4+6+8+10) = -30 -> -3 on D5
    );
    expect(gameOver.score).toBe(-3);
    expect(gameOver.isGameOver).toBe(true);
    expect(gameOver.isFinished).toBe(true);
    expect(gameOver.history).toHaveLength(5);

    const keepPlaying = computeBobs27State(
      { startScore: 27, gameOverAtZero: false, includeBull: false },
      [0, 0, 0, 0, 0, 1] // continues past <= 0 to D6 (+12 -> +9)
    );
    expect(keepPlaying.isGameOver).toBe(false);
    expect(keepPlaying.isFinished).toBe(false);
    expect(keepPlaying.history).toHaveLength(6);
  });

  it('includes Bullseye (+50/-50) when includeBull is enabled', () => {
    const allMiss = Array.from({ length: 20 }, () => 0 as const);
    const state = computeBobs27State(
      { startScore: 27, gameOverAtZero: false, includeBull: true },
      [...allMiss, 1] // D25 = +50
    );
    expect(state.isCompleted).toBe(true);
    expect(state.isFinished).toBe(true);
    expect(state.history[20].label).toBe('BULL');
    expect(state.history[20].delta).toBe(50);
  });
});

describe('Checkout-Trainer Logic', () => {
  it('only generates Double-Out finishable scores (no bogey numbers)', () => {
    for (const range of ['easy', 'medium', 'hard'] as const) {
      const scores = getCheckableScoresForRange(range);
      expect(scores.length).toBeGreaterThan(20);
      for (const s of scores) {
        expect(getCheckoutSuggestion(s, 3, 'double')).not.toBeNull();
      }
    }
    const hard = getCheckableScoresForRange('hard');
    expect(hard).not.toContain(169);
    expect(hard).not.toContain(159);
    expect(hard).toContain(170);
  });

  it('detects Double-Out success and Single-Out Bust accurately', () => {
    const win = evaluateCheckoutAttempt(40, 3, [{ segment: 20, multiplier: 2 }]);
    expect(win.status).toBe('success');
    expect(win.remaining).toBe(0);
    expect(win.dartsUsedInAttempt).toBe(1);

    const bustFail = evaluateCheckoutAttempt(40, 3, [{ segment: 20, multiplier: 1 }, { segment: 20, multiplier: 1 }]);
    expect(bustFail.status).toBe('failed');
    expect(bustFail.lastDartWasBust).toBe(true);
    expect(bustFail.hadMissOrBust).toBe(true);
    expect(bustFail.remaining).toBe(40);
  });

  it('reverts visit 1 bust in 6-dart mode and grants full 3 darts for visit 2', () => {
    const attempt = evaluateCheckoutAttempt(40, 6, [
      { segment: 20, multiplier: 1 }, // rem 20
      { segment: 20, multiplier: 1 }, // Single 20 -> BUST! visit 1 ends, rem reverts to 40
    ]);
    expect(attempt.status).toBe('playing');
    expect(attempt.remaining).toBe(40);
    expect(attempt.dartsLeft).toBe(3);
    expect(attempt.visitNumber).toBe(2);
    expect(attempt.hadMissOrBust).toBe(true);

    const finishNextVisit = evaluateCheckoutAttempt(40, 6, [
      { segment: 20, multiplier: 1 },
      { segment: 20, multiplier: 1 },
      { segment: 20, multiplier: 2 },
    ]);
    expect(finishNextVisit.status).toBe('success');
  });
});

describe('100 Darts at X Logic', () => {
  it('scores S=1, D=2, T=3, Miss=0 and computes projected score and hit rate', () => {
    const state = computeHundredDartsState(
      { target: 20, totalDarts: 100 },
      ['single', 'double', 'triple', 'miss', 'single'] // 1+2+3+0+1 = 7 in 5 darts
    );
    expect(state.score).toBe(7);
    expect(state.dartsThrown).toBe(5);
    expect(state.dartsRemaining).toBe(95);
    expect(state.hitCount).toBe(4);
    expect(state.hitRate).toBe(80);
    expect(state.projectedScore).toBe(140);
    expect(state.counts).toEqual({ miss: 1, single: 2, double: 1, triple: 1 });
  });

  it('clamps triple to double on Bull and finishes at target dart count', () => {
    const throws = Array.from({ length: 30 }, (_, i) =>
      i === 0 ? ('single' as const) : i === 1 ? ('triple' as const) : ('miss' as const)
    );
    const state = computeHundredDartsState(
      { target: 25, totalDarts: 30 },
      throws // 1 + 2 + 28*0 = 3
    );
    expect(state.score).toBe(3);
    expect(state.isFinished).toBe(true);
    expect(state.counts.triple).toBe(0);
    expect(state.counts.double).toBe(1);
    expect(state.counts.single).toBe(1);
    expect(state.counts.miss).toBe(28);
  });
});
