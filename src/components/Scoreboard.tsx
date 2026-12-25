import { Trophy, Target, Sparkles } from 'lucide-react';
import { getCheckoutAlternatives } from '../game/checkouts';
import { CRICKET_TARGETS, formatDartLabel } from '../game/constants';
import type { CricketSettings, MatchState, X01Settings } from '../types/darts';

interface ScoreboardProps {
  matchState: MatchState;
}

function CricketMarkBadge({ marks }: { marks: number }) {
  if (marks <= 0) {
    return <span className="text-zinc-700">—</span>;
  }
  if (marks === 1) {
    return <span className="text-base font-black text-amber-300">/</span>;
  }
  if (marks === 2) {
    return <span className="text-base font-black text-sky-300">✕</span>;
  }
  return (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-emerald-400 text-[11px] font-black text-emerald-400">
      ○
    </span>
  );
}

export function Scoreboard({ matchState }: ScoreboardProps) {
  const { match, players, currentTurnPlayerId, currentVisitThrows, cricketClosedByAll } = matchState;

  if (match.mode === 'x01') {
    const x01Settings = match.settings as X01Settings;
    const gridCols =
      players.length === 1
        ? 'grid-cols-1'
        : players.length === 2
          ? 'grid-cols-2'
          : players.length === 3
            ? 'grid-cols-3'
            : 'grid-cols-2 sm:grid-cols-4';

    const activePlayerState = players.find((p) => p.player.id === currentTurnPlayerId);
    const activeDartsLeft = (4 - matchState.currentDartIndex) as 1 | 2 | 3;
    const activeCheckoutRoutes =
      !matchState.isFinished &&
      match.status !== 'finished' &&
      activePlayerState?.x01 &&
      (activePlayerState.x01.hasOpened || x01Settings.inMode === 'single')
        ? getCheckoutAlternatives(
            activePlayerState.x01.remaining,
            activeDartsLeft,
            x01Settings.outMode
          )
        : [];

    return (
      <div className="space-y-2">
        <div className={`grid gap-2 ${gridCols}`}>
          {players.map((p) => {
            const isActive = !matchState.isFinished && p.player.id === currentTurnPlayerId;
            const x = p.x01!;
            const showCheckout = x.checkoutSuggestion && x.checkoutSuggestion.length > 0;

            return (
              <div
                key={p.player.id}
                className={`relative overflow-hidden rounded-2xl border p-2.5 transition-all sm:p-3 ${
                  isActive
                    ? 'border-emerald-400/80 bg-zinc-900 shadow-[0_0_24px_rgba(16,185,129,0.22)]'
                    : 'border-zinc-800 bg-zinc-900/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: p.player.avatar_color }}
                    />
                    <span className="truncate text-xs font-bold text-zinc-100 sm:text-sm">
                      {p.player.name}
                    </span>
                  </div>
                  {x01Settings.legsToWin > 1 && (
                    <span className="shrink-0 rounded-md bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 tabular-nums">
                      L{x.legsWon}/{x01Settings.legsToWin}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex items-baseline justify-between gap-1">
                  <span
                    className={`tabular-nums text-4xl font-black tracking-tight sm:text-5xl ${
                      isActive ? 'text-white' : 'text-zinc-300'
                    }`}
                  >
                    {x.remaining}
                  </span>
                  <div className="text-right leading-tight">
                    <span className="inline-block rounded-md bg-zinc-950/90 px-1.5 py-0.5 font-mono text-xs font-extrabold text-emerald-300 ring-1 ring-zinc-800 tabular-nums">
                      Ø {p.stats.average3Dart.toFixed(1)}
                    </span>
                    <span className="mt-0.5 block font-mono text-[10px] text-zinc-400 tabular-nums">
                      {p.stats.dartsThrown} Darts
                    </span>
                    {!x.hasOpened && (
                      <span className="mt-0.5 inline-block rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                        DI offen
                      </span>
                    )}
                    {x.lastVisitWasBust && (
                      <span className="mt-0.5 inline-block rounded bg-rose-500/20 px-1 text-[9px] font-bold text-rose-300">
                        BUST
                      </span>
                    )}
                  </div>
                </div>

                {/* Live Checkout Suggestion */}
                {showCheckout && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-400">
                      CO:
                    </span>
                    {x.checkoutSuggestion!.map((step, idx) => (
                      <span
                        key={`${p.player.id}-co-${idx}`}
                        className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-emerald-300 ring-1 ring-emerald-500/40"
                      >
                        {step}
                      </span>
                    ))}
                  </div>
                )}

                {/* Active player's current 3 darts */}
                {isActive && (
                  <div className="mt-2 flex items-center gap-1">
                    {[0, 1, 2].map((slot) => {
                      const dart = currentVisitThrows[slot];
                      return (
                        <div
                          key={slot}
                          className={`flex h-6 flex-1 items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                            dart
                              ? dart.is_bust
                                ? 'bg-rose-500/25 text-rose-300 ring-1 ring-rose-500/40'
                                : 'bg-zinc-800 text-zinc-100 ring-1 ring-zinc-700'
                              : 'border border-dashed border-zinc-700/80 text-zinc-600'
                          }`}
                        >
                          {dart ? formatDartLabel(dart.segment, dart.multiplier) : '•'}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Prominent Checkout Recommendation Banner for active player */}
        {activeCheckoutRoutes.length > 0 && activePlayerState?.x01 && (
          <div className="rounded-2xl border border-emerald-400/60 bg-gradient-to-r from-emerald-500/15 via-emerald-500/10 to-zinc-900/90 px-3 py-2.5 shadow-[0_0_24px_rgba(16,185,129,0.16)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-300">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                <span>
                  Checkout · {activePlayerState.player.name} · Rest {activePlayerState.x01.remaining}
                </span>
              </div>
              <span className="rounded-md bg-zinc-950/70 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300 tabular-nums">
                {activeDartsLeft} {activeDartsLeft === 1 ? 'Dart' : 'Darts'}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {activeCheckoutRoutes[0].map((step, idx) => (
                <div key={`primary-co-${idx}`} className="flex items-center gap-1.5">
                  {idx > 0 && <span className="text-xs font-bold text-emerald-500/80">→</span>}
                  <span className="rounded-lg bg-emerald-500 px-2.5 py-1 font-mono text-sm font-black text-zinc-950 shadow-sm sm:text-base">
                    {step}
                  </span>
                </div>
              ))}
            </div>

            {activeCheckoutRoutes.length > 1 && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-emerald-500/20 pt-1.5 text-[11px] text-zinc-300">
                <span className="font-bold text-zinc-400">Alternativ:</span>
                {activeCheckoutRoutes.slice(1).map((route, rIdx) => (
                  <span key={`alt-co-${rIdx}`} className="font-mono font-bold text-emerald-200/90">
                    {route.join(' → ')}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (match.mode === 'cricket') {
    const cricketSettings = match.settings as CricketSettings;
    return (
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/90">
        <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Cricket {cricketSettings.variant === 'cut_throat' ? '· Cut-Throat' : '· Standard'}
          </span>
          <div className="flex items-center gap-1">
            {[0, 1, 2].map((slot) => {
              const dart = currentVisitThrows[slot];
              return (
                <span
                  key={slot}
                  className="inline-flex h-5 min-w-[30px] items-center justify-center rounded bg-zinc-800 px-1 font-mono text-[10px] font-bold text-zinc-200"
                >
                  {dart ? formatDartLabel(dart.segment, dart.multiplier) : '·'}
                </span>
              );
            })}
          </div>
        </div>

        <table className="w-full table-fixed text-center">
          <thead>
            <tr className="border-b border-zinc-800/80 bg-zinc-950/60">
              <th className="w-14 py-1.5 text-[11px] font-bold text-zinc-500">Feld</th>
              {players.map((p) => {
                const isActive = !matchState.isFinished && p.player.id === currentTurnPlayerId;
                return (
                  <th
                    key={p.player.id}
                    className={`px-1 py-1.5 ${isActive ? 'bg-emerald-500/10' : ''}`}
                  >
                    <div className="flex flex-col items-center">
                      <span
                        className={`truncate text-xs font-extrabold ${
                          isActive ? 'text-emerald-300' : 'text-zinc-200'
                        }`}
                      >
                        {p.player.name}
                      </span>
                      <span className="tabular-nums text-sm font-black text-white">
                        {p.cricket?.points ?? 0}
                      </span>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {CRICKET_TARGETS.map((target) => {
              const isDead = cricketClosedByAll[target];
              return (
                <tr key={target} className={isDead ? 'bg-zinc-950/50 opacity-45' : ''}>
                  <td className="py-1 text-xs font-black text-zinc-200 tabular-nums">
                    {target === 25 ? 'BULL' : target}
                  </td>
                  {players.map((p) => {
                    const isActive = !matchState.isFinished && p.player.id === currentTurnPlayerId;
                    const marks = p.cricket?.marks[target] ?? 0;
                    return (
                      <td
                        key={`${target}-${p.player.id}`}
                        className={`py-1 ${isActive ? 'bg-emerald-500/10' : ''}`}
                      >
                        <CricketMarkBadge marks={marks} />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  // Around the Clock
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {players.map((p) => {
        const isActive = !matchState.isFinished && p.player.id === currentTurnPlayerId;
        const atc = p.atc!;
        const progressPct = Math.round((atc.targetIndex / atc.totalTargets) * 100);
        const targetText =
          atc.currentTarget === null ? 'FERTIG' : atc.currentTarget === 25 ? 'BULL' : String(atc.currentTarget);

        return (
          <div
            key={p.player.id}
            className={`rounded-2xl border p-2.5 transition-all ${
              isActive
                ? 'border-emerald-400/80 bg-zinc-900 shadow-[0_0_20px_rgba(16,185,129,0.2)]'
                : 'border-zinc-800 bg-zinc-900/70'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: p.player.avatar_color }}
                />
                <span className="truncate text-xs font-bold text-zinc-100">{p.player.name}</span>
              </div>
              {atc.currentTarget === null ? (
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Target className="h-3.5 w-3.5 text-emerald-400" />
              )}
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="tabular-nums text-3xl font-black text-white">{targetText}</span>
              <span className="tabular-nums text-[11px] font-semibold text-zinc-400">
                {atc.targetIndex}/{atc.totalTargets}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
