import { ArrowLeft, Eye, Trophy } from 'lucide-react';
import { formatDartLabel } from '../game/constants';
import { computeMatchState, formatMatchModeLabel } from '../game/engine';
import type { MatchBundle } from '../types/darts';

interface MatchDetailViewProps {
  bundle: MatchBundle;
  onBack: () => void;
  onOpenLive: (matchId: string, asSpectator: boolean) => void;
}

export function MatchDetailView({ bundle, onBack, onOpenLive }: MatchDetailViewProps) {
  const state = computeMatchState(bundle.match, bundle.matchPlayers, bundle.throws);
  const isOngoing = bundle.match.status === 'playing' || bundle.match.status === 'lobby';

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-3 py-4 pb-20">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-[42px] items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-zinc-400 hover:bg-zinc-900 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Zur Historie
        </button>

        {isOngoing && (
          <button
            type="button"
            onClick={() => onOpenLive(bundle.match.id, true)}
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-500/20 px-3 text-xs font-bold text-sky-300 ring-1 ring-sky-500/40"
          >
            <Eye className="h-4 w-4" />
            Live verfolgen
          </button>
        )}
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              {formatMatchModeLabel(bundle.match)}
            </span>
            <h1 className="text-xl font-black text-white">
              {state.winnerName ? `${state.winnerName} gewinnt` : 'Laufendes Match'}
            </h1>
          </div>
          <span className="rounded-lg bg-zinc-950 px-2.5 py-1 font-mono text-xs font-bold text-zinc-400 ring-1 ring-zinc-800">
            Code: {bundle.match.join_code}
          </span>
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
                        <span className="block text-[10px] text-zinc-500">Max Aufn.</span>
                        <span className="font-bold text-zinc-100">{p.stats.highestVisit}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500">High CO</span>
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

      {/* Throw-by-throw log */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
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
  );
}
