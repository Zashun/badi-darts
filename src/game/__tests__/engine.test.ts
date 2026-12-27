import { describe, expect, it } from 'vitest';
import {
  computeMatchState,
  evaluateNextThrow,
  formatMatchModeLabel,
  getMatchLastActivityMs,
  isMatchEffectivelyLive,
  isMatchStale,
  STALE_MATCH_TIMEOUT_MS,
} from '../engine';
import {
  decomposeVisitScore,
  getCheckoutAlternatives,
  getCheckoutSuggestion,
} from '../checkouts';
import type {
  MatchPlayerRecord,
  MatchRecord,
  Multiplier,
  ThrowEvent,
  ThrowRecord,
} from '../../types/darts';

function makeMatch(
  mode: MatchRecord['mode'],
  settings: MatchRecord['settings'],
  playerNames = ['Alice', 'Bob']
): { match: MatchRecord; matchPlayers: MatchPlayerRecord[] } {
  const match: MatchRecord = {
    id: 'match-1',
    join_code: 'ABC123',
    mode,
    is_single_device: true,
    settings,
    status: 'playing',
    current_turn_player_id: 'p1',
    winner_id: null,
    created_at: '2026-01-01T10:00:00.000Z',
  };

  const matchPlayers: MatchPlayerRecord[] = playerNames.map((name, idx) => ({
    id: `mp-${idx + 1}`,
    match_id: match.id,
    player_id: `p${idx + 1}`,
    turn_order: idx,
    is_host: idx === 0,
    player: {
      id: `p${idx + 1}`,
      name,
      avatar_color: '#10b981',
      created_at: '2026-01-01T09:00:00.000Z',
    },
  }));

  return { match, matchPlayers };
}

function throwSequence(
  match: MatchRecord,
  matchPlayers: MatchPlayerRecord[],
  darts: Array<[number, Multiplier]>
): { state: ReturnType<typeof computeMatchState>; throws: ThrowRecord[]; lastEvent: ThrowEvent | null } {
  const throws: ThrowRecord[] = [];
  let state = computeMatchState(match, matchPlayers, throws);
  let lastEvent: ThrowEvent | null = null;

  darts.forEach(([segment, multiplier], idx) => {
    const res = evaluateNextThrow(
      state,
      segment,
      multiplier,
      `t-${idx + 1}`,
      new Date(Date.UTC(2026, 0, 1, 10, 0, idx)).toISOString()
    );
    if (!res) throw new Error(`Throw ${idx} failed unexpectedly`);
    throws.push(res.payload);
    state = res.nextState;
    lastEvent = res.event;
  });

  return { state, throws, lastEvent };
}

