import { useState } from 'react';
import { Calculator, Check, Delete, Hash, SkipForward, Undo2, X } from 'lucide-react';
import { CRICKET_TARGETS } from '../game/constants';
import { useAppSettings } from '../services/settings';
import type { MatchState, Multiplier } from '../types/darts';

interface KeypadProps {
  matchState: MatchState;
  disabled?: boolean;
  expanded?: boolean;
  onDart: (segment: number, multiplier: Multiplier) => Promise<{ error?: string }>;
  onVisitScore: (score: number) => Promise<{ error?: string }>;
  onSkipVisit: () => Promise<{ error?: string }>;
  onUndo: () => Promise<{ error?: string }>;
}

const QUICK_SCORES = [26, 41, 45, 60, 85, 100, 140, 180];

export function Keypad({
  matchState,
  disabled = false,
  expanded = false,
  onDart,
  onVisitScore,
  onSkipVisit,
  onUndo,
}: KeypadProps) {
  const [settings] = useAppSettings();
  const isArena = settings.theme === 'pro_arena';
  const [multiplier, setMultiplier] = useState<Multiplier>(1);
  const [inputMode, setInputMode] = useState<'dart' | 'sum'>('dart');
  const [sumBuffer, setSumBuffer] = useState('');
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const canUndo = Boolean(matchState.lastActiveThrow) && !disabled;
  const isX01 = matchState.match.mode === 'x01';
  const isCricket = matchState.match.mode === 'cricket';
  const isAtc = matchState.match.mode === 'around_the_clock';
  const isMidVisit = matchState.currentDartIndex !== 1;
  const keyRadius = isArena ? 'rounded-lg' : 'rounded-xl';

  const handleDartPress = async (segment: number, overrideMultiplier?: Multiplier) => {
    if (disabled || matchState.isFinished) return;
    setFeedbackError(null);
    const mult: Multiplier =
      overrideMultiplier ?? (segment === 0 ? 1 : segment === 25 ? 1 : multiplier);
    setMultiplier(1);
    const res = await onDart(segment, mult);
    if (res.error) setFeedbackError(res.error);
  };

  const handleSumSubmit = async (explicitValue?: number) => {
    if (disabled || matchState.isFinished) return;
    const val = explicitValue ?? (sumBuffer === '' ? NaN : Number.parseInt(sumBuffer, 10));
    if (Number.isNaN(val)) {
      setFeedbackError('Bitte eine Zahl eingeben.');
      return;
    }
    setFeedbackError(null);
    setSumBuffer('');
    const res = await onVisitScore(val);
    if (res.error) {
      setFeedbackError(res.error);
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

  // Around the Clock: Fluid full-height One-Thumb UI
  if (isAtc) {
    const activePlayer = matchState.players.find(
      (p) => p.player.id === matchState.currentTurnPlayerId
    );
    const target = activePlayer?.atc?.currentTarget ?? null;
    const targetLabel = target === 25 ? 'BULL' : target === null ? '—' : String(target);

    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <div className="grid min-h-[112px] flex-1 grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled || target === null}
            onClick={() => target !== null && void handleDartPress(target, 1)}
            className={`flex min-h-[96px] flex-col items-center justify-center bg-emerald-500 text-zinc-950 shadow-lg transition active:scale-[0.97] disabled:opacity-40 ${
              isArena ? 'rounded-lg' : 'rounded-2xl'
            }`}
          >
            <span className="text-xs font-extrabold uppercase tracking-wider opacity-80 md:text-sm">
              Treffer
            </span>
            <span className="tabular-nums text-4xl font-black md:text-6xl">{targetLabel}</span>
          </button>
          <button
            type="button"
            disabled={disabled || target === null}
            onClick={() => void handleDartPress(0, 1)}
            className={`flex min-h-[96px] flex-col items-center justify-center border border-zinc-700 bg-zinc-900 text-zinc-100 transition hover:bg-zinc-800 active:scale-[0.97] disabled:opacity-40 ${
              isArena ? 'rounded-lg' : 'rounded-2xl'
            }`}
          >
            <X className="h-8 w-8 text-rose-400 md:h-11 md:w-11" />
            <span className="mt-1 text-base font-extrabold md:text-xl">Daneben</span>
          </button>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled || target === null}
            onClick={() => {
              setFeedbackError(null);
              void onSkipVisit();
            }}
            className={`flex min-h-[52px] items-center justify-center gap-1.5 border border-zinc-700 bg-zinc-900 text-xs font-extrabold text-zinc-200 transition active:scale-[0.98] disabled:opacity-35 md:text-sm ${keyRadius}`}
          >
            <SkipForward className="h-4 w-4 text-rose-400" />
            Runde überspringen
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => {
              setFeedbackError(null);
              void onUndo();
            }}
            className={`flex min-h-[52px] items-center justify-center gap-1.5 border border-amber-500/40 bg-amber-500/15 text-xs font-extrabold text-amber-300 transition active:scale-[0.98] disabled:opacity-35 md:text-sm ${keyRadius}`}
          >
            <Undo2 className="h-4 w-4" />
            Undo
          </button>
        </div>
      </div>
    );
  }

  // Cricket Keypad: fluid proportional height & width
  if (isCricket) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <div className="grid shrink-0 grid-cols-4 gap-1.5 md:gap-2">
          <button
            type="button"
            onClick={() => setMultiplier(multiplier === 2 ? 1 : 2)}
            disabled={disabled}
            className={`min-h-[48px] text-sm font-black transition active:scale-[0.97] md:min-h-[56px] md:text-base ${keyRadius} ${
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
            className={`min-h-[48px] text-sm font-black transition active:scale-[0.97] md:min-h-[56px] md:text-base ${keyRadius} ${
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
            onClick={() => void handleDartPress(0, 1)}
            className={`min-h-[48px] border border-rose-500/40 bg-rose-500/15 text-sm font-extrabold text-rose-300 active:scale-[0.97] md:min-h-[56px] md:text-base ${keyRadius}`}
          >
            MISS
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => void onUndo()}
            className={`flex min-h-[48px] items-center justify-center gap-1 border border-amber-500/40 bg-amber-500/15 text-sm font-extrabold text-amber-300 active:scale-[0.97] disabled:opacity-35 md:min-h-[56px] md:text-base ${keyRadius}`}
          >
            <Undo2 className="h-4 w-4" />
            <span>Undo</span>
          </button>
        </div>

        <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-3 gap-1.5 md:gap-2">
          {CRICKET_TARGETS.filter((t) => t !== 25).map((num) => (
            <button
              key={num}
              type="button"
              disabled={disabled}
              onClick={() => void handleDartPress(num)}
              className={`glass-key flex items-center justify-center font-black text-zinc-50 tabular-nums transition active:scale-[0.96] disabled:opacity-40 ${keyRadius} ${
                expanded
                  ? 'min-h-[68px] text-2xl md:text-4xl'
                  : 'min-h-[58px] text-xl md:text-3xl'
              }`}
            >
              {multiplier === 2 ? `D${num}` : multiplier === 3 ? `T${num}` : num}
            </button>
          ))}
        </div>

        <div className="grid shrink-0 grid-cols-3 gap-1.5 md:gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => void handleDartPress(25, 1)}
            className={`min-h-[52px] border border-emerald-500/40 bg-emerald-500/15 text-sm font-black text-emerald-300 active:scale-[0.97] disabled:opacity-40 md:min-h-[60px] md:text-base ${keyRadius}`}
          >
            25 · BULL
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => void handleDartPress(25, 2)}
            className={`min-h-[52px] border border-rose-500/40 bg-rose-500/20 text-sm font-black text-rose-300 active:scale-[0.97] disabled:opacity-40 md:min-h-[60px] md:text-base ${keyRadius}`}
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
            className={`flex min-h-[52px] items-center justify-center gap-1 border border-zinc-700 bg-zinc-900 text-xs font-black text-zinc-200 active:scale-[0.97] disabled:opacity-40 md:min-h-[60px] md:text-sm ${keyRadius}`}
            title="Rest der Runde als Miss überspringen"
          >
            <SkipForward className="h-4 w-4 text-rose-400" />
            <span>Skip</span>
          </button>
        </div>
      </div>
    );
  }

  // X01 Keypad (Einzel-Dart OR Summen-Numpad): fluid full-height & width
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {/* Top control row: Multiplier/Mode + Undo */}
      <div className="grid shrink-0 grid-cols-4 gap-1.5 md:gap-2">
        {isX01 && (
          <button
            type="button"
            onClick={() => {
              setFeedbackError(null);
              setInputMode((m) => (m === 'dart' ? 'sum' : 'dart'));
            }}
            className={`flex min-h-[48px] items-center justify-center gap-1 border border-zinc-700 bg-zinc-800/90 text-xs font-extrabold text-zinc-100 active:scale-[0.97] md:min-h-[56px] md:text-sm ${keyRadius}`}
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
              className={`min-h-[48px] text-sm font-black transition active:scale-[0.97] md:min-h-[56px] md:text-lg ${keyRadius} ${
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
              className={`min-h-[48px] text-sm font-black transition active:scale-[0.97] md:min-h-[56px] md:text-lg ${keyRadius} ${
                multiplier === 3
                  ? 'bg-fuchsia-500 text-zinc-950 shadow-[0_0_16px_rgba(217,70,239,0.45)]'
                  : 'border border-zinc-700 bg-zinc-900 text-fuchsia-300'
              }`}
            >
              T
            </button>
          </>
        ) : (
          <div
            className={`col-span-2 flex min-h-[48px] items-center justify-end border border-emerald-500/40 bg-zinc-950 px-3 font-mono text-2xl font-black text-emerald-300 tabular-nums md:min-h-[56px] md:text-3xl ${keyRadius}`}
          >
            {sumBuffer || '0'}
          </div>
        )}

        <button
          type="button"
          disabled={!canUndo}
          onClick={() => {
            setFeedbackError(null);
            void onUndo();
          }}
          className={`flex min-h-[48px] items-center justify-center gap-1 border border-amber-500/40 bg-amber-500/15 text-xs font-extrabold text-amber-300 active:scale-[0.97] disabled:opacity-35 md:min-h-[56px] md:text-sm ${keyRadius}`}
        >
          <Undo2 className="h-4 w-4" />
          <span>Undo</span>
        </button>
      </div>

      {feedbackError && (
        <div className="shrink-0 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-center text-xs font-semibold text-rose-200">
          {feedbackError}
        </div>
      )}

      {inputMode === 'dart' ? (
        <>
          <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-5 gap-1.5 md:gap-2">
            {Array.from({ length: 20 }, (_, i) => i + 1).map((num) => (
              <button
                key={num}
                type="button"
                disabled={disabled}
                onClick={() => void handleDartPress(num)}
                className={`glass-key flex items-center justify-center font-black text-zinc-50 tabular-nums transition active:scale-[0.95] disabled:opacity-40 ${keyRadius} ${
                  expanded
                    ? 'min-h-[54px] text-lg sm:text-xl md:text-2xl lg:text-3xl'
                    : 'min-h-[48px] text-base sm:text-lg md:text-xl lg:text-2xl'
                }`}
              >
                {multiplier === 2 ? `D${num}` : multiplier === 3 ? `T${num}` : num}
              </button>
            ))}
          </div>

          <div className="grid shrink-0 grid-cols-4 gap-1.5 md:gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => void handleDartPress(0, 1)}
              className={`min-h-[50px] border border-rose-500/40 bg-rose-500/15 text-xs font-black text-rose-300 active:scale-[0.97] disabled:opacity-40 sm:text-sm md:min-h-[58px] md:text-base ${keyRadius}`}
            >
              MISS
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => void handleDartPress(25, 1)}
              className={`min-h-[50px] border border-emerald-500/40 bg-emerald-500/15 text-xs font-black text-emerald-300 active:scale-[0.97] disabled:opacity-40 sm:text-sm md:min-h-[58px] md:text-base ${keyRadius}`}
            >
              25 BULL
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => void handleDartPress(25, 2)}
              className={`min-h-[50px] border border-rose-500/40 bg-rose-500/20 text-xs font-black text-rose-300 active:scale-[0.97] disabled:opacity-40 sm:text-sm md:min-h-[58px] md:text-base ${keyRadius}`}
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
              className={`flex min-h-[50px] items-center justify-center gap-1 border border-zinc-700 bg-zinc-900 text-xs font-black text-zinc-200 active:scale-[0.97] disabled:opacity-40 md:min-h-[58px] md:text-sm ${keyRadius}`}
              title="Restliche Darts dieser Runde als Miss überspringen"
            >
              <SkipForward className="h-3.5 w-3.5 text-rose-400" />
              <span>Skip</span>
            </button>
          </div>
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 md:gap-2">
          {isMidVisit && (
            <div className="shrink-0 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-center text-[11px] font-semibold text-amber-200">
              Laufende Aufnahme ({matchState.currentDartIndex - 1}/3). Bitte erst per Einzel-Dart beenden oder Undo drücken.
            </div>
          )}

          {/* Quick scores */}
          <div className="no-scrollbar flex shrink-0 gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_SCORES.map((val) => (
              <button
                key={val}
                type="button"
                disabled={disabled || isMidVisit}
                onClick={() => void handleSumSubmit(val)}
                className="min-h-[42px] shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 font-mono text-xs font-black text-zinc-100 active:scale-[0.95] disabled:opacity-35 md:min-h-[48px] md:text-sm"
              >
                {val}
              </button>
            ))}
          </div>

          {/* Calculator Numpad */}
          <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-3 gap-1.5 md:gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={disabled || isMidVisit}
                onClick={() => appendDigit(digit)}
                className={`glass-key min-h-[50px] text-xl font-black text-zinc-50 tabular-nums active:scale-[0.96] disabled:opacity-35 md:text-3xl ${keyRadius}`}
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
              className={`flex min-h-[50px] items-center justify-center border border-zinc-700 bg-zinc-800 text-zinc-200 active:scale-[0.96] disabled:opacity-35 ${keyRadius}`}
              aria-label="Löschen"
            >
              <Delete className="h-5 w-5 md:h-7 md:w-7" />
            </button>
            <button
              type="button"
              disabled={disabled || isMidVisit}
              onClick={() => appendDigit('0')}
              className={`min-h-[50px] border border-zinc-800 bg-zinc-900 text-xl font-black text-zinc-50 tabular-nums active:scale-[0.96] disabled:opacity-35 md:text-3xl ${keyRadius}`}
            >
              0
            </button>
            <button
              type="button"
              disabled={disabled || isMidVisit || sumBuffer === ''}
              onClick={() => void handleSumSubmit()}
              className={`flex min-h-[50px] items-center justify-center gap-1 bg-emerald-500 text-base font-black text-zinc-950 active:scale-[0.96] disabled:opacity-35 md:text-xl ${keyRadius}`}
            >
              <Check className="h-5 w-5 md:h-6 md:w-6" />
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
