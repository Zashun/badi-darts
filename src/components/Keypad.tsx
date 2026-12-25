import { useState } from 'react';
import { Calculator, Check, Delete, Hash, SkipForward, Undo2, X } from 'lucide-react';
import { CRICKET_TARGETS } from '../game/constants';
import type { MatchState, Multiplier } from '../types/darts';

interface KeypadProps {
  matchState: MatchState;
  disabled?: boolean;
  onDart: (segment: number, multiplier: Multiplier) => Promise<{ error?: string }>;
  onVisitScore: (score: number) => Promise<{ error?: string }>;
  onSkipVisit: () => Promise<{ error?: string }>;
  onUndo: () => Promise<{ error?: string }>;
}

const QUICK_SCORES = [26, 41, 45, 60, 85, 100, 140, 180];

export function Keypad({
  matchState,
  disabled = false,
  onDart,
  onVisitScore,
  onSkipVisit,
  onUndo,
}: KeypadProps) {
  const [multiplier, setMultiplier] = useState<Multiplier>(1);
  const [inputMode, setInputMode] = useState<'dart' | 'sum'>('dart');
  const [sumBuffer, setSumBuffer] = useState('');
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const canUndo = Boolean(matchState.lastActiveThrow) && !disabled;
  const isX01 = matchState.match.mode === 'x01';
  const isCricket = matchState.match.mode === 'cricket';
  const isAtc = matchState.match.mode === 'around_the_clock';
  const isMidVisit = matchState.currentDartIndex !== 1;

  const handleDartPress = async (segment: number, overrideMultiplier?: Multiplier) => {
    if (disabled || matchState.isFinished) return;
    setFeedbackError(null);
    const mult: Multiplier = overrideMultiplier ?? (segment === 0 ? 1 : segment === 25 ? 1 : multiplier);
    const res = await onDart(segment, mult);
    if (res.error) setFeedbackError(res.error);
    setMultiplier(1);
  };

  const handleSumSubmit = async (explicitValue?: number) => {
    if (disabled || matchState.isFinished) return;
    const val = explicitValue ?? (sumBuffer === '' ? NaN : Number.parseInt(sumBuffer, 10));
    if (Number.isNaN(val)) {
      setFeedbackError('Bitte eine Zahl eingeben.');
      return;
    }
    setFeedbackError(null);
    const res = await onVisitScore(val);
    if (res.error) {
      setFeedbackError(res.error);
    } else {
      setSumBuffer('');
    }
  };

  const appendDigit = (d: string) => {
    setFeedbackError(null);
    setSumBuffer((prev) => {
      const next = prev === '0' ? d : `${prev}${d}`;
      if (Number.parseInt(next, 10) > 180) return prev;
      return next;
    });
  };

  // Around the Clock: Giant One-Thumb UI
  if (isAtc) {
    const activePlayer = matchState.players.find(
      (p) => p.player.id === matchState.currentTurnPlayerId
    );
    const target = activePlayer?.atc?.currentTarget ?? null;
    const targetLabel = target === 25 ? 'BULL' : target === null ? '—' : String(target);

    return (
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled || target === null}
            onClick={() => target !== null && handleDartPress(target, 1)}
            className="flex min-h-[96px] flex-col items-center justify-center rounded-2xl bg-emerald-500 text-zinc-950 shadow-lg transition active:scale-[0.97] disabled:opacity-40"
          >
            <span className="text-xs font-extrabold uppercase tracking-wider opacity-80">Treffer</span>
            <span className="tabular-nums text-4xl font-black">{targetLabel}</span>
          </button>
          <button
            type="button"
            disabled={disabled || target === null}
            onClick={() => handleDartPress(0, 1)}
            className="flex min-h-[96px] flex-col items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-100 transition active:scale-[0.97] hover:bg-zinc-800 disabled:opacity-40"
          >
            <X className="h-7 w-7 text-rose-400" />
            <span className="mt-1 text-base font-extrabold">Daneben</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled || target === null}
            onClick={() => {
              setFeedbackError(null);
              void onSkipVisit();
            }}
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 text-xs font-extrabold text-zinc-200 transition active:scale-[0.98] disabled:opacity-35"
          >
            <SkipForward className="h-4 w-4 text-rose-400" />
            Runde überspringen
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => {
              setFeedbackError(null);
              onUndo();
            }}
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 text-xs font-extrabold text-amber-300 transition active:scale-[0.98] disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
            Undo
          </button>
        </div>
      </div>
    );
  }

  // Cricket Keypad
  if (isCricket) {
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => setMultiplier(multiplier === 2 ? 1 : 2)}
            disabled={disabled}
            className={`min-h-[48px] rounded-xl text-sm font-black transition active:scale-[0.97] ${
              multiplier === 2
                ? 'bg-sky-500 text-zinc-950 shadow-[0_0_16px_rgba(14,165,233,0.45)]'
                : 'border border-zinc-700 bg-zinc-900 text-sky-300'
            }`}
          >
            DOUBLE
          </button>
          <button
            type="button"
            onClick={() => setMultiplier(multiplier === 3 ? 1 : 3)}
            disabled={disabled}
            className={`min-h-[48px] rounded-xl text-sm font-black transition active:scale-[0.97] ${
              multiplier === 3
                ? 'bg-fuchsia-500 text-zinc-950 shadow-[0_0_16px_rgba(217,70,239,0.45)]'
                : 'border border-zinc-700 bg-zinc-900 text-fuchsia-300'
            }`}
          >
            TRIPLE
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleDartPress(0, 1)}
            className="min-h-[48px] rounded-xl border border-rose-500/40 bg-rose-500/15 text-sm font-extrabold text-rose-300 active:scale-[0.97]"
          >
            MISS
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="flex min-h-[48px] items-center justify-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 text-sm font-extrabold text-amber-300 active:scale-[0.97] disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
            <span>Undo</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {CRICKET_TARGETS.filter((t) => t !== 25).map((num) => (
            <button
              key={num}
              type="button"
              disabled={disabled}
              onClick={() => handleDartPress(num)}
              className="flex min-h-[58px] items-center justify-center rounded-xl border border-zinc-700/90 bg-zinc-900 text-xl font-black text-zinc-50 tabular-nums transition hover:bg-zinc-800 active:scale-[0.96] disabled:opacity-40"
            >
              {multiplier === 2 ? `D${num}` : multiplier === 3 ? `T${num}` : num}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleDartPress(25, 1)}
            className="min-h-[52px] rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-sm font-black text-emerald-300 active:scale-[0.97] disabled:opacity-40"
          >
            25 · BULL
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleDartPress(25, 2)}
            className="min-h-[52px] rounded-xl border border-rose-500/40 bg-rose-500/20 text-sm font-black text-rose-300 active:scale-[0.97] disabled:opacity-40"
          >
            50 · DBULL
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setFeedbackError(null);
              void onSkipVisit();
            }}
            className="flex min-h-[52px] items-center justify-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 text-xs font-black text-zinc-200 active:scale-[0.97] disabled:opacity-40"
            title="Rest der Runde als Miss überspringen"
          >
            <SkipForward className="h-4 w-4 text-rose-400" />
            <span>Skip</span>
          </button>
        </div>
      </div>
    );
  }

  // X01 Keypad (Einzel-Dart OR Summen-Numpad)
  return (
    <div className="space-y-2">
      {/* Top control row: Multiplier/Mode + Undo */}
      <div className="grid grid-cols-4 gap-1.5">
        {isX01 && (
          <button
            type="button"
            onClick={() => {
              setFeedbackError(null);
              setInputMode((m) => (m === 'dart' ? 'sum' : 'dart'));
            }}
            className="flex min-h-[48px] items-center justify-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800/90 text-xs font-extrabold text-zinc-100 active:scale-[0.97]"
            title="Eingabemodus wechseln"
          >
            {inputMode === 'dart' ? (
              <>
                <Calculator className="h-4 w-4 text-emerald-400" />
                <span>Summe</span>
              </>
            ) : (
              <>
                <Hash className="h-4 w-4 text-emerald-400" />
                <span>Dart</span>
              </>
            )}
          </button>
        )}

        {inputMode === 'dart' ? (
          <>
            <button
              type="button"
              onClick={() => setMultiplier(multiplier === 2 ? 1 : 2)}
              disabled={disabled}
              className={`min-h-[48px] rounded-xl text-sm font-black transition active:scale-[0.97] ${
                multiplier === 2
                  ? 'bg-sky-500 text-zinc-950 shadow-[0_0_16px_rgba(14,165,233,0.45)]'
                  : 'border border-zinc-700 bg-zinc-900 text-sky-300'
              }`}
            >
              D
            </button>
            <button
              type="button"
              onClick={() => setMultiplier(multiplier === 3 ? 1 : 3)}
              disabled={disabled}
              className={`min-h-[48px] rounded-xl text-sm font-black transition active:scale-[0.97] ${
                multiplier === 3
                  ? 'bg-fuchsia-500 text-zinc-950 shadow-[0_0_16px_rgba(217,70,239,0.45)]'
                  : 'border border-zinc-700 bg-zinc-900 text-fuchsia-300'
              }`}
            >
              T
            </button>
          </>
        ) : (
          <div className="col-span-2 flex min-h-[48px] items-center justify-end rounded-xl border border-emerald-500/40 bg-zinc-950 px-3 font-mono text-2xl font-black text-emerald-300 tabular-nums">
            {sumBuffer || '0'}
          </div>
        )}

        <button
          type="button"
          disabled={!canUndo}
          onClick={() => {
            setFeedbackError(null);
            onUndo();
          }}
          className="flex min-h-[48px] items-center justify-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 text-xs font-extrabold text-amber-300 active:scale-[0.97] disabled:opacity-35"
        >
          <Undo2 className="h-4 w-4" />
          <span>Undo</span>
        </button>
      </div>

      {feedbackError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-center text-xs font-semibold text-rose-200">
          {feedbackError}
        </div>
      )}

      {inputMode === 'dart' ? (
        <>
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: 20 }, (_, i) => i + 1).map((num) => (
              <button
                key={num}
                type="button"
                disabled={disabled}
                onClick={() => handleDartPress(num)}
                className="flex min-h-[48px] items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-base font-black text-zinc-50 tabular-nums transition hover:bg-zinc-800 active:scale-[0.95] disabled:opacity-40 sm:min-h-[52px] sm:text-lg md:min-h-[56px]"
              >
                {multiplier === 2 ? `D${num}` : multiplier === 3 ? `T${num}` : num}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleDartPress(0, 1)}
              className="min-h-[48px] rounded-xl border border-rose-500/40 bg-rose-500/15 text-xs font-black text-rose-300 active:scale-[0.97] disabled:opacity-40 sm:text-sm"
            >
              MISS
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleDartPress(25, 1)}
              className="min-h-[48px] rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-xs font-black text-emerald-300 active:scale-[0.97] disabled:opacity-40 sm:text-sm"
            >
              25 BULL
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleDartPress(25, 2)}
              className="min-h-[48px] rounded-xl border border-rose-500/40 bg-rose-500/20 text-xs font-black text-rose-300 active:scale-[0.97] disabled:opacity-40 sm:text-sm"
            >
              50 DBULL
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setFeedbackError(null);
                void onSkipVisit();
              }}
              className="flex min-h-[48px] items-center justify-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 text-xs font-black text-zinc-200 active:scale-[0.97] disabled:opacity-40"
              title="Restliche Darts dieser Runde als Miss überspringen"
            >
              <SkipForward className="h-3.5 w-3.5 text-rose-400" />
              <span>Skip</span>
            </button>
          </div>
        </>
      ) : (
        <div className="space-y-1.5">
          {isMidVisit && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-center text-[11px] font-semibold text-amber-200">
              Laufende Aufnahme ({matchState.currentDartIndex - 1}/3). Bitte erst per Einzel-Dart beenden oder Undo drücken.
            </div>
          )}

          {/* Quick scores */}
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_SCORES.map((val) => (
              <button
                key={val}
                type="button"
                disabled={disabled || isMidVisit}
                onClick={() => handleSumSubmit(val)}
                className="min-h-[38px] shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 font-mono text-xs font-black text-zinc-100 active:scale-[0.95] disabled:opacity-35"
              >
                {val}
              </button>
            ))}
          </div>

          {/* Calculator Numpad */}
          <div className="grid grid-cols-3 gap-1.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={disabled || isMidVisit}
                onClick={() => appendDigit(digit)}
                className="min-h-[50px] rounded-xl border border-zinc-800 bg-zinc-900 text-xl font-black text-zinc-50 tabular-nums active:scale-[0.96] disabled:opacity-35"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              disabled={disabled || isMidVisit}
              onClick={() => {
                setFeedbackError(null);
                setSumBuffer((p) => p.slice(0, -1));
              }}
              className="flex min-h-[50px] items-center justify-center rounded-xl border border-zinc-700 bg-zinc-800 text-zinc-200 active:scale-[0.96] disabled:opacity-35"
              aria-label="Löschen"
            >
              <Delete className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={disabled || isMidVisit}
              onClick={() => appendDigit('0')}
              className="min-h-[50px] rounded-xl border border-zinc-800 bg-zinc-900 text-xl font-black text-zinc-50 tabular-nums active:scale-[0.96] disabled:opacity-35"
            >
              0
            </button>
            <button
              type="button"
              disabled={disabled || isMidVisit || sumBuffer === ''}
              onClick={() => handleSumSubmit()}
              className="flex min-h-[50px] items-center justify-center gap-1 rounded-xl bg-emerald-500 text-base font-black text-zinc-950 active:scale-[0.96] disabled:opacity-35"
            >
              <Check className="h-5 w-5" />
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