describe('X01 Rules & Checkouts', () => {
  it('handles Double-In requirement accurately', () => {
    const { match, matchPlayers } = makeMatch('x01', {
      startScore: 301,
      inMode: 'double',
      outMode: 'double',
      legsToWin: 1,
    });

    const { state } = throwSequence(match, matchPlayers, [
      [20, 1], // ignored (not opened)
      [20, 3], // ignored (triple does not open Double-In)
      [16, 2], // opens with D16 = 32
    ]);

    const alice = state.players.find((p) => p.player.id === 'p1')!;
    expect(alice.x01?.hasOpened).toBe(true);
    expect(alice.x01?.remaining).toBe(269);
    expect(state.currentTurnPlayerId).toBe('p2');
  });

  it('reverts entire visit on Double-Out Bust (rest 1)', () => {
    const { match, matchPlayers } = makeMatch('x01', {
      startScore: 301,
      inMode: 'single',
      outMode: 'double',
      legsToWin: 1,
    });

    const { state, throws } = throwSequence(match, matchPlayers, [
      // Alice: 180 -> 121
      [20, 3], [20, 3], [20, 3],
      // Bob: 0 -> 301
      [0, 1], [0, 1], [0, 1],
      // Alice: hits T20 (61 left), then T20 -> rest 1 = BUST!
      [20, 3], [20, 3],
    ]);

    const alice = state.players.find((p) => p.player.id === 'p1')!;
    expect(alice.x01?.remaining).toBe(121);
    expect(alice.x01?.lastVisitWasBust).toBe(true);
    expect(throws[throws.length - 1].is_bust).toBe(true);
    expect(state.currentTurnPlayerId).toBe('p2');
  });

  it('reverts entire visit on Double-Out Bust (rest 0 without double)', () => {
    const { match, matchPlayers } = makeMatch('x01', {
      startScore: 301,
      inMode: 'single',
      outMode: 'double',
      legsToWin: 1,
    });

    const { state, throws } = throwSequence(match, matchPlayers, [
      // Alice: 180 -> 121
      [20, 3], [20, 3], [20, 3],
      // Bob: 0
      [0, 1], [0, 1], [0, 1],
      // Alice: T20 (61 left), 21 -> T7 (40 left), S20 (20 left)
      [20, 3], [7, 3], [20, 1],
      // Bob: 0
      [0, 1], [0, 1], [0, 1],
      // Alice hits Single 20 -> rest 0 without double = BUST!
      [20, 1],
    ]);

    const alice = state.players.find((p) => p.player.id === 'p1')!;
    expect(alice.x01?.remaining).toBe(20);
    expect(throws[throws.length - 1].is_bust).toBe(true);
    expect(state.currentTurnPlayerId).toBe('p2');
  });

  it('supports Master-Out finishing on a Triple', () => {
    const { match, matchPlayers } = makeMatch('x01', {
      startScore: 301,
      inMode: 'single',
      outMode: 'master',
      legsToWin: 1,
    });

    const { state, lastEvent } = throwSequence(match, matchPlayers, [
      [20, 3], [20, 3], [20, 3], // 121 left
      [0, 1], [0, 1], [0, 1],
      [20, 3], [1, 1], [20, 3], // 60 -> 1 -> wait: 121-60=61, -1=60, -T20=0!
    ]);

    expect(state.isFinished).toBe(true);
    expect(state.winnerId).toBe('p1');
    expect(lastEvent?.isMatchWon).toBe(true);
  });

  it('rotates leg starter in multi-leg X01 and detects match win', () => {
    const { match, matchPlayers } = makeMatch('x01', {
      startScore: 301,
      inMode: 'single',
      outMode: 'single',
      legsToWin: 2,
    });

    const { state } = throwSequence(match, matchPlayers, [
      // Leg 1: Alice 180 -> 121
      [20, 3], [20, 3], [20, 3],
      // Bob 0
      [0, 1], [0, 1], [0, 1],
      // Alice T20, T20, 1 -> Leg 1 won!
      [20, 3], [20, 3], [1, 1],
    ]);

    expect(state.isFinished).toBe(false);
    expect(state.currentLeg).toBe(2);
    expect(state.currentTurnPlayerId).toBe('p2'); // Bob starts leg 2!
    expect(state.players[0].x01?.legsWon).toBe(1);
    expect(state.players[0].x01?.remaining).toBe(301);
  });

  it('recomputes state cleanly when undoing across turns or after finish', () => {
    const { match, matchPlayers } = makeMatch('x01', {
      startScore: 301,
      inMode: 'single',
      outMode: 'single',
      legsToWin: 1,
    });

    const { throws } = throwSequence(match, matchPlayers, [
      [20, 3], [20, 3], [20, 3], // Alice: 180 -> 121
      [0, 1], [0, 1], [0, 1], // Bob: 0
      [20, 3], [20, 3], [1, 1], // Alice finishes!
    ]);

    // Undo the winning dart
    const undoneThrows = throws.map((t, i) =>
      i === throws.length - 1 ? { ...t, is_undone: true } : t
    );
    const afterUndo = computeMatchState(match, matchPlayers, undoneThrows);

    expect(afterUndo.isFinished).toBe(false);
    expect(afterUndo.currentTurnPlayerId).toBe('p1');
    expect(afterUndo.currentDartIndex).toBe(3);
    expect(afterUndo.players[0].x01?.remaining).toBe(1);
  });

  it('computes accurate checkout suggestions', () => {
    expect(getCheckoutSuggestion(170, 3, 'double')).toEqual(['T20', 'T20', 'BULL']);
    expect(getCheckoutSuggestion(167, 3, 'double')).toEqual(['T20', 'T19', 'BULL']);
    expect(getCheckoutSuggestion(40, 1, 'double')).toEqual(['D20']);
    expect(getCheckoutSuggestion(159, 3, 'double')).toBeNull();
    expect(getCheckoutSuggestion(60, 1, 'double')).toBeNull();
    expect(getCheckoutSuggestion(60, 1, 'master')).toEqual(['T20']);
    expect(getCheckoutSuggestion(1, 3, 'double')).toBeNull();
    expect(getCheckoutSuggestion(1, 1, 'single')).toEqual(['1']);
  });

  it('provides practical Double-Out checkout alternatives', () => {
    const routes82Three = getCheckoutAlternatives(82, 3, 'double');
    expect(routes82Three).toContainEqual(['BULL', 'D16']);
    expect(routes82Three).toContainEqual(['T14', 'D20']);
    expect(routes82Three).toContainEqual(['2', 'T20', 'D10']);

    const routes82Two = getCheckoutAlternatives(82, 2, 'double');
    expect(routes82Two).toContainEqual(['BULL', 'D16']);
    expect(routes82Two).toContainEqual(['T14', 'D20']);
    expect(routes82Two.every((r) => r.length <= 2)).toBe(true);

    expect(getCheckoutAlternatives(40, 1, 'double')).toEqual([['D20']]);
    expect(getCheckoutAlternatives(159, 3, 'double')).toEqual([]);
  });

  it('formats In/Out modes and Best of 7 consistently', () => {
    const { match } = makeMatch('x01', {
      startScore: 501,
      inMode: 'single',
      outMode: 'double',
      legsToWin: 4,
    });
    expect(formatMatchModeLabel(match)).toBe('501 Single In / Double Out · Best of 7');
  });

  it('decomposes Numpad visit scores and rejects impossible totals', () => {
    const ok180 = decomposeVisitScore(180, 501, 'double', 'single', true);
    expect('error' in ok180).toBe(false);
    if (!('error' in ok180)) {
      expect(ok180.darts).toHaveLength(3);
      expect(ok180.isBust).toBe(false);
    }

    const bad169 = decomposeVisitScore(169, 501, 'double', 'single', true);
    expect('error' in bad169).toBe(true);

    const checkout40 = decomposeVisitScore(40, 40, 'double', 'single', true);
    expect('error' in checkout40).toBe(false);
    if (!('error' in checkout40)) {
      expect(checkout40.isCheckout).toBe(true);
    }
  });
});

