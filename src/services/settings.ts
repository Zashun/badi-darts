import { useEffect, useState } from 'react';

export interface AppSettings {
  voiceEnabled: boolean;
  hapticsEnabled: boolean;
  soundEffectsEnabled: boolean;
  volume: number; // 0.0 .. 1.0
  wakeLockEnabled: boolean;
  animationsEnabled: boolean;
}

const SETTINGS_KEY = 'badi_darts_settings_v1';
const LEGACY_MUTE_KEY = 'badi_darts_muted';

const DEFAULT_SETTINGS: AppSettings = {
  voiceEnabled: true,
  hapticsEnabled: true,
  soundEffectsEnabled: true,
  volume: 0.85,
  wakeLockEnabled: true,
  animationsEnabled: true,
};

const listeners = new Set<() => void>();

function readSettingsFromStorage(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return {
        voiceEnabled: parsed.voiceEnabled ?? DEFAULT_SETTINGS.voiceEnabled,
        hapticsEnabled: parsed.hapticsEnabled ?? DEFAULT_SETTINGS.hapticsEnabled,
        soundEffectsEnabled: parsed.soundEffectsEnabled ?? DEFAULT_SETTINGS.soundEffectsEnabled,
        volume:
          typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1
            ? parsed.volume
            : DEFAULT_SETTINGS.volume,
        wakeLockEnabled: parsed.wakeLockEnabled ?? DEFAULT_SETTINGS.wakeLockEnabled,
        animationsEnabled: parsed.animationsEnabled ?? DEFAULT_SETTINGS.animationsEnabled,
      };
    }
    const legacyMuted = window.localStorage.getItem(LEGACY_MUTE_KEY);
    if (legacyMuted === 'true') {
      return { ...DEFAULT_SETTINGS, voiceEnabled: false };
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_SETTINGS;
}

let cachedSettings: AppSettings = readSettingsFromStorage();

export function getAppSettings(): AppSettings {
  return cachedSettings;
}

export function updateAppSettings(patch: Partial<AppSettings>): AppSettings {
  cachedSettings = { ...cachedSettings, ...patch };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(cachedSettings));
      window.localStorage.setItem(LEGACY_MUTE_KEY, cachedSettings.voiceEnabled ? 'false' : 'true');
    } catch {
      // Ignore storage errors
    }
  }
  listeners.forEach((fn) => fn());
  return cachedSettings;
}

export function useAppSettings(): [AppSettings, (patch: Partial<AppSettings>) => void] {
  const [settings, setSettings] = useState<AppSettings>(() => getAppSettings());

  useEffect(() => {
    const onChange = () => setSettings(getAppSettings());
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  return [settings, updateAppSettings];
}
