import { useEffect, useState } from 'react';

/**
 * Keeps the screen awake while `enabled` is true (active match, lobby, or TV spectator).
 * Automatically re-acquires the lock when returning to the tab (`visibilitychange`).
 */
export function useWakeLock(enabled: boolean): { isSupported: boolean; isActive: boolean } {
  const isSupported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function';

  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    if (!enabled || !isSupported) {
      setIsActive(false);
      return;
    }

    let cancelled = false;
    let sentinel: WakeLockSentinel | null = null;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          await lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        setIsActive(true);
        lock.addEventListener('release', () => {
          if (!cancelled) setIsActive(false);
        });
      } catch {
        if (!cancelled) setIsActive(false);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      setIsActive(false);
      if (sentinel && !sentinel.released) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [enabled, isSupported]);

  return { isSupported, isActive };
}
