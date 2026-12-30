import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeMatchState, evaluateNextThrow } from '../game/engine';
import { decomposeVisitScore } from '../game/checkouts';
import { triggerHaptic } from '../services/haptics';
import { playSoundEffect } from '../services/sounds';
import {
  announceNextPlayer,
  announceSkippedVisit,
  announceThrow,
  announceVisitSum,
} from '../services/speech';
import {
  commitThrowsAndMatchStatus,
  commitUndoAndMatchStatus,
  getMatchBundle,
  subscribeToMatch,
  updateMatchStatus,
} from '../services/repository';
import type {
  MatchPlayerRecord,
  MatchRecord,
  MatchState,
  Multiplier,
  ThrowRecord,
  X01Settings,
} from '../types/darts';

export interface AnimatedDartSignal {
  id: string;
  segment: number;
  multiplier: Multiplier;
  timestamp: number;
}

export interface UseMatchSyncResult {
  match: MatchRecord | null;
  matchPlayers: MatchPlayerRecord[];
  matchState: MatchState | null;
  loading: boolean;
  error: string | null;
  clearError: () => void;
  realtimeStatus: string;
  isSyncingAction: boolean;
  lastAnimatedDart: AnimatedDartSignal | null;
  submitDart: (segment: number, multiplier: Multiplier) => Promise<{ error?: string }>;
  submitVisitScore: (score: number) => Promise<{ error?: string }>;
  skipRemainingVisit: () => Promise<{ error?: string }>;
  undoLastThrow: () => Promise<{ error?: string }>;
  startLobbyMatch: () => Promise<void>;
  abortMatch: () => Promise<void>;
  resumeMatch: () => Promise<void>;
  updateMatchPrivacy: (updates: {
    is_live_public?: boolean;
    is_history_public?: boolean;
    chat_enabled?: boolean;
  }) => Promise<void>;
  refresh: () => Promise<void>;
}

