export type LiveNotificationPermission = NotificationPermission | 'unsupported';

export function getLiveNotificationPermission(): LiveNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestLiveNotificationPermission(): Promise<LiveNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export interface LiveNotificationPayload {
  matchId: string;
  hostName: string;
  modeLabel: string;
}

/**
 * Shows a native browser/PWA notification for a newly started public live match.
 * Clicking the notification opens BaDi Darts directly in TV Spectator mode (?watch=<matchId>).
 */
export async function showLiveMatchNotification(
  payload: LiveNotificationPayload
): Promise<boolean> {
  if (getLiveNotificationPermission() !== 'granted') return false;

  const title = 'BaDi Darts · LIVE';
  const body = `${payload.hostName} spielt grad ${payload.modeLabel} – jetzt Live zusehen!`;
  const watchUrl = `./?watch=${encodeURIComponent(payload.matchId)}`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: './icon-192.png',
          badge: './icon-192.png',
          tag: `badi-live-${payload.matchId}`,
          data: { url: watchUrl, matchId: payload.matchId },
        });
        return true;
      }
    }

    const notif = new Notification(title, {
      body,
      icon: './icon-192.png',
      tag: `badi-live-${payload.matchId}`,
    });
    notif.onclick = () => {
      window.focus();
      window.location.href = watchUrl;
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}
