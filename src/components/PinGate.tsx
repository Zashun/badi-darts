import { useCallback, useEffect, useState } from 'react';
import { Delete, Lock, RotateCcw } from 'lucide-react';
import { unlockDeviceWithPin } from '../services/access';
import { triggerHaptic } from '../services/haptics';

interface PinGateProps {
  onUnlocked: () => void;
}

const PIN_LENGTH = 6;

export function PinGate({ onUnlocked }: PinGateProps) {
  const [pin, setPin] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitPin = useCallback(
    async (candidate: string) => {
      if (candidate.length !== PIN_LENGTH || checking) return;
      setChecking(true);
      setError(null);
      const res = await unlockDeviceWithPin(candidate);
      if (res.ok) {
        triggerHaptic('checkout');
        onUnlocked();
      } else {
        triggerHaptic('bust');
        setError(res.error ?? 'Falscher Club-PIN.');
        setPin('');
      }
      setChecking(false);
    },
    [checking, onUnlocked]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (checking) return;
      setError(null);
      setPin((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = `${prev}${digit}`;
        if (next.length === PIN_LENGTH) {
          void submitPin(next);
        } else {
          triggerHaptic('hit');
        }
        return next;
      });
    },
    [checking, submitPin]
  );

  const backspace = useCallback(() => {
    if (checking) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [checking]);

  const clear = useCallback(() => {
    if (checking) return;
    setError(null);
    setPin('');
  }, [checking]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) {
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        backspace();
      } else if (e.key === 'Escape') {
        clear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, backspace, clear]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-zinc-950 px-4 py-8 text-zinc-50">
      <div className="w-full max-w-xs space-y-6">
        <div className="flex flex-col items-center text-center">
          <img
            src="./logo.png"
            alt="BaDi Darts"
            className="mb-3 h-20 w-20 rounded-2xl object-cover shadow-[0_0_28px_rgba(16,185,129,0.28)] ring-1 ring-emerald-500/40"
          />
          <h1 className="flex items-center gap-1.5 text-xl font-black tracking-tight text-white">
            <Lock className="h-4 w-4 text-emerald-400" />
            <span>BaDi Darts</span>
          </h1>
          <p className="mt-1 text-xs font-medium text-zinc-400">
            Bitte 6-stelligen Club-PIN eingeben
          </p>
        </div>

        {/* 6 PIN dots */}
        <div className="flex items-center justify-center gap-3" aria-label={`PIN-Eingabe: ${pin.length} von ${PIN_LENGTH} Ziffern`}>
          {Array.from({ length: PIN_LENGTH }, (_, idx) => {
            const filled = idx < pin.length;
            return (
              <span
                key={idx}
                className={`h-4 w-4 rounded-full border-2 transition-all ${
                  error
                    ? 'border-rose-500 bg-rose-500/20'
                    : filled
                      ? 'scale-110 border-emerald-400 bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.65)]'
                      : 'border-zinc-700 bg-zinc-900'
                }`}
              />
            );
          })}
        </div>

        <div className="min-h-[20px] text-center">
          {checking ? (
            <span className="text-xs font-semibold text-emerald-400">Prüfe Club-PIN...</span>
          ) : error ? (
            <span className="text-xs font-bold text-rose-400">{error}</span>
          ) : null}
        </div>

        {/* Mobile-first numeric touch keypad */}
        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={checking}
              onClick={() => appendDigit(digit)}
              className="flex min-h-[58px] items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-2xl font-black text-zinc-50 tabular-nums transition hover:bg-zinc-800 active:scale-[0.95] disabled:opacity-50"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            disabled={checking || pin.length === 0}
            onClick={clear}
            aria-label="Zurücksetzen"
            className="flex min-h-[58px] items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/70 text-zinc-400 transition hover:text-zinc-100 active:scale-[0.95] disabled:opacity-35"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          <button
            type="button"
            disabled={checking}
            onClick={() => appendDigit('0')}
            className="flex min-h-[58px] items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-2xl font-black text-zinc-50 tabular-nums transition hover:bg-zinc-800 active:scale-[0.95] disabled:opacity-50"
          >
            0
          </button>
          <button
            type="button"
            disabled={checking || pin.length === 0}
            onClick={backspace}
            aria-label="Löschen"
            className="flex min-h-[58px] items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/70 text-zinc-300 transition hover:text-white active:scale-[0.95] disabled:opacity-35"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <p className="text-center text-[11px] leading-relaxed text-zinc-500">
          Wird auf diesem Gerät gespeichert – kein Account nötig.
        </p>
      </div>
    </div>
  );
}
