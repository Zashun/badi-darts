import type {
  AroundTheClockSettings,
  CricketSettings,
  MatchPlayerRecord,
  MatchRecord,
  MatchState,
  Multiplier,
  PlayerGameState,
  PlayerMatchStats,
  ThrowEvent,
  ThrowRecord,
  VisitGroup,
  X01Settings,
} from '../types/darts';
import { getCheckoutSuggestion } from './checkouts';
import { CRICKET_TARGETS, calculateScoreValue, normalizeMultiplier } from './constants';

function defaultX01Settings(settings: MatchRecord['settings']): X01Settings {
  const s = settings as Partial<X01Settings>;
  const validLegs =
    s.legsToWin === 2 || s.legsToWin === 3 || s.legsToWin === 4 || s.legsToWin === 5
      ? s.legsToWin
      : 1;
  return {
    startScore: s.startScore === 301 || s.startScore === 701 ? s.startScore : 501,
    inMode: s.inMode === 'double' ? 'double' : 'single',
    outMode: s.outMode === 'single' || s.outMode === 'master' ? s.outMode : 'double',
    legsToWin: validLegs,
  };
}

function defaultCricketSettings(settings: MatchRecord['settings']): CricketSettings {
  const s = settings as Partial<CricketSettings>;
  return {
    variant: s.variant === 'cut_throat' ? 'cut_throat' : 'standard',
  };
}

function defaultAtcSettings(settings: MatchRecord['settings']): AroundTheClockSettings {
  const s = settings as Partial<AroundTheClockSettings>;
  return {
    includeBull: Boolean(s.includeBull),
  };
}

function isValidCheckoutMultiplier(multiplier: Multiplier, outMode: X01Settings['outMode']): boolean {
  if (outMode === 'single') return true;
  if (outMode === 'master') return multiplier === 2 || multiplier === 3;
  return multiplier === 2;
}

function buildAtcTargets(includeBull: boolean): number[] {
  const targets: number[] = [];
  for (let i = 1; i <= 20; i++) targets.push(i);
  if (includeBull) targets.push(25);
  return targets;
}

function createEmptyStats(mp: MatchPlayerRecord, atcTotal: number): PlayerMatchStats {
  return {
    playerId: mp.player_id,
    name: mp.player?.name ?? 'Spieler',
    avatarColor: mp.player?.avatar_color ?? '#10b981',
    dartsThrown: 0,
    totalPointsScored: 0,
    average3Dart: 0,
    highestVisit: 0,
    highestCheckout: 0,
    count180: 0,
    count140Plus: 0,
    count100Plus: 0,
    cricketMarks: 0,
    cricketMpr: 0,
    legsWon: 0,
    cricketPoints: 0,
    atcProgress: 0,
    atcTotal,
  };
}

function compareThrowsChrono(a: ThrowRecord, b: ThrowRecord): number {
  if (a.leg_number !== b.leg_number) return a.leg_number - b.leg_number;
  if (a.round_number !== b.round_number) return a.round_number - b.round_number;
  const timeA = new Date(a.created_at).getTime();
  const timeB = new Date(b.created_at).getTime();
  if (timeA !== timeB) return timeA - timeB;
  return a.dart_index - b.dart_index;
}

function createFreshCricketMarks(): Record<number, number> {
  return { 20: 0, 19: 0, 18: 0, 17: 0, 16: 0, 15: 0, 25: 0 };
}

function isCricketWinner(
  playerId: string,
  cricketMarks: Map<string, Record<number, number>>,
  cricketPoints: Map<string, number>,
  variant: CricketSettings['variant']
): boolean {
  const myMarks = cricketMarks.get(playerId);
  if (!myMarks) return false;
  const allClosed = CRICKET_TARGETS.every((t) => (myMarks[t] ?? 0) >= 3);
  if (!allClosed) return false;

  const myPoints = cricketPoints.get(playerId) ?? 0;
  for (const [otherId, pts] of cricketPoints.entries()) {
    if (otherId === playerId) continue;
    if (variant === 'standard' && myPoints < pts) return false;
    if (variant === 'cut_throat' && myPoints > pts) return false;
  }
  return true;
}

/**
 * Pure event-sourced computation of the entire match state from active throws.
 */
