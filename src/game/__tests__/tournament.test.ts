import { describe, expect, it } from 'vitest';
import {
  computeLeagueStandings,
  createTournament,
  generateKnockoutFixtures,
  generateLeagueFixtures,
  getNextPlayableFixture,
  recordTournamentMatchResult,
} from '../tournament';
import type { Player, X01Settings } from '../../types/darts';

const BASE_SETTINGS: X01Settings = {
  startScore: 501,
  inMode: 'single',
  outMode: 'double',
  legsToWin: 2,
};

function makePlayers(count: number): Player[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Spieler ${i + 1}`,
    avatar_color: '#10b981',
    created_at: '2026-01-01T10:00:00.000Z',
  }));
}

describe('League Tournament (Round Robin)', () => {
  it('generates exact balanced Round-Robin schedules for 3, 4, and 5 players', () => {
    for (const n of [3, 4, 5]) {
      const players = makePlayers(n);
      const single = generateLeagueFixtures(players, BASE_SETTINGS, false);
      const double = generateLeagueFixtures(players, BASE_SETTINGS, true);

      expect(single).toHaveLength((n * (n - 1)) / 2);
      expect(double).toHaveLength(n * (n - 1));

      for (const f of single) {
        expect(f.playerAId).not.toBe(f.playerBId);
      }

      // Every pair meets exactly once in single round-robin
      const seenPairs = new Set<string>();
      for (const f of single) {
        const key = [f.playerAId, f.playerBId].sort().join('-');
        expect(seenPairs.has(key)).toBe(false);
        seenPairs.add(key);
      }
    }
  });

  it('computes league standings with 2 pts per win, leg-diff tiebreaker, and crowns champion', () => {
    const players = makePlayers(3);
    let trn = createTournament({
      type: 'league',
      participants: players,
      settings: BASE_SETTINGS,
      doubleRoundRobin: false,
      randomDraw: false,
    });

    // p1 beats p2 (2:0), p2 beats p3 (2:1), p3 beats p1 (2:1)
    // All tied at 2 pts -> Leg diff: p1 (+1), p3 (0), p2 (-1)
    const f12 = trn.fixtures.find(
      (f) => [f.playerAId, f.playerBId].sort().join('-') === 'p1-p2'
    )!;
    const f23 = trn.fixtures.find(
      (f) => [f.playerAId, f.playerBId].sort().join('-') === 'p2-p3'
    )!;
    const f13 = trn.fixtures.find(
      (f) => [f.playerAId, f.playerBId].sort().join('-') === 'p1-p3'
    )!;

    trn = recordTournamentMatchResult(
      trn,
      f12.id,
      'p1',
      f12.playerAId === 'p1' ? 2 : 0,
      f12.playerBId === 'p1' ? 2 : 0
    );
    trn = recordTournamentMatchResult(
      trn,
      f23.id,
      'p2',
      f23.playerAId === 'p2' ? 2 : 1,
      f23.playerBId === 'p2' ? 2 : 1
    );
    expect(trn.championId).toBeNull();

    trn = recordTournamentMatchResult(
      trn,
      f13.id,
      'p3',
      f13.playerAId === 'p3' ? 2 : 1,
      f13.playerBId === 'p3' ? 2 : 1
    );

    const standings = computeLeagueStandings(trn.participants, trn.fixtures);
    expect(standings[0].playerId).toBe('p1');
    expect(standings[0].legDiff).toBe(1);
    expect(standings[1].playerId).toBe('p3');
    expect(standings[1].legDiff).toBe(0);
    expect(standings[2].playerId).toBe('p2');
    expect(standings[2].legDiff).toBe(-1);
    expect(trn.championId).toBe('p1');
  });
});

describe('Knockout Bracket Tournament (Single Elimination)', () => {
  it('builds valid brackets for 3, 4, 5, 6, and 8 players with clean BYE advancement', () => {
    for (const n of [3, 4, 5, 6, 8]) {
      const players = makePlayers(n);
      const fixtures = generateKnockoutFixtures(players, BASE_SETTINGS, true);
      const expectedTotal = n <= 4 ? 3 : 7;
      expect(fixtures).toHaveLength(expectedTotal);

      // No BYE-vs-BYE matches
      const byes = fixtures.filter((f) => f.isBye);
      expect(byes).toHaveLength((n <= 4 ? 4 : 8) - n);
      for (const b of byes) {
        expect(b.playerAId).not.toBeNull();
        expect(b.winnerId).toBe(b.playerAId);
        expect(b.status).toBe('finished');
      }

      // Final gets longerFinal (+1 leg)
      const finalFixture = fixtures[fixtures.length - 1];
      expect(finalFixture.roundLabel).toBe('Finale');
      expect(finalFixture.legsToWin).toBe(3);
    }
  });

  it('advances winners through semifinals and crowns champion after the final', () => {
    const players = makePlayers(4);
    let trn = createTournament({
      type: 'knockout',
      participants: players,
      settings: BASE_SETTINGS,
      longerFinal: true,
      randomDraw: false,
    });

    const sf1 = getNextPlayableFixture(trn)!;
    expect(sf1.roundLabel).toBe('Halbfinale');
    trn = recordTournamentMatchResult(trn, sf1.id, sf1.playerAId!, 2, 0);

    const sf2 = getNextPlayableFixture(trn)!;
    expect(sf2.roundLabel).toBe('Halbfinale');
    trn = recordTournamentMatchResult(trn, sf2.id, sf2.playerBId!, 1, 2);

    const final = getNextPlayableFixture(trn)!;
    expect(final.roundLabel).toBe('Finale');
    expect(final.playerAId).toBe(sf1.playerAId);
    expect(final.playerBId).toBe(sf2.playerBId);
    expect(final.legsToWin).toBe(3);

    trn = recordTournamentMatchResult(trn, final.id, final.playerAId!, 3, 2);
    expect(trn.championId).toBe(final.playerAId);
    expect(getNextPlayableFixture(trn)).toBeNull();
  });
});
