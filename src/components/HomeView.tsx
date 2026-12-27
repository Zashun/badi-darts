import { ArrowRight, History, Plus, Radio, Users } from 'lucide-react';

interface HomeViewProps {
  onCreateMatch: () => void;
  onJoinLobby: () => void;
  onOpenLive: () => void;
  onOpenHistory: () => void;
  liveCount: number;
}

export function HomeView({
  onCreateMatch,
  onJoinLobby,
  onOpenLive,
  onOpenHistory,
  liveCount,
}: HomeViewProps) {
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-130px)] max-w-4xl flex-col justify-center px-4 py-6 pb-24">
      <div className="flex flex-col items-center text-center">
        <img
          src="./logo.png"
          alt="BaDi Darts"
          className="mb-4 h-24 w-24 rounded-3xl object-cover shadow-[0_0_40px_rgba(16,185,129,0.3)] ring-1 ring-emerald-400/40 sm:h-28 sm:w-28"
        />
        <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Glass &amp; Focus Scoreboard
        </span>
        <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
          Willkommen bei BaDi Darts
        </h1>
        <p className="mt-2 max-w-md text-sm text-zinc-400 sm:text-base">
          Modernes Dart-Scoreboard mit Live-Sync, SVG-Board, deutscher Sprachausgabe und TV-Zuschauermodus.
        </p>
      </div>

      {/* Hero Glass CTA: Spiel erstellen */}
      <button
        type="button"
        onClick={onCreateMatch}
        className="glass-card group mx-auto mt-7 flex w-full max-w-xl items-center justify-between gap-4 rounded-3xl border-emerald-400/50 bg-gradient-to-r from-emerald-500/20 via-emerald-500/12 to-teal-500/10 p-5 text-left shadow-[0_0_36px_rgba(16,185,129,0.22)] transition hover:border-emerald-300/70 hover:shadow-[0_0_44px_rgba(16,185,129,0.32)] active:scale-[0.985]"
      >
        <div className="flex items-center gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-400 text-zinc-950 shadow-[0_0_24px_rgba(52,211,153,0.45)] transition group-hover:scale-105">
            <Plus className="h-7 w-7 stroke-[3]" />
          </span>
          <div>
            <span className="block text-xl font-black tracking-tight text-white sm:text-2xl">
              Spiel erstellen
            </span>
            <span className="block text-xs font-medium text-emerald-200/80 sm:text-sm">
              Neues Match konfigurieren (X01, Cricket, Clock)
            </span>
          </div>
        </div>
        <ArrowRight className="h-6 w-6 shrink-0 text-emerald-300 transition group-hover:translate-x-1" />
      </button>

      {/* 3 Compact Glass Action Cards */}
      <div className="mx-auto mt-4 grid w-full max-w-xl grid-cols-1 gap-3 sm:max-w-3xl sm:grid-cols-3">
        <button
          type="button"
          onClick={onJoinLobby}
          className="glass-card flex min-h-[96px] flex-col items-start justify-between rounded-2xl p-4 text-left transition hover:border-emerald-400/40 hover:bg-white/10 active:scale-[0.98]"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30">
            <Users className="h-5 w-5" />
          </span>
          <div className="mt-3">
            <span className="block text-sm font-black text-white">Lobby beitreten</span>
            <span className="block text-[11px] text-zinc-400">Code oder QR-Link</span>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenLive}
          className="glass-card flex min-h-[96px] flex-col items-start justify-between rounded-2xl p-4 text-left transition hover:border-emerald-400/40 hover:bg-white/10 active:scale-[0.98]"
        >
          <div className="flex w-full items-center justify-between">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
              <Radio className="h-5 w-5" />
            </span>
            {liveCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-400/40">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                {liveCount} Live
              </span>
            )}
          </div>
          <div className="mt-3">
            <span className="block text-sm font-black text-white">Live-Zuschauer</span>
            <span className="block text-[11px] text-zinc-400">Laufende Matches ansehen</span>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenHistory}
          className="glass-card flex min-h-[96px] flex-col items-start justify-between rounded-2xl p-4 text-left transition hover:border-emerald-400/40 hover:bg-white/10 active:scale-[0.98]"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/30">
            <History className="h-5 w-5" />
          </span>
          <div className="mt-3">
            <span className="block text-sm font-black text-white">Historie</span>
            <span className="block text-[11px] text-zinc-400">Verlauf &amp; Statistiken</span>
          </div>
        </button>
      </div>
    </div>
  );
}