export function computeMatchState(
  match: MatchRecord,
  matchPlayers: MatchPlayerRecord[],
  allThrows: ThrowRecord[]
): MatchState {
  const orderedMatchPlayers = [...matchPlayers].sort((a, b) => a.turn_order - b.turn_order);
  const playerMap = new Map(orderedMatchPlayers.map((mp) => [mp.player_id, mp]));
  const activeThrows = allThrows.filter((t) => !t.is_undone).sort(compareThrowsChrono);

  const playerCount = orderedMatchPlayers.length;
  const x01 = defaultX01Settings(match.settings);
  const cricket = defaultCricketSettings(match.settings);
  const atc = defaultAtcSettings(match.settings);
  const atcTargets = buildAtcTargets(atc.includeBull);

  const statsMap = new Map<string, PlayerMatchStats>();
  const x01Remaining = new Map<string, number>();
  const x01Opened = new Map<string, boolean>();
  const x01LegsWon = new Map<string, number>();
  const x01LastVisitSum = new Map<string, number | null>();
  const x01LastVisitBust = new Map<string, boolean>();

  const cricketMarks = new Map<string, Record<number, number>>();
  const cricketPoints = new Map<string, number>();
  const cricketLastVisitPoints = new Map<string, number | null>();

  const atcIndex = new Map<string, number>();
  const atcCompleted = new Map<string, number[]>();
  const atcLastVisitHits = new Map<string, number | null>();

  for (const mp of orderedMatchPlayers) {
    statsMap.set(mp.player_id, createEmptyStats(mp, atcTargets.length));
    x01Remaining.set(mp.player_id, x01.startScore);
    x01Opened.set(mp.player_id, x01.inMode === 'single');
    x01LegsWon.set(mp.player_id, 0);
    x01LastVisitSum.set(mp.player_id, null);
    x01LastVisitBust.set(mp.player_id, false);
    cricketMarks.set(mp.player_id, createFreshCricketMarks());
    cricketPoints.set(mp.player_id, 0);
    cricketLastVisitPoints.set(mp.player_id, null);
    atcIndex.set(mp.player_id, 0);
    atcCompleted.set(mp.player_id, []);
    atcLastVisitHits.set(mp.player_id, null);
  }

  let currentLeg = 1;
  let currentRound = 1;
  let starterIndex = 0;
  let turnOffset = 0; // 0 .. playerCount-1 relative to starterIndex
  let currentDartIndex: 1 | 2 | 3 = 1;
  let currentVisitThrows: ThrowRecord[] = [];
  let visitStartRemaining: number = x01.startScore;
  let visitStartOpened = x01.inMode === 'single';
  let visitEffectivePoints = 0;

  let isFinished = false;
  let winnerId: string | null = null;

  const visits: VisitGroup[] = [];
  let lastCompletedVisit: VisitGroup | null = null;

  const advanceTurn = () => {
    currentVisitThrows = [];
    currentDartIndex = 1;
    visitEffectivePoints = 0;
    if (playerCount === 0) return;

    turnOffset += 1;
    if (turnOffset >= playerCount) {
      turnOffset = 0;
      currentRound += 1;
    }
    const nextPlayer = orderedMatchPlayers[(starterIndex + turnOffset) % playerCount];
    if (nextPlayer) {
      visitStartRemaining = x01Remaining.get(nextPlayer.player_id) ?? x01.startScore;
      visitStartOpened = x01Opened.get(nextPlayer.player_id) ?? x01.inMode === 'single';
    }
  };

  const resetLegForX01 = (nextLeg: number) => {
    currentLeg = nextLeg;
    currentRound = 1;
    starterIndex = playerCount > 0 ? (nextLeg - 1) % playerCount : 0;
    turnOffset = 0;
    currentDartIndex = 1;
    currentVisitThrows = [];
    visitEffectivePoints = 0;
    for (const mp of orderedMatchPlayers) {
      x01Remaining.set(mp.player_id, x01.startScore);
      x01Opened.set(mp.player_id, x01.inMode === 'single');
    }
    visitStartRemaining = x01.startScore;
    visitStartOpened = x01.inMode === 'single';
  };

  const pushVisitGroup = (
    darts: ThrowRecord[],
    legNumber: number,
    roundNumber: number,
    playerId: string,
    visitSum: number,
    isBust: boolean,
    isCheckout: boolean
  ) => {
    const mp = playerMap.get(playerId);
    const group: VisitGroup = {
      key: `${legNumber}-${roundNumber}-${playerId}-${darts[0]?.id ?? visits.length}`,
      legNumber,
      roundNumber,
      playerId,
      playerName: mp?.player?.name ?? 'Spieler',
      playerColor: mp?.player?.avatar_color ?? '#10b981',
      darts: [...darts],
      visitSum,
      isBust,
      isCheckout,
      is180: !isBust && visitSum === 180,
    };
    visits.push(group);
    lastCompletedVisit = group;
    return group;
  };

  for (const t of activeThrows) {
    if (isFinished || playerCount === 0) break;

    const activeMp = orderedMatchPlayers[(starterIndex + turnOffset) % playerCount];
    if (!activeMp) break;
    const pid = activeMp.player_id;
    const stats = statsMap.get(pid);
    if (!stats) continue;

    if (currentVisitThrows.length === 0) {
      visitStartRemaining = x01Remaining.get(pid) ?? x01.startScore;
      visitStartOpened = x01Opened.get(pid) ?? x01.inMode === 'single';
      visitEffectivePoints = 0;
    }

    const normMult = normalizeMultiplier(t.segment, t.multiplier);
    const scoreVal = calculateScoreValue(t.segment, normMult);

    stats.dartsThrown += 1;
    currentVisitThrows.push(t);

    if (match.mode === 'x01') {
      let rem = x01Remaining.get(pid) ?? x01.startScore;
      let opened = x01Opened.get(pid) ?? x01.inMode === 'single';
      let scored = 0;
      let bust = false;
      let legWon = false;

      if (!opened) {
        if (t.segment > 0 && normMult === 2) {
          opened = true;
          scored = scoreVal;
        }
      } else {
        scored = scoreVal;
      }

      if (opened && scored > 0) {
        const nextRem = rem - scored;
        if (nextRem < 0) {
          bust = true;
        } else if (nextRem === 1 && x01.outMode !== 'single') {
          bust = true;
        } else if (nextRem === 0) {
          if (isValidCheckoutMultiplier(normMult, x01.outMode)) {
            rem = 0;
            legWon = true;
          } else {
            bust = true;
          }
        } else {
          rem = nextRem;
        }
      }

      if (bust) {
        // Revert entire visit
        x01Remaining.set(pid, visitStartRemaining);
        x01Opened.set(pid, visitStartOpened);
        x01LastVisitSum.set(pid, 0);
        x01LastVisitBust.set(pid, true);
        pushVisitGroup(currentVisitThrows, currentLeg, currentRound, pid, 0, true, false);
        advanceTurn();
      } else if (legWon) {
        visitEffectivePoints += scored;
        stats.totalPointsScored += visitEffectivePoints;
        if (visitEffectivePoints > stats.highestVisit) stats.highestVisit = visitEffectivePoints;
        if (visitEffectivePoints > stats.highestCheckout) stats.highestCheckout = visitEffectivePoints;
        if (visitEffectivePoints === 180) stats.count180 += 1;
        else if (visitEffectivePoints >= 140) stats.count140Plus += 1;
        else if (visitEffectivePoints >= 100) stats.count100Plus += 1;

        const nextLegsWon = (x01LegsWon.get(pid) ?? 0) + 1;
        x01LegsWon.set(pid, nextLegsWon);
        stats.legsWon = nextLegsWon;
        x01Remaining.set(pid, 0);
        x01LastVisitSum.set(pid, visitEffectivePoints);
        x01LastVisitBust.set(pid, false);
        pushVisitGroup(
          currentVisitThrows,
          currentLeg,
          currentRound,
          pid,
          visitEffectivePoints,
          false,
          true
        );

        if (nextLegsWon >= x01.legsToWin) {
          isFinished = true;
          winnerId = pid;
        } else {
          resetLegForX01(currentLeg + 1);
        }
      } else {
        x01Remaining.set(pid, rem);
        x01Opened.set(pid, opened);
        visitEffectivePoints += scored;

        if (currentVisitThrows.length === 3) {
          stats.totalPointsScored += visitEffectivePoints;
          if (visitEffectivePoints > stats.highestVisit) stats.highestVisit = visitEffectivePoints;
          if (visitEffectivePoints === 180) stats.count180 += 1;
          else if (visitEffectivePoints >= 140) stats.count140Plus += 1;
          else if (visitEffectivePoints >= 100) stats.count100Plus += 1;
          x01LastVisitSum.set(pid, visitEffectivePoints);
          x01LastVisitBust.set(pid, false);
          pushVisitGroup(
            currentVisitThrows,
            currentLeg,
            currentRound,
            pid,
            visitEffectivePoints,
            false,
            false
          );
          advanceTurn();
        } else {
          currentDartIndex = (currentVisitThrows.length + 1) as 1 | 2 | 3;
        }
      }
    } else if (match.mode === 'cricket') {
      const target = t.segment;
      let hitPoints = 0;
      if ((CRICKET_TARGETS as readonly number[]).includes(target)) {
        const myMarks = cricketMarks.get(pid)!;
        const hits = target === 25 ? (normMult === 2 ? 2 : 1) : normMult;
        stats.cricketMarks += hits;

        const before = myMarks[target] ?? 0;
        const neededToClose = Math.max(0, 3 - before);
        const overflow = Math.max(0, hits - neededToClose);
        myMarks[target] = Math.min(3, before + hits);

        if (overflow > 0) {
          const openOpponents = orderedMatchPlayers.filter(
            (mp) => mp.player_id !== pid && (cricketMarks.get(mp.player_id)?.[target] ?? 0) < 3
          );
          if (openOpponents.length > 0) {
            const val = target === 25 ? 25 : target;
            hitPoints = overflow * val;
            if (cricket.variant === 'standard') {
              cricketPoints.set(pid, (cricketPoints.get(pid) ?? 0) + hitPoints);
            } else {
              for (const opp of openOpponents) {
                cricketPoints.set(opp.player_id, (cricketPoints.get(opp.player_id) ?? 0) + hitPoints);
              }
            }
          }
        }
      }

      visitEffectivePoints += hitPoints;
      const won = isCricketWinner(pid, cricketMarks, cricketPoints, cricket.variant);

      if (won) {
        stats.totalPointsScored += visitEffectivePoints;
        cricketLastVisitPoints.set(pid, visitEffectivePoints);
        pushVisitGroup(
          currentVisitThrows,
          currentLeg,
          currentRound,
          pid,
          visitEffectivePoints,
          false,
          true
        );
        isFinished = true;
        winnerId = pid;
      } else if (currentVisitThrows.length === 3) {
        stats.totalPointsScored += visitEffectivePoints;
        cricketLastVisitPoints.set(pid, visitEffectivePoints);
        pushVisitGroup(
          currentVisitThrows,
          currentLeg,
          currentRound,
          pid,
          visitEffectivePoints,
          false,
          false
        );
        advanceTurn();
      } else {
        currentDartIndex = (currentVisitThrows.length + 1) as 1 | 2 | 3;
      }
    } else {
      // Around the Clock
      const idx = atcIndex.get(pid) ?? 0;
      const target = atcTargets[idx] ?? null;
      let hit = false;
      if (target !== null && t.segment === target) {
        hit = true;
        const completed = atcCompleted.get(pid) ?? [];
        completed.push(target);
        atcCompleted.set(pid, completed);
        atcIndex.set(pid, idx + 1);
        stats.atcProgress = idx + 1;
        visitEffectivePoints += 1;
      }

      if (hit && idx + 1 >= atcTargets.length) {
        atcLastVisitHits.set(pid, visitEffectivePoints);
        pushVisitGroup(
          currentVisitThrows,
          currentLeg,
          currentRound,
          pid,
          visitEffectivePoints,
          false,
          true
        );
        isFinished = true;
        winnerId = pid;
      } else if (currentVisitThrows.length === 3) {
        atcLastVisitHits.set(pid, visitEffectivePoints);
        pushVisitGroup(
          currentVisitThrows,
          currentLeg,
          currentRound,
          pid,
          visitEffectivePoints,
          false,
          false
        );
        advanceTurn();
      } else {
        currentDartIndex = (currentVisitThrows.length + 1) as 1 | 2 | 3;
      }
    }
  }

  // Finalize stats & active player info
  const activeTurnPlayer =
    !isFinished && playerCount > 0
      ? orderedMatchPlayers[(starterIndex + turnOffset) % playerCount]
      : null;

  // For incomplete X01 visits in progress, include effective points in live average
  if (match.mode === 'x01' && activeTurnPlayer && currentVisitThrows.length > 0 && !isFinished) {
    const activeStats = statsMap.get(activeTurnPlayer.player_id);
    if (activeStats) {
      activeStats.totalPointsScored += visitEffectivePoints;
    }
  }

  const cricketClosedByAll: Record<number, boolean> = {};
  for (const target of CRICKET_TARGETS) {
    cricketClosedByAll[target] =
      orderedMatchPlayers.length > 0 &&
      orderedMatchPlayers.every((mp) => (cricketMarks.get(mp.player_id)?.[target] ?? 0) >= 3);
  }

  const players: PlayerGameState[] = orderedMatchPlayers.map((mp) => {
    const pid = mp.player_id;
    const stats = statsMap.get(pid)!;
    const avg = stats.dartsThrown > 0 ? (stats.totalPointsScored / stats.dartsThrown) * 3 : 0;
    stats.average3Dart = Math.round(avg * 10) / 10;
    stats.cricketMpr =
      stats.dartsThrown > 0 ? Math.round(((stats.cricketMarks / stats.dartsThrown) * 3) * 100) / 100 : 0;
    stats.cricketPoints = cricketPoints.get(pid) ?? 0;
    stats.legsWon = x01LegsWon.get(pid) ?? 0;
    stats.atcProgress = atcIndex.get(pid) ?? 0;

    const isCurrent = activeTurnPlayer?.player_id === pid;
    const dartsLeft = isCurrent ? ((4 - currentDartIndex) as 1 | 2 | 3) : 3;
    const rem = x01Remaining.get(pid) ?? x01.startScore;

    const playerObj = mp.player ?? {
      id: pid,
      name: 'Spieler',
      avatar_color: '#10b981',
      created_at: match.created_at,
    };

    const atcIdx = atcIndex.get(pid) ?? 0;

    return {
      player: playerObj,
      turnOrder: mp.turn_order,
      isHost: mp.is_host,
      stats,
      x01:
        match.mode === 'x01'
          ? {
              remaining: rem,
              hasOpened: x01Opened.get(pid) ?? x01.inMode === 'single',
              legsWon: x01LegsWon.get(pid) ?? 0,
              checkoutSuggestion:
                !isFinished && (x01Opened.get(pid) || x01.inMode === 'single')
                  ? getCheckoutSuggestion(rem, dartsLeft, x01.outMode)
                  : null,
              lastVisitSum: x01LastVisitSum.get(pid) ?? null,
              lastVisitWasBust: x01LastVisitBust.get(pid) ?? false,
            }
          : undefined,
      cricket:
        match.mode === 'cricket'
          ? {
              marks: { ...(cricketMarks.get(pid) ?? createFreshCricketMarks()) },
              points: cricketPoints.get(pid) ?? 0,
              lastVisitPoints: cricketLastVisitPoints.get(pid) ?? null,
            }
          : undefined,
      atc:
        match.mode === 'around_the_clock'
          ? {
              targetIndex: atcIdx,
              currentTarget: atcTargets[atcIdx] ?? null,
              totalTargets: atcTargets.length,
              completedTargets: [...(atcCompleted.get(pid) ?? [])],
              lastVisitHits: atcLastVisitHits.get(pid) ?? null,
            }
          : undefined,
    };
  });

  const winnerName = winnerId ? playerMap.get(winnerId)?.player?.name ?? null : null;

  // Count distinct (leg, round) pairs with at least one active throw
  const distinctRounds = new Set<string>();
  for (const t of activeThrows) {
    distinctRounds.add(`${t.leg_number}-${t.round_number}`);
  }
  const totalRoundsPlayed = distinctRounds.size;

  return {
    match,
    players,
    orderedMatchPlayers,
    activeThrows,
    currentLeg,
    currentRound,
    currentTurnPlayerId: activeTurnPlayer?.player_id ?? null,
    currentDartIndex,
    currentVisitThrows,
    lastActiveThrow: activeThrows.length > 0 ? activeThrows[activeThrows.length - 1] : null,
    lastCompletedVisit,
    isFinished,
    winnerId,
    winnerName,
    cricketClosedByAll,
    visits,
    totalRoundsPlayed,
  };
}

