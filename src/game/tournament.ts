import type { Player, X01Settings } from '../types/darts';

export type TournamentType = 'league' | 'knockout';
export type FixtureStatus = 'pending' | 'in_progress' | 'finished';

export interface TournamentFixture {
  id: string;
  roundIndex: number; // 0-based
  roundLabel: string; // e.g. 'Spieltag 1', 'Viertelfinale', 'Halbfinale', 'Finale'
  matchIndex: number; // position inside round (0-based)
  playerAId: string | null;
  playerBId: string | null;
  legsToWin: X01Settings['legsToWin'];
  status: FixtureStatus;
  winnerId: string | null;
  legsA: number;
  legsB: number;
  isBye?: boolean;
  nextFixtureId?: string;
  nextSlot?: 'A' | 'B';
  activeMatchId?: string;
}

export interface LeagueStandingRow {
  rank: number;
  playerId: string;
  name: string;
  avatarColor: string;
  played: number;
  wins: number;
  losses: number;
  legsFor: number;
  legsAgainst: number;
  legDiff: number;
  points: number; // Win = 2, Loss = 0
}

export interface TournamentState {
  id: string;
  name: string;
  type: TournamentType;
  settings: X01Settings;
  participants: Player[];
  externalPlayerIds?: string[];
  defaultMultiDevice?: boolean;
  fixtures: TournamentFixture[];
  doubleRoundRobin: boolean;
  longerFinal: boolean;
  randomDraw: boolean;
  championId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTournamentInput {
  name?: string;
  type: TournamentType;
  participants: Player[];
  externalPlayerIds?: string[];
  defaultMultiDevice?: boolean;
  settings: X01Settings;
  doubleRoundRobin?: boolean;
  longerFinal?: boolean;
  randomDraw?: boolean;
  rng?: () => number;
}

const TOURNAMENT_STORAGE_KEY = 'badi_darts_tournament_v1';

function makeTournamentId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Fisher-Yates shuffle returning a new array.
 */
export function shufflePlayers(
  players: ReadonlyArray<Player>,
  rng: () => number = Math.random
): Player[] {
  const arr = [...players];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates a balanced Round-Robin league schedule using the circle method.
 * Supports 3–8 participants and optional Hin- & Rückrunde (double round-robin).
 */
export function generateLeagueFixtures(
  participants: ReadonlyArray<Player>,
  settings: X01Settings,
  doubleRoundRobin = false
): TournamentFixture[] {
  const n = participants.length;
  if (n < 2) return [];

  const list: Array<string | null> = participants.map((p) => p.id);
  if (n % 2 === 1) list.push(null); // dummy slot for BYE

  const totalSlots = list.length;
  const numRounds = totalSlots - 1;
  const half = totalSlots / 2;
  const firstLegFixtures: TournamentFixture[] = [];

  for (let round = 0; round < numRounds; round++) {
    let matchIdx = 0;
    for (let i = 0; i < half; i++) {
      const a = list[i];
      const b = list[totalSlots - 1 - i];
      if (!a || !b) continue;

      const swapHome = round % 2 === 1 && i === 0;
      firstLegFixtures.push({
        id: `lg-r${round + 1}-m${matchIdx + 1}`,
        roundIndex: round,
        roundLabel: `Spieltag ${round + 1}`,
        matchIndex: matchIdx,
        playerAId: swapHome ? b : a,
        playerBId: swapHome ? a : b,
        legsToWin: settings.legsToWin,
        status: 'pending',
        winnerId: null,
        legsA: 0,
        legsB: 0,
      });
      matchIdx += 1;
    }

    // Rotate all elements except index 0
    const last = list.pop()!;
    list.splice(1, 0, last);
  }

  if (!doubleRoundRobin) return firstLegFixtures;

  const secondLegFixtures: TournamentFixture[] = firstLegFixtures.map((f) => ({
    ...f,
    id: `lg-r${f.roundIndex + 1 + numRounds}-m${f.matchIndex + 1}`,
    roundIndex: f.roundIndex + numRounds,
    roundLabel: `Spieltag ${f.roundIndex + 1 + numRounds}`,
    playerAId: f.playerBId,
    playerBId: f.playerAId,
  }));

  return [...firstLegFixtures, ...secondLegFixtures];
}

/**
 * Computes the live league table (Win = 2 pts; tie-breakers: leg diff, legs for, wins, name).
 */
export function computeLeagueStandings(
  participants: ReadonlyArray<Player>,
  fixtures: ReadonlyArray<TournamentFixture>
): LeagueStandingRow[] {
  const rows = new Map<string, LeagueStandingRow>();
  for (const p of participants) {
    rows.set(p.id, {
      rank: 1,
      playerId: p.id,
      name: p.name,
      avatarColor: p.avatar_color,
      played: 0,
      wins: 0,
      losses: 0,
      legsFor: 0,
      legsAgainst: 0,
      legDiff: 0,
      points: 0,
    });
  }

  for (const f of fixtures) {
    if (f.status !== 'finished' || !f.playerAId || !f.playerBId || !f.winnerId) continue;
    const rowA = rows.get(f.playerAId);
    const rowB = rows.get(f.playerBId);
    if (!rowA || !rowB) continue;

    rowA.played += 1;
    rowB.played += 1;
    rowA.legsFor += f.legsA;
    rowA.legsAgainst += f.legsB;
    rowB.legsFor += f.legsB;
    rowB.legsAgainst += f.legsA;

    if (f.winnerId === f.playerAId) {
      rowA.wins += 1;
      rowA.points += 2;
      rowB.losses += 1;
    } else if (f.winnerId === f.playerBId) {
      rowB.wins += 1;
      rowB.points += 2;
      rowA.losses += 1;
    }
  }

  const sorted = Array.from(rows.values()).map((r) => ({
    ...r,
    legDiff: r.legsFor - r.legsAgainst,
  }));

  sorted.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.legDiff !== a.legDiff) return b.legDiff - a.legDiff;
    if (b.legsFor !== a.legsFor) return b.legsFor - a.legsFor;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.name.localeCompare(b.name, 'de');
  });

  return sorted.map((r, idx) => ({ ...r, rank: idx + 1 }));
}

