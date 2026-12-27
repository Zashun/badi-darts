export interface PwaAutoUpdateCallbacks {
  isMatchActive: () => boolean;
  onUpdateReady: (applyUpdate: () => void) => void;
}

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Registers the service worker with automatic update detection.
 * - Outside an active match: activates immediately and reloads once.
 * - During an active match: notifies the UI so the user can update with one tap.
 */
export function registerPwaAutoUpdate(callbacks: PwaAutoUpdateCallbacks): () => void {
  if (!import.meta.env.PROD || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  let disposed = false;
  let reloading = false;
  let registration: ServiceWorkerRegistration | null = null;

  const activateWorker = (worker: ServiceWorker) => {
    worker.postMessage({ type: 'SKIP_WAITING' });
  };

  const handleWaitingWorker = (worker: ServiceWorker) => {
    if (disposed) return;
    if (!callbacks.isMatchActive()) {
      activateWorker(worker);
    } else {
      callbacks.onUpdateReady(() => activateWorker(worker));
    }
  };

  const onControllerChange = () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && registration) {
      registration.update().catch(() => {});
    }
  };

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const intervalId = window.setInterval(() => {
    if (registration) {
      registration.update().catch(() => {});
    }
  }, UPDATE_CHECK_INTERVAL_MS);

  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      if (disposed) return;
      registration = reg;

      if (reg.waiting && navigator.serviceWorker.controller) {
        handleWaitingWorker(reg.waiting);
      }

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            handleWaitingWorker(newWorker);
          }
        });
      });

      // Proactive check right after load
      reg.update().catch(() => {});
    })
    .catch(() => {
      // Ignore SW registration errors silently
    });

  return () => {
    disposed = true;
    window.clearInterval(intervalId);
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}

export async function triggerManualPwaCheck(): Promise<'updating' | 'up-to-date' | 'unsupported'> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return 'up-to-date';
    await reg.update();
    if (reg.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      return 'updating';
    }
    return 'up-to-date';
  } catch {
    return 'up-to-date';
  }
}