describe('Cricket Rules', () => {
  it('scores overflow points only while at least one opponent has target open (Standard)', () => {
    const { match, matchPlayers } = makeMatch('cricket', { variant: 'standard' });

    const { state } = throwSequence(match, matchPlayers, [
      // Alice hits T20 (closes 20), T20 (+60 pts), T20 (+60 pts) -> 120 pts
      [20, 3], [20, 3], [20, 3],
      // Bob hits T20 (closes 20), then T20 -> dead number (0 pts!)
      [20, 3], [20, 3], [0, 1],
    ]);

    expect(state.players[0].cricket?.points).toBe(120);
    expect(state.players[1].cricket?.points).toBe(0);
    expect(state.cricketClosedByAll[20]).toBe(true);
  });

  it('adds overflow points to opponents with open target in Cut-Throat', () => {
    const { match, matchPlayers } = makeMatch(
      'cricket',
      { variant: 'cut_throat' },
      ['Alice', 'Bob', 'Charlie']
    );

    const { state } = throwSequence(match, matchPlayers, [
      // Alice: T20 (closes 20), S20 (+20 to Bob & Charlie), miss
      [20, 3], [20, 1], [0, 1],
    ]);

    expect(state.players[0].cricket?.points).toBe(0);
    expect(state.players[1].cricket?.points).toBe(20);
    expect(state.players[2].cricket?.points).toBe(20);
  });
});

