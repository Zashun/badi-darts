import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeMatchState, evaluateNextThrow } from '../game/engine';
import { decomposeVisitScore } from '../game/checkouts';
import { triggerHaptic } from '../services/haptics';
import { playSoundEffect } from '../services/sounds';
import { announceSkippedVisit, announceThrow, announceVisitSum } from '../services/speech';
import {
  getMatchBundle,
  insertThrows,
  markThrowUndone,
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

  const loadBundle = useCallback(async (id: string, showLoader = false) => {
    if (showLoader) setLoading(true);
    try {
      const bundle = await getMatchBundle(id);
      if (!bundle) {
        setError('Match nicht gefunden.');
        setMatch(null);
      } else {
        setError(null);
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
        setMatch(updated);
      },
      onMatchPlayersChange: (players) => {
        setMatchPlayers(players);
      },
      onThrowInsert: (incoming, isInitial) => {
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
        }
      },
      onThrowUpdate: (updated) => {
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
      if (document.visibilityState === 'visible') {
        loadBundle(matchId, false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [matchId, loadBundle]);

  const submitDart = useCallback(
    async (segment: number, multiplier: Multiplier): Promise<{ error?: string }> => {
      const currentState = stateRef.current;
      if (!currentState || !matchId) return { error: 'Kein aktives Match.' };
      if (currentState.isFinished) return { error: 'Match ist bereits beendet.' };

      const evaluated = evaluateNextThrow(currentState, segment, multiplier);
      if (!evaluated) return { error: 'Wurf konnte nicht verarbeitet werden.' };

      const { payload, event, nextState } = evaluated;
      localHandledThrowIdsRef.current.add(payload.id);

      // Instant optimistic update + animation + haptic + voice
      setThrows((prev) => [...prev, payload]);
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

      const nextStatus = nextState.isFinished ? 'finished' : 'playing';
      const nextMatchUpdates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>> = {
        status: nextStatus,
        current_turn_player_id: nextState.currentTurnPlayerId,
        winner_id: nextState.winnerId,
      };
      setMatch((prev) => (prev ? { ...prev, ...nextMatchUpdates } : prev));

      try {
        setIsSyncingAction(true);
        await insertThrows([payload]);
        await updateMatchStatus(matchId, nextMatchUpdates);
        return {};
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Synchronisation fehlgeschlagen.';
        setError(msg);
        await loadBundle(matchId, false);
        return { error: msg };
      } finally {
        setIsSyncingAction(false);
      }
    },
    [matchId, loadBundle]
  );

  const submitVisitScore = useCallback(
    async (score: number): Promise<{ error?: string }> => {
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

      const lastDart = payloads[payloads.length - 1];
      setThrows((prev) => [...prev, ...payloads]);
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

      const nextStatus = rollingState.isFinished ? 'finished' : 'playing';
      const nextMatchUpdates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>> = {
        status: nextStatus,
        current_turn_player_id: rollingState.currentTurnPlayerId,
        winner_id: rollingState.winnerId,
      };
      setMatch((prev) => (prev ? { ...prev, ...nextMatchUpdates } : prev));

      try {
        setIsSyncingAction(true);
        await insertThrows(payloads);
        await updateMatchStatus(matchId, nextMatchUpdates);
        return {};
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Synchronisation fehlgeschlagen.';
        setError(msg);
        await loadBundle(matchId, false);
        return { error: msg };
      } finally {
        setIsSyncingAction(false);
      }
    },
    [matchId, loadBundle]
  );

  const skipRemainingVisit = useCallback(async (): Promise<{ error?: string }> => {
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

    const lastDart = payloads[payloads.length - 1];
    setThrows((prev) => [...prev, ...payloads]);
    setLastAnimatedDart({
      id: lastDart.id,
      segment: 0,
      multiplier: 1,
      timestamp: Date.now(),
    });
    triggerHaptic('hit');
    playSoundEffect('miss');
    announceSkippedVisit();

    const nextMatchUpdates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>> = {
      status: rollingState.isFinished ? 'finished' : 'playing',
      current_turn_player_id: rollingState.currentTurnPlayerId,
      winner_id: rollingState.winnerId,
    };
    setMatch((prev) => (prev ? { ...prev, ...nextMatchUpdates } : prev));

    try {
      setIsSyncingAction(true);
      await insertThrows(payloads);
      await updateMatchStatus(matchId, nextMatchUpdates);
      return {};
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Synchronisation fehlgeschlagen.';
      setError(msg);
      await loadBundle(matchId, false);
      return { error: msg };
    } finally {
      setIsSyncingAction(false);
    }
  }, [matchId, loadBundle]);

  const undoLastThrow = useCallback(async (): Promise<{ error?: string }> => {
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

    setThrows(updatedThrows);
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

    const nextMatchUpdates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>> = {
      status: recomputed.isFinished ? 'finished' : 'playing',
      current_turn_player_id: recomputed.currentTurnPlayerId,
      winner_id: recomputed.winnerId,
    };
    setMatch((prev) => (prev ? { ...prev, ...nextMatchUpdates } : prev));

    try {
      setIsSyncingAction(true);
      await markThrowUndone(matchId, lastThrow.id);
      await updateMatchStatus(matchId, nextMatchUpdates);
      return {};
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Undo fehlgeschlagen.';
      setError(msg);
      await loadBundle(matchId, false);
      return { error: msg };
    } finally {
      setIsSyncingAction(false);
    }
  }, [matchId, loadBundle]);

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
    await updateMatchStatus(matchId, updates);
  }, [matchId]);

  const abortMatch = useCallback(async () => {
    const currentMatch = matchRef.current;
    if (!currentMatch || !matchId) return;

    const updates = {
      status: 'finished' as const,
      current_turn_player_id: null,
      winner_id: null,
    };
    setMatch((prev) => (prev ? { ...prev, ...updates } : prev));
    await updateMatchStatus(matchId, updates);
  }, [matchId]);

  const resumeMatch = useCallback(async () => {
    const currentMatch = matchRef.current;
    const currentState = stateRef.current;
    const currentPlayers = [...playersRef.current].sort((a, b) => a.turn_order - b.turn_order);
    if (!currentMatch || !matchId || currentPlayers.length === 0) return;

    const nextTurnPlayerId =
      currentState?.currentTurnPlayerId ?? currentPlayers[0].player_id;
    const updates = {
      status: 'playing' as const,
      current_turn_player_id: nextTurnPlayerId,
      winner_id: null,
    };
    setMatch((prev) => (prev ? { ...prev, ...updates } : prev));
    await updateMatchStatus(matchId, updates);
  }, [matchId]);

  const updateMatchPrivacy = useCallback(
    async (updates: {
      is_live_public?: boolean;
      is_history_public?: boolean;
      chat_enabled?: boolean;
    }) => {
      if (!matchId) return;
      setMatch((prev) => (prev ? { ...prev, ...updates } : prev));
      await updateMatchStatus(matchId, updates);
    },
    [matchId]
  );

  const refresh = useCallback(async () => {
    if (matchId) await loadBundle(matchId, false);
  }, [matchId, loadBundle]);

  return {
    match,
    matchPlayers,
    matchState,
    loading,
    error,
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
