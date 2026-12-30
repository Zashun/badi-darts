import { useState } from 'react';
import { ArrowLeft, Eye, FlagOff, Globe, Lock, Play, ShieldAlert, Trash2, Trophy } from 'lucide-react';
import { formatDartLabel } from '../game/constants';
import { computeMatchState, formatMatchModeLabel, isMatchEffectivelyLive } from '../game/engine';
import { getCurrentDeviceUid, verifyClubPinForAdmin } from '../services/access';
import { deleteMatchCompletely, forceCloseMatch, updateMatchStatus } from '../services/repository';
import { unlockSpeech } from '../services/speech';
import type { MatchBundle, MatchRecord } from '../types/darts';

interface MatchDetailViewProps {
  bundle: MatchBundle;
  currentLocalPlayerId: string | null;
  onSelectLocalPlayer: (playerId: string) => void;
  onBack: () => void;
  onOpenLive: (matchId: string, asSpectator: boolean) => void;
  onMatchUpdated: (updated: MatchRecord) => void;
  onMatchDeleted?: (matchId: string) => void;
}

export function MatchDetailView({
  bundle,
  currentLocalPlayerId,
  onSelectLocalPlayer,
  onBack,
  onOpenLive,
  onMatchUpdated,
  onMatchDeleted,
}: MatchDetailViewProps) {
  const [confirmAbort, setConfirmAbort] = useState(false);
  const [showAdminClose, setShowAdminClose] = useState(false);
  const [adminPin, setAdminPin] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [showAdminDelete, setShowAdminDelete] = useState(false);
  const [deletePin, setDeletePin] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const state = computeMatchState(bundle.match, bundle.matchPlayers, bundle.throws);
  const isOngoing = isMatchEffectivelyLive(bundle.match, bundle.throws);
  const isAborted = bundle.match.status === 'finished' && !state.winnerId;

  const deviceUid = getCurrentDeviceUid();
  const isHostDevice = Boolean(
    bundle.match.host_device_uid && bundle.match.host_device_uid === deviceUid
  );
  const myDeviceParticipants = bundle.matchPlayers.filter(
    (mp) => mp.device_uid && mp.device_uid === deviceUid
  );
  const canParticipate =
    isHostDevice ||
    myDeviceParticipants.length > 0 ||
    Boolean(bundle.match.participant_device_uids?.includes(deviceUid));

  const myParticipant =
    myDeviceParticipants.find((mp) => mp.player_id === currentLocalPlayerId) ??
    myDeviceParticipants[0];

  const handleAbort = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const updates = {
        status: 'finished' as const,
        current_turn_player_id: null,
        winner_id: null,
      };
      await forceCloseMatch(bundle.match.id);
      onMatchUpdated({ ...bundle.match, ...updates });
      setConfirmAbort(false);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Match konnte nicht beendet werden.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAdminForceClose = async () => {
    setAdminError(null);
    setBusy(true);
    try {
      const check = await verifyClubPinForAdmin(adminPin);
      if (!check.ok) {
        setAdminError(check.error ?? 'Falscher Admin-/Club-PIN.');
        return;
      }
      const updates = {
        status: 'finished' as const,
        current_turn_player_id: null,
        winner_id: null,
      };
      await forceCloseMatch(bundle.match.id);
      onMatchUpdated({ ...bundle.match, ...updates });
      setShowAdminClose(false);
      setAdminPin('');
    } catch (err) {
      setAdminError(
        err instanceof Error ? err.message : 'Match konnte nicht beendet werden.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResume = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const nextTurnPlayerId =
        state.currentTurnPlayerId ?? bundle.matchPlayers[0]?.player_id ?? null;
      const updates = {
        status: 'playing' as const,
        current_turn_player_id: nextTurnPlayerId,
        winner_id: null,
      };
      await updateMatchStatus(bundle.match.id, updates);
      onMatchUpdated({ ...bundle.match, ...updates });
      unlockSpeech();
      onOpenLive(bundle.match.id, false);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Match konnte nicht fortgesetzt werden.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAdminDeleteMatch = async () => {
    setDeleteError(null);
    setBusy(true);
    try {
      const check = await verifyClubPinForAdmin(deletePin);
      if (!check.ok) {
        setDeleteError(check.error ?? 'Falscher Admin-/Club-PIN.');
        return;
      }
      await deleteMatchCompletely(bundle.match.id);
      setShowAdminDelete(false);
      setDeletePin('');
      if (onMatchDeleted) onMatchDeleted(bundle.match.id);
      else onBack();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Match konnte nicht gelöscht werden.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleHistoryVisibility = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const nextPublic = bundle.match.is_history_public === false;
      await updateMatchStatus(bundle.match.id, { is_history_public: nextPublic });
      onMatchUpdated({ ...bundle.match, is_history_public: nextPublic });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Sichtbarkeit konnte nicht geändert werden.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 py-4 pb-24 sm:px-5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-[42px] items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-zinc-400 hover:bg-zinc-900 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Zur Historie
        </button>

        {isOngoing && (bundle.match.is_live_public !== false || canParticipate) && (
          <button
            type="button"
            onClick={() => onOpenLive(bundle.match.id, true)}
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-500/20 px-3 text-xs font-bold text-sky-300 ring-1 ring-sky-500/40"
          >
            <Eye className="h-4 w-4" />
            Zuschauen (TV)
          </button>
        )}
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-xs font-semibold text-rose-200">
          {actionError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        <div className="space-y-4 lg:col-span-5">
          {/* Re-join / Abort controls ONLY for authorized host/participant devices */}
      {isOngoing && canParticipate && (
        <div className="glass-card space-y-3 rounded-3xl border-emerald-400/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-[11px] font-black uppercase tracking-wider text-amber-300">
                {bundle.match.status === 'lobby' ? 'Offene Lobby (Dein Gerät)' : 'Dein laufendes Match'}
              </span>
              <span className="text-sm font-bold text-zinc-200">
                Weiterspielen oder sauber beenden
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              unlockSpeech();
              if (myParticipant) onSelectLocalPlayer(myParticipant.player_id);
              onOpenLive(bundle.match.id, false);
            }}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-black text-zinc-950 active:scale-[0.98]"
          >
            <Play className="h-4 w-4 fill-current" />
            {bundle.match.is_single_device
              ? 'Weiterspielen'
              : myParticipant?.player?.name
                ? `Als ${myParticipant.player.name} weiterspielen`
                : 'Weiterspielen'}
          </button>

          {!confirmAbort ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmAbort(true)}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
            >
              <FlagOff className="h-3.5 w-3.5" />
              Match beenden / abbrechen
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5">
              <span className="text-xs font-semibold text-rose-200">
                Wirklich aus „Live“ beenden?
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAbort(false)}
                  className="min-h-[36px] rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-bold text-zinc-200"
                >
                  Nein
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAbort}
                  className="min-h-[36px] rounded-lg bg-rose-500 px-3 text-xs font-black text-white disabled:opacity-50"
                >
                  Ja, beenden
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {isOngoing && !canParticipate && (
        <div className="glass-card space-y-3 rounded-3xl border-amber-400/35 p-4">
          {!showAdminClose ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Admin-Option
                </span>
                <span className="text-xs text-zinc-400">
                  Hängendes Live-Match eines anderen Geräts per PIN beenden.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdminError(null);
                  setShowAdminClose(true);
                }}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                <FlagOff className="h-3.5 w-3.5" />
                Admin: Match beenden (PIN)
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-300">
                  <ShieldAlert className="h-4 w-4" />
                  Admin-/Club-PIN bestätigen
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowAdminClose(false);
                    setAdminPin('');
                    setAdminError(null);
                  }}
                  className="text-xs font-bold text-zinc-400 hover:text-white"
                >
                  Abbrechen
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={adminPin}
                  onChange={(e) => setAdminPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  onKeyDown={(e) => e.key === 'Enter' && void handleAdminForceClose()}
                  placeholder="6-stelliger PIN"
                  className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-black/40 px-3 font-mono text-sm tracking-widest text-white placeholder:tracking-normal placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy || adminPin.length !== 6}
                  onClick={() => void handleAdminForceClose()}
                  className="min-h-[44px] rounded-xl bg-rose-500 px-4 text-xs font-black text-white disabled:opacity-40"
                >
                  Beenden
                </button>
              </div>
              {adminError && (
                <p className="text-xs font-semibold text-rose-400">{adminError}</p>
              )}
            </div>
          )}
        </div>
      )}

      {isAborted && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3">
          <div>
            <span className="block text-xs font-black uppercase tracking-wider text-rose-300">
              Match abgebrochen
            </span>
            <span className="text-xs text-zinc-300">
              Wird nicht mehr als Live angezeigt.
            </span>
          </div>
          {canParticipate && (
            <button
              type="button"
              disabled={busy}
              onClick={handleResume}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-black text-zinc-950 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Wieder aufnehmen
            </button>
          )}
        </div>
      )}

      <div className="glass-card rounded-3xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              {formatMatchModeLabel(bundle.match)}
            </span>
            <h1 className="text-xl font-black text-white">
              {state.winnerName
                ? `${state.winnerName} gewinnt`
                : isAborted
                  ? 'Match abgebrochen'
                  : 'Laufendes Match'}
            </h1>
            <p className="mt-0.5 font-mono text-xs font-bold text-zinc-400 tabular-nums">
              {state.totalRoundsPlayed}{' '}
              {state.totalRoundsPlayed === 1 ? 'Runde' : 'Runden'} · {state.activeThrows.length}{' '}
              Darts
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isHostDevice && (
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleHistoryVisibility}
                className="flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-[11px] font-bold text-zinc-300 hover:border-zinc-700"
                title="Historie zwischen öffentlich und privat umschalten"
              >
                {bundle.match.is_history_public === false ? (
                  <>
                    <Lock className="h-3 w-3 text-amber-400" />
                    Privat
                  </>
                ) : (
                  <>
                    <Globe className="h-3 w-3 text-emerald-400" />
                    Öffentlich
                  </>
                )}
              </button>
            )}
            <span className="rounded-lg bg-zinc-950 px-2.5 py-1 font-mono text-xs font-bold text-zinc-400 ring-1 ring-zinc-800">
              Code: {bundle.match.join_code}
            </span>
          </div>
        </div>

        {/* Player Stats Grid */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {state.players.map((p) => {
            const isWinner = state.winnerId === p.player.id;
            return (
              <div
                key={p.player.id}
                className={`rounded-xl border p-3 ${
                  isWinner
                    ? 'border-emerald-500/50 bg-emerald-500/10'
                    : 'border-zinc-800 bg-zinc-950'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-black text-white">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: p.player.avatar_color }}
                    />
                    {p.player.name}
                  </div>
                  {isWinner && <Trophy className="h-4 w-4 text-amber-400" />}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                  {bundle.match.mode === 'x01' ? (
                    <>
                      <div>
                        <span className="block text-[10px] text-zinc-500">3-Dart Ø</span>
                        <span className="font-bold text-zinc-100">{p.stats.average3Dart.toFixed(1)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500">Höchstpunktzahl</span>
                        <span className="font-bold text-zinc-100">{p.stats.highestVisit}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500">CO</span>
                        <span className="font-bold text-emerald-400">{p.stats.highestCheckout || '—'}</span>
                      </div>
                    </>
                  ) : bundle.match.mode === 'cricket' ? (
                    <>
                      <div>
                        <span className="block text-[10px] text-zinc-500">Punkte</span>
                        <span className="font-bold text-zinc-100">{p.stats.cricketPoints}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500">MPR</span>
                        <span className="font-bold text-zinc-100">{p.stats.cricketMpr.toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500">Darts</span>
                        <span className="font-bold text-zinc-100">{p.stats.dartsThrown}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <span className="block text-[10px] text-zinc-500">Fortschritt</span>
                        <span className="font-bold text-zinc-100">
                          {p.stats.atcProgress}/{p.stats.atcTotal}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500">Darts</span>
                        <span className="font-bold text-zinc-100">{p.stats.dartsThrown}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

        </div>

        {/* Throw-by-throw log */}
        <div className="glass-card rounded-3xl p-4 lg:col-span-7">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-400">
          Wurf-für-Wurf-Verlauf ({state.activeThrows.length} Darts)
        </h2>

        {state.visits.length === 0 ? (
          <p className="text-sm text-zinc-500">Noch keine Würfe erfasst.</p>
        ) : (
          <div className="space-y-1.5">
            {state.visits.map((visit) => (
              <div
                key={visit.key}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                  visit.isCheckout
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : visit.isBust
                      ? 'border-rose-500/30 bg-rose-500/10'
                      : 'border-zinc-800 bg-zinc-950'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-zinc-500">
                    L{visit.legNumber}·R{visit.roundNumber}
                  </span>
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: visit.playerColor }}
                  />
                  <span className="text-xs font-bold text-zinc-200">{visit.playerName}</span>
                </div>

                <div className="flex items-center gap-1.5">
                  {visit.darts.map((d) => (
                    <span
                      key={d.id}
                      className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] font-bold text-zinc-200"
                    >
                      {formatDartLabel(d.segment, d.multiplier)}
                    </span>
                  ))}
                  <span
                    className={`min-w-[44px] text-right font-mono text-xs font-black tabular-nums ${
                      visit.isBust
                        ? 'text-rose-400'
                        : visit.isCheckout
                          ? 'text-emerald-400'
                          : visit.is180
                            ? 'text-amber-300'
                            : 'text-zinc-100'
                    }`}
                  >
                    {visit.isBust ? 'BUST' : visit.isCheckout ? `CO ${visit.visitSum}` : visit.visitSum}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>

      {/* Admin Complete Match Deletion */}
      <div className="glass-card rounded-2xl border-rose-500/25 p-4">
        {!showAdminDelete ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-rose-300">
                <Trash2 className="h-3.5 w-3.5" />
                Admin: Match löschen
              </span>
              <span className="text-xs text-zinc-400">
                Entfernt Test- oder fehlerhafte Spiele endgültig aus der Historie.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setShowAdminDelete(true);
              }}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Match löschen (PIN)
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-rose-300">
                <Trash2 className="h-4 w-4" />
                Endgültig löschen – Admin-PIN eingeben
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowAdminDelete(false);
                  setDeletePin('');
                  setDeleteError(null);
                }}
                className="text-xs font-bold text-zinc-400 hover:text-white"
              >
                Abbrechen
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={deletePin}
                onChange={(e) => setDeletePin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                onKeyDown={(e) => e.key === 'Enter' && void handleAdminDeleteMatch()}
                placeholder="6-stelliger PIN"
                className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-black/40 px-3 font-mono text-sm tracking-widest text-white placeholder:tracking-normal placeholder:text-zinc-500 focus:border-rose-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={busy || deletePin.length !== 6}
                onClick={() => void handleAdminDeleteMatch()}
                className="min-h-[44px] rounded-xl bg-rose-500 px-4 text-xs font-black text-white disabled:opacity-40"
              >
                {busy ? 'Lösche...' : 'Löschen'}
              </button>
            </div>
            {deleteError && (
              <p className="text-xs font-semibold text-rose-400">{deleteError}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
