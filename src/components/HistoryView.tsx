import { useEffect, useState } from 'react';
import { ChevronRight, Lock, RefreshCw, Trophy } from 'lucide-react';
import { computeMatchState, formatMatchModeLabel, isMatchEffectivelyLive } from '../game/engine';
import { getCurrentDeviceUid } from '../services/access';
import { listMatchHistory } from '../services/repository';
import { useAppSettings } from '../services/settings';
import type { MatchBundle, X01Settings } from '../types/darts';

interface HistoryViewProps {
  onSelectMatch: (bundle: MatchBundle) => void;
}

type HistoryFilter = 'all' | 'live' | 'finished' | 'aborted' | 'private';

export function HistoryView({ onSelectMatch }: HistoryViewProps) {
  const [settings] = useAppSettings();
  const isArena = settings.theme === 'pro_arena';
  const [items, setItems] = useState<MatchBundle[]>([]);
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const deviceUid = getCurrentDeviceUid();

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listMatchHistory(50);
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Historie konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const isMyDeviceMatch = (b: MatchBundle) =>
    Boolean(
      (b.match.host_device_uid && b.match.host_device_uid === deviceUid) ||
        b.match.participant_device_uids?.includes(deviceUid) ||
        b.matchPlayers.some((mp) => mp.device_uid && mp.device_uid === deviceUid)
    );

  const filtered = items.filter((b) => {
    const mine = isMyDeviceMatch(b);
    const isPrivate = b.match.is_history_public === false;
    const isOngoing = isMatchEffectivelyLive(b.match, b.throws);
    const isAborted =
      !isOngoing &&
      b.match.status === 'finished' &&
      !b.match.winner_id &&
      !computeMatchState(b.match, b.matchPlayers, b.throws).winnerId;
    const liveHiddenForOthers = isOngoing && b.match.is_live_public === false && !mine;

    if (filter === 'private') {
      return mine && (isPrivate || b.match.is_live_public === false);
    }

    if (filter === 'aborted') {
      if (isPrivate && !mine) return false;
      return isAborted;
    }

    if (isPrivate) return false;
    if (liveHiddenForOthers) return false;
    // Aborted games live exclusively in the "Abgebrochen" tab
    if (isAborted) return false;

    if (filter === 'live') return isOngoing;
    if (filter === 'finished') return !isOngoing && !isAborted;
    return true;
  });

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 py-4 pb-24 sm:px-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black text-white sm:text-2xl">
            {filter === 'private'
              ? 'Private Matches'
              : filter === 'aborted'
                ? 'Abgebrochene Matches'
                : 'Historie'}
          </h1>
          <p className="text-xs text-zinc-400">
            {filter === 'private'
              ? 'Nur auf diesem Gerät sichtbare private Spiele.'
              : filter === 'aborted'
                ? 'Vorzeitig beendete oder nach 3 h Inaktivität abgebrochene Spiele.'
                : 'Öffentliche laufende und beendete BaDi Darts Spiele.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="glass-key flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-zinc-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Aktualisieren</span>
        </button>
      </div>

      {/* Filter Pills */}
      <div className={`glass-card no-scrollbar flex gap-1 overflow-x-auto p-1 ${isArena ? 'rounded-lg' : 'rounded-2xl'}`}>
        {([
          { id: 'all', label: 'Alle' },
          { id: 'live', label: 'Live' },
          { id: 'finished', label: 'Beendet' },
          { id: 'aborted', label: 'Abgebrochen' },
          { id: 'private', label: 'Privat' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`flex min-h-[42px] min-w-[74px] flex-1 shrink-0 items-center justify-center gap-1 px-2 text-xs font-bold transition ${
              isArena ? 'rounded-md uppercase tracking-wide' : 'rounded-xl'
            } ${
              filter === tab.id
                ? isArena
                  ? 'bg-emerald-400 text-zinc-950'
                  : 'bg-emerald-400 text-zinc-950 shadow-[0_0_14px_rgba(52,211,153,0.3)]'
                : 'text-zinc-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            {tab.id === 'private' && <Lock className="h-3 w-3" />}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="glass-card rounded-2xl py-12 text-center text-sm text-zinc-400">
          Lade Spiele...
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card rounded-2xl py-12 text-center text-sm text-zinc-400">
          {filter === 'private'
            ? 'Noch keine privaten Matches auf diesem Gerät.'
            : 'Keine Spiele in dieser Ansicht gefunden.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((bundle) => {
            const state = computeMatchState(bundle.match, bundle.matchPlayers, bundle.throws);
            const isLive = isMatchEffectivelyLive(bundle.match, bundle.throws);
            const topAvg = Math.max(0, ...state.players.map((p) => p.stats.average3Dart));
            const topMpr = Math.max(0, ...state.players.map((p) => p.stats.cricketMpr));
            const highVisit = Math.max(0, ...state.players.map((p) => p.stats.highestVisit));
            const highCheckout = Math.max(0, ...state.players.map((p) => p.stats.highestCheckout));
            const isMultiLegX01 =
              bundle.match.mode === 'x01' &&
              (bundle.match.settings as Partial<X01Settings>).legsToWin !== undefined &&
              ((bundle.match.settings as Partial<X01Settings>).legsToWin ?? 1) > 1;

            return (
              <button
                key={bundle.match.id}
                type="button"
                onClick={() => onSelectMatch(bundle)}
                className="glass-card flex w-full items-center justify-between gap-3 rounded-2xl p-4 text-left transition hover:border-emerald-400/40 hover:bg-white/[0.08] active:scale-[0.99]"
              >
                <div className="min-w-0 flex-1 space-y-2.5">
                  {/* Header: Mode, rules, date, status badge */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-black text-emerald-300">
                      {formatMatchModeLabel(bundle.match)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          isLive
                            ? 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                            : bundle.match.status === 'finished' && !state.winnerId
                              ? 'border border-rose-500/35 bg-rose-500/15 text-rose-300'
                              : 'border border-white/10 bg-white/5 text-zinc-300'
                        }`}
                      >
                        {bundle.match.status === 'lobby'
                          ? 'Lobby'
                          : bundle.match.status === 'playing'
                            ? 'Live'
                            : state.winnerId
                              ? 'Beendet'
                              : 'Abgebrochen'}
                      </span>
                      {bundle.match.is_history_public === false && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                          <Lock className="h-2.5 w-2.5" />
                          Privat
                        </span>
                      )}
                      <span className="text-[11px] text-zinc-400">
                        {formatDate(bundle.match.created_at)}
                      </span>
                    </div>
                  </div>

                  {/* Center: Players & Prominent Score */}
                  {state.players.length === 2 ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2">
                      <span
                        className={`flex min-w-0 items-center gap-1.5 truncate text-sm font-black ${
                          state.winnerId === state.players[0].player.id
                            ? 'text-amber-300'
                            : 'text-zinc-100'
                        }`}
                      >
                        {state.winnerId === state.players[0].player.id && (
                          <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        )}
                        <span className="truncate">{state.players[0].player.name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-lg font-black text-white tabular-nums">
                        {isMultiLegX01
                          ? `${state.players[0].stats.legsWon} : ${state.players[1].stats.legsWon}`
                          : bundle.match.mode === 'x01'
                            ? `${state.players[0].x01?.remaining ?? 0} : ${state.players[1].x01?.remaining ?? 0}`
                            : bundle.match.mode === 'cricket'
                              ? `${state.players[0].cricket?.points ?? 0} : ${state.players[1].cricket?.points ?? 0}`
                              : `${state.players[0].stats.atcProgress} : ${state.players[1].stats.atcProgress}`}
                      </span>
                      <span
                        className={`flex min-w-0 items-center justify-end gap-1.5 truncate text-sm font-black ${
                          state.winnerId === state.players[1].player.id
                            ? 'text-amber-300'
                            : 'text-zinc-100'
                        }`}
                      >
                        <span className="truncate">{state.players[1].player.name}</span>
                        {state.winnerId === state.players[1].player.id && (
                          <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {state.players.map((p) => {
                        const isWinner = state.winnerId === p.player.id;
                        return (
                          <span
                            key={p.player.id}
                            className={`inline-flex items-center gap-1 text-sm font-bold ${
                              isWinner ? 'text-amber-300' : 'text-zinc-100'
                            }`}
                          >
                            {isWinner && <Trophy className="h-3.5 w-3.5 text-amber-400" />}
                            <span>{p.player.name}</span>
                            {bundle.match.mode === 'x01' && (
                              <span className="font-mono text-xs font-normal text-zinc-400">
                                (Ø {p.stats.average3Dart.toFixed(1)})
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Footer: Compact stats */}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-400 tabular-nums">
                    <span className="text-zinc-200">
                      {state.totalRoundsPlayed}{' '}
                      {state.totalRoundsPlayed === 1 ? 'Runde' : 'Runden'}
                    </span>
                    {bundle.match.mode === 'x01' && (
                      <>
                        <span>Ø {topAvg.toFixed(1)}</span>
                        <span>Höchstpunktzahl {highVisit}</span>
                        {highCheckout > 0 && (
                          <span className="font-bold text-emerald-300">CO {highCheckout}</span>
                        )}
                      </>
                    )}
                    {bundle.match.mode === 'cricket' && <span>MPR {topMpr.toFixed(2)}</span>}
                  </div>
                </div>

                <ChevronRight className="h-5 w-5 shrink-0 text-zinc-500" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
