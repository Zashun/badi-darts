import { useEffect, useState } from 'react';
import {
  Check,
  MonitorSmartphone,
  Play,
  Plus,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { AVATAR_COLORS } from '../game/constants';
import { createMatch, createPlayer, listPlayers } from '../services/repository';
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

export function MatchSetup({
  currentLocalPlayerId,
  onLocalPlayerSelected,
  onMatchCreated,
}: MatchSetupProps) {
  const [mode, setMode] = useState<GameMode>('x01');
  const [isSingleDevice, setIsSingleDevice] = useState(true);

  // X01 settings
  const [startScore, setStartScore] = useState<301 | 501 | 701>(501);
  const [inMode, setInMode] = useState<'single' | 'double'>('single');
  const [outMode, setOutMode] = useState<'single' | 'double' | 'master'>('double');
  const [legsToWin, setLegsToWin] = useState<1 | 2 | 3 | 5>(1);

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

  const handleTogglePlayer = (player: Player) => {
    setError(null);
    if (!isSingleDevice) {
      setSelectedPlayers([player]);
      onLocalPlayerSelected(player.id);
      return;
    }

    setSelectedPlayers((prev) => {
      if (prev.some((p) => p.id === player.id)) {
        return prev.filter((p) => p.id !== player.id);
      }
      if (prev.length >= 4) {
        setError('Maximal 4 Spieler im Single-Device-Modus.');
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
    // Unlock Web Speech API directly in the user click gesture!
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
      const playersForMatch = isSingleDevice ? selectedPlayers : [selectedPlayers[0]];
      onLocalPlayerSelected(playersForMatch[0].id);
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
    <div className="mx-auto max-w-5xl space-y-5 px-3 py-4 pb-20 sm:px-5 md:py-5">
      <div className="flex flex-col items-center text-center md:flex-row md:justify-center md:gap-4 md:text-left">
        <img
          src="./logo.png"
          alt="BaDi Darts"
          className="mb-3 h-20 w-20 rounded-2xl object-cover shadow-[0_0_28px_rgba(16,185,129,0.28)] ring-1 ring-emerald-500/40 md:mb-0 md:h-16 md:w-16"
        />
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
            Neues Match starten
          </h1>
          <p className="mt-0.5 text-sm text-zinc-400">
            Wähle Modus, Regeln und Spieler – optimiert für Handy, Tablet &amp; PC.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:items-start lg:gap-6">
        {/* Left Column: Mode, Rules & Device Mode */}
        <div className="space-y-4">

      {/* Mode Selection */}
      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Spielmodus</h2>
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
              className={`flex min-h-[68px] flex-col items-center justify-center rounded-2xl border p-2 transition active:scale-[0.97] ${
                mode === item.id
                  ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <span className="text-base font-black">{item.label}</span>
              <span className="text-[10px] font-medium text-zinc-400">{item.desc}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Mode-specific Rules */}
      <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5">
        {mode === 'x01' && (
          <>
            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Startpunktzahl
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {([301, 501, 701] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStartScore(s)}
                    className={`min-h-[48px] rounded-xl text-base font-black tabular-nums transition ${
                      startScore === s
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'border border-zinc-700 bg-zinc-950 text-zinc-200'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  In-Modus
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(['single', 'double'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setInMode(opt)}
                      className={`min-h-[44px] rounded-xl text-xs font-bold capitalize transition ${
                        inMode === opt
                          ? 'bg-zinc-100 text-zinc-950'
                          : 'border border-zinc-700 bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      {opt === 'single' ? 'Single' : 'Double'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Best of Legs (First to)
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {([1, 2, 3, 5] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLegsToWin(l)}
                      className={`min-h-[44px] rounded-xl text-sm font-black transition ${
                        legsToWin === l
                          ? 'bg-zinc-100 text-zinc-950'
                          : 'border border-zinc-700 bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Out-Modus
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'single', label: 'Single Out' },
                  { id: 'double', label: 'Double Out' },
                  { id: 'master', label: 'Master Out' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOutMode(opt.id)}
                    className={`min-h-[46px] rounded-xl text-xs font-extrabold transition ${
                      outMode === opt.id
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'border border-zinc-700 bg-zinc-950 text-zinc-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {mode === 'cricket' && (
          <div>
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Cricket-Variante
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCricketVariant('standard')}
                className={`min-h-[54px] rounded-xl p-2 text-left transition ${
                  cricketVariant === 'standard'
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'border border-zinc-700 bg-zinc-950 text-zinc-200'
                }`}
              >
                <span className="block text-sm font-black">Standard</span>
                <span className="block text-[10px] opacity-80">Mehr Punkte gewinnt</span>
              </button>
              <button
                type="button"
                onClick={() => setCricketVariant('cut_throat')}
                className={`min-h-[54px] rounded-xl p-2 text-left transition ${
                  cricketVariant === 'cut_throat'
                    ? 'bg-rose-500 text-zinc-950'
                    : 'border border-zinc-700 bg-zinc-950 text-zinc-200'
                }`}
              >
                <span className="block text-sm font-black">Cut-Throat</span>
                <span className="block text-[10px] opacity-80">Weniger Strafpunkte gewinnt</span>
              </button>
            </div>
          </div>
        )}

        {mode === 'around_the_clock' && (
          <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3">
            <div>
              <span className="block text-sm font-bold text-zinc-100">Bull als Ziel einschließen</span>
              <span className="block text-xs text-zinc-400">1 bis 20 und anschließend Bull (25/50)</span>
            </div>
            <input
              type="checkbox"
              checked={includeBull}
              onChange={(e) => setIncludeBull(e.target.checked)}
              className="h-5 w-5 accent-emerald-500"
            />
          </label>
        )}
      </section>

      {/* Device Mode */}
      <section className="space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Geräte-Modus</h2>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setIsSingleDevice(true)}
            className={`flex min-h-[64px] items-center gap-2.5 rounded-2xl border p-3 text-left transition ${
              isSingleDevice
                ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300'
            }`}
          >
            <Smartphone className="h-5 w-5 shrink-0" />
            <div>
              <span className="block text-sm font-black">Pass &amp; Play</span>
              <span className="block text-[10px] text-zinc-400">1 Gerät (1–4 Spieler)</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsSingleDevice(false);
              setSelectedPlayers((prev) => (prev.length > 0 ? [prev[0]] : []));
            }}
            className={`flex min-h-[64px] items-center gap-2.5 rounded-2xl border p-3 text-left transition ${
              !isSingleDevice
                ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300'
            }`}
          >
            <MonitorSmartphone className="h-5 w-5 shrink-0" />
            <div>
              <span className="block text-sm font-black">Live-Lobby</span>
              <span className="block text-[10px] text-zinc-400">Code, QR &amp; Multi-Device</span>
            </div>
          </button>
        </div>
      </section>

        </div>

        {/* Right Column: Players, Live/Privacy Settings & Start CTA */}
        <div className="space-y-4">
          {/* Player Selection */}
      <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300">
            <Users className="h-4 w-4 text-emerald-400" />
            {isSingleDevice ? `Spieler (${selectedPlayers.length}/4)` : 'Dein Host-Profil'}
          </h2>
        </div>

        {/* Selected order preview */}
        {selectedPlayers.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedPlayers.map((p, idx) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950 py-1 pl-2 pr-1 text-xs font-bold text-zinc-100"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: p.avatar_color }}
                />
                <span>
                  {idx + 1}. {p.name}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPlayers((prev) => prev.filter((x) => x.id !== p.id))}
                  className="rounded-full p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                  aria-label={`${p.name} entfernen`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Quick Add New Player */}
        <div className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddNewPlayer()}
              placeholder="Neuer Spielername..."
              maxLength={30}
              className="min-h-[48px] flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm font-medium text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddNewPlayer}
              disabled={!newName.trim()}
              className="flex min-h-[48px] items-center gap-1 rounded-xl bg-zinc-800 px-3.5 text-sm font-bold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-zinc-700 disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Anlegen</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            {AVATAR_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setNewColor(color)}
                className={`h-6 w-6 rounded-full transition ${
                  newColor === color ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900' : 'opacity-70'
                }`}
                style={{ backgroundColor: color }}
                aria-label={`Farbe ${color}`}
              />
            ))}
          </div>
        </div>

        {/* Existing DB Players */}
        <div>
          <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Gespeicherte Profile
          </span>
          {loadingPlayers ? (
            <p className="text-xs text-zinc-500">Lade Spieler...</p>
          ) : dbPlayers.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Noch keine Spieler angelegt. Gib oben einen Namen ein!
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
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: p.avatar_color }}
                    />
                    <span>{p.name}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Live, Privacy & Chat Settings */}
      <section className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Live, Historie &amp; Chat
        </h2>

        <label className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3">
          <div>
            <span className="block text-xs font-bold text-zinc-100">Live-Zuschauen erlauben</span>
            <span className="block text-[10px] text-zinc-400">
              Auch während des Spiels jederzeit umschaltbar
            </span>
          </div>
          <input
            type="checkbox"
            checked={isLivePublic}
            onChange={(e) => setIsLivePublic(e.target.checked)}
            className="h-5 w-5 accent-emerald-500"
          />
        </label>

        <label className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3">
          <div>
            <span className="block text-xs font-bold text-zinc-100">
              In öffentlicher Historie anzeigen
            </span>
            <span className="block text-[10px] text-zinc-400">
              Wenn aus: nur für dich unter „Private Matches“
            </span>
          </div>
          <input
            type="checkbox"
            checked={isHistoryPublic}
            onChange={(e) => setIsHistoryPublic(e.target.checked)}
            className="h-5 w-5 accent-emerald-500"
          />
        </label>

        <label className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3">
          <div>
            <span className="block text-xs font-bold text-zinc-100">
              Zuschauer-Chat (Live-Vorlesen)
            </span>
            <span className="block text-[10px] text-zinc-400">
              Ohne Zahlen, max. 1 Nachricht alle 10 Sek.
            </span>
          </div>
          <input
            type="checkbox"
            checked={chatEnabled}
            onChange={(e) => setChatEnabled(e.target.checked)}
            className="h-5 w-5 accent-emerald-500"
          />
        </label>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-sm font-semibold text-rose-200">
          {error}
        </div>
      )}

          {/* Primary Start CTA */}
          <button
            type="button"
            onClick={handleStart}
            disabled={creating}
            className="flex min-h-[58px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-lg font-black text-zinc-950 shadow-[0_8px_28px_rgba(16,185,129,0.35)] transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50"
          >
            {isSingleDevice ? (
              <>
                <Play className="h-5 w-5 fill-current" />
                <span>{creating ? 'Starte...' : 'Spiel starten'}</span>
              </>
            ) : (
              <>
                <UserPlus className="h-5 w-5" />
                <span>{creating ? 'Erstelle Lobby...' : 'Live-Lobby erstellen'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
