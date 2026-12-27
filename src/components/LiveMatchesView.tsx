import { useEffect, useState } from 'react';
import { Eye, Play, Radio, RefreshCw, ShieldAlert } from 'lucide-react';
import { computeMatchState, formatMatchModeLabel, isMatchEffectivelyLive } from '../game/engine';
import { getCurrentDeviceUid } from '../services/access';
import { listMatchHistory } from '../services/repository';
import { unlockSpeech } from '../services/speech';
import type { MatchBundle } from '../types/darts';

interface LiveMatchesViewProps {
  onOpenMatch: (matchId: string, asSpectator: boolean) => void;
  onOpenDetail?: (bundle: MatchBundle) => void;
  onCreateMatch: () => void;
}

export function LiveMatchesView({
  onOpenMatch,
  onOpenDetail,
  onCreateMatch,
}: LiveMatchesViewProps) {
  const [items, setItems] = useState<MatchBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const deviceUid = getCurrentDeviceUid();

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listMatchHistory(40);
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live-Spiele konnten nicht geladen werden.');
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

  const liveMatches = items.filter((b) => {
    if (!isMatchEffectivelyLive(b.match, b.throws)) return false;
    return isMyDeviceMatch(b) || b.match.is_live_public !== false;
  });

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-3 py-4 pb-24 sm:px-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-white sm:text-2xl">
            <Radio className="h-5 w-5 text-emerald-400" />
            <span>Live-Matches</span>
          </h1>
          <p className="text-xs text-zinc-400">
            Öffentliche Live-Partien zum Zuschauen oder deine laufenden Spiele.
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

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading && liveMatches.length === 0 ? (
        <div className="glass-card rounded-2xl py-12 text-center text-sm text-zinc-400">
          Suche laufende Spiele...
        </div>
      ) : liveMatches.length === 0 ? (
        <div className="glass-card space-y-3 rounded-3xl px-4 py-12 text-center">
          <p className="text-sm font-semibold text-zinc-300">
            Aktuell läuft kein öffentliches Match.
          </p>
          <button
            type="button"
            onClick={onCreateMatch}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-400 px-5 text-sm font-black text-zinc-950 shadow-[0_0_20px_rgba(52,211,153,0.3)] active:scale-95"
          >
            <Play className="h-4 w-4 fill-current" />
            Jetzt Spiel erstellen
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {liveMatches.map((bundle) => {
            const state = computeMatchState(bundle.match, bundle.matchPlayers, bundle.throws);
            const mine = isMyDeviceMatch(bundle);
            return (
              <div
                key={bundle.match.id}
                className="glass-card flex flex-col justify-between gap-3 rounded-2xl border-emerald-400/25 p-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                      {bundle.match.status === 'lobby' ? 'Lobby' : 'Live'}
                    </span>
                    <span className="font-mono text-xs font-bold text-zinc-400">
                      Runde {state.currentRound} · {bundle.match.join_code}
                    </span>
                  </div>

                  <span className="block text-sm font-black text-white">
                    {formatMatchModeLabel(bundle.match)}
                  </span>

                  <div className="grid grid-cols-2 gap-2">
                    {state.players.map((p) => {
                      const isTurn = state.currentTurnPlayerId === p.player.id;
                      const score =
                        bundle.match.mode === 'x01'
                          ? p.x01?.remaining ?? 0
                          : bundle.match.mode === 'cricket'
                            ? p.cricket?.points ?? 0
                            : `${p.atc?.targetIndex ?? 0}/${p.atc?.totalTargets ?? 20}`;
                      return (
                        <div
                          key={p.player.id}
                          className={`flex items-center justify-between rounded-xl px-2.5 py-2 text-xs ${
                            isTurn
                              ? 'border border-emerald-400/45 bg-emerald-500/10'
                              : 'border border-white/10 bg-black/25'
                          }`}
                        >
                          <span className="truncate font-bold text-zinc-100">{p.player.name}</span>
                          <span className="font-mono text-base font-black text-white tabular-nums">
                            {score}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex gap-2">
                  {mine && (
                    <button
                      type="button"
                      onClick={() => {
                        unlockSpeech();
                        onOpenMatch(bundle.match.id, false);
                      }}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 text-xs font-black text-zinc-950 active:scale-[0.97]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Weiterspielen
                    </button>
                  )}
                  {(bundle.match.is_live_public !== false || mine) && (
                    <button
                      type="button"
                      onClick={() => {
                        unlockSpeech();
                        onOpenMatch(bundle.match.id, true);
                      }}
                      className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 text-xs font-black text-sky-200 active:scale-[0.97] ${
                        mine ? '' : 'flex-1'
                      }`}
                    >
                      <Eye className="h-4 w-4" />
                      Zuschauen (TV)
                    </button>
                  )}
                  {!mine && onOpenDetail && (
                    <button
                      type="button"
                      onClick={() => onOpenDetail(bundle)}
                      className="glass-key flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-3 text-xs font-bold text-amber-300 active:scale-[0.97]"
                      title="Details / Admin beenden"
                      aria-label="Details oder Admin-Beenden öffnen"
                    >
                      <ShieldAlert className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