describe('Around the Clock Rules', () => {
  it('advances sequentially and finishes on Bull when enabled', () => {
    const { match, matchPlayers } = makeMatch(
      'around_the_clock',
      { includeBull: true },
      ['Solo']
    );

    const darts: Array<[number, Multiplier]> = [];
    for (let i = 1; i <= 20; i++) darts.push([i, 1]);
    darts.push([25, 1]); // Bull finishes

    const { state, lastEvent } = throwSequence(match, matchPlayers, darts);
    expect(state.isFinished).toBe(true);
    expect(state.winnerId).toBe('p1');
    expect(lastEvent?.isMatchWon).toBe(true);
  });
});

describe('Stale Match Detection (3h Inactivity)', () => {
  it('detects matches inactive for >= 3h as stale and not effectively live', () => {
    const { match } = makeMatch('x01', {
      startScore: 501,
      inMode: 'single',
      outMode: 'double',
      legsToWin: 1,
    });
    const createdMs = Date.parse(match.created_at);

    expect(getMatchLastActivityMs(match, [])).toBe(createdMs);
    expect(isMatchStale(match, [], createdMs + STALE_MATCH_TIMEOUT_MS - 1)).toBe(false);
    expect(isMatchEffectivelyLive(match, [], createdMs + STALE_MATCH_TIMEOUT_MS - 1)).toBe(true);

    expect(isMatchStale(match, [], createdMs + STALE_MATCH_TIMEOUT_MS)).toBe(true);
    expect(isMatchEffectivelyLive(match, [], createdMs + STALE_MATCH_TIMEOUT_MS)).toBe(false);
  });

  it('uses latest throw timestamp as last activity and ignores finished matches', () => {
    const { match, matchPlayers } = makeMatch('x01', {
      startScore: 501,
      inMode: 'single',
      outMode: 'double',
      legsToWin: 1,
    });
    const createdMs = Date.parse(match.created_at);
    const laterThrowTime = new Date(createdMs + 2 * 60 * 60 * 1000).toISOString();
    const laterThrowMs = Date.parse(laterThrowTime);

    const throwRec: ThrowRecord = {
      id: 't-late',
      match_id: match.id,
      leg_number: 1,
      round_number: 1,
      player_id: matchPlayers[0].player_id,
      dart_index: 1,
      segment: 20,
      multiplier: 1,
      score_value: 20,
      is_bust: false,
      is_undone: false,
      created_at: laterThrowTime,
    };

    expect(getMatchLastActivityMs(match, [throwRec])).toBe(laterThrowMs);
    expect(isMatchStale(match, [throwRec], createdMs + STALE_MATCH_TIMEOUT_MS)).toBe(false);
    expect(isMatchEffectivelyLive(match, [throwRec], createdMs + STALE_MATCH_TIMEOUT_MS)).toBe(true);
    expect(isMatchStale(match, [throwRec], laterThrowMs + STALE_MATCH_TIMEOUT_MS)).toBe(true);

    const finishedMatch: MatchRecord = { ...match, status: 'finished' };
    expect(isMatchStale(finishedMatch, [], createdMs + STALE_MATCH_TIMEOUT_MS * 10)).toBe(false);
    expect(isMatchEffectivelyLive(finishedMatch, [], createdMs + 1000)).toBe(false);
  });
});
