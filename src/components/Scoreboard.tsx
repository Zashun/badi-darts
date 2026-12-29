import { Bot, Trophy, Target, Sparkles } from 'lucide-react';
import { isBotPlayerId } from '../game/bot';
import { getCheckoutAlternatives } from '../game/checkouts';
import { CRICKET_TARGETS, formatDartLabel } from '../game/constants';
import { useAppSettings } from '../services/settings';
import type { CricketSettings, MatchState, X01Settings } from '../types/darts';

interface ScoreboardProps {
  matchState: MatchState;
}

function CricketMarkBadge({ marks }: { marks: number }) {
  if (marks <= 0) {
    return <span className="text-zinc-600">—</span>;
  }
  if (marks === 1) {
    return <span className="text-base font-black text-amber-300">/</span>;
  }
  if (marks === 2) {
    return <span className="text-base font-black text-sky-300">✕</span>;
  }
  return (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-emerald-400 text-[11px] font-black text-emerald-300">
      ○
    </span>
  );
}

export function Scoreboard({ matchState }: ScoreboardProps) {
  const [settings] = useAppSettings();
  const isArena = settings.theme === 'pro_arena';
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
      <div className="space-y-2.5">
        <div className={`grid gap-2 ${gridCols}`}>
          {players.map((p) => {
            const isActive = !matchState.isFinished && p.player.id === currentTurnPlayerId;
            const x = p.x01!;
            const showCheckout = x.checkoutSuggestion && x.checkoutSuggestion.length > 0;
            const lastText = x.lastVisitWasBust
              ? 'BUST'
              : x.lastVisitSum !== null
                ? String(x.lastVisitSum)
                : '—';

            return (
              <div
                key={p.player.id}
                className={`glass-card relative overflow-hidden p-2.5 transition-all sm:p-3 ${
                  isArena ? 'rounded-lg' : 'rounded-2xl'
                } ${
                  isActive
                    ? isArena
                      ? 'border-2 border-emerald-400 bg-zinc-900'
                      : 'border-emerald-400/70 bg-emerald-500/[0.08] shadow-[0_0_26px_rgba(16,185,129,0.24)]'
                    : isArena
                      ? 'border-zinc-800 bg-zinc-950'
                      : 'border-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {isBotPlayerId(p.player.id) ? (
                      <Bot className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                    ) : (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: p.player.avatar_color }}
                      />
                    )}
                    <span className="truncate text-xs font-bold text-zinc-100 sm:text-sm">
                      {p.player.name}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {isActive && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${
                          isBotPlayerId(p.player.id)
                            ? 'bg-cyan-400 text-zinc-950'
                            : 'bg-emerald-400 text-zinc-950'
                        }`}
                      >
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-950" />
                        {isBotPlayerId(p.player.id) ? 'Wirft' : 'Am Zug'}
                      </span>
                    )}
                    {x01Settings.legsToWin > 1 && (
                      <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 tabular-nums ring-1 ring-amber-400/30">
                        L{x.legsWon}/{x01Settings.legsToWin}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-1 flex items-baseline justify-between gap-1">
                  <span
                    className={`tabular-nums text-4xl font-black tracking-tight sm:text-5xl ${
                      isActive ? 'text-white' : 'text-zinc-200'
                    }`}
                  >
                    {x.remaining}
                  </span>
                  <div className="flex flex-col items-end gap-1 text-right leading-tight">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      <span className="inline-block rounded-md border border-white/10 bg-black/35 px-1.5 py-0.5 font-mono text-xs font-extrabold text-emerald-300 tabular-nums">
                        Ø {p.stats.average3Dart.toFixed(1)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs font-extrabold tabular-nums ${
                          x.lastVisitWasBust
                            ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/35'
                            : x.lastVisitSum !== null
                              ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/35'
                              : 'bg-white/[0.06] text-zinc-400 ring-1 ring-white/10'
                        }`}
                      >
                        <span className="font-sans text-[10px] font-semibold opacity-85">
                          Letzte:
                        </span>
                        {lastText}
                      </span>
                    </div>
                    <span className="block font-mono text-[10px] text-zinc-400 tabular-nums">
                      {p.stats.dartsThrown} Darts · {p.stats.totalPointsScored} Pkt
                    </span>
                  </div>
                </div>

                {/* Optional Double-In status flag */}
                {!x.hasOpened && (
                  <div className="mt-1.5 flex items-center border-t border-white/10 pt-1.5">
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                      Double In offen
                    </span>
                  </div>
                )}

                {/* Compact Live Checkout Suggestion per player card */}
                {showCheckout && !isActive && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-400">
                      CO:
                    </span>
                    {x.checkoutSuggestion!.map((step, idx) => (
                      <span
                        key={`${p.player.id}-co-${idx}`}
                        className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-emerald-300 ring-1 ring-emerald-400/35"
                      >
                        {step}
                      </span>
                    ))}
                  </div>
                )}

                {/* Active player's current 3 dart chips */}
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
                                : 'bg-white/10 text-white ring-1 ring-white/15'
                              : 'border border-dashed border-white/15 text-zinc-500'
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
          <div
            className={`glass-card px-3 py-2.5 ${
              isArena
                ? 'rounded-lg border-amber-400/70 bg-amber-500/10'
                : 'rounded-2xl border-emerald-400/55 bg-gradient-to-r from-emerald-500/20 via-emerald-500/10 to-teal-950/50 shadow-[0_0_24px_rgba(16,185,129,0.2)]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider ${
                  isArena ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                <Sparkles className={`h-3.5 w-3.5 ${isArena ? 'text-amber-400' : 'text-emerald-400'}`} />
                <span>
                  Checkout · {activePlayerState.player.name} · Rest{' '}
                  {activePlayerState.x01.remaining}
                </span>
              </div>
              <span className="rounded-md bg-black/35 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200 tabular-nums">
                {activeDartsLeft} {activeDartsLeft === 1 ? 'Dart' : 'Darts'}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {activeCheckoutRoutes[0].map((step, idx) => (
                <div key={`primary-co-${idx}`} className="flex items-center gap-1.5">
                  {idx > 0 && (
                    <span
                      className={`text-xs font-bold ${
                        isArena ? 'text-amber-400' : 'text-emerald-400/80'
                      }`}
                    >
                      →
                    </span>
                  )}
                  <span
                    className={`px-2.5 py-1 font-mono text-sm font-black text-zinc-950 shadow-sm sm:text-base ${
                      isArena ? 'rounded-md bg-amber-400' : 'rounded-lg bg-emerald-400'
                    }`}
                  >
                    {step}
                  </span>
                </div>
              ))}
            </div>

            {activeCheckoutRoutes.length > 1 && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-emerald-400/20 pt-1.5 text-[11px] text-zinc-200">
                <span className="font-bold text-zinc-400">Alternativ:</span>
                {activeCheckoutRoutes.slice(1).map((route, rIdx) => (
                  <span key={`alt-co-${rIdx}`} className="font-mono font-bold text-emerald-200">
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
      <div className="glass-card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            Cricket {cricketSettings.variant === 'cut_throat' ? '· Cut-Throat' : '· Standard'}
          </span>
          <div className="flex items-center gap-1">
            {[0, 1, 2].map((slot) => {
              const dart = currentVisitThrows[slot];
              return (
                <span
                  key={slot}
                  className="inline-flex h-5 min-w-[30px] items-center justify-center rounded bg-white/10 px-1 font-mono text-[10px] font-bold text-zinc-100"
                >
                  {dart ? formatDartLabel(dart.segment, dart.multiplier) : '·'}
                </span>
              );
            })}
          </div>
        </div>

        <table className="w-full table-fixed text-center">
          <thead>
            <tr className="border-b border-white/10 bg-black/25">
              <th className="w-14 py-1.5 text-[11px] font-bold text-zinc-400">Feld</th>
              {players.map((p) => {
                const isActive = !matchState.isFinished && p.player.id === currentTurnPlayerId;
                const lastPts = p.cricket?.lastVisitPoints ?? null;
                return (
                  <th
                    key={p.player.id}
                    className={`px-1 py-1.5 ${isActive ? 'bg-emerald-500/15' : ''}`}
                  >
                    <div className="flex flex-col items-center">
                      <span
                        className={`inline-flex items-center gap-1 truncate text-xs font-extrabold ${
                          isActive ? 'text-emerald-300' : 'text-zinc-200'
                        }`}
                      >
                        {isBotPlayerId(p.player.id) && (
                          <Bot className="h-3 w-3 shrink-0 text-cyan-300" />
                        )}
                        <span className="truncate">{p.player.name}</span>
                      </span>
                      <span className="tabular-nums text-sm font-black text-white">
                        {p.cricket?.points ?? 0}
                      </span>
                      <span className="font-mono text-[9px] font-bold text-zinc-400 tabular-nums">
                        Letzte: {lastPts !== null ? `+${lastPts}` : '—'}
                      </span>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {CRICKET_TARGETS.map((target) => {
              const isDead = cricketClosedByAll[target];
              return (
                <tr key={target} className={isDead ? 'bg-black/30 opacity-45' : ''}>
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
          atc.currentTarget === null
            ? 'FERTIG'
            : atc.currentTarget === 25
              ? 'BULL'
              : String(atc.currentTarget);

        return (
          <div
            key={p.player.id}
            className={`glass-card rounded-2xl p-2.5 transition-all ${
              isActive
                ? 'border-emerald-400/70 bg-emerald-500/[0.08] shadow-[0_0_22px_rgba(16,185,129,0.22)]'
                : 'border-white/10'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <div className="flex min-w-0 items-center gap-1.5">
                {isBotPlayerId(p.player.id) ? (
                  <Bot className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                ) : (
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: p.player.avatar_color }}
                  />
                )}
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
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="mt-1.5 block font-mono text-[10px] font-bold text-zinc-300 tabular-nums">
              Letzte: {atc.lastVisitHits !== null ? `${atc.lastVisitHits} Treffer` : '—'}
            </span>
          </div>
        );
      })}
    </div>
  );
}