export interface EvaluatedThrow {
  payload: ThrowRecord;
  event: ThrowEvent;
  nextState: MatchState;
}

/**
 * Computes the next ThrowRecord payload and special voice/haptic event without mutating inputs.
 */
export function evaluateNextThrow(
  state: MatchState,
  segment: number,
  multiplier: Multiplier,
  throwId: string = crypto.randomUUID(),
  createdAt: string = new Date().toISOString()
): EvaluatedThrow | null {
  if (state.isFinished || !state.currentTurnPlayerId) return null;

  const normMult = normalizeMultiplier(segment, multiplier);
  const scoreValue = calculateScoreValue(segment, normMult);

  const draftThrow: ThrowRecord = {
    id: throwId,
    match_id: state.match.id,
    leg_number: state.currentLeg,
    round_number: state.currentRound,
    player_id: state.currentTurnPlayerId,
    dart_index: state.currentDartIndex,
    segment,
    multiplier: normMult,
    score_value: scoreValue,
    is_bust: false,
    is_undone: false,
    created_at: createdAt,
  };

  const nextState = computeMatchState(state.match, state.orderedMatchPlayers, [
    ...state.activeThrows,
    draftThrow,
  ]);

  const prevPlayerState = state.players.find((p) => p.player.id === state.currentTurnPlayerId);
  const nextPlayerState = nextState.players.find((p) => p.player.id === state.currentTurnPlayerId);

  const completedNow =
    nextState.visits.length > state.visits.length
      ? nextState.visits[nextState.visits.length - 1]
      : null;

  const isBust = Boolean(completedNow?.isBust);
  const isCheckout = Boolean(completedNow?.isCheckout);
  const is180 = Boolean(completedNow?.is180);

  const isLegWon =
    state.match.mode === 'x01'
      ? (nextPlayerState?.x01?.legsWon ?? 0) > (prevPlayerState?.x01?.legsWon ?? 0)
      : nextState.isFinished;

  const isMatchWon = nextState.isFinished;

  const payload: ThrowRecord = {
    ...draftThrow,
    is_bust: isBust,
  };

  const event: ThrowEvent = {
    is180,
    isBust,
    isLegWon,
    isMatchWon,
    winnerName: isMatchWon
      ? nextState.winnerName ?? prevPlayerState?.player.name
      : isLegWon
        ? prevPlayerState?.player.name
        : undefined,
    checkoutScore: isCheckout && completedNow ? completedNow.visitSum : undefined,
    visitSum: completedNow?.visitSum,
    isLastDartOfVisit: Boolean(completedNow),
  };

  return { payload, event, nextState };
}

