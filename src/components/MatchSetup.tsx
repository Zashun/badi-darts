import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  MonitorSmartphone,
  Plus,
  Smartphone,
  Trash2,
  Users,
} from 'lucide-react';
import {
  BOT_DEFAULT_AVERAGE,
  BOT_DYNAMICS_OPTIONS,
  BOT_MAX_AVERAGE,
  BOT_MIN_AVERAGE,
  BOT_PRESETS,
  createBotPlayer,
  getBotDifficultyLabel,
  getBotDynamics,
  getBotDynamicsLabel,
  isBotPlayerId,
  type BotDynamics,
} from '../game/bot';
import { AVATAR_COLORS } from '../game/constants';
import { createMatch, createPlayer, listPlayers } from '../services/repository';
import { useAppSettings } from '../services/settings';
import { unlockSpeech } from '../services/speech';
import type {
  AroundTheClockSettings,
  CricketSettings,
  GameMode,
  MatchBundle,
  MatchSettings,
  Player,
  X01Settings,
} from '../types/darts';

interface MatchSetupProps {
  currentLocalPlayerId: string | null;
  onLocalPlayerSelected: (playerId: string) => void;
  onMatchCreated: (bundle: MatchBundle) => void;
}

const BEST_OF_OPTIONS: Array<{ legsToWin: 1 | 2 | 3 | 4; label: string }> = [
  { legsToWin: 1, label: 'Best of 1' },
  { legsToWin: 2, label: 'Best of 3' },
  { legsToWin: 3, label: 'Best of 5' },
  { legsToWin: 4, label: 'Best of 7' },
];

