import { useEffect, useState } from 'react';
import { ChevronRight, RefreshCw, Trophy } from 'lucide-react';
import { computeMatchState, formatMatchModeLabel } from '../game/engine';
import { listMatchHistory } from '../services/repository';
import type { MatchBundle } from '../types/darts';

interface HistoryViewProps {
  onSelectMatch: (bundle: MatchBundle) => void;
}

export function HistoryView({ onSelectMatch }: HistoryViewProps) {
  const [items, setItems] = useState<MatchBundle[]>([]);
  const [filter, setFilter] = useState<'all' | 'live' | 'finished'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
    load();
  }, []);

  const filtered = items.filter((b) => {
    if (filter === 'live') return b.match.status === 'playing' || b.match.status === 'lobby';
    if (filter === 'finished') return b.match.status === 'finished';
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
    <div className="mx-auto max-w-3xl space-y-4 px-3 py-4 pb-20">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black text-white sm:text-2xl">Öffentliche Historie</h1>
          <p className="text-xs text-zinc-400">Alle laufenden und beendeten BaDi Darts Spiele.</p>
        </div>
        <button
          type="button"
          onClick={load}
          className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-bold text-zinc-300 hover:bg-zinc-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Aktualisieren
        </button>
      </div>

      {/* Filter pills */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-zinc-900 p-1 ring-1 ring-zinc-800">
        {([
          { id: 'all', label: 'Alle' },
          { id: 'live', label: 'Live / Offen' },
          { id: 'finished', label: 'Beendet' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
              filter === tab.id ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="py-12 text-center text-sm text-zinc-500">Lade Spiele...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 py-12 text-center text-sm text-zinc-500">
          Keine Spiele in dieser Ansicht gefunden.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((bundle) => {
            const state = computeMatchState(bundle.match, bundle.matchPlayers, bundle.throws);
            const isLive = bundle.match.status === 'playing' || bundle.match.status === 'lobby';
            const topAvg = Math.max(0, ...state.players.map((p) => p.stats.average3Dart));
            const highVisit = Math.max(0, ...state.players.map((p) => p.stats.highestVisit));
            const highCheckout = Math.max(0, ...state.players.map((p) => p.stats.highestCheckout));

            return (
              <button
                key={bundle.match.id}
                type="button"
                onClick={() => onSelectMatch(bundle)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5 text-left transition hover:border-zinc-700 hover:bg-zinc-900 active:scale-[0.99]"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-emerald-400">
                      {formatMatchModeLabel(bundle.match)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        isLive
                          ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/30'
                          : bundle.match.status === 'finished' && !state.winnerId
                            ? 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30'
                            : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {bundle.match.status === 'lobby'
                        ? 'Lobby · Öffnen'
                        : bundle.match.status === 'playing'
                          ? 'Live · Einsteigen'
                          : state.winnerId
                            ? 'Beendet'
                            : 'Abgebrochen'}
                    </span>
                    <span className="text-[11px] text-zinc-500">{formatDate(bundle.match.created_at)}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {state.players.map((p) => {
                      const isWinner = state.winnerId === p.player.id;
                      return (
                        <span
                          key={p.player.id}
                          className={`inline-flex items-center gap-1 text-sm font-bold ${
                            isWinner ? 'text-amber-300' : 'text-zinc-200'
                          }`}
                        >
                          {isWinner && <Trophy className="h-3.5 w-3.5 text-amber-400" />}
                          <span>{p.player.name}</span>
                          {bundle.match.mode === 'x01' && (
                            <span className="font-mono text-xs font-normal text-zinc-400">
                              ({p.stats.average3Dart.toFixed(1)})
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>

                  {bundle.match.mode === 'x01' && (
                    <div className="flex flex-wrap gap-3 font-mono text-[11px] text-zinc-400 tabular-nums">
                      <span>Max Ø {topAvg.toFixed(1)}</span>
                      <span>Höchste Aufn. {highVisit}</span>
                      {highCheckout > 0 && (
                        <span className="text-emerald-400">High CO {highCheckout}</span>
                      )}
                    </div>
                  )}
                </div>

                <ChevronRight className="h-5 w-5 shrink-0 text-zinc-600" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