export function formatMatchModeLabel(match: MatchRecord): string {
  if (match.mode === 'x01') {
    const s = defaultX01Settings(match.settings);
    const inLabel = s.inMode === 'double' ? 'Double In' : 'Single In';
    const outLabel =
      s.outMode === 'double' ? 'Double Out' : s.outMode === 'master' ? 'Master Out' : 'Single Out';
    const bestOf = s.legsToWin * 2 - 1;
    const legLabel = s.legsToWin > 1 ? ` · Best of ${bestOf}` : '';
    return `${s.startScore} ${inLabel} / ${outLabel}${legLabel}`;
  }
  if (match.mode === 'cricket') {
    const s = defaultCricketSettings(match.settings);
    return s.variant === 'cut_throat' ? 'Cricket Cut-Throat' : 'Cricket Standard';
  }
  const s = defaultAtcSettings(match.settings);
  return s.includeBull ? 'Around the Clock + Bull' : 'Around the Clock';
}

export const STALE_MATCH_TIMEOUT_MS = 3 * 60 * 60 * 1000;

/**
 * Returns the latest activity timestamp (ms since epoch) of a match across
 * match creation and all recorded throws.
 */
export function getMatchLastActivityMs(match: MatchRecord, throwsList: ThrowRecord[]): number {
  const parsedCreated = Date.parse(match.created_at);
  let lastMs = Number.isFinite(parsedCreated) ? parsedCreated : 0;
  for (const t of throwsList) {
    const ms = Date.parse(t.created_at);
    if (Number.isFinite(ms) && ms > lastMs) {
      lastMs = ms;
    }
  }
  return lastMs;
}

/**
 * Returns true if an open match (lobby/playing) has been inactive for at least 3 hours.
 */
export function isMatchStale(
  match: MatchRecord,
  throwsList: ThrowRecord[],
  nowMs: number = Date.now()
): boolean {
  if (match.status !== 'playing' && match.status !== 'lobby') return false;
  const lastMs = getMatchLastActivityMs(match, throwsList);
  if (lastMs <= 0) return false;
  return nowMs - lastMs >= STALE_MATCH_TIMEOUT_MS;
}

/**
 * Returns true if a match is currently ongoing AND has recent activity (< 3h).
 */
export function isMatchEffectivelyLive(
  match: MatchRecord,
  throwsList: ThrowRecord[],
  nowMs: number = Date.now()
): boolean {
  if (match.status !== 'playing' && match.status !== 'lobby') return false;
  return !isMatchStale(match, throwsList, nowMs);
}