function getKnockoutRoundLabel(roundIndex: number, totalRounds: number): string {
  const remaining = totalRounds - roundIndex;
  if (remaining === 1) return 'Finale';
  if (remaining === 2) return 'Halbfinale';
  if (remaining === 3) return 'Viertelfinale';
  return `Runde ${roundIndex + 1}`;
}

/**
 * Generates a Single-Elimination Knockout bracket of size 4 (3–4 players)
 * or size 8 (5–8 players). Distributes BYEs evenly so no BYE-vs-BYE occurs
 * and automatically advances BYE winners into Round 2.
 */
export function generateKnockoutFixtures(
  participants: ReadonlyArray<Player>,
  settings: X01Settings,
  longerFinal = false
): TournamentFixture[] {
  const n = participants.length;
  if (n < 2) return [];

  const bracketSize = n <= 4 ? 4 : 8;
  const totalRounds = bracketSize === 4 ? 2 : 3;
  const byeCount = bracketSize - n;
  const firstRoundMatchCount = bracketSize / 2;

  const fixturesByRound: TournamentFixture[][] = [];

  // Build empty bracket from round 0 to Final
  for (let r = 0; r < totalRounds; r++) {
    const matchCount = bracketSize / Math.pow(2, r + 1);
    const isFinal = r === totalRounds - 1;
    const legsToWin: X01Settings['legsToWin'] =
      isFinal && longerFinal
        ? (Math.min(5, settings.legsToWin + 1) as X01Settings['legsToWin'])
        : settings.legsToWin;

    const roundFixtures: TournamentFixture[] = [];
    for (let m = 0; m < matchCount; m++) {
      roundFixtures.push({
        id: `ko-r${r + 1}-m${m + 1}`,
        roundIndex: r,
        roundLabel: getKnockoutRoundLabel(r, totalRounds),
        matchIndex: m,
        playerAId: null,
        playerBId: null,
        legsToWin,
        status: 'pending',
        winnerId: null,
        legsA: 0,
        legsB: 0,
      });
    }
    fixturesByRound.push(roundFixtures);
  }

  // Link each fixture to its parent fixture in the next round
  for (let r = 0; r < totalRounds - 1; r++) {
    const currentRound = fixturesByRound[r];
    const nextRound = fixturesByRound[r + 1];
    for (let m = 0; m < currentRound.length; m++) {
      currentRound[m].nextFixtureId = nextRound[Math.floor(m / 2)].id;
      currentRound[m].nextSlot = m % 2 === 0 ? 'A' : 'B';
    }
  }

  // Distribute players into Round 1 slots ensuring every BYE sits opposite a real player
  const r1 = fixturesByRound[0];
  let cursor = 0;
  for (let m = 0; m < firstRoundMatchCount; m++) {
    const f = r1[m];
    const hasBye = m < byeCount;
    f.playerAId = participants[cursor]?.id ?? null;
    cursor += 1;
    if (hasBye) {
      f.playerBId = null;
      f.isBye = true;
      f.status = 'finished';
      f.winnerId = f.playerAId;
      // Propagate BYE winner immediately to Round 2
      if (f.nextFixtureId && f.nextSlot && f.winnerId) {
        const nextFixture = fixturesByRound[1].find((nf) => nf.id === f.nextFixtureId);
        if (nextFixture) {
          if (f.nextSlot === 'A') nextFixture.playerAId = f.winnerId;
          else nextFixture.playerBId = f.winnerId;
        }
      }
    } else {
      f.playerBId = participants[cursor]?.id ?? null;
      cursor += 1;
    }
  }

  return fixturesByRound.flat();
}