export function useMatchSync(matchId: string | null): UseMatchSyncResult {
  const [match, setMatch] = useState<MatchRecord | null>(null);
  const [matchPlayers, setMatchPlayers] = useState<MatchPlayerRecord[]>([]);
  const [throws, setThrows] = useState<ThrowRecord[]>([]);
  const [loading, setLoading] = useState(Boolean(matchId));
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<string>('CONNECTING');
  const [isSyncingAction, setIsSyncingAction] = useState(false);
  const [lastAnimatedDart, setLastAnimatedDart] = useState<AnimatedDartSignal | null>(null);

  // Track IDs handled locally so echoed Realtime events do not double-announce
  const localHandledThrowIdsRef = useRef<Set<string>>(new Set());
  const localHandledUndoIdsRef = useRef<Set<string>>(new Set());
  const stateRef = useRef<MatchState | null>(null);
  const matchRef = useRef<MatchRecord | null>(null);
  const playersRef = useRef<MatchPlayerRecord[]>([]);
  const throwsRef = useRef<ThrowRecord[]>([]);

  // Serialized action queue & in-flight counter prevent rapid double-tap race conditions
  const actionQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const pendingWritesRef = useRef(0);

  const matchState = useMemo(() => {
    if (!match) return null;
    return computeMatchState(match, matchPlayers, throws);
  }, [match, matchPlayers, throws]);

  useEffect(() => {
    stateRef.current = matchState;
    matchRef.current = match;
    playersRef.current = matchPlayers;
    throwsRef.current = throws;
  }, [matchState, match, matchPlayers, throws]);

  const enqueueAction = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const next = actionQueueRef.current.then(fn, fn);
    actionQueueRef.current = next.catch(() => {});
    return next;
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const getPlayerNameById = useCallback((playerId: string | null): string | null => {
    if (!playerId) return null;
    const mp = playersRef.current.find((p) => p.player_id === playerId);
    return mp?.player?.name ?? null;
  }, []);

  const loadBundle = useCallback(async (id: string, showLoader = false) => {
    if (showLoader) setLoading(true);
    try {
      const bundle = await getMatchBundle(id);
      if (!bundle) {
        setError('Match nicht gefunden.');
        setMatch(null);
      } else {
        setError(null);
        matchRef.current = bundle.match;
        playersRef.current = bundle.matchPlayers;
        throwsRef.current = bundle.throws;
        stateRef.current = computeMatchState(bundle.match, bundle.matchPlayers, bundle.throws);
        setMatch(bundle.match);
        setMatchPlayers(bundle.matchPlayers);
        setThrows(bundle.throws);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler beim Laden des Matches.');
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!matchId) {
      setMatch(null);
      setMatchPlayers([]);
      setThrows([]);
      setLoading(false);
      return;
    }

    localHandledThrowIdsRef.current.clear();
    localHandledUndoIdsRef.current.clear();
    loadBundle(matchId, true);

    const unsubscribe = subscribeToMatch(matchId, {
      onMatchChange: (updated) => {
        if (pendingWritesRef.current > 0) return;
        matchRef.current = updated;
        setMatch(updated);
      },
      onMatchPlayersChange: (players) => {
        playersRef.current = players;
        setMatchPlayers(players);
      },
      onThrowInsert: (incoming, isInitial) => {
        if (!throwsRef.current.some((t) => t.id === incoming.id)) {
          throwsRef.current = [...throwsRef.current, incoming];
        }
        setThrows((prev) => {
          if (prev.some((t) => t.id === incoming.id)) return prev;
          return [...prev, incoming];
        });

        // Do not replay voice/haptics/flight animations for historical throws on initial subscribe
        if (isInitial) {
          localHandledThrowIdsRef.current.add(incoming.id);
          return;
        }

        if (localHandledThrowIdsRef.current.has(incoming.id)) {
          return;
        }

        // Remote throw arrived from another device: animate, vibrate, announce!
        localHandledThrowIdsRef.current.add(incoming.id);
        setLastAnimatedDart({
          id: incoming.id,
          segment: incoming.segment,
          multiplier: incoming.multiplier,
          timestamp: Date.now(),
        });

        const currentMatch = matchRef.current;
        const currentPlayers = playersRef.current;
        if (currentMatch && currentPlayers.length > 0 && !incoming.is_undone) {
          const prevThrows = throwsRef.current.filter((t) => t.id !== incoming.id);
          const beforeState = computeMatchState(currentMatch, currentPlayers, prevThrows);
          const evalRes = evaluateNextThrow(
            beforeState,
            incoming.segment,
            incoming.multiplier,
            incoming.id,
            incoming.created_at
          );
          const ev = evalRes?.event;
          if (ev?.isMatchWon || ev?.isLegWon) {
            triggerHaptic('checkout');
            playSoundEffect('checkout');
          } else if (ev?.isBust) {
            triggerHaptic('bust');
            playSoundEffect('bust');
          } else if (ev?.is180) {
            triggerHaptic('ton80');
            playSoundEffect('ton80');
          } else {
            triggerHaptic('hit');
            playSoundEffect(incoming.segment === 0 ? 'miss' : 'hit');
          }
          announceThrow(incoming.segment, incoming.multiplier, ev);

          if (
            evalRes &&
            !evalRes.nextState.isFinished &&
            evalRes.nextState.currentTurnPlayerId &&
            evalRes.nextState.currentTurnPlayerId !== beforeState.currentTurnPlayerId
          ) {
            const nextName = getPlayerNameById(evalRes.nextState.currentTurnPlayerId);
            announceNextPlayer(nextName);
          }
        }
      },
      onThrowUpdate: (updated) => {
        throwsRef.current = throwsRef.current.map((t) => (t.id === updated.id ? updated : t));
        setThrows((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        if (updated.is_undone && !localHandledUndoIdsRef.current.has(updated.id)) {
          localHandledUndoIdsRef.current.add(updated.id);
          triggerHaptic('undo');
          playSoundEffect('undo');
        }
      },
      onStatusChange: (status) => {
        setRealtimeStatus(status);
      },
    });

    const handleVisibility = () => {
      // Never overwrite optimistic throws while an atomic write is in flight
      if (document.visibilityState === 'visible' && pendingWritesRef.current === 0) {
        loadBundle(matchId, false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [matchId, loadBundle, getPlayerNameById]);

  const submitDart = useCallback(
    (segment: number, multiplier: Multiplier): Promise<{ error?: string }> =>
      enqueueAction(async () => {
        const currentState = stateRef.current;
        if (!currentState || !matchId) return { error: 'Kein aktives Match.' };
        if (currentState.isFinished) return { error: 'Match ist bereits beendet.' };

        const evaluated = evaluateNextThrow(currentState, segment, multiplier);
        if (!evaluated) return { error: 'Wurf konnte nicht verarbeitet werden.' };

        const { payload, event, nextState } = evaluated;
        const turnSwitched =
          !nextState.isFinished &&
          nextState.currentTurnPlayerId !== null &&
          nextState.currentTurnPlayerId !== currentState.currentTurnPlayerId;
        const nextPlayerName = turnSwitched
          ? getPlayerNameById(nextState.currentTurnPlayerId)
          : null;

        localHandledThrowIdsRef.current.add(payload.id);

        const nextStatus = nextState.isFinished ? 'finished' : 'playing';
        const nextMatchUpdates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>> = {
          status: nextStatus,
          current_turn_player_id: nextState.currentTurnPlayerId,
          winner_id: nextState.winnerId,
        };

        // Synchronously advance refs immediately so rapid taps never collide on stale state!
        const nextThrows = [...throwsRef.current, payload];
        throwsRef.current = nextThrows;
        if (matchRef.current) {
          matchRef.current = { ...matchRef.current, ...nextMatchUpdates };
        }
        stateRef.current = nextState;

        setThrows(nextThrows);
        setMatch((prev) => (prev ? { ...prev, ...nextMatchUpdates } : prev));
        setLastAnimatedDart({
          id: payload.id,
          segment: payload.segment,
          multiplier: payload.multiplier,
          timestamp: Date.now(),
        });

        if (event.isMatchWon || event.isLegWon) {
          triggerHaptic('checkout');
          playSoundEffect('checkout');
        } else if (event.isBust) {
          triggerHaptic('bust');
          playSoundEffect('bust');
        } else if (event.is180) {
          triggerHaptic('ton80');
          playSoundEffect('ton80');
        } else if (multiplier === 3 || (segment === 25 && multiplier === 2)) {
          triggerHaptic('bonus');
          playSoundEffect('bonus');
        } else {
          triggerHaptic('hit');
          playSoundEffect(segment === 0 ? 'miss' : 'hit');
        }
        announceThrow(payload.segment, payload.multiplier, event);
        if (turnSwitched && nextPlayerName) {
          announceNextPlayer(nextPlayerName);
        }

        pendingWritesRef.current += 1;
        setIsSyncingAction(true);
        try {
          await commitThrowsAndMatchStatus(matchId, [payload], nextMatchUpdates);
          setError(null);
          return {};
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Synchronisation fehlgeschlagen.';
          setError(`Speicherfehler: ${msg} – Stand wird neu geladen.`);
          await loadBundle(matchId, false);
          return { error: msg };
        } finally {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
          setIsSyncingAction(pendingWritesRef.current > 0);
        }
      }),
    [matchId, enqueueAction, loadBundle, getPlayerNameById]
  );

  const submitVisitScore = useCallback(
    (score: number): Promise<{ error?: string }> =>
      enqueueAction(async () => {
        const currentState = stateRef.current;
        if (!currentState || !matchId) return { error: 'Kein aktives Match.' };
        if (currentState.match.mode !== 'x01') {
          return { error: 'Summen-Eingabe ist nur für X01 verfügbar.' };
        }
        if (currentState.currentDartIndex !== 1) {
          return { error: 'Bitte erst aktuelle Aufnahme beenden oder per Undo löschen.' };
        }
        if (currentState.isFinished) {
          return { error: 'Match ist bereits beendet.' };
        }

        const activePlayer = currentState.players.find(
          (p) => p.player.id === currentState.currentTurnPlayerId
        );
        if (!activePlayer || !activePlayer.x01) {
          return { error: 'Kein aktiver Spieler gefunden.' };
        }

        const settings = currentState.match.settings as X01Settings;
        const decomposed = decomposeVisitScore(
          score,
          activePlayer.x01.remaining,
          settings.outMode,
          settings.inMode,
          activePlayer.x01.hasOpened
        );
        if ('error' in decomposed) {
          return { error: decomposed.error };
        }

        const payloads: ThrowRecord[] = [];
        let rollingState = currentState;
        let finalEvent = undefined;
        const baseTime = Date.now();

        for (let i = 0; i < decomposed.darts.length; i++) {
          const d = decomposed.darts[i];
          const evaluated = evaluateNextThrow(
            rollingState,
            d.segment,
            d.multiplier,
            crypto.randomUUID(),
            new Date(baseTime + i * 2).toISOString()
          );
          if (!evaluated) break;
          localHandledThrowIdsRef.current.add(evaluated.payload.id);
          payloads.push(evaluated.payload);
          rollingState = evaluated.nextState;
          finalEvent = evaluated.event;
        }

        if (payloads.length === 0) return { error: 'Keine Darts erzeugt.' };

        const turnSwitched =
          !rollingState.isFinished &&
          rollingState.currentTurnPlayerId !== null &&
          rollingState.currentTurnPlayerId !== currentState.currentTurnPlayerId;
        const nextPlayerName = turnSwitched
          ? getPlayerNameById(rollingState.currentTurnPlayerId)
          : null;

        const nextStatus = rollingState.isFinished ? 'finished' : 'playing';
        const nextMatchUpdates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>> = {
          status: nextStatus,
          current_turn_player_id: rollingState.currentTurnPlayerId,
          winner_id: rollingState.winnerId,
        };

        const nextThrows = [...throwsRef.current, ...payloads];
        throwsRef.current = nextThrows;
        if (matchRef.current) {
          matchRef.current = { ...matchRef.current, ...nextMatchUpdates };
        }
        stateRef.current = rollingState;

        const lastDart = payloads[payloads.length - 1];
        setThrows(nextThrows);
        setMatch((prev) => (prev ? { ...prev, ...nextMatchUpdates } : prev));
        setLastAnimatedDart({
          id: lastDart.id,
          segment: lastDart.segment,
          multiplier: lastDart.multiplier,
          timestamp: Date.now(),
        });

        if (finalEvent?.isMatchWon || finalEvent?.isLegWon) {
          triggerHaptic('checkout');
          playSoundEffect('checkout');
        } else if (finalEvent?.isBust) {
          triggerHaptic('bust');
          playSoundEffect('bust');
        } else if (finalEvent?.is180) {
          triggerHaptic('ton80');
          playSoundEffect('ton80');
        } else {
          triggerHaptic('hit');
          playSoundEffect(score === 0 ? 'miss' : 'hit');
        }
        announceVisitSum(score, finalEvent);
        if (turnSwitched && nextPlayerName) {
          announceNextPlayer(nextPlayerName);
        }

        pendingWritesRef.current += 1;
        setIsSyncingAction(true);
        try {
          await commitThrowsAndMatchStatus(matchId, payloads, nextMatchUpdates);
          setError(null);
          return {};
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Synchronisation fehlgeschlagen.';
          setError(`Speicherfehler: ${msg} – Stand wird neu geladen.`);
          await loadBundle(matchId, false);
          return { error: msg };
        } finally {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
          setIsSyncingAction(pendingWritesRef.current > 0);
        }
      }),
    [matchId, enqueueAction, loadBundle, getPlayerNameById]
  );

  const skipRemainingVisit = useCallback(
    (): Promise<{ error?: string }> =>
      enqueueAction(async () => {
        const currentState = stateRef.current;
        if (!currentState || !matchId) return { error: 'Kein aktives Match.' };
        if (currentState.isFinished) return { error: 'Match ist bereits beendet.' };

        const remainingDarts = 4 - currentState.currentDartIndex;
        const payloads: ThrowRecord[] = [];
        let rollingState = currentState;
        const baseTime = Date.now();

        for (let i = 0; i < remainingDarts; i++) {
          const evaluated = evaluateNextThrow(
            rollingState,
            0,
            1,
            crypto.randomUUID(),
            new Date(baseTime + i * 2).toISOString()
          );
          if (!evaluated) break;
          localHandledThrowIdsRef.current.add(evaluated.payload.id);
          payloads.push(evaluated.payload);
          rollingState = evaluated.nextState;
        }

        if (payloads.length === 0) return { error: 'Runde konnte nicht übersprungen werden.' };

        const turnSwitched =
          !rollingState.isFinished &&
          rollingState.currentTurnPlayerId !== null &&
          rollingState.currentTurnPlayerId !== currentState.currentTurnPlayerId;
        const nextPlayerName = turnSwitched
          ? getPlayerNameById(rollingState.currentTurnPlayerId)
          : null;

        const nextMatchUpdates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>> = {
          status: rollingState.isFinished ? 'finished' : 'playing',
          current_turn_player_id: rollingState.currentTurnPlayerId,
          winner_id: rollingState.winnerId,
        };

        const nextThrows = [...throwsRef.current, ...payloads];
        throwsRef.current = nextThrows;
        if (matchRef.current) {
          matchRef.current = { ...matchRef.current, ...nextMatchUpdates };
        }
        stateRef.current = rollingState;

        const lastDart = payloads[payloads.length - 1];
        setThrows(nextThrows);
        setMatch((prev) => (prev ? { ...prev, ...nextMatchUpdates } : prev));
        setLastAnimatedDart({
          id: lastDart.id,
          segment: 0,
          multiplier: 1,
          timestamp: Date.now(),
        });
        triggerHaptic('hit');
        playSoundEffect('miss');
        announceSkippedVisit();
        if (turnSwitched && nextPlayerName) {
          announceNextPlayer(nextPlayerName);
        }

        pendingWritesRef.current += 1;
        setIsSyncingAction(true);
        try {
          await commitThrowsAndMatchStatus(matchId, payloads, nextMatchUpdates);
          setError(null);
          return {};
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Synchronisation fehlgeschlagen.';
          setError(`Speicherfehler: ${msg} – Stand wird neu geladen.`);
          await loadBundle(matchId, false);
          return { error: msg };
        } finally {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
          setIsSyncingAction(pendingWritesRef.current > 0);
        }
      }),
    [matchId, enqueueAction, loadBundle, getPlayerNameById]
  );

  const undoLastThrow = useCallback(
    (): Promise<{ error?: string }> =>
      enqueueAction(async () => {
        const currentState = stateRef.current;
        const currentMatch = matchRef.current;
        if (!currentState || !currentMatch || !matchId) return { error: 'Kein aktives Match.' };

        const lastThrow = currentState.lastActiveThrow;
        if (!lastThrow) return { error: 'Kein Wurf zum Rückgängigmachen vorhanden.' };

        localHandledUndoIdsRef.current.add(lastThrow.id);
        const updatedThrows = throwsRef.current.map((t) =>
          t.id === lastThrow.id ? { ...t, is_undone: true } : t
        );

        const recomputed = computeMatchState(
          currentMatch,
          playersRef.current,
          updatedThrows
        );

        const nextMatchUpdates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>> = {
          status: recomputed.isFinished ? 'finished' : 'playing',
          current_turn_player_id: recomputed.currentTurnPlayerId,
          winner_id: recomputed.winnerId,
        };

        throwsRef.current = updatedThrows;
        matchRef.current = { ...currentMatch, ...nextMatchUpdates };
        stateRef.current = recomputed;

        setThrows(updatedThrows);
        setMatch((prev) => (prev ? { ...prev, ...nextMatchUpdates } : prev));
        triggerHaptic('undo');
        playSoundEffect('undo');

        const prevActive = recomputed.lastActiveThrow;
        setLastAnimatedDart(
          prevActive
            ? {
                id: prevActive.id,
                segment: prevActive.segment,
                multiplier: prevActive.multiplier,
                timestamp: Date.now(),
              }
            : null
        );

        pendingWritesRef.current += 1;
        setIsSyncingAction(true);
        try {
          await commitUndoAndMatchStatus(matchId, lastThrow.id, nextMatchUpdates);
          setError(null);
          return {};
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Undo fehlgeschlagen.';
          setError(`Undo-Fehler: ${msg}`);
          await loadBundle(matchId, false);
          return { error: msg };
        } finally {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
          setIsSyncingAction(pendingWritesRef.current > 0);
        }
      }),
    [matchId, enqueueAction, loadBundle]
  );

  const startLobbyMatch = useCallback(async () => {
    const currentMatch = matchRef.current;
    const currentPlayers = [...playersRef.current].sort((a, b) => a.turn_order - b.turn_order);
    if (!currentMatch || !matchId || currentPlayers.length === 0) return;

    const updates = {
      status: 'playing' as const,
      current_turn_player_id: currentPlayers[0].player_id,
      winner_id: null,
    };
    setMatch((prev) => (prev ? { ...prev, ...updates } : prev));

    try {
      await updateMatchStatus(matchId, updates);
      announceNextPlayer(currentPlayers[0].player?.name ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Match konnte nicht gestartet werden.');
      await loadBundle(matchId, false);
    }
  }, [matchId, loadBundle]);

  const abortMatch = useCallback(async () => {
    if (!matchId) return;
    const updates = {
      status: 'finished' as const,
      current_turn_player_id: null,
      winner_id: null,
    };
    setMatch((prev) => (prev ? { ...prev, ...updates } : prev));
    try {
      await updateMatchStatus(matchId, updates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Match konnte nicht beendet werden.');
      await loadBundle(matchId, false);
    }
  }, [matchId, loadBundle]);

  const resumeMatch = useCallback(async () => {
    const currentState = stateRef.current;
    const currentPlayers = [...playersRef.current].sort((a, b) => a.turn_order - b.turn_order);
    if (!matchId || currentPlayers.length === 0) return;

    const nextTurnPlayerId =
      currentState?.currentTurnPlayerId ?? currentPlayers[0].player_id;
    const updates = {
      status: 'playing' as const,
      current_turn_player_id: nextTurnPlayerId,
      winner_id: null,
    };
    setMatch((prev) => (prev ? { ...prev, ...updates } : prev));
    try {
      await updateMatchStatus(matchId, updates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Match konnte nicht fortgesetzt werden.');
      await loadBundle(matchId, false);
    }
  }, [matchId, loadBundle]);

  const updateMatchPrivacy = useCallback(
    async (updates: {
      is_live_public?: boolean;
      is_history_public?: boolean;
      chat_enabled?: boolean;
    }) => {
      if (!matchId) return;
      setMatch((prev) => (prev ? { ...prev, ...updates } : prev));
      try {
        await updateMatchStatus(matchId, updates);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Einstellung konnte nicht gespeichert werden.');
        await loadBundle(matchId, false);
      }
    },
    [matchId, loadBundle]
  );

  const refresh = useCallback(() => {
    if (!matchId) return Promise.resolve();
    return loadBundle(matchId, false);
  }, [matchId, loadBundle]);

  return {
    match,
    matchPlayers,
    matchState,
    loading,
    error,
    clearError,
    realtimeStatus,
    isSyncingAction,
    lastAnimatedDart,
    submitDart,
    submitVisitScore,
    skipRemainingVisit,
    undoLastThrow,
    startLobbyMatch,
    abortMatch,
    resumeMatch,
    updateMatchPrivacy,
    refresh,
  };
}