export function MatchSetup({
  currentLocalPlayerId,
  onLocalPlayerSelected,
  onMatchCreated,
}: MatchSetupProps) {
  const [appSettings] = useAppSettings();
  const isArena = appSettings.theme === 'pro_arena';
  const [mode, setMode] = useState<GameMode>('x01');
  const [isSingleDevice, setIsSingleDevice] = useState(true);

  // X01 settings
  const [startScore, setStartScore] = useState<301 | 501 | 701>(501);
  const [inMode, setInMode] = useState<'single' | 'double'>('single');
  const [outMode, setOutMode] = useState<'single' | 'double' | 'master'>('double');
  const [legsToWin, setLegsToWin] = useState<1 | 2 | 3 | 4>(1);

  // Cricket settings
  const [cricketVariant, setCricketVariant] = useState<'standard' | 'cut_throat'>('standard');

  // Around the Clock settings
  const [includeBull, setIncludeBull] = useState(true);

  // Live / Privacy / Chat settings
  const [isLivePublic, setIsLivePublic] = useState(true);
  const [isHistoryPublic, setIsHistoryPublic] = useState(true);
  const [chatEnabled, setChatEnabled] = useState(true);

  // Players
  const [dbPlayers, setDbPlayers] = useState<Player[]>([]);
  const [selectedPlayers, setSelectedPlayers] = useState<Player[]>([]);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(AVATAR_COLORS[0]);
  const [loadingPlayers, setLoadingPlayers] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBotPicker, setShowBotPicker] = useState(false);
  const [botAverage, setBotAverage] = useState<number>(BOT_DEFAULT_AVERAGE);
  const [botDynamics, setBotDynamics] = useState<BotDynamics>('normal');

  useEffect(() => {
    let active = true;
    listPlayers()
      .then((list) => {
        if (!active) return;
        setDbPlayers(list);
        if (currentLocalPlayerId) {
          const me = list.find((p) => p.id === currentLocalPlayerId);
          if (me) setSelectedPlayers([me]);
        }
      })
      .catch(() => {
        // Ignore initial load error gracefully
      })
      .finally(() => {
        if (active) setLoadingPlayers(false);
      });
    return () => {
      active = false;
    };
  }, [currentLocalPlayerId]);

  const handleAddBot = () => {
    setError(null);
    if (selectedPlayers.length >= 4) {
      setError('Maximal 4 Spieler (inkl. Bots) pro Match.');
      return;
    }
    const existingBotCount = selectedPlayers.filter((p) => isBotPlayerId(p.id)).length;
    const botPlayer = createBotPlayer(botAverage, existingBotCount, botDynamics);
    setSelectedPlayers((prev) => [...prev, botPlayer]);
    setShowBotPicker(false);
  };

  const handleTogglePlayer = (player: Player) => {
    setError(null);
    if (!isSingleDevice) {
      setSelectedPlayers((prev) => {
        const existingBots = prev.filter((p) => isBotPlayerId(p.id));
        return [player, ...existingBots].slice(0, 4);
      });
      onLocalPlayerSelected(player.id);
      return;
    }

    setSelectedPlayers((prev) => {
      if (prev.some((p) => p.id === player.id)) {
        return prev.filter((p) => p.id !== player.id);
      }
      if (prev.length >= 4) {
        setError('Maximal 4 Spieler im Pass & Play-Modus.');
        return prev;
      }
      return [...prev, player];
    });
  };

  const handleAddNewPlayer = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setError(null);
    try {
      const created = await createPlayer(trimmed, newColor);
      setDbPlayers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewName('');
      setNewColor(AVATAR_COLORS[(dbPlayers.length + 1) % AVATAR_COLORS.length]);
      onLocalPlayerSelected(created.id);

      if (!isSingleDevice) {
        setSelectedPlayers([created]);
      } else if (selectedPlayers.length < 4) {
        setSelectedPlayers((prev) => [...prev, created]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spieler konnte nicht angelegt werden.');
    }
  };

  const handleStart = async () => {
    unlockSpeech();
    setError(null);

    if (selectedPlayers.length === 0) {
      setError('Bitte wähle mindestens einen Spieler aus (oder erstelle einen neuen).');
      return;
    }

    let settings: MatchSettings;
    if (mode === 'x01') {
      settings = { startScore, inMode, outMode, legsToWin } as X01Settings;
    } else if (mode === 'cricket') {
      settings = { variant: cricketVariant } as CricketSettings;
    } else {
      settings = { includeBull } as AroundTheClockSettings;
    }

    try {
      setCreating(true);
      const humanPlayers = selectedPlayers.filter((p) => !isBotPlayerId(p.id));
      const botPlayers = selectedPlayers.filter((p) => isBotPlayerId(p.id));
      const playersForMatch = isSingleDevice
        ? selectedPlayers
        : [...(humanPlayers.length > 0 ? [humanPlayers[0]] : []), ...botPlayers].slice(0, 4);
      if (playersForMatch.length === 0) {
        setError('Bitte wähle mindestens einen Spieler aus.');
        return;
      }
      const firstHuman = playersForMatch.find((p) => !isBotPlayerId(p.id));
      if (firstHuman) {
        onLocalPlayerSelected(firstHuman.id);
      }
      const bundle = await createMatch({
        mode,
        isSingleDevice,
        settings,
        players: playersForMatch,
        isLivePublic,
        isHistoryPublic,
        chatEnabled,
      });
      onMatchCreated(bundle);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spiel konnte nicht gestartet werden.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-3 py-4 pb-28 sm:px-5 md:py-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start lg:gap-5">
        {/* Left Column: Game Mode & Rules */}
        <div className="glass-card space-y-4 rounded-3xl p-4 sm:p-5">
          <section className="space-y-2">
            <h2 className="text-[11px] font-black uppercase tracking-widest text-emerald-300">
              Spielmodus
            </h2>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'x01' as const, label: 'X01', desc: '301 / 501 / 701' },
                { id: 'cricket' as const, label: 'Cricket', desc: '20–15 + Bull' },
                { id: 'around_the_clock' as const, label: 'Clock', desc: '1 bis 20' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`flex min-h-[68px] flex-col items-center justify-center border p-2 transition active:scale-[0.97] ${
                    isArena ? 'rounded-lg' : 'rounded-2xl'
                  } ${
                    mode === item.id
                      ? isArena
                        ? 'border-amber-400/80 bg-zinc-900 text-amber-300'
                        : 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.22)]'
                      : isArena
                        ? 'border-zinc-800 bg-zinc-950 text-zinc-200 hover:bg-zinc-900'
                        : 'border-white/10 bg-black/25 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <span className={`text-base font-black ${isArena ? 'uppercase tracking-wide' : ''}`}>
                    {item.label}
                  </span>
                  <span className="text-[10px] font-medium text-zinc-400">{item.desc}</span>
                </button>
              ))}
            </div>
          </section>

          {mode === 'x01' && (
            <div
              className={`space-y-3.5 ${
                isArena
                  ? 'rounded-lg border border-zinc-800 bg-zinc-950/90 p-3.5'
                  : 'border-t border-white/10 pt-4'
              }`}
            >
              {isArena && (
                <span className="block text-[11px] font-black uppercase tracking-widest text-zinc-300">
                  Spiel Rules
                </span>
              )}
              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Startpunktzahl
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {([301, 501, 701] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStartScore(s)}
                      className={`min-h-[48px] text-base font-black tabular-nums transition ${
                        isArena ? 'rounded-lg' : 'rounded-xl'
                      } ${
                        startScore === s
                          ? isArena
                            ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.22)]'
                            : 'bg-emerald-400 text-zinc-950 shadow-[0_0_16px_rgba(52,211,153,0.35)]'
                          : isArena
                            ? 'border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                            : 'border border-white/10 bg-black/30 text-zinc-200 hover:bg-white/10'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  In-Modus
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'single', label: 'Single In' },
                    { id: 'double', label: 'Double In' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setInMode(opt.id)}
                      className={`min-h-[48px] text-xs font-extrabold transition ${
                        isArena ? 'rounded-full uppercase tracking-wide' : 'rounded-xl'
                      } ${
                        inMode === opt.id
                          ? isArena
                            ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.24)]'
                            : 'bg-emerald-400 text-zinc-950 shadow-[0_0_16px_rgba(52,211,153,0.3)]'
                          : isArena
                            ? 'border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                            : 'border border-white/10 bg-black/30 text-zinc-200 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Out-Modus
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'single', label: 'Single Out' },
                    { id: 'double', label: 'Double Out' },
                    { id: 'master', label: 'Master Out' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOutMode(opt.id)}
                      className={`min-h-[48px] text-xs font-extrabold transition ${
                        isArena ? 'rounded-full uppercase tracking-wide' : 'rounded-xl'
                      } ${
                        outMode === opt.id
                          ? isArena
                            ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.24)]'
                            : 'bg-emerald-400 text-zinc-950 shadow-[0_0_16px_rgba(52,211,153,0.3)]'
                          : isArena
                            ? 'border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                            : 'border border-white/10 bg-black/30 text-zinc-200 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Match-Länge (Legs)
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {BEST_OF_OPTIONS.map((opt) => (
                    <button
                      key={opt.legsToWin}
                      type="button"
                      onClick={() => setLegsToWin(opt.legsToWin)}
                      className={`min-h-[46px] text-xs font-extrabold transition ${
                        isArena ? 'rounded-lg' : 'rounded-xl'
                      } ${
                        legsToWin === opt.legsToWin
                          ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : isArena
                            ? 'border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                            : 'border border-white/10 bg-black/30 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === 'cricket' && (
            <div className="border-t border-white/10 pt-4">
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Cricket-Variante
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCricketVariant('standard')}
                  className={`min-h-[58px] rounded-xl p-3 text-left transition ${
                    cricketVariant === 'standard'
                      ? 'bg-emerald-400 text-zinc-950 shadow-[0_0_16px_rgba(52,211,153,0.3)]'
                      : 'border border-white/10 bg-black/30 text-zinc-200'
                  }`}
                >
                  <span className="block text-sm font-black">Standard</span>
                  <span className="block text-[10px] opacity-80">Mehr Punkte gewinnt</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCricketVariant('cut_throat')}
                  className={`min-h-[58px] rounded-xl p-3 text-left transition ${
                    cricketVariant === 'cut_throat'
                      ? 'bg-rose-500 text-zinc-950'
                      : 'border border-white/10 bg-black/30 text-zinc-200'
                  }`}
                >
                  <span className="block text-sm font-black">Cut-Throat</span>
                  <span className="block text-[10px] opacity-80">Weniger Strafpunkte gewinnt</span>
                </button>
              </div>
            </div>
          )}

          {mode === 'around_the_clock' && (
            <div className="border-t border-white/10 pt-4">
              <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 px-3.5">
                <div>
                  <span className="block text-sm font-bold text-zinc-100">
                    Bull als Ziel einschließen
                  </span>
                  <span className="block text-xs text-zinc-400">
                    1 bis 20 und anschließend Bull (25/50)
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={includeBull}
                  onChange={(e) => setIncludeBull(e.target.checked)}
                  className="h-5 w-5 accent-emerald-400"
                />
              </label>
            </div>
          )}
        </div>

        {/* Right Column: Players & Lobby Options */}
        <div className="space-y-4">
          <section className="glass-card space-y-3 rounded-3xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-emerald-300">
                <Users className="h-4 w-4" />
                {isSingleDevice ? `Spieler (${selectedPlayers.length}/4)` : `Host & Bots (${selectedPlayers.length}/4)`}
              </h2>
              <button
                type="button"
                disabled={selectedPlayers.length >= 4}
                onClick={() => setShowBotPicker((open) => !open)}
                className="flex min-h-[34px] items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-500/25 active:scale-95 disabled:opacity-40"
              >
                <Bot className="h-3.5 w-3.5" />
                <span>+ Bot hinzufügen</span>
              </button>
            </div>

            {showBotPicker && (
              <div className="space-y-3 rounded-2xl border border-cyan-400/35 bg-cyan-950/25 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-black text-cyan-200">
                    <Bot className="h-4 w-4 text-cyan-300" />
                    Dart-Bot konfigurieren
                  </span>
                  <span className="rounded-md border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 font-mono text-xs font-black text-cyan-100 tabular-nums">
                    Ø {botAverage} · {getBotDifficultyLabel(botAverage)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {BOT_PRESETS.map((preset) => (
                    <button
                      key={preset.average}
                      type="button"
                      onClick={() => setBotAverage(preset.average)}
                      className={`min-h-[38px] rounded-lg border px-1.5 text-[10px] font-bold transition ${
                        botAverage === preset.average
                          ? 'border-cyan-300 bg-cyan-400 text-zinc-950'
                          : 'border-white/10 bg-black/30 text-zinc-200 hover:bg-white/10'
                      }`}
                    >
                      <span className="block">{preset.label}</span>
                      <span className="block font-mono text-[9px] opacity-80">Ø {preset.average}</span>
                    </button>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-300">
                    <span>Ziel-Average (Gauß-Streuung auf Board)</span>
                    <span className="font-mono text-cyan-300 tabular-nums">
                      {BOT_MIN_AVERAGE}–{BOT_MAX_AVERAGE}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={BOT_MIN_AVERAGE}
                    max={BOT_MAX_AVERAGE}
                    step={5}
                    value={botAverage}
                    onChange={(e) => setBotAverage(Number.parseInt(e.target.value, 10))}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] font-semibold text-zinc-300">
                    Formkurve (Schwankung pro Leg)
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {BOT_DYNAMICS_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBotDynamics(opt.id)}
                        title={opt.description}
                        className={`min-h-[42px] rounded-lg border px-2 text-xs font-bold transition ${
                          botDynamics === opt.id
                            ? 'border-cyan-300 bg-cyan-400 text-zinc-950'
                            : 'border-white/10 bg-black/30 text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] leading-snug text-cyan-200/75">
                    {BOT_DYNAMICS_OPTIONS.find((o) => o.id === botDynamics)?.description}
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBotPicker(false)}
                    className="glass-key min-h-[40px] flex-1 rounded-xl text-xs font-bold text-zinc-300"
                  >
                    Abbrechen
                  </button>
                  <button
                    type="button"
                    onClick={handleAddBot}
                    className="flex min-h-[40px] flex-[2] items-center justify-center gap-1.5 rounded-xl bg-cyan-400 text-xs font-black text-zinc-950 active:scale-[0.98]"
                  >
                    <Bot className="h-4 w-4" />
                    <span>Bot (Ø {botAverage}) hinzufügen</span>
                  </button>
                </div>
              </div>
            )}

            {selectedPlayers.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedPlayers.map((p, idx) => {
                  const isBot = isBotPlayerId(p.id);
                  return (
                    <span
                      key={p.id}
                      className={`inline-flex items-center gap-1.5 rounded-full border py-1 pl-2.5 pr-1 text-xs font-bold ${
                        isBot
                          ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100'
                          : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100'
                      }`}
                    >
                      {isBot ? (
                        <Bot className="h-3.5 w-3.5 text-cyan-300" />
                      ) : (
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.avatar_color }}
                        />
                      )}
                      <span>
                        {p.name}
                        {idx === 0 && !isBot ? ' (Host)' : ''}
                      </span>
                      {isBot && (
                        <span className="rounded bg-black/30 px-1.5 py-0.5 text-[9px] font-bold uppercase text-cyan-200">
                          {getBotDynamicsLabel(getBotDynamics(p.id))}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedPlayers((prev) => prev.filter((x) => x.id !== p.id))}
                        className="rounded-full p-1 text-zinc-300/80 hover:bg-black/30 hover:text-rose-300"
                        aria-label={`${p.name} entfernen`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void handleAddNewPlayer()}
                  placeholder="Neuer Spielername..."
                  maxLength={30}
                  className="min-h-[48px] flex-1 rounded-xl border border-white/10 bg-black/35 px-3 text-sm font-medium text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleAddNewPlayer()}
                  disabled={!newName.trim()}
                  className="flex min-h-[48px] items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3.5 text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                  <span>Hinzufügen</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setNewColor(color)}
                    className={`h-6 w-6 rounded-full transition ${
                      newColor === color
                        ? 'ring-2 ring-white ring-offset-2 ring-offset-[#061d1c]'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: color }}
                    aria-label={`Farbe ${color}`}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Profile auf diesem Gerät
              </span>
              {loadingPlayers ? (
                <p className="text-xs text-zinc-500">Lade Spieler...</p>
              ) : dbPlayers.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Noch keine Spieler auf diesem Gerät angelegt. Gib oben einen Namen ein!
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {dbPlayers.map((p) => {
                    const selected = selectedPlayers.some((sp) => sp.id === p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleTogglePlayer(p)}
                        className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                          selected
                            ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                            : 'border-white/10 bg-black/30 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.avatar_color }}
                        />
                        <span>{p.name}</span>
                        {selected && <Check className="h-3.5 w-3.5 text-emerald-300" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Device Mode & Lobby Toggles */}
          <section className="glass-card space-y-2.5 rounded-3xl p-4 sm:p-5">
            <h2 className="text-[11px] font-black uppercase tracking-widest text-emerald-300">
              Gerät, Live &amp; Privatsphäre
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsSingleDevice(true)}
                className={`flex min-h-[60px] items-center gap-2 rounded-2xl border p-2.5 text-left transition ${
                  isSingleDevice
                    ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/10 bg-black/25 text-zinc-300'
                }`}
              >
                <Smartphone className="h-5 w-5 shrink-0" />
                <div>
                  <span className="block text-xs font-black sm:text-sm">Pass &amp; Play</span>
                  <span className="block text-[10px] text-zinc-400">1 Gerät (1–4 Spieler)</span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSingleDevice(false);
                  setSelectedPlayers((prev) => {
                    const humans = prev.filter((p) => !isBotPlayerId(p.id));
                    const bots = prev.filter((p) => isBotPlayerId(p.id));
                    return [...(humans.length > 0 ? [humans[0]] : []), ...bots].slice(0, 4);
                  });
                }}
                className={`flex min-h-[60px] items-center gap-2 rounded-2xl border p-2.5 text-left transition ${
                  !isSingleDevice
                    ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                    : 'border-white/10 bg-black/25 text-zinc-300'
                }`}
              >
                <MonitorSmartphone className="h-5 w-5 shrink-0" />
                <div>
                  <span className="block text-xs font-black sm:text-sm">Live-Lobby</span>
                  <span className="block text-[10px] text-zinc-400">Code &amp; QR-Code</span>
                </div>
              </button>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 px-3">
                <span className="text-xs font-bold text-zinc-100">Öffentlich live</span>
                <input
                  type="checkbox"
                  checked={isLivePublic}
                  onChange={(e) => setIsLivePublic(e.target.checked)}
                  className="h-5 w-5 accent-emerald-400"
                />
              </label>

              <label className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 px-3">
                <span className="text-xs font-bold text-zinc-100">
                  In Historie speichern (öffentlich)
                </span>
                <input
                  type="checkbox"
                  checked={isHistoryPublic}
                  onChange={(e) => setIsHistoryPublic(e.target.checked)}
                  className="h-5 w-5 accent-emerald-400"
                />
              </label>

              <label className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 px-3">
                <span className="text-xs font-bold text-zinc-100">
                  Chat aktivieren (ohne Zahlen, 10s)
                </span>
                <input
                  type="checkbox"
                  checked={chatEnabled}
                  onChange={(e) => setChatEnabled(e.target.checked)}
                  className="h-5 w-5 accent-emerald-400"
                />
              </label>
            </div>
          </section>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-sm font-semibold text-rose-200">
          {error}
        </div>
      )}

      {/* Wide Footer CTA */}
      <button
        type="button"
        onClick={() => void handleStart()}
        disabled={creating}
        className={`flex min-h-[58px] w-full items-center justify-center gap-2 bg-emerald-400 text-lg font-black text-zinc-950 transition hover:bg-emerald-300 active:scale-[0.98] disabled:opacity-50 ${
          isArena
            ? 'rounded-lg uppercase tracking-wider'
            : 'rounded-2xl shadow-[0_8px_32px_rgba(52,211,153,0.38)]'
        }`}
      >
        <span>
          {creating
            ? isSingleDevice
              ? 'Starte Match...'
              : 'Erstelle Lobby...'
            : isSingleDevice
              ? 'Spiel starten'
              : 'Live-Lobby erstellen'}
        </span>
        <ArrowRight className="h-5 w-5 stroke-[2.5]" />
      </button>
    </div>
  );
}