export function createTournament(input: CreateTournamentInput): TournamentState {
  const orderedParticipants = input.randomDraw
    ? shufflePlayers(input.participants, input.rng)
    : [...input.participants];

  const doubleRoundRobin = Boolean(input.doubleRoundRobin);
  const longerFinal = Boolean(input.longerFinal);

  const fixtures =
    input.type === 'league'
      ? generateLeagueFixtures(orderedParticipants, input.settings, doubleRoundRobin)
      : generateKnockoutFixtures(orderedParticipants, input.settings, longerFinal);

  const now = new Date().toISOString();
  const defaultName =
    input.type === 'league' ? 'BaDi Liga' : 'BaDi K.o.-Cup';

  return {
    id: makeTournamentId('trn'),
    name: input.name?.trim() || defaultName,
    type: input.type,
    settings: { ...input.settings },
    participants: orderedParticipants,
    externalPlayerIds: input.externalPlayerIds ? [...input.externalPlayerIds] : [],
    defaultMultiDevice: Boolean(input.defaultMultiDevice),
    fixtures,
    doubleRoundRobin,
    longerFinal,
    randomDraw: Boolean(input.randomDraw),
    championId: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Marks a fixture as currently being played in ActiveMatchView.
 */
export function markFixtureActive(
  tournament: TournamentState,
  fixtureId: string,
  activeMatchId: string
): TournamentState {
  return {
    ...tournament,
    updatedAt: new Date().toISOString(),
    fixtures: tournament.fixtures.map((f) =>
      f.id === fixtureId
        ? { ...f, status: 'in_progress' as const, activeMatchId }
        : f
    ),
  };
}

/**
 * Records a completed match result, advances knockout winners into the next round,
 * and crowns the tournament champion when the tournament concludes.
 */
export function recordTournamentMatchResult(
  tournament: TournamentState,
  fixtureId: string,
  winnerId: string,
  legsA: number,
  legsB: number
): TournamentState {
  const nextFixtures = tournament.fixtures.map((f) => ({ ...f }));
  const target = nextFixtures.find((f) => f.id === fixtureId);
  if (!target) return tournament;

  target.status = 'finished';
  target.winnerId = winnerId;
  target.legsA = legsA;
  target.legsB = legsB;
  target.activeMatchId = undefined;

  let championId: string | null = tournament.championId;

  if (tournament.type === 'knockout') {
    if (target.nextFixtureId && target.nextSlot) {
      const next = nextFixtures.find((f) => f.id === target.nextFixtureId);
      if (next) {
        if (target.nextSlot === 'A') next.playerAId = winnerId;
        else next.playerBId = winnerId;
      }
    } else {
      championId = winnerId;
    }
  } else {
    const allFinished = nextFixtures.every((f) => f.status === 'finished');
    if (allFinished) {
      const standings = computeLeagueStandings(tournament.participants, nextFixtures);
      championId = standings[0]?.playerId ?? null;
    }
  }

  return {
    ...tournament,
    fixtures: nextFixtures,
    championId,
    updatedAt: new Date().toISOString(),
  };
}

export function getNextPlayableFixture(
  tournament: TournamentState
): TournamentFixture | null {
  return (
    tournament.fixtures.find(
      (f) => f.status !== 'finished' && f.playerAId !== null && f.playerBId !== null
    ) ?? null
  );
}

export function getTournamentProgress(tournament: TournamentState): {
  played: number;
  total: number;
} {
  const realFixtures = tournament.fixtures.filter((f) => !f.isBye);
  const played = realFixtures.filter((f) => f.status === 'finished').length;
  return { played, total: realFixtures.length };
}

export function loadActiveTournament(): TournamentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TOURNAMENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TournamentState;
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      Array.isArray(parsed.participants) &&
      Array.isArray(parsed.fixtures)
    ) {
      return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function saveActiveTournament(tournament: TournamentState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOURNAMENT_STORAGE_KEY, JSON.stringify(tournament));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearActiveTournament(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOURNAMENT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
