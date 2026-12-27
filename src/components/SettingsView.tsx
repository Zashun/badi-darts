import { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  RefreshCw,
  Smartphone,
  Sparkles,
  Sun,
  Volume2,
} from 'lucide-react';
import { triggerManualPwaCheck } from '../services/pwa';
import { useAppSettings } from '../services/settings';
import { playSoundEffect } from '../services/sounds';
import { announceTestPhrase } from '../services/speech';

function GlassToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex min-h-[58px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 px-3.5 py-2.5 transition hover:border-emerald-400/30">
      <div className="min-w-0">
        <span className="block text-sm font-bold text-zinc-100">{label}</span>
        <span className="block text-xs text-zinc-400">{description}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full border transition ${
          checked
            ? 'border-emerald-300/60 bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.45)]'
            : 'border-white/15 bg-white/10'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-0.5'
          }`}
        />
      </button>
    </label>
  );
}

export function SettingsView() {
  const [settings, updateSettings] = useAppSettings();
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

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

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-3 py-4 pb-24 sm:px-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white">Einstellungen</h1>
        <p className="text-xs text-zinc-400 sm:text-sm">
          Audio, Haptik, Darstellung und App-Status – wird automatisch auf diesem Gerät gespeichert.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Panel 1: Audio & Haptik */}
        <section className="glass-card space-y-3 rounded-3xl p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-300">
            <Volume2 className="h-4 w-4" />
            Audio &amp; Haptik
          </h2>

          <GlassToggleRow
            label="Deutscher Voice-Caller"
            description="Sagt jeden Wurf, Bust, 180 & Chat-Nachrichten an"
            checked={settings.voiceEnabled}
            onChange={(val) => updateSettings({ voiceEnabled: val })}
          />

          <GlassToggleRow
            label="Sound-Effekte"
            description="Dezente Töne für Treffer, 180, Bust & Checkout"
            checked={settings.soundEffectsEnabled}
            onChange={(val) => updateSettings({ soundEffectsEnabled: val })}
          />

          <GlassToggleRow
            label="Haptik-Feedback"
            description="Kurze Vibration bei Eingaben & Ereignissen"
            checked={settings.hapticsEnabled}
            onChange={(val) => updateSettings({ hapticsEnabled: val })}
          />

          <div className="rounded-2xl border border-white/10 bg-black/25 px-3.5 py-3">
            <div className="mb-2 flex items-center justify-between text-xs font-bold">
              <span className="text-zinc-200">Lautstärke</span>
              <span className="font-mono text-emerald-300 tabular-nums">
                {Math.round(settings.volume * 100)} %
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(e) => updateSettings({ volume: Number.parseFloat(e.target.value) })}
              className="w-full accent-emerald-400"
            />
            <button
              type="button"
              onClick={() => {
                playSoundEffect('ton80');
                announceTestPhrase();
              }}
              className="mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-xs font-black text-emerald-200 active:scale-[0.98]"
            >
              <Bell className="h-3.5 w-3.5" />
              Ton &amp; Sprache testen
            </button>
          </div>
        </section>

        {/* Panel 2: Darstellung & App */}
        <section className="glass-card space-y-3 rounded-3xl p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-300">
            <Sparkles className="h-4 w-4" />
            Darstellung &amp; App
          </h2>

          <GlassToggleRow
            label="Bildschirm wachhalten (Wake Lock)"
            description="Verhindert Abschalten während Match, Lobby & TV"
            checked={settings.wakeLockEnabled}
            onChange={(val) => updateSettings({ wakeLockEnabled: val })}
          />

          <GlassToggleRow
            label="Animationen / Pfeilflug"
            description="Animierte Darts & Glow-Effekte auf dem SVG-Board"
            checked={settings.animationsEnabled}
            onChange={(val) => updateSettings({ animationsEnabled: val })}
          />

          <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5 space-y-3">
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
              className="glass-key flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-xs font-bold text-zinc-100 active:scale-[0.98] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              {checkingUpdate ? 'Prüfe...' : 'Nach Update suchen'}
            </button>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            <Sun className="h-4 w-4 shrink-0 text-emerald-300" />
            <span>
              Theme: <strong>Glass &amp; Focus</strong> (optimiert für Handy, Tablet quer &amp; PC).
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
