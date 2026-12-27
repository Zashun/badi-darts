import { ChevronLeft, Settings, Volume2, VolumeX } from 'lucide-react';
import { isFirebaseConfigured } from '../services/firebase';

export type AppTab = 'home' | 'setup' | 'join' | 'live' | 'history' | 'settings';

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
              className="flex min-h-[38px] items-center gap-0.5 rounded-xl border border-white/10 bg-white/5 px-2 text-xs font-bold text-zinc-200 transition hover:bg-white/10 active:scale-95"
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
              className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-emerald-400/40 sm:h-9 sm:w-9"
            />
            {!compact && (
              <span className="hidden text-sm font-black tracking-tight text-white sm:inline">
                BaDi Darts
              </span>
            )}
          </button>
        </div>

        {/* Center: Page Title */}
        <div className="min-w-0 flex-1 text-center">
          <span className="block truncate text-sm font-black tracking-tight text-zinc-50 sm:text-base">
            {title}
          </span>
        </div>

        {/* Right: Live Pill, Mute Toggle, Settings Shortcut */}
        <div className="flex items-center gap-1.5">
          <span
            className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider sm:flex ${
              isLive
                ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                : isFirebaseConfigured
                  ? 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-300/80'
                  : 'border border-white/10 bg-white/5 text-zinc-400'
            }`}
            title={isFirebaseConfigured ? `Firestore: ${realtimeStatus ?? 'bereit'}` : 'Lokaler Modus'}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isLive
                  ? 'animate-pulse bg-emerald-400'
                  : isFirebaseConfigured
                    ? 'bg-emerald-400/70'
                    : 'bg-zinc-500'
              }`}
            />
            {isLive ? 'Live' : isFirebaseConfigured ? 'Online' : 'Lokal'}
          </span>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Sprachausgabe aktivieren' : 'Sprachausgabe stummschalten'}
            title={muted ? 'Ton an' : 'Stumm'}
            className={`flex h-9 w-9 items-center justify-center rounded-xl border transition active:scale-95 sm:h-10 sm:w-10 ${
              muted
                ? 'border-white/10 bg-white/5 text-zinc-500 hover:text-zinc-200'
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
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/10 hover:text-white active:scale-95 sm:hidden"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
