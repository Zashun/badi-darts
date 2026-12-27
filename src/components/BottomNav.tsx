import { History, Home, Radio, Settings, Users } from 'lucide-react';
import type { AppTab } from './Header';

interface BottomNavProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  liveCount?: number;
}

const NAV_ITEMS: Array<{
  id: 'home' | 'join' | 'live' | 'history' | 'settings';
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'join', label: 'Beitreten', icon: Users },
  { id: 'live', label: 'Live', icon: Radio },
  { id: 'history', label: 'Historie', icon: History },
  { id: 'settings', label: 'Setup', icon: Settings },
];

export function BottomNav({ activeTab, onTabChange, liveCount = 0 }: BottomNavProps) {
  return (
    <nav
      aria-label="Hauptnavigation"
      className="glass-panel pb-safe fixed inset-x-0 bottom-0 z-30 border-x-0 border-b-0"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-5">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id || (id === 'home' && activeTab === 'setup');
          const showLiveDot = id === 'live' && liveCount > 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-bold transition active:scale-95 sm:text-[11px] ${
                isActive ? 'text-emerald-300' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isActive && (
                <span className="absolute inset-x-3 top-0 h-[2.5px] rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
              )}
              <span className="relative">
                <Icon className="h-5 w-5" />
                {showLiveDot && (
                  <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse" />
                )}
              </span>
              <span className="truncate">{id === 'settings' ? 'Einstellung.' : label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
