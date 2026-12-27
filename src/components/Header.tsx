import { ChevronLeft, Settings, Volume2, VolumeX } from 'lucide-react';
import { isFirebaseConfigured } from '../services/firebase';
import { useAppSettings } from '../services/settings';

export type AppTab =
  | 'home'
  | 'setup'
  | 'training'
  | 'tournament'
  | 'join'
  | 'live'
  | 'history'
  | 'settings';

interface HeaderProps {
  title: string;
  showBack?: boolean;
  onBack?: () => void;
  onLogoClick: () => void;
  onOpenSettings?: () => void;
  muted: boolean;
  onToggleMute: () => void;
  compact?: boolean;
  realtimeStatus?: string;
}

export function Header({
  title,
  showBack = false,
  onBack,
  onLogoClick,
  onOpenSettings,
  muted,
  onToggleMute,
  compact = false,
  realtimeStatus,
}: HeaderProps) {
  const [settings] = useAppSettings();
  const isArena = settings.theme === 'pro_arena';
  const isLive = isFirebaseConfigured && realtimeStatus === 'SUBSCRIBED';

  return (
    <header className="glass-panel pt-safe sticky top-0 z-30 border-x-0 border-t-0">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-4">
        {/* Left: Back + Logo */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          {showBack && onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Zurück"
              className={`flex min-h-[38px] items-center gap-0.5 border px-2 text-xs font-bold text-zinc-200 transition active:scale-95 ${
                isArena
                  ? 'rounded-lg border-zinc-800 bg-zinc-900 uppercase tracking-wide hover:bg-zinc-800'
                  : 'rounded-xl border-white/10 bg-white/5 hover:bg-white/10'
              }`}
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Zurück</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogoClick}
            className="flex items-center gap-2 text-left focus:outline-none"
          >
            <img
              src="./logo.png"
              alt="BaDi Darts Logo"
              className={`h-8 w-8 shrink-0 rounded-lg object-cover sm:h-9 sm:w-9 ${
                isArena ? 'ring-1 ring-amber-400/50' : 'ring-1 ring-emerald-400/40'
              }`}
            />
            {!compact && (
              <div className="hidden leading-tight sm:block">
                <span
                  className={`block text-sm font-black text-white ${
                    isArena ? 'uppercase tracking-wide' : 'tracking-tight'
                  }`}
                >
                  BaDi Darts
                </span>
                {isArena && (
                  <span className="block text-[9px] font-bold uppercase tracking-[0.22em] text-amber-400">
                    PRO SCOREBOARD
                  </span>
                )}
              </div>
            )}
          </button>
        </div>

        {/* Center: Page Title */}
        <div className="min-w-0 flex-1 text-center">
          <span
            className={`block truncate text-sm font-black text-zinc-50 sm:text-base ${
              isArena ? 'uppercase tracking-wide' : 'tracking-tight'
            }`}
          >
            {title}
          </span>
        </div>

        {/* Right: Live Pill, Mute Toggle, Settings Shortcut */}
        <div className="flex items-center gap-1.5">
          <span
            className={`hidden items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider sm:flex ${
              isArena ? 'rounded-md' : 'rounded-full'
            } ${
              isLive
                ? isArena
                  ? 'border border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                  : 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                : isFirebaseConfigured
                  ? isArena
                    ? 'border border-emerald-500/40 bg-zinc-900 text-emerald-300'
                    : 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-300/80'
                  : isArena
                    ? 'border border-zinc-800 bg-zinc-900 text-zinc-400'
                    : 'border border-white/10 bg-white/5 text-zinc-400'
            }`}
            title={isFirebaseConfigured ? `Firestore: ${realtimeStatus ?? 'bereit'}` : 'Lokaler Modus'}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isLive
                  ? 'animate-pulse bg-emerald-400'
                  : isFirebaseConfigured
                    ? 'bg-emerald-400/80'
                    : 'bg-zinc-500'
              }`}
            />
            {isArena
              ? isLive
                ? 'LIVE · SYNC'
                : isFirebaseConfigured
                  ? 'ONLINE · LIVE-SYNC'
                  : 'LOKAL'
              : isLive
                ? 'Live'
                : isFirebaseConfigured
                  ? 'Online'
                  : 'Lokal'}
          </span>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Sprachausgabe aktivieren' : 'Sprachausgabe stummschalten'}
            title={muted ? 'Ton an' : 'Stumm'}
            className={`flex h-9 w-9 items-center justify-center border transition active:scale-95 sm:h-10 sm:w-10 ${
              isArena ? 'rounded-lg' : 'rounded-xl'
            } ${
              muted
                ? isArena
                  ? 'border-zinc-800 bg-zinc-900 text-zinc-500 hover:text-zinc-200'
                  : 'border-white/10 bg-white/5 text-zinc-500 hover:text-zinc-200'
                : isArena
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.18)]'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {!compact && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Einstellungen"
              title="Einstellungen"
              className={`flex h-9 w-9 items-center justify-center border text-zinc-300 transition hover:text-white active:scale-95 ${
                isArena
                  ? 'rounded-lg border-zinc-800 bg-zinc-900 hover:bg-zinc-800 sm:h-10 sm:w-10'
                  : 'rounded-xl border-white/10 bg-white/5 hover:bg-white/10 sm:hidden'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
