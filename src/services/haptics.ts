import { getAppSettings } from './settings';

export type HapticKind = 'hit' | 'bonus' | 'ton80' | 'bust' | 'checkout' | 'undo';

export function triggerHaptic(kind: HapticKind): void {
  if (!getAppSettings().hapticsEnabled) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }

  try {
    switch (kind) {
      case 'hit':
        navigator.vibrate(25);
        break;
      case 'bonus':
        navigator.vibrate([30, 30, 50]);
        break;
      case 'ton80':
        navigator.vibrate([60, 40, 60, 40, 120]);
        break;
      case 'bust':
        navigator.vibrate([120, 60, 120]);
        break;
      case 'checkout':
        navigator.vibrate([80, 40, 80, 40, 160]);
        break;
      case 'undo':
        navigator.vibrate([20, 30, 20]);
        break;
    }
  } catch {
    // Ignore unsupported vibration errors silently
  }
}
