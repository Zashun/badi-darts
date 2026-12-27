import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  HelpCircle,
  Play,
  RotateCcw,
  Target,
  Trophy,
  Undo2,
  XCircle,
  Zap,
} from 'lucide-react';
import { formatDartLabel } from '../game/constants';
import {
  CHECKOUT_RANGE_BOUNDS,
  DEFAULT_BOBS27_CONFIG,
  DEFAULT_CHECKOUT_CONFIG,
  DEFAULT_HUNDRED_DARTS_CONFIG,
  computeBobs27State,
  computeHundredDartsState,
  evaluateCheckoutAttempt,
  getBestHundredDartsScore,
  getHundredDartsPbKey,
  loadTrainingData,
  markTrainingHelpSeen,
  pickRandomCheckoutTarget,
  saveTrainingSession,
  type Bobs27Config,
  type CheckoutHintMode,
  type CheckoutRange,
  type CheckoutTrainerConfig,
  type HundredDartsConfig,
  type HundredDartsHit,
  type HundredDartsTarget,
  type TrainingModeId,
  type TrainingStorageData,
} from '../game/training';
import { triggerHaptic } from '../services/haptics';
import { useAppSettings } from '../services/settings';
import { playSoundEffect } from '../services/sounds';
import type { DartInput, Multiplier } from '../types/darts';

interface ModeMeta {
  id: TrainingModeId;
  title: string;
  duration: string;
  focus: string;
  summary: string;
  howTo: string;
  example: string;
  accentClass: string;
  icon: typeof Target;
}

const TRAINING_MODES: readonly ModeMeta[] = [
  {
    id: 'bobs27',
    title: "Bob's 27",
    duration: '~5–8 Min',
    focus: 'Doppel',
    summary: 'Klassisches Doppel-Training von D1 bis D20 (optional inkl. Bull).',
    howTo:
      'Du startest mit 27 Punkten. Pro Doppel von D1 bis D20 (optional Bull) hast du 3 Darts. Jeder Treffer addiert den Doppelwert, bei 0 Treffern wird er einmal abgezogen.',
    example: 'Beispiel auf D5 (Wert 10): 2 Treffer → +20 Punkte. 0 Treffer → −10 Punkte.',
    accentClass: 'text-emerald-300',
    icon: Target,
  },
  {
    id: 'checkout',
    title: 'Checkout-Trainer',
    duration: '~5–10 Min',
    focus: 'Finish',
    summary: 'Zufällige Restzahlen mit 3 oder 6 Darts auf Double Out auschecken.',
    howTo:
      'Du bekommst eine zufällige auscheckbare Restpunktzahl aus dem gewählten Bereich und versuchst sie mit Double Out zu beenden. Bust setzt die Aufnahme zurück.',
    example: 'Beispiel Rest 82: T14 → D20 oder BULL → D16 (route optional als Tipp sichtbar).',
    accentClass: 'text-amber-300',
    icon: Zap,
  },
  {
    id: 'hundred_darts',
    title: '100 Darts at X',
    duration: '~6–12 Min',
    focus: 'Konstanz',
    summary: 'Wirf eine feste Anzahl Darts auf ein einziges Zielfeld und miss deine Trefferquote.',
    howTo:
      'Konzentriere dich auf genau ein Ziel. Single zählt 1 Punkt, Double zählt 2 Punkte, Triple zählt 3 Punkte (Miss = 0).',
    example: 'Beispiel auf 20: Treffer in S20 = +1, D20 = +2, T20 = +3 Punkte.',
    accentClass: 'text-sky-300',
    icon: Crosshair,
  },
];

type TrainingStage = 'hub' | 'setup' | 'playing';

