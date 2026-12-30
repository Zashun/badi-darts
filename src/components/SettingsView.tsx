import { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Palette,
  RefreshCw,
  Smartphone,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  getLiveNotificationPermission,
  requestLiveNotificationPermission,
  showLiveMatchNotification,
  type LiveNotificationPermission,
} from '../services/notifications';
import { triggerManualPwaCheck } from '../services/pwa';
import { useAppSettings, type AppTheme } from '../services/settings';
import { playSoundEffect } from '../services/sounds';
import { announceTestPhrase, listGermanVoices } from '../services/speech';

function SettingsToggleRow({
  label,
  description,
  checked,
  onChange,
  isArena,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  isArena: boolean;
}) {
  return (
    <label
      className={`flex min-h-[58px] cursor-pointer items-center justify-between gap-3 border px-3.5 py-2.5 transition ${
        isArena
          ? 'rounded-lg border-zinc-800 bg-zinc-950 hover:border-emerald-400/50'
          : 'rounded-2xl border-white/10 bg-black/25 hover:border-emerald-400/30'
      }`}
    >
      <div className="min-w-0">
        <span className="block text-sm font-bold text-zinc-100">{label}</span>
        <span className="block text-xs text-zinc-400">{description}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full border p-0 transition ${
          checked
            ? isArena
              ? 'border-emerald-400 bg-emerald-400'
              : 'border-emerald-300/60 bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.45)]'
            : 'border-white/15 bg-white/10'
        }`}
      >
        <span
          className={`pointer-events-none absolute left-0.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </label>
  );
}

const THEME_OPTIONS: Array<{
  id: AppTheme;
  name: string;
  desc: string;
  swatchClass: string;
  accentClass: string;
}> = [
  {
    id: 'glass',
    name: 'Glass & Focus',
    desc: 'Teal-Emerald Milchglas',
    swatchClass: 'bg-gradient-to-br from-[#041214] via-[#072420] to-emerald-900',
    accentClass: 'bg-emerald-400',
  },
  {
    id: 'pro_arena',
    name: 'Pro-Arena (OLED)',
    desc: 'Tiefschwarz, Gold & Kontrast',
    swatchClass: 'bg-[#050708]',
    accentClass: 'bg-amber-400',
  },
];

