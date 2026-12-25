import { History, Play, Users, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react';
import { isFirebaseConfigured } from '../services/firebase';

export type AppTab = 'play' | 'join' | 'history';

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  muted: boolean;
  onToggleMute: () => void;
  compact?: boolean;
  realtimeStatus?: string;
}

export function Header({
  activeTab,
  onTabChange,
  muted,
  onToggleMute,
  compact = false,
  realtimeStatus,
}: HeaderProps) {
  const isLive = isFirebaseConfigured && realtimeStatus === 'SUBSCRIBED';

  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <button
          type="button"
          onClick={() => onTabChange('play')}
          className="flex items-center gap-2 text-left focus:outline-none"
        >
          <img
            src="./logo.png"
            alt="BaDi Darts Logo"
            className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-emerald-500/40"
          />
          <div className="leading-tight">
            <span className="block text-sm font-black tracking-tight text-zinc-50 sm:text-base">
              BaDi Darts
            </span>
            {!compact && (
              <span className="hidden items-center gap-1 text-[10px] font-medium text-zinc-400 sm:flex">
                {isFirebaseConfigured ? (
                  <>
                    <Wifi className={`h-2.5 w-2.5 ${isLive ? 'text-emerald-400' : 'text-zinc-500'}`} />
                    {isLive ? 'Firebase Live' : 'Firestore verbunden'}
                  </>
                ) : (
                  <>
                    <WifiOff className="h-2.5 w-2.5 text-amber-400" />
                    Lokaler Modus (ohne Firebase)
                  </>
                )}
              </span>
            )}
          </div>
        </button>

        {!compact && (
          <nav className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1 ring-1 ring-zinc-800" aria-label="Navigation">
            <button
              type="button"
              onClick={() => onTabChange('play')}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition sm:px-3 ${
                activeTab === 'play'
                  ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Spielen</span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('join')}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition sm:px-3 ${
                activeTab === 'join'
                  ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Lobby</span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('history')}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition sm:px-3 ${
                activeTab === 'history'
                  ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>Historie</span>
            </button>
          </nav>
        )}

        <div className="flex items-center gap-1.5">
          {compact && (
            <span
              className={`flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${
                isLive
                  ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30'
                  : isFirebaseConfigured
                    ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                    : 'bg-zinc-800 text-zinc-400 ring-1 ring-zinc-700'
              }`}
              title={isFirebaseConfigured ? `Firestore: ${realtimeStatus}` : 'Lokal gespeichert'}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isLive ? 'bg-emerald-400 animate-pulse' : isFirebaseConfigured ? 'bg-amber-400' : 'bg-zinc-500'
                }`}
              />
              {isLive ? 'Live' : isFirebaseConfigured ? 'Sync' : 'Lokal'}
            </span>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Sprachausgabe aktivieren' : 'Sprachausgabe stummschalten'}
            title={muted ? 'Ton an' : 'Stumm'}
            className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${
              muted
                ? 'border-zinc-700 bg-zinc-900 text-zinc-500 hover:text-zinc-200'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