export function TrainingHubView() {
  const [settings] = useAppSettings();
  const isArena = settings.theme === 'pro_arena';

  const [storage, setStorage] = useState<TrainingStorageData>(() => loadTrainingData());
  const [stage, setStage] = useState<TrainingStage>('hub');
  const [selectedMode, setSelectedMode] = useState<TrainingModeId>('bobs27');
  const [helpOpen, setHelpOpen] = useState(false);
  const [lastSavedPb, setLastSavedPb] = useState<boolean>(false);

  // Mode configs
  const [bobsConfig, setBobsConfig] = useState<Bobs27Config>(DEFAULT_BOBS27_CONFIG);
  const [checkoutConfig, setCheckoutConfig] = useState<CheckoutTrainerConfig>(
    DEFAULT_CHECKOUT_CONFIG
  );
  const [hdConfig, setHdConfig] = useState<HundredDartsConfig>(DEFAULT_HUNDRED_DARTS_CONFIG);

  // Active Bob's 27 state
  const [bobsHits, setBobsHits] = useState<Array<0 | 1 | 2 | 3>>([]);
  const [bobsSaved, setBobsSaved] = useState(false);

  // Active Checkout-Trainer state
  const [coRoundIndex, setCoRoundIndex] = useState(0);
  const [coTarget, setCoTarget] = useState<number>(60);
  const [coAttemptDarts, setCoAttemptDarts] = useState<DartInput[]>([]);
  const [coResults, setCoResults] = useState<Array<{ target: number; success: boolean; darts: number }>>([]);
  const [coMult, setCoMult] = useState<Multiplier>(1);
  const [coSaved, setCoSaved] = useState(false);

  // Active 100 Darts at X state
  const [hdThrows, setHdThrows] = useState<HundredDartsHit[]>([]);
  const [hdSaved, setHdSaved] = useState(false);

  const activeMeta = TRAINING_MODES.find((m) => m.id === selectedMode) ?? TRAINING_MODES[0];

  const bobsState = useMemo(
    () => computeBobs27State(bobsConfig, bobsHits),
    [bobsConfig, bobsHits]
  );

  const coAttempt = useMemo(
    () => evaluateCheckoutAttempt(coTarget, checkoutConfig.dartsPerAttempt, coAttemptDarts),
    [coTarget, checkoutConfig.dartsPerAttempt, coAttemptDarts]
  );

  const hdState = useMemo(
    () => computeHundredDartsState(hdConfig, hdThrows),
    [hdConfig, hdThrows]
  );

  const openModeSetup = (mode: TrainingModeId) => {
    setSelectedMode(mode);
    setStage('setup');
    setLastSavedPb(false);
    // Open help automatically on first visit for this mode
    setHelpOpen(!storage.seenHelp[mode]);
    if (!storage.seenHelp[mode]) {
      const updated = markTrainingHelpSeen(mode);
      setStorage(updated);
    }
  };

  const startSession = () => {
    setLastSavedPb(false);
    if (selectedMode === 'bobs27') {
      setBobsHits([]);
      setBobsSaved(false);
    } else if (selectedMode === 'checkout') {
      setCoRoundIndex(0);
      setCoResults([]);
      setCoAttemptDarts([]);
      setCoMult(1);
      setCoTarget(pickRandomCheckoutTarget(checkoutConfig.range));
      setCoSaved(false);
    } else {
      setHdThrows([]);
      setHdSaved(false);
    }
    setStage('playing');
  };

  // --- Bob's 27 handlers ---
  const handleBobsHit = (hits: 0 | 1 | 2 | 3) => {
    if (bobsState.isFinished) return;
    const next = [...bobsHits, hits];
    setBobsHits(next);
    const nextState = computeBobs27State(bobsConfig, next);
    if (hits > 0) {
      triggerHaptic(hits === 3 ? 'ton80' : 'bonus');
      playSoundEffect(hits === 3 ? 'ton80' : 'bonus');
    } else {
      triggerHaptic('hit');
      playSoundEffect('miss');
    }
    if (nextState.isFinished && !bobsSaved) {
      setBobsSaved(true);
      if (nextState.isGameOver) {
        triggerHaptic('bust');
        playSoundEffect('bust');
      } else {
        triggerHaptic('checkout');
        playSoundEffect('checkout');
      }
      const { data, isNewPb } = saveTrainingSession({
        mode: 'bobs27',
        score: nextState.score,
        label: "Bob's 27",
        detail: `${nextState.totalHits} Treffer · ${nextState.hitRate.toFixed(1)}%${nextState.isGameOver ? ' (Game Over)' : ''}`,
      });
      setStorage(data);
      setLastSavedPb(isNewPb);
    }
  };

  const handleBobsUndo = () => {
    if (bobsHits.length === 0) return;
    setBobsHits((prev) => prev.slice(0, -1));
    setBobsSaved(false);
    triggerHaptic('undo');
    playSoundEffect('undo');
  };

  // --- Checkout-Trainer handlers ---
  const finishCheckoutRound = (success: boolean, dartsUsed: number) => {
    const nextResults = [...coResults, { target: coTarget, success, darts: dartsUsed }];
    setCoResults(nextResults);
    if (nextResults.length >= checkoutConfig.totalRounds && !coSaved) {
      setCoSaved(true);
      const wins = nextResults.filter((r) => r.success).length;
      const pct = Math.round((wins / nextResults.length) * 100);
      const { data, isNewPb } = saveTrainingSession({
        mode: 'checkout',
        score: pct,
        label: 'Checkout-Trainer',
        detail: `${wins}/${nextResults.length} gecheckt (${CHECKOUT_RANGE_BOUNDS[checkoutConfig.range].label})`,
      });
      setStorage(data);
      setLastSavedPb(isNewPb);
    }
  };

  const handleCheckoutDart = (segment: number, multiplier: Multiplier) => {
    if (coAttempt.status !== 'playing') return;
    const effMult: Multiplier = segment === 0 ? 1 : segment === 25 ? (multiplier === 2 ? 2 : 1) : multiplier;
    const nextDarts = [...coAttemptDarts, { segment, multiplier: effMult }];
    setCoAttemptDarts(nextDarts);
    setCoMult(1);

    const nextAttempt = evaluateCheckoutAttempt(
      coTarget,
      checkoutConfig.dartsPerAttempt,
      nextDarts
    );
    if (nextAttempt.status === 'success') {
      triggerHaptic('checkout');
      playSoundEffect('checkout');
      finishCheckoutRound(true, nextAttempt.dartsUsedInAttempt);
    } else if (nextAttempt.status === 'failed') {
      triggerHaptic('bust');
      playSoundEffect('bust');
      finishCheckoutRound(false, nextAttempt.dartsUsedInAttempt);
    } else if (nextAttempt.lastDartWasBust) {
      triggerHaptic('bust');
      playSoundEffect('bust');
    } else {
      triggerHaptic('hit');
      playSoundEffect(segment === 0 ? 'miss' : 'hit');
    }
  };

  const handleCheckoutNextRound = () => {
    setCoRoundIndex((r) => r + 1);
    setCoTarget(pickRandomCheckoutTarget(checkoutConfig.range, coTarget));
    setCoAttemptDarts([]);
    setCoMult(1);
  };

  const handleCheckoutUndo = () => {
    if (coAttemptDarts.length === 0) return;
    if (coAttempt.status !== 'playing') {
      setCoResults((prev) => prev.slice(0, -1));
      setCoSaved(false);
    }
    setCoAttemptDarts((prev) => prev.slice(0, -1));
    triggerHaptic('undo');
    playSoundEffect('undo');
  };

  // --- 100 Darts at X handlers ---
  const handleHdThrow = (hit: HundredDartsHit) => {
    if (hdState.isFinished) return;
    const next = [...hdThrows, hit];
    setHdThrows(next);
    const nextState = computeHundredDartsState(hdConfig, next);
    if (hit === 'miss') {
      triggerHaptic('hit');
      playSoundEffect('miss');
    } else if (hit === 'triple') {
      triggerHaptic('ton80');
      playSoundEffect('ton80');
    } else {
      triggerHaptic(hit === 'double' ? 'bonus' : 'hit');
      playSoundEffect(hit === 'double' ? 'bonus' : 'hit');
    }

    if (nextState.isFinished && !hdSaved) {
      setHdSaved(true);
      triggerHaptic('checkout');
      playSoundEffect('checkout');
      const targetLabel = hdConfig.target === 25 ? 'Bull' : String(hdConfig.target);
      const { data, isNewPb } = saveTrainingSession({
        mode: 'hundred_darts',
        score: nextState.score,
        label: `${hdConfig.totalDarts} Darts auf ${targetLabel}`,
        detail: `${nextState.hitCount}/${hdConfig.totalDarts} Treffer (${nextState.hitRate.toFixed(1)}%)`,
        pbKey: getHundredDartsPbKey(hdConfig),
      });
      setStorage(data);
      setLastSavedPb(isNewPb);
    }
  };

  const handleHdUndo = () => {
    if (hdThrows.length === 0) return;
    setHdThrows((prev) => prev.slice(0, -1));
    setHdSaved(false);
    triggerHaptic('undo');
    playSoundEffect('undo');
  };

  const cardRadius = isArena ? 'rounded-lg' : 'rounded-3xl';
  const btnRadius = isArena ? 'rounded-lg' : 'rounded-xl';

  // ---------------------------------------------------------------------------
  // Stage 1: Hub Overview
  // ---------------------------------------------------------------------------
  if (stage === 'hub') {
    const bestHd = getBestHundredDartsScore(storage);
    return (
      <div className="mx-auto max-w-5xl space-y-5 px-3 py-4 pb-24 sm:px-5">
        <div>
          <h1 className={`text-2xl font-black text-white ${isArena ? 'uppercase tracking-wide' : 'tracking-tight'}`}>
            Training &amp; Warm-up
          </h1>
          <p className="text-xs text-zinc-400 sm:text-sm">
            Lokale Übungssessions mit Personal Best – ohne deine echte Match-Historie zu verfälschen.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {TRAINING_MODES.map((m) => {
            const Icon = m.icon;
            const pbText =
              m.id === 'bobs27'
                ? storage.personalBests.bobs27 !== null
                  ? `${storage.personalBests.bobs27} Pkt`
                  : '—'
                : m.id === 'checkout'
                  ? storage.personalBests.checkout !== null
                    ? `${storage.personalBests.checkout} %`
                    : '—'
                  : bestHd !== null
                    ? `${bestHd} Pkt`
                    : '—';

            return (
              <button
                key={m.id}
                type="button"
                onClick={() => openModeSetup(m.id)}
                className={`glass-card flex min-h-[168px] flex-col justify-between p-4 text-left transition active:scale-[0.985] ${cardRadius} ${
                  isArena
                    ? 'hover:border-amber-400/70'
                    : 'hover:border-emerald-400/50 hover:bg-white/[0.08]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`flex h-10 w-10 items-center justify-center border border-white/10 bg-black/30 ${btnRadius} ${m.accentClass}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                      isArena
                        ? 'border-zinc-700 bg-zinc-950 text-zinc-200'
                        : 'border-white/10 bg-white/5 text-zinc-200'
                    }`}>
                      {m.focus}
                    </span>
                  </div>

                  <div>
                    <h2 className={`text-lg font-black text-white ${isArena ? 'uppercase tracking-wide' : ''}`}>
                      {m.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">{m.summary}</p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-2.5 text-xs">
                  <span className="inline-flex items-center gap-1 text-zinc-400">
                    <Clock className="h-3.5 w-3.5" />
                    {m.duration}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono font-black text-amber-300 tabular-nums">
                    <Trophy className="h-3.5 w-3.5" />
                    PB: {pbText}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {storage.recentSessions.length > 0 && (
          <section className={`glass-card space-y-2 p-4 ${cardRadius}`}>
            <h2 className="text-xs font-black uppercase tracking-widest text-emerald-400">
              Letzte Trainings (lokal)
            </h2>
            <div className="space-y-1.5">
              {storage.recentSessions.slice(0, 6).map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between gap-2 border border-white/10 bg-black/25 px-3 py-2 text-xs ${btnRadius}`}
                >
                  <div className="min-w-0">
                    <span className="block truncate font-bold text-zinc-100">{s.label}</span>
                    <span className="block truncate text-[11px] text-zinc-400">{s.detail}</span>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-black text-emerald-300 tabular-nums">
                    {s.mode === 'checkout' ? `${s.score} %` : `${s.score} Pkt`}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Stage 2: Mode Setup Sheet
  // ---------------------------------------------------------------------------
  if (stage === 'setup') {
    const Icon = activeMeta.icon;
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-3 py-4 pb-24 sm:px-5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setStage('hub')}
            className={`glass-key flex min-h-[44px] items-center gap-1.5 px-3 text-xs font-bold text-zinc-200 ${btnRadius}`}
          >
            <ArrowLeft className="h-4 w-4" />
            Zurück zum Hub
          </button>
          <button
            type="button"
            onClick={() => setHelpOpen((o) => !o)}
            className={`glass-key flex min-h-[44px] items-center gap-1.5 px-3 text-xs font-bold text-sky-300 ${btnRadius}`}
            aria-label="Anleitung ein- oder ausblenden"
          >
            <HelpCircle className="h-4 w-4" />
            <span>So funktioniert&apos;s</span>
          </button>
        </div>

        <div className={`glass-card space-y-4 p-4 sm:p-5 ${cardRadius}`}>
          <div className="flex items-center gap-3">
            <span className={`flex h-12 w-12 items-center justify-center border border-white/10 bg-black/30 ${btnRadius} ${activeMeta.accentClass}`}>
              <Icon className="h-6 w-6" />
            </span>
            <div>
              <h1 className={`text-xl font-black text-white ${isArena ? 'uppercase tracking-wide' : ''}`}>
                {activeMeta.title}
              </h1>
              <span className="text-xs text-zinc-400">
                {activeMeta.focus} · {activeMeta.duration}
              </span>
            </div>
          </div>

          {/* Collapsible explanation */}
          <div className={`border border-sky-400/30 bg-sky-500/10 ${btnRadius}`}>
            <button
              type="button"
              onClick={() => setHelpOpen((o) => !o)}
              className="flex min-h-[44px] w-full items-center justify-between px-3.5 text-xs font-bold text-sky-200"
            >
              <span className="flex items-center gap-1.5">
                <HelpCircle className="h-4 w-4" />
                So funktioniert&apos;s
              </span>
              {helpOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {helpOpen && (
              <div className="space-y-1.5 border-t border-sky-400/20 px-3.5 py-3 text-xs leading-relaxed text-zinc-200">
                <p>{activeMeta.howTo}</p>
                <p className="font-semibold text-sky-200">{activeMeta.example}</p>
              </div>
            )}
          </div>

          {/* Bob's 27 Settings */}
          {selectedMode === 'bobs27' && (
            <div className="space-y-3">
              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Startpunkte
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {[27, 40, 50].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setBobsConfig((c) => ({ ...c, startScore: val }))}
                      className={`min-h-[48px] text-sm font-black tabular-nums transition ${btnRadius} ${
                        bobsConfig.startScore === val
                          ? 'bg-emerald-400 text-zinc-950'
                          : 'border border-white/10 bg-black/30 text-zinc-200'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <label className={`flex min-h-[52px] cursor-pointer items-center justify-between border border-white/10 bg-black/25 px-3.5 ${btnRadius}`}>
                <div>
                  <span className="block text-sm font-bold text-zinc-100">Game Over bei ≤ 0</span>
                  <span className="block text-xs text-zinc-400">Aus: bis D20/Bull weiterspielen</span>
                </div>
                <input
                  type="checkbox"
                  checked={bobsConfig.gameOverAtZero}
                  onChange={(e) => setBobsConfig((c) => ({ ...c, gameOverAtZero: e.target.checked }))}
                  className="h-5 w-5 accent-emerald-400"
                />
              </label>

              <label className={`flex min-h-[52px] cursor-pointer items-center justify-between border border-white/10 bg-black/25 px-3.5 ${btnRadius}`}>
                <div>
                  <span className="block text-sm font-bold text-zinc-100">Inkl. Bull (D25)</span>
                  <span className="block text-xs text-zinc-400">Letzte Runde auf Bullseye (+50 / −50)</span>
                </div>
                <input
                  type="checkbox"
                  checked={bobsConfig.includeBull}
                  onChange={(e) => setBobsConfig((c) => ({ ...c, includeBull: e.target.checked }))}
                  className="h-5 w-5 accent-emerald-400"
                />
              </label>
            </div>
          )}

          {/* Checkout-Trainer Settings */}
          {selectedMode === 'checkout' && (
            <div className="space-y-3">
              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Bereich
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(['easy', 'medium', 'hard'] as CheckoutRange[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCheckoutConfig((c) => ({ ...c, range: r }))}
                      className={`min-h-[48px] px-2 text-xs font-extrabold transition ${btnRadius} ${
                        checkoutConfig.range === r
                          ? 'bg-emerald-400 text-zinc-950'
                          : 'border border-white/10 bg-black/30 text-zinc-200'
                      }`}
                    >
                      {CHECKOUT_RANGE_BOUNDS[r].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Darts pro Versuch
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {([3, 6] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setCheckoutConfig((c) => ({ ...c, dartsPerAttempt: d }))}
                        className={`min-h-[48px] text-sm font-black transition ${btnRadius} ${
                          checkoutConfig.dartsPerAttempt === d
                            ? 'bg-emerald-400 text-zinc-950'
                            : 'border border-white/10 bg-black/30 text-zinc-200'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Runden
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([5, 10, 20] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setCheckoutConfig((c) => ({ ...c, totalRounds: cnt }))}
                        className={`min-h-[48px] text-xs font-black transition ${btnRadius} ${
                          checkoutConfig.totalRounds === cnt
                            ? 'bg-emerald-400 text-zinc-950'
                            : 'border border-white/10 bg-black/30 text-zinc-200'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Checkout-Tipp
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'always', label: 'Sofort' },
                    { id: 'after_miss', label: 'Nach Fehler' },
                    { id: 'off', label: 'Aus' },
                  ] as Array<{ id: CheckoutHintMode; label: string }>).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCheckoutConfig((c) => ({ ...c, hintMode: opt.id }))}
                      className={`min-h-[48px] text-xs font-extrabold transition ${btnRadius} ${
                        checkoutConfig.hintMode === opt.id
                          ? 'bg-emerald-400 text-zinc-950'
                          : 'border border-white/10 bg-black/30 text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 100 Darts at X Settings */}
          {selectedMode === 'hundred_darts' && (
            <div className="space-y-3">
              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Zielfeld
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {([20, 19, 18, 25] as HundredDartsTarget[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setHdConfig((c) => ({ ...c, target: t }))}
                      className={`min-h-[48px] text-sm font-black transition ${btnRadius} ${
                        hdConfig.target === t
                          ? 'bg-emerald-400 text-zinc-950'
                          : 'border border-white/10 bg-black/30 text-zinc-200'
                      }`}
                    >
                      {t === 25 ? 'Bull' : t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Dart-Anzahl
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { v: 30 as const, label: '30 Quick' },
                    { v: 50 as const, label: '50' },
                    { v: 100 as const, label: '100' },
                  ]).map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setHdConfig((c) => ({ ...c, totalDarts: opt.v }))}
                      className={`min-h-[48px] text-xs font-black transition ${btnRadius} ${
                        hdConfig.totalDarts === opt.v
                          ? 'bg-emerald-400 text-zinc-950'
                          : 'border border-white/10 bg-black/30 text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={startSession}
            className={`flex min-h-[54px] w-full items-center justify-center gap-2 bg-emerald-400 text-base font-black text-zinc-950 transition hover:bg-emerald-300 active:scale-[0.98] ${btnRadius} ${
              isArena ? 'uppercase tracking-wider' : 'shadow-[0_0_24px_rgba(52,211,153,0.3)]'
            }`}
          >
            <Play className="h-5 w-5 fill-current" />
            <span>Training starten</span>
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Stage 3: Playing Views
  // ---------------------------------------------------------------------------
  const topControls = (
    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={() => setStage('hub')}
        className={`glass-key flex min-h-[42px] items-center gap-1.5 px-3 text-xs font-bold text-zinc-200 ${btnRadius}`}
      >
        <ArrowLeft className="h-4 w-4" />
        Beenden
      </button>
      <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
        {activeMeta.title}
      </span>
      <button
        type="button"
        onClick={() => setStage('setup')}
        className={`glass-key flex min-h-[42px] items-center gap-1 px-3 text-xs font-bold text-zinc-300 ${btnRadius}`}
      >
        Setup
      </button>
    </div>
  );

  // --- Playing: Bob's 27 ---
  if (selectedMode === 'bobs27') {
    const pct = Math.round((bobsState.currentTargetIndex / bobsState.totalTargets) * 100);
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-3 py-4 pb-24 sm:px-5">
        {topControls}

        <div className={`glass-card space-y-4 p-4 sm:p-5 ${cardRadius}`}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-zinc-400">
              <span>
                Runde {Math.min(bobsState.currentTargetIndex + 1, bobsState.totalTargets)} /{' '}
                {bobsState.totalTargets}
              </span>
              <span className="font-mono tabular-nums">Treffer: {bobsState.hitRate.toFixed(1)} %</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className={`border border-white/10 bg-black/30 p-3 ${btnRadius}`}>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Punkte
              </span>
              <span
                className={`font-mono text-4xl font-black tabular-nums ${
                  bobsState.score <= 0 ? 'text-rose-400' : 'text-white'
                }`}
              >
                {bobsState.score}
              </span>
            </div>
            <div className={`border p-3 ${btnRadius} ${
              isArena ? 'border-amber-400/70 bg-amber-500/10' : 'border-emerald-400/50 bg-emerald-500/15'
            }`}>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                {bobsState.isFinished ? 'Status' : 'Aktuelles Ziel'}
              </span>
              <span className={`font-mono text-4xl font-black ${
                isArena ? 'text-amber-300' : 'text-emerald-300'
              }`}>
                {bobsState.isFinished ? (bobsState.isGameOver ? 'OUT' : 'ZIEL!') : bobsState.currentLabel}
              </span>
            </div>
          </div>

          {!bobsState.isFinished ? (
            <>
              <p className="text-center text-xs text-zinc-400">
                Wie oft wurde <strong className="text-white">{bobsState.currentLabel}</strong> mit 3 Darts getroffen?
                (Wert: ±{bobsState.currentDoubleValue})
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {([0, 1, 2, 3] as const).map((hits) => (
                  <button
                    key={hits}
                    type="button"
                    onClick={() => handleBobsHit(hits)}
                    className={`flex min-h-[68px] flex-col items-center justify-center border font-black transition active:scale-95 ${btnRadius} ${
                      hits === 0
                        ? 'border-rose-500/45 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                        : hits === 3
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                          : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    }`}
                  >
                    <span className="text-2xl tabular-nums">{hits}</span>
                    <span className="text-[11px] font-bold opacity-85">
                      {hits === 0
                        ? `−${bobsState.currentDoubleValue}`
                        : `+${hits * bobsState.currentDoubleValue}`}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={bobsHits.length === 0}
                onClick={handleBobsUndo}
                className={`glass-key flex min-h-[48px] w-full items-center justify-center gap-1.5 text-xs font-bold text-amber-200 disabled:opacity-40 ${btnRadius}`}
              >
                <Undo2 className="h-4 w-4" />
                Letzte Runde rückgängig
              </button>
            </>
          ) : (
            <div className="space-y-3 text-center">
              {lastSavedPb && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-3 py-1 text-xs font-black text-amber-300">
                  <Trophy className="h-3.5 w-3.5" />
                  Neuer Personal Best!
                </div>
              )}
              <p className="text-sm font-bold text-zinc-200">
                {bobsState.isGameOver
                  ? `Game Over bei ${bobsState.history[bobsState.history.length - 1]?.label ?? ''}`
                  : `Geschafft! Endstand: ${bobsState.score} Pkt`}
                {' · '}
                {bobsState.totalHits} Treffer ({bobsState.hitRate.toFixed(1)} %)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={startSession}
                  className={`flex min-h-[48px] items-center justify-center gap-1.5 bg-emerald-400 text-sm font-black text-zinc-950 ${btnRadius}`}
                >
                  <RotateCcw className="h-4 w-4" />
                  Nochmal
                </button>
                <button
                  type="button"
                  onClick={() => setStage('hub')}
                  className={`glass-key flex min-h-[48px] items-center justify-center text-sm font-bold text-zinc-100 ${btnRadius}`}
                >
                  Zum Hub
                </button>
              </div>
            </div>
          )}

          {bobsState.history.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-t border-white/10 pt-3">
              {bobsState.history.slice(-12).map((h, i) => (
                <span
                  key={`${h.label}-${i}`}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-bold tabular-nums ${
                    h.hits > 0
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {h.label}: {h.hits}× ({h.scoreAfter})
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- Playing: Checkout-Trainer ---
  if (selectedMode === 'checkout') {
    const completedCount = coResults.length;
    const successCount = coResults.filter((r) => r.success).length;
    const isAllDone = completedCount >= checkoutConfig.totalRounds;
    const showHint =
      coAttempt.status === 'playing' &&
      coAttempt.liveHint &&
      (checkoutConfig.hintMode === 'always' ||
        (checkoutConfig.hintMode === 'after_miss' && coAttempt.hadMissOrBust));

    return (
      <div className="mx-auto max-w-2xl space-y-3 px-3 py-4 pb-24 sm:px-5">
        {topControls}

        <div className={`glass-card space-y-3 p-4 ${cardRadius}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span className="text-zinc-300">
              Runde {Math.min(coRoundIndex + 1, checkoutConfig.totalRounds)} /{' '}
              {checkoutConfig.totalRounds}
            </span>
            <span className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-emerald-300 tabular-nums">
              Erfolgreich: {successCount} / {completedCount}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-center">
            <div className={`border border-white/10 bg-black/35 p-3 ${btnRadius}`}>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Rest
              </span>
              <span className="font-mono text-4xl font-black text-white tabular-nums">
                {coAttempt.remaining}
              </span>
            </div>
            <div className={`border border-white/10 bg-black/35 p-3 ${btnRadius}`}>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Darts übrig
              </span>
              <span className="font-mono text-4xl font-black text-amber-300 tabular-nums">
                {coAttempt.dartsLeft}
              </span>
            </div>
          </div>

          {showHint && coAttempt.liveHint && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs">
              <span className="font-bold uppercase tracking-wider text-amber-300">Route:</span>
              {coAttempt.liveHint.map((step, i) => (
                <span
                  key={`hint-${i}`}
                  className="rounded-md bg-amber-400 px-2 py-0.5 font-mono text-xs font-black text-zinc-950"
                >
                  {step}
                </span>
              ))}
            </div>
          )}

          {coAttemptDarts.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {coAttemptDarts.map((d, i) => (
                <span
                  key={`cd-${i}`}
                  className="rounded-md bg-white/10 px-2 py-1 font-mono text-xs font-bold text-white"
                >
                  {formatDartLabel(d.segment, d.multiplier)}
                </span>
              ))}
            </div>
          )}

          {isAllDone ? (
            <div className="space-y-3 border-t border-white/10 pt-3 text-center">
              {lastSavedPb && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-3 py-1 text-xs font-black text-amber-300">
                  <Trophy className="h-3.5 w-3.5" />
                  Neuer Personal Best!
                </div>
              )}
              <p className="text-base font-black text-white">
                {successCount} von {completedCount} gecheckt (
                {completedCount > 0 ? Math.round((successCount / completedCount) * 100) : 0} %)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={startSession}
                  className={`flex min-h-[48px] items-center justify-center gap-1.5 bg-emerald-400 text-sm font-black text-zinc-950 ${btnRadius}`}
                >
                  <RotateCcw className="h-4 w-4" />
                  Nochmal
                </button>
                <button
                  type="button"
                  onClick={() => setStage('hub')}
                  className={`glass-key flex min-h-[48px] items-center justify-center text-sm font-bold text-zinc-100 ${btnRadius}`}
                >
                  Zum Hub
                </button>
              </div>
            </div>
          ) : coAttempt.status !== 'playing' ? (
            <div className="space-y-2.5 border-t border-white/10 pt-3 text-center">
              <div
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${
                  coAttempt.status === 'success'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {coAttempt.status === 'success' ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Check! {coTarget} in {coAttempt.dartsUsedInAttempt} Darts
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4" />
                    Nicht gecheckt (Rest {coAttempt.remaining})
                  </>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleCheckoutUndo}
                  className={`glass-key flex min-h-[48px] items-center justify-center gap-1 text-xs font-bold text-amber-200 ${btnRadius}`}
                >
                  <Undo2 className="h-4 w-4" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={handleCheckoutNextRound}
                  className={`col-span-2 flex min-h-[48px] items-center justify-center gap-1.5 bg-emerald-400 text-sm font-black text-zinc-950 ${btnRadius}`}
                >
                  Nächste Restzahl →
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1.5">
                {([1, 2, 3] as Multiplier[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCoMult(m)}
                    className={`min-h-[48px] text-xs font-black uppercase transition ${btnRadius} ${
                      coMult === m
                        ? m === 2
                          ? 'bg-sky-400 text-zinc-950'
                          : m === 3
                            ? 'bg-amber-400 text-zinc-950'
                            : 'bg-emerald-400 text-zinc-950'
                        : 'glass-key text-zinc-200'
                    }`}
                  >
                    {m === 1 ? 'Single' : m === 2 ? 'Double' : 'Triple'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleCheckoutDart(n, coMult)}
                    className={`glass-key min-h-[48px] text-sm font-black text-white active:scale-95 ${btnRadius}`}
                  >
                    {n}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCheckoutDart(0, 1)}
                  className={`min-h-[48px] border border-rose-500/40 bg-rose-500/15 text-xs font-black text-rose-200 active:scale-95 ${btnRadius}`}
                >
                  MISS
                </button>
                <button
                  type="button"
                  onClick={() => handleCheckoutDart(25, 1)}
                  className={`min-h-[48px] border border-emerald-400/40 bg-emerald-500/15 text-xs font-black text-emerald-200 active:scale-95 ${btnRadius}`}
                >
                  25
                </button>
                <button
                  type="button"
                  onClick={() => handleCheckoutDart(25, 2)}
                  className={`min-h-[48px] border border-rose-400/45 bg-rose-500/20 text-xs font-black text-rose-200 active:scale-95 ${btnRadius}`}
                >
                  BULL
                </button>
                <button
                  type="button"
                  disabled={coAttemptDarts.length === 0}
                  onClick={handleCheckoutUndo}
                  className={`glass-key flex min-h-[48px] items-center justify-center gap-1 text-xs font-bold text-amber-200 disabled:opacity-40 ${btnRadius}`}
                >
                  <Undo2 className="h-4 w-4" />
                  Undo
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- Playing: 100 Darts at X ---
  const hdTargetLabel = hdConfig.target === 25 ? 'Bull' : String(hdConfig.target);
  const hdPct = Math.round((hdState.dartsThrown / hdConfig.totalDarts) * 100);
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-3 py-4 pb-24 sm:px-5">
      {topControls}

      <div className={`glass-card space-y-4 p-4 sm:p-5 ${cardRadius}`}>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-300">
            <span>
              Dart {hdState.dartsThrown} / {hdConfig.totalDarts} · Ziel:{' '}
              <strong className="text-sky-300">{hdTargetLabel}</strong>
            </span>
            <span className="font-mono tabular-nums">
              Quote: {hdState.hitRate.toFixed(1)} %
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-sky-400 transition-all"
              style={{ width: `${hdPct}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-center">
          <div className={`border border-white/10 bg-black/30 p-3 ${btnRadius}`}>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Score
            </span>
            <span className="font-mono text-4xl font-black text-white tabular-nums">
              {hdState.score}
            </span>
          </div>
          <div className={`border border-sky-400/40 bg-sky-500/10 p-3 ${btnRadius}`}>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-sky-200">
              Hochrechnung ({hdConfig.totalDarts})
            </span>
            <span className="font-mono text-4xl font-black text-sky-300 tabular-nums">
              {hdState.projectedScore}
            </span>
          </div>
        </div>

        {!hdState.isFinished ? (
          <div className="space-y-2.5">
            <div className={`grid gap-2.5 ${hdConfig.target === 25 ? 'grid-cols-2' : 'grid-cols-3'}`}>
              <button
                type="button"
                onClick={() => handleHdThrow('single')}
                className={`flex min-h-[72px] flex-col items-center justify-center border border-emerald-400/50 bg-emerald-500/15 text-emerald-200 transition active:scale-95 ${btnRadius}`}
              >
                <span className="text-xl font-black">+1</span>
                <span className="text-xs font-bold">
                  {hdConfig.target === 25 ? 'Outer Bull' : `Single ${hdTargetLabel}`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleHdThrow('double')}
                className={`flex min-h-[72px] flex-col items-center justify-center border border-sky-400/50 bg-sky-500/15 text-sky-200 transition active:scale-95 ${btnRadius}`}
              >
                <span className="text-xl font-black">+2</span>
                <span className="text-xs font-bold">
                  {hdConfig.target === 25 ? 'Bullseye' : `Double ${hdTargetLabel}`}
                </span>
              </button>
              {hdConfig.target !== 25 && (
                <button
                  type="button"
                  onClick={() => handleHdThrow('triple')}
                  className={`flex min-h-[72px] flex-col items-center justify-center border border-amber-400/55 bg-amber-500/20 text-amber-200 transition active:scale-95 ${btnRadius}`}
                >
                  <span className="text-xl font-black">+3</span>
                  <span className="text-xs font-bold">Triple {hdTargetLabel}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleHdThrow('miss')}
                className={`col-span-2 min-h-[54px] border border-rose-500/45 bg-rose-500/15 text-sm font-black text-rose-200 transition active:scale-95 ${btnRadius}`}
              >
                Miss (0 Punkte)
              </button>
              <button
                type="button"
                disabled={hdThrows.length === 0}
                onClick={handleHdUndo}
                className={`glass-key flex min-h-[54px] items-center justify-center gap-1.5 text-xs font-bold text-amber-200 disabled:opacity-40 ${btnRadius}`}
              >
                <Undo2 className="h-4 w-4" />
                Undo
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-center">
            {lastSavedPb && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-3 py-1 text-xs font-black text-amber-300">
                <Trophy className="h-3.5 w-3.5" />
                Neuer Personal Best!
              </div>
            )}
            <p className="text-sm font-bold text-zinc-200">
              Fertig! {hdState.score} Punkte · {hdState.hitCount}/{hdConfig.totalDarts} Treffer (
              {hdState.hitRate.toFixed(1)} %)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={startSession}
                className={`flex min-h-[48px] items-center justify-center gap-1.5 bg-emerald-400 text-sm font-black text-zinc-950 ${btnRadius}`}
              >
                <RotateCcw className="h-4 w-4" />
                Nochmal
              </button>
              <button
                type="button"
                onClick={() => setStage('hub')}
                className={`glass-key flex min-h-[48px] items-center justify-center text-sm font-bold text-zinc-100 ${btnRadius}`}
              >
                Zum Hub
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-4 gap-1.5 border-t border-white/10 pt-3 text-center font-mono text-[11px] tabular-nums">
          <div className="rounded-lg bg-black/30 py-1.5 text-rose-300">M: {hdState.counts.miss}</div>
          <div className="rounded-lg bg-black/30 py-1.5 text-emerald-300">S: {hdState.counts.single}</div>
          <div className="rounded-lg bg-black/30 py-1.5 text-sky-300">D: {hdState.counts.double}</div>
          <div className="rounded-lg bg-black/30 py-1.5 text-amber-300">T: {hdState.counts.triple}</div>
        </div>
      </div>
    </div>
  );
}
