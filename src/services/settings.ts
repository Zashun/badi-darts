import { useEffect, useState } from 'react';

export type AppTheme = 'glass' | 'pro_arena';
export type VoiceLanguage = 'de' | 'en';

export interface AppSettings {
  theme: AppTheme;
  voiceEnabled: boolean;
  voiceLanguage: VoiceLanguage;
  ttsWorkerUrl: string;
  hapticsEnabled: boolean;
  soundEffectsEnabled: boolean;
  volume: number; // 0.0 .. 2.0 (1.0 = 100%, up to 200% boost for Web Audio SFX & studio voice)
  preferredVoiceUri: string;
  chatDisplayEnabled: boolean;
  chatVoiceEnabled: boolean;
  liveNotificationsEnabled: boolean;
  wakeLockEnabled: boolean;
  animationsEnabled: boolean;
}

const SETTINGS_KEY = 'badi_darts_settings_v1';
const LEGACY_MUTE_KEY = 'badi_darts_muted';
const ENV_TTS_WORKER_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_TTS_WORKER_URL
    ? String(import.meta.env.VITE_TTS_WORKER_URL)
    : '';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'glass',
  voiceEnabled: true,
  voiceLanguage: 'de',
  ttsWorkerUrl: ENV_TTS_WORKER_URL,
  hapticsEnabled: true,
  soundEffectsEnabled: true,
  volume: 1.0,
  preferredVoiceUri: '',
  chatDisplayEnabled: true,
  chatVoiceEnabled: true,
  liveNotificationsEnabled: false,
  wakeLockEnabled: true,
  animationsEnabled: true,
};

const listeners = new Set<() => void>();

export function applyThemeToDocument(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'pro_arena' ? '#050708' : '#041214');
  }
}

function readSettingsFromStorage(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return {
        theme: parsed.theme === 'pro_arena' ? 'pro_arena' : 'glass',
        voiceEnabled: parsed.voiceEnabled ?? DEFAULT_SETTINGS.voiceEnabled,
        voiceLanguage: parsed.voiceLanguage === 'en' ? 'en' : 'de',
        ttsWorkerUrl:
          typeof parsed.ttsWorkerUrl === 'string' && parsed.ttsWorkerUrl.trim()
            ? parsed.ttsWorkerUrl.trim()
            : ENV_TTS_WORKER_URL,
        hapticsEnabled: parsed.hapticsEnabled ?? DEFAULT_SETTINGS.hapticsEnabled,
        soundEffectsEnabled: parsed.soundEffectsEnabled ?? DEFAULT_SETTINGS.soundEffectsEnabled,
        volume:
          typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 2
            ? parsed.volume
            : DEFAULT_SETTINGS.volume,
        preferredVoiceUri:
          typeof parsed.preferredVoiceUri === 'string'
            ? parsed.preferredVoiceUri
            : DEFAULT_SETTINGS.preferredVoiceUri,
        chatDisplayEnabled: parsed.chatDisplayEnabled ?? DEFAULT_SETTINGS.chatDisplayEnabled,
        chatVoiceEnabled: parsed.chatVoiceEnabled ?? DEFAULT_SETTINGS.chatVoiceEnabled,
        liveNotificationsEnabled:
          parsed.liveNotificationsEnabled ?? DEFAULT_SETTINGS.liveNotificationsEnabled,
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
applyThemeToDocument(cachedSettings.theme);

export function getAppSettings(): AppSettings {
  return cachedSettings;
}

export function updateAppSettings(patch: Partial<AppSettings>): AppSettings {
  cachedSettings = { ...cachedSettings, ...patch };
  if (patch.theme !== undefined) {
    applyThemeToDocument(cachedSettings.theme);
  }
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