export function SettingsView() {
  const [settings, updateSettings] = useAppSettings();
  const isArena = settings.theme === 'pro_arena';
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => listGermanVoices());
  const [notifPermission, setNotifPermission] = useState<LiveNotificationPermission>(() =>
    getLiveNotificationPermission()
  );
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

  const handleToggleLiveNotifications = async (next: boolean) => {
    setNotifFeedback(null);
    if (!next) {
      updateSettings({ liveNotificationsEnabled: false });
      return;
    }
    const perm = await requestLiveNotificationPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      updateSettings({ liveNotificationsEnabled: true });
      setNotifFeedback('Live-Benachrichtigungen aktiviert.');
    } else if (perm === 'denied') {
      updateSettings({ liveNotificationsEnabled: false });
      setNotifFeedback('Im Browser blockiert – bitte Benachrichtigungen in den Website-Einstellungen erlauben.');
    } else if (perm === 'unsupported') {
      // Still allow in-app live toast notifications even if OS Notification API is unavailable
      updateSettings({ liveNotificationsEnabled: true });
      setNotifFeedback('In-App Live-Banner aktiviert (Browser unterstützt keine System-Push-Meldungen).');
    } else {
      updateSettings({ liveNotificationsEnabled: false });
    }
  };

  useEffect(() => {
    const refresh = () => setVoices(listGermanVoices());
    refresh();
    const timer = window.setTimeout(refresh, 600);
    return () => window.clearTimeout(timer);
  }, []);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateStatus(null);
    const result = await triggerManualPwaCheck();
    setCheckingUpdate(false);
    if (result === 'updating') {
      setUpdateStatus('Update wird geladen...');
    } else if (result === 'up-to-date') {
      setUpdateStatus('PWA ist aktuell');
    } else {
      setUpdateStatus('Kein Service Worker aktiv (Dev-Modus)');
    }
  };

  const volumePercent = Math.round(settings.volume * 100);
  const isBoosted = settings.volume > 1.01;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-3 py-4 pb-24 sm:px-5">
      <div>
        <h1
          className={`text-2xl font-black text-white ${
            isArena ? 'uppercase tracking-wide' : 'tracking-tight'
          }`}
        >
          Einstellungen
        </h1>
        <p className="text-xs text-zinc-400 sm:text-sm">
          Design, Audio, Chat-Verhalten und App-Status – wird automatisch auf diesem Gerät gespeichert.
        </p>
      </div>

      {/* Design / Theme Switcher */}
      <section className={`glass-card space-y-3 p-4 sm:p-5 ${isArena ? 'rounded-lg' : 'rounded-3xl'}`}>
        <h2 className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-400">
          <Palette className="h-4 w-4" />
          Design / Theme
        </h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {THEME_OPTIONS.map((opt) => {
            const active = settings.theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettings({ theme: opt.id })}
                className={`flex min-h-[68px] items-center justify-between gap-3 border px-4 py-3 text-left transition active:scale-[0.99] ${
                  isArena ? 'rounded-lg' : 'rounded-2xl'
                } ${
                  active
                    ? opt.id === 'pro_arena'
                      ? 'border-amber-400/80 bg-amber-500/10 text-white'
                      : 'border-emerald-400/70 bg-emerald-500/15 text-white'
                    : isArena
                      ? 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
                      : 'border-white/10 bg-black/25 text-zinc-300 hover:border-white/25'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 ${opt.swatchClass}`}
                  >
                    <span className={`h-3 w-3 rounded-full ${opt.accentClass}`} />
                  </span>
                  <div>
                    <span
                      className={`block text-sm font-black ${
                        isArena ? 'uppercase tracking-wide' : ''
                      }`}
                    >
                      {opt.name}
                    </span>
                    <span className="block text-xs text-zinc-400">{opt.desc}</span>
                  </div>
                </div>
                {active && (
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-zinc-950 ${
                      opt.id === 'pro_arena' ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                  >
                    <Check className="h-4 w-4 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Panel 1: Audio & Haptik */}
        <section className={`glass-card space-y-3 p-4 sm:p-5 ${isArena ? 'rounded-lg' : 'rounded-3xl'}`}>
          <h2 className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-400">
            <Volume2 className="h-4 w-4" />
            Audio &amp; Haptik
          </h2>

          <SettingsToggleRow
            label="Voice-Caller"
            description="Studio-Ansagen für Würfe, Spielerwechsel & englische PDC-Specials"
            checked={settings.voiceEnabled}
            onChange={(val) => updateSettings({ voiceEnabled: val })}
            isArena={isArena}
          />

          <div
            className={`space-y-2 border px-3.5 py-2.5 ${
              isArena ? 'rounded-lg border-zinc-800 bg-zinc-950' : 'rounded-2xl border-white/10 bg-black/25'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span className="text-zinc-200">Ansage-Sprache</span>
              <span className="text-[10px] font-semibold text-amber-300">
                Specials (180/Bust/Game Shot) immer EN
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'de' as const, label: 'Deutsch' },
                { id: 'en' as const, label: 'English' },
              ]).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => updateSettings({ voiceLanguage: lang.id })}
                  className={`min-h-[42px] text-xs font-black transition ${
                    isArena ? 'rounded-lg uppercase tracking-wide' : 'rounded-xl'
                  } ${
                    settings.voiceLanguage === lang.id
                      ? 'bg-emerald-400 text-zinc-950'
                      : 'border border-white/10 bg-black/35 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div
            className={`space-y-1.5 border px-3.5 py-2.5 ${
              isArena ? 'rounded-lg border-zinc-800 bg-zinc-950' : 'rounded-2xl border-white/10 bg-black/25'
            }`}
          >
            <label className="block text-xs font-bold text-zinc-200">
              TTS-Worker URL (optional, Spielernamen-Cache)
            </label>
            <input
              type="url"
              value={settings.ttsWorkerUrl}
              onChange={(e) => updateSettings({ ttsWorkerUrl: e.target.value })}
              placeholder="https://badi-darts-tts.<name>.workers.dev"
              className={`min-h-[40px] w-full border px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none ${
                isArena
                  ? 'rounded-lg border-zinc-800 bg-zinc-900'
                  : 'rounded-xl border-white/10 bg-black/40'
              }`}
            />
            <p className="text-[10px] leading-snug text-zinc-400">
              Erzeugt neue Spielernamen 1× über deinen Cloudflare Worker und speichert sie dauerhaft
              lokal in IndexedDB.
            </p>
          </div>

          <SettingsToggleRow
            label="Live-Chat anzeigen"
            description="Eingehende Zuschauer-Nachrichten als Banner zeigen"
            checked={settings.chatDisplayEnabled}
            onChange={(val) => updateSettings({ chatDisplayEnabled: val })}
            isArena={isArena}
          />

          <SettingsToggleRow
            label="Live-Chat vorlesen"
            description="Zuschauer-Nachrichten laut vorlesen (unabhängig vom Caller)"
            checked={settings.chatVoiceEnabled}
            onChange={(val) => updateSettings({ chatVoiceEnabled: val })}
            isArena={isArena}
          />

          <SettingsToggleRow
            label="Sound-Effekte"
            description="Kräftige Töne für Treffer, 180, Bust & Checkout"
            checked={settings.soundEffectsEnabled}
            onChange={(val) => updateSettings({ soundEffectsEnabled: val })}
            isArena={isArena}
          />

          <SettingsToggleRow
            label="Haptik-Feedback"
            description="Kurze Vibration bei Eingaben & Ereignissen"
            checked={settings.hapticsEnabled}
            onChange={(val) => updateSettings({ hapticsEnabled: val })}
            isArena={isArena}
          />

          <div
            className={`border px-3.5 py-3 ${
              isArena ? 'rounded-lg border-zinc-800 bg-zinc-950' : 'rounded-2xl border-white/10 bg-black/25'
            }`}
          >
            <div className="mb-2 flex items-center justify-between text-xs font-bold">
              <span className="text-zinc-200">Lautstärke &amp; Boost</span>
              <span className="flex items-center gap-1.5">
                {isBoosted && (
                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-300 ring-1 ring-amber-400/40">
                    Boost
                  </span>
                )}
                <span className="font-mono text-emerald-300 tabular-nums">{volumePercent} %</span>
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={settings.volume}
              onChange={(e) => updateSettings({ volume: Number.parseFloat(e.target.value) })}
              className="w-full accent-emerald-400"
            />
            <p className="mt-1.5 text-[10px] leading-snug text-zinc-400">
              Bis 200 % verstärkt Sound-Effekte per Limiter. Die Sprachausgabe nutzt ab 100 % das
              Browser-Maximum – falls am Tablet leise, zusätzlich Medienlautstärke am Gerät erhöhen.
            </p>

            {voices.length > 1 && (
              <div className="mt-3">
                <label className="mb-1 block text-[11px] font-bold text-zinc-300">
                  Stimme (Deutsch)
                </label>
                <select
                  value={settings.preferredVoiceUri}
                  onChange={(e) => updateSettings({ preferredVoiceUri: e.target.value })}
                  className={`min-h-[40px] w-full border px-2.5 text-xs text-zinc-100 focus:border-emerald-400 focus:outline-none ${
                    isArena
                      ? 'rounded-lg border-zinc-800 bg-zinc-900'
                      : 'rounded-xl border-white/10 bg-black/40'
                  }`}
                >
                  <option value="">Automatisch (Beste deutsche Stimme)</option>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                playSoundEffect('ton80');
                announceTestPhrase();
              }}
              className={`mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 border border-emerald-400/40 bg-emerald-500/15 text-xs font-black text-emerald-200 active:scale-[0.98] ${
                isArena ? 'rounded-lg uppercase tracking-wide' : 'rounded-xl'
              }`}
            >
              <Bell className="h-3.5 w-3.5" />
              Ton &amp; Sprache testen
            </button>
          </div>
        </section>

        {/* Panel 2: Darstellung & App */}
        <section className={`glass-card space-y-3 p-4 sm:p-5 ${isArena ? 'rounded-lg' : 'rounded-3xl'}`}>
          <h2 className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-400">
            <Sparkles className="h-4 w-4" />
            Darstellung &amp; App
          </h2>

          <SettingsToggleRow
            label="Bildschirm wachhalten (Wake Lock)"
            description="Verhindert Abschalten während Match, Lobby & TV"
            checked={settings.wakeLockEnabled}
            onChange={(val) => updateSettings({ wakeLockEnabled: val })}
            isArena={isArena}
          />

          <SettingsToggleRow
            label="Animationen / Pfeilflug"
            description="Animierte Darts & Glow-Effekte auf dem SVG-Board"
            checked={settings.animationsEnabled}
            onChange={(val) => updateSettings({ animationsEnabled: val })}
            isArena={isArena}
          />

          <div
            className={`space-y-2.5 border p-3.5 ${
              isArena ? 'rounded-lg border-zinc-800 bg-zinc-950' : 'rounded-2xl border-white/10 bg-black/25'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
                  <BellRing className="h-4 w-4 text-emerald-400" />
                  Live-Match Benachrichtigung
                </span>
                <span className="block text-xs text-zinc-400">
                  Meldet „X spielt grad Modus – jetzt Live zusehen“ (nur bei öffentlichem Live-Match)
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.liveNotificationsEnabled}
                onClick={() => void handleToggleLiveNotifications(!settings.liveNotificationsEnabled)}
                className={`relative h-7 w-12 shrink-0 rounded-full border p-0 transition ${
                  settings.liveNotificationsEnabled
                    ? isArena
                      ? 'border-emerald-400 bg-emerald-400'
                      : 'border-emerald-300/60 bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.45)]'
                    : 'border-white/15 bg-white/10'
                }`}
              >
                <span
                  className={`pointer-events-none absolute left-0.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-white shadow transition-transform ${
                    settings.liveNotificationsEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            {notifFeedback && (
              <p className="text-[11px] font-semibold text-emerald-300">{notifFeedback}</p>
            )}
            <p className="text-[10px] leading-snug text-zinc-500">
              Aktiv solange BaDi Darts offen oder im Hintergrund-Tab läuft
              {notifPermission === 'denied' ? ' · Browser-Berechtigung aktuell blockiert' : ''}.
            </p>
            {settings.liveNotificationsEnabled && notifPermission === 'granted' && (
              <button
                type="button"
                onClick={() =>
                  void showLiveMatchNotification({
                    matchId: 'test',
                    hostName: 'Schnörk',
                    modeLabel: '501 Single In / Double Out',
                  })
                }
                className={`glass-key flex min-h-[38px] w-full items-center justify-center gap-1.5 text-xs font-bold text-zinc-200 active:scale-[0.98] ${
                  isArena ? 'rounded-lg' : 'rounded-xl'
                }`}
              >
                <Bell className="h-3.5 w-3.5 text-emerald-400" />
                Test-Benachrichtigung senden
              </button>
            )}
          </div>

          <div
            className={`space-y-3 border p-3.5 ${
              isArena ? 'rounded-lg border-zinc-800 bg-zinc-950' : 'rounded-2xl border-white/10 bg-black/25'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-emerald-400" />
                <div>
                  <span className="block text-sm font-bold text-zinc-100">App-Version / Cache</span>
                  <span className="block text-xs text-zinc-400">
                    {updateStatus ?? 'BaDi Darts PWA · Auto-Update aktiv'}
                  </span>
                </div>
              </div>
              {updateStatus === 'PWA ist aktuell' && (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              )}
            </div>
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={() => void handleCheckUpdate()}
              className={`glass-key flex min-h-[44px] w-full items-center justify-center gap-2 text-xs font-bold text-zinc-100 active:scale-[0.98] disabled:opacity-50 ${
                isArena ? 'rounded-lg uppercase tracking-wide' : 'rounded-xl'
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              {checkingUpdate ? 'Prüfe...' : 'Nach Update suchen'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
