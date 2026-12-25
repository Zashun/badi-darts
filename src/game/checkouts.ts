import type { DartInput, Multiplier, X01Settings } from '../types/darts';

/**
 * Standard PDC Double-Out checkout routes (170 down to 2).
 */
export const DOUBLE_OUT_CHECKOUTS: Record<number, string[]> = {
  170: ['T20', 'T20', 'BULL'],
  167: ['T20', 'T19', 'BULL'],
  164: ['T20', 'T18', 'BULL'],
  161: ['T20', 'T17', 'BULL'],
  160: ['T20', 'T20', 'D20'],
  158: ['T20', 'T20', 'D19'],
  157: ['T20', 'T19', 'D20'],
  156: ['T20', 'T20', 'D18'],
  155: ['T20', 'T19', 'D19'],
  154: ['T20', 'T18', 'D20'],
  153: ['T20', 'T19', 'D18'],
  152: ['T20', 'T20', 'D16'],
  151: ['T20', 'T17', 'D20'],
  150: ['T20', 'T18', 'D18'],
  149: ['T20', 'T19', 'D16'],
  148: ['T20', 'T16', 'D20'],
  147: ['T20', 'T17', 'D18'],
  146: ['T20', 'T18', 'D16'],
  145: ['T20', 'T15', 'D20'],
  144: ['T20', 'T20', 'D12'],
  143: ['T20', 'T17', 'D16'],
  142: ['T20', 'T14', 'D20'],
  141: ['T20', 'T19', 'D12'],
  140: ['T20', 'T20', 'D10'],
  139: ['T19', 'T14', 'D20'],
  138: ['T20', 'T18', 'D12'],
  137: ['T20', 'T19', 'D10'],
  136: ['T20', 'T20', 'D8'],
  135: ['BULL', 'T15', 'D20'],
  134: ['T20', 'T14', 'D16'],
  133: ['T20', 'T19', 'D8'],
  132: ['BULL', 'BULL', 'D16'],
  131: ['T20', 'T13', 'D16'],
  130: ['T20', 'T20', 'D5'],
  129: ['T19', 'T16', 'D12'],
  128: ['T18', 'T14', 'D16'],
  127: ['T20', 'T17', 'D8'],
  126: ['T19', 'T19', 'D6'],
  125: ['25', 'T20', 'D20'],
  124: ['T20', 'T16', 'D8'],
  123: ['T19', 'T16', 'D9'],
  122: ['T18', 'T20', 'D4'],
  121: ['T20', 'T11', 'D14'],
  120: ['T20', '20', 'D20'],
  119: ['T19', 'T12', 'D13'],
  118: ['T20', '18', 'D20'],
  117: ['T20', '17', 'D20'],
  116: ['T20', '16', 'D20'],
  115: ['T20', '15', 'D20'],
  114: ['T20', '14', 'D20'],
  113: ['T20', '13', 'D20'],
  112: ['T20', '12', 'D20'],
  111: ['T20', '19', 'D16'],
  110: ['T20', '18', 'D16'],
  109: ['T20', '17', 'D16'],
  108: ['T20', '16', 'D16'],
  107: ['T19', '18', 'D16'],
  106: ['T20', '14', 'D16'],
  105: ['T20', '13', 'D16'],
  104: ['T18', '18', 'D16'],
  103: ['T20', '11', 'D16'],
  102: ['T20', '10', 'D16'],
  101: ['T20', '9', 'D16'],
  100: ['T20', 'D20'],
  99: ['T19', '10', 'D16'],
  98: ['T20', 'D19'],
  97: ['T19', 'D20'],
  96: ['T20', 'D18'],
  95: ['T19', 'D19'],
  94: ['T18', 'D20'],
  93: ['T19', 'D18'],
  92: ['T20', 'D16'],
  91: ['T17', 'D20'],
  90: ['T20', 'D15'],
  89: ['T19', 'D16'],
  88: ['T20', 'D14'],
  87: ['T17', 'D18'],
  86: ['T18', 'D16'],
  85: ['T15', 'D20'],
  84: ['T20', 'D12'],
  83: ['T17', 'D16'],
  82: ['BULL', 'D16'],
  81: ['T19', 'D12'],
  80: ['T20', 'D10'],
  79: ['T19', 'D11'],
  78: ['T18', 'D12'],
  77: ['T19', 'D10'],
  76: ['T20', 'D8'],
  75: ['T17', 'D12'],
  74: ['T14', 'D16'],
  73: ['T19', 'D8'],
  72: ['T16', 'D12'],
  71: ['T13', 'D16'],
  70: ['T18', 'D8'],
  69: ['T19', 'D6'],
  68: ['T20', 'D4'],
  67: ['T17', 'D8'],
  66: ['T10', 'D18'],
  65: ['25', 'D20'],
  64: ['T16', 'D8'],
  63: ['T13', 'D12'],
  62: ['T10', 'D16'],
  61: ['25', 'D18'],
  60: ['20', 'D20'],
  59: ['19', 'D20'],
  58: ['18', 'D20'],
  57: ['17', 'D20'],
  56: ['16', 'D20'],
  55: ['15', 'D20'],
  54: ['14', 'D20'],
  53: ['13', 'D20'],
  52: ['20', 'D16'],
  51: ['19', 'D16'],
  50: ['BULL'],
  49: ['17', 'D16'],
  48: ['16', 'D16'],
  47: ['15', 'D16'],
  46: ['14', 'D16'],
  45: ['13', 'D16'],
  44: ['12', 'D16'],
  43: ['11', 'D16'],
  42: ['10', 'D16'],
  41: ['9', 'D16'],
  40: ['D20'],
  39: ['7', 'D16'],
  38: ['D19'],
  37: ['5', 'D16'],
  36: ['D18'],
  35: ['3', 'D16'],
  34: ['D17'],
  33: ['1', 'D16'],
  32: ['D16'],
  31: ['15', 'D8'],
  30: ['D15'],
  29: ['13', 'D8'],
  28: ['D14'],
  27: ['11', 'D8'],
  26: ['D13'],
  25: ['9', 'D8'],
  24: ['D12'],
  23: ['7', 'D8'],
  22: ['D11'],
  21: ['5', 'D8'],
  20: ['D10'],
  19: ['3', 'D8'],
  18: ['D9'],
  17: ['1', 'D8'],
  16: ['D8'],
  15: ['7', 'D4'],
  14: ['D7'],
  13: ['5', 'D4'],
  12: ['D6'],
  11: ['3', 'D4'],
  10: ['D5'],
  9: ['1', 'D4'],
  8: ['D4'],
  7: ['3', 'D2'],
  6: ['D3'],
  5: ['1', 'D2'],
  4: ['D2'],
  3: ['1', 'D1'],
  2: ['D1'],
};

interface DartOption {
  label: string;
  segment: number;
  multiplier: Multiplier;
  score: number;
}

const ALL_SCORING_DARTS: DartOption[] = (() => {
  const list: DartOption[] = [];
  for (let s = 20; s >= 1; s--) {
    list.push({ label: `T${s}`, segment: s, multiplier: 3, score: s * 3 });
  }
  list.push({ label: 'BULL', segment: 25, multiplier: 2, score: 50 });
  for (let s = 20; s >= 1; s--) {
    list.push({ label: `D${s}`, segment: s, multiplier: 2, score: s * 2 });
  }
  list.push({ label: '25', segment: 25, multiplier: 1, score: 25 });
  for (let s = 20; s >= 1; s--) {
    list.push({ label: `${s}`, segment: s, multiplier: 1, score: s });
  }
  return list;
})();

function getValidFinishingDarts(outMode: X01Settings['outMode']): DartOption[] {
  if (outMode === 'single') return ALL_SCORING_DARTS;
  if (outMode === 'master') {
    return ALL_SCORING_DARTS.filter((d) => d.multiplier === 2 || d.multiplier === 3);
  }
  return ALL_SCORING_DARTS.filter((d) => d.multiplier === 2);
}

function solveCheckoutDarts(
  remaining: number,
  dartsLeft: number,
  outMode: X01Settings['outMode']
): DartOption[] | null {
  if (remaining <= 0 || remaining > 170 || dartsLeft <= 0) return null;
  if (outMode !== 'single' && remaining === 1) return null;

  const finishers = getValidFinishingDarts(outMode);

  // 1-dart finish
  const one = finishers.find((d) => d.score === remaining);
  if (one) return [one];
  if (dartsLeft < 2) return null;

  // Prefer higher-value setup shots (T20, T19, ..., S20, ...)
  const setupOrder = ALL_SCORING_DARTS;

  // 2-dart finish
  for (const d1 of setupOrder) {
    const rest = remaining - d1.score;
    if (rest <= 0) continue;
    const d2 = finishers.find((d) => d.score === rest);
    if (d2) return [d1, d2];
  }
  if (dartsLeft < 3) return null;

  // 3-dart finish
  for (const d1 of setupOrder) {
    const rest1 = remaining - d1.score;
    if (rest1 <= 1 && outMode !== 'single') continue;
    if (rest1 > 120) continue;
    for (const d2 of setupOrder) {
      const rest2 = rest1 - d2.score;
      if (rest2 <= 0) continue;
      const d3 = finishers.find((d) => d.score === rest2);
      if (d3) return [d1, d2, d3];
    }
  }

  return null;
}

/**
 * Returns the live checkout suggestion array (e.g. ['T20', 'T20', 'BULL']) or null.
 */
export function getCheckoutSuggestion(
  remaining: number,
  dartsLeft: 1 | 2 | 3,
  outMode: X01Settings['outMode']
): string[] | null {
  if (remaining <= 0 || remaining > 170) return null;
  if (outMode !== 'single' && remaining === 1) return null;

  if (outMode === 'double') {
    const route = DOUBLE_OUT_CHECKOUTS[remaining];
    if (!route) return null;
    if (route.length <= dartsLeft) return route;
    // Try if an alternate shorter route fits (e.g. 50 with 1 dart is BULL)
    const fallback = solveCheckoutDarts(remaining, dartsLeft, 'double');
    return fallback ? fallback.map((d) => d.label) : null;
  }

  const solved = solveCheckoutDarts(remaining, dartsLeft, outMode);
  return solved ? solved.map((d) => d.label) : null;
}

const FAVORITE_DOUBLES = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2] as const;

function parseDartLabelScore(label: string): number {
  if (label === 'BULL') return 50;
  if (label === '25') return 25;
  if (label.startsWith('T')) return Number.parseInt(label.slice(1), 10) * 3;
  if (label.startsWith('D')) return Number.parseInt(label.slice(1), 10) * 2;
  return Number.parseInt(label, 10);
}

function isValidFinishLabel(label: string, outMode: X01Settings['outMode']): boolean {
  if (outMode === 'single') return true;
  if (outMode === 'master') return label === 'BULL' || label.startsWith('D') || label.startsWith('T');
  return label === 'BULL' || label.startsWith('D');
}

/**
 * Returns up to 3 distinct, mathematically verified checkout routes (primary route first)
 * including practical Double-Out alternatives (e.g. 82 -> BULL→D16, T14→D20, 2→T20→D10).
 */
export function getCheckoutAlternatives(
  remaining: number,
  dartsLeft: 1 | 2 | 3,
  outMode: X01Settings['outMode']
): string[][] {
  if (remaining <= 0 || remaining > 170) return [];
  if (outMode !== 'single' && remaining === 1) return [];

  const routes: string[][] = [];
  const seen = new Set<string>();

  const tryAdd = (candidate: string[] | null) => {
    if (!candidate || candidate.length === 0 || candidate.length > dartsLeft) return;
    const sum = candidate.reduce((acc, label) => acc + parseDartLabelScore(label), 0);
    if (sum !== remaining) return;
    if (!isValidFinishLabel(candidate[candidate.length - 1], outMode)) return;
    const key = candidate.join('-');
    if (seen.has(key)) return;
    seen.add(key);
    routes.push(candidate);
  };

  tryAdd(getCheckoutSuggestion(remaining, dartsLeft, outMode));

  if (outMode === 'double' && routes.length > 0 && dartsLeft >= 2) {
    // 1) Alternative 2-dart route avoiding BULL & favoring popular doubles
    for (const dbl of FAVORITE_DOUBLES) {
      const rest = remaining - dbl * 2;
      if (rest <= 0 || rest > 60) continue;
      if (rest <= 20) {
        tryAdd([`${rest}`, `D${dbl}`]);
      } else if (rest % 3 === 0 && rest / 3 <= 20) {
        tryAdd([`T${rest / 3}`, `D${dbl}`]);
      }
      if (routes.length >= 2) break;
    }

    // 2) Practical 3-dart setup route starting with a single + T20/T19 -> favorite double
    //    (e.g. 82 -> 2, T20, D10)
    if (dartsLeft === 3 && routes.length < 3) {
      const preferredTriples = [20, 19, 18] as const;
      const preferredFinishDoubles = [20, 16, 10, 8, 12, 18] as const;
      outer: for (const triple of preferredTriples) {
        for (const dbl of preferredFinishDoubles) {
          const singleSetup = remaining - triple * 3 - dbl * 2;
          if (singleSetup >= 1 && singleSetup <= 20) {
            tryAdd([`${singleSetup}`, `T${triple}`, `D${dbl}`]);
            if (routes.length >= 3) break outer;
          }
        }
      }
    }

    // 3) Fallback alternative 2-dart route if fewer than 3 routes collected
    if (routes.length < 3) {
      for (const dbl of FAVORITE_DOUBLES) {
        const rest = remaining - dbl * 2;
        if (rest <= 0 || rest > 60) continue;
        if (rest % 3 === 0 && rest / 3 <= 20) {
          tryAdd([`T${rest / 3}`, `D${dbl}`]);
        } else if (rest <= 20) {
          tryAdd([`${rest}`, `D${dbl}`]);
        } else if (rest % 2 === 0 && rest / 2 <= 20) {
          tryAdd([`D${rest / 2}`, `D${dbl}`]);
        }
        if (routes.length >= 3) break;
      }
    }
  }

  return routes.slice(0, 3);
}

const IMPOSSIBLE_3_DART_SCORES = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);

export function decomposeNonCheckoutScore(target: number): DartInput[] | null {
  if (target < 0 || target > 180 || IMPOSSIBLE_3_DART_SCORES.has(target)) return null;
  if (target === 0) {
    return [
      { segment: 0, multiplier: 1 },
      { segment: 0, multiplier: 1 },
      { segment: 0, multiplier: 1 },
    ];
  }

  // Exact greedy / 3-dart decomposition
  const values = ALL_SCORING_DARTS.concat([{ label: 'MISS', segment: 0, multiplier: 1, score: 0 }]);

  // Special clean splits
  if (target === 180) {
    return [
      { segment: 20, multiplier: 3 },
      { segment: 20, multiplier: 3 },
      { segment: 20, multiplier: 3 },
    ];
  }
  if (target === 140) {
    return [
      { segment: 20, multiplier: 3 },
      { segment: 20, multiplier: 3 },
      { segment: 20, multiplier: 1 },
    ];
  }
  if (target === 100) {
    return [
      { segment: 20, multiplier: 3 },
      { segment: 20, multiplier: 1 },
      { segment: 20, multiplier: 1 },
    ];
  }
  if (target === 60) {
    return [
      { segment: 20, multiplier: 1 },
      { segment: 20, multiplier: 1 },
      { segment: 20, multiplier: 1 },
    ];
  }

  for (const d1 of values) {
    if (d1.score > target) continue;
    const r1 = target - d1.score;
    for (const d2 of values) {
      if (d2.score > r1) continue;
      const r2 = r1 - d2.score;
      const d3 = values.find((v) => v.score === r2);
      if (d3) {
        return [
          { segment: d1.segment, multiplier: d1.multiplier },
          { segment: d2.segment, multiplier: d2.multiplier },
          { segment: d3.segment, multiplier: d3.multiplier },
        ];
      }
    }
  }

  return null;
}

export interface DecomposeVisitResult {
  darts: DartInput[];
  isBust: boolean;
  isCheckout: boolean;
  error?: string;
}

/**
 * Converts an X01 Numpad visit total (0..180) into 1-3 schema-valid dart inputs.
 */
export function decomposeVisitScore(
  score: number,
  remaining: number,
  outMode: X01Settings['outMode'],
  inMode: X01Settings['inMode'],
  hasOpened: boolean
): DecomposeVisitResult | { error: string } {
  if (!Number.isInteger(score) || score < 0 || score > 180) {
    return { error: 'Bitte eine Zahl zwischen 0 und 180 eingeben.' };
  }
  if (IMPOSSIBLE_3_DART_SCORES.has(score)) {
    return { error: `${score} ist mit 3 Darts nicht werfbar.` };
  }

  // Not yet opened under Double-In
  if (inMode === 'double' && !hasOpened && score > 0) {
    const doubleOpener = ALL_SCORING_DARTS.find((d) => d.multiplier === 2 && d.score <= score);
    if (!doubleOpener) {
      return { error: `Double-In benötigt mindestens ein Doppel (ungültig: ${score}).` };
    }
    const rest = score - doubleOpener.score;
    if (rest === 0) {
      return {
        darts: [
          { segment: doubleOpener.segment, multiplier: 2 },
          { segment: 0, multiplier: 1 },
          { segment: 0, multiplier: 1 },
        ],
        isBust: false,
        isCheckout: false,
      };
    }
    const nextRem = remaining - score;
    if (nextRem === 0 && outMode !== 'single') {
      const route = solveCheckoutDarts(rest, 2, outMode);
      if (!route) return { error: `Checkout ${score} mit Double-In nicht möglich.` };
      return {
        darts: [
          { segment: doubleOpener.segment, multiplier: 2 },
          ...route.map((d) => ({ segment: d.segment, multiplier: d.multiplier })),
        ],
        isBust: false,
        isCheckout: true,
      };
    }
    const tail = decomposeNonCheckoutScore(rest);
    if (!tail) return { error: `Punktzahl ${score} nicht zerlegbar.` };
    // Pick up to 2 darts for the tail
    const twoDart = ALL_SCORING_DARTS.concat([{ label: 'MISS', segment: 0, multiplier: 1, score: 0 }]);
    for (const d2 of twoDart) {
      if (d2.score > rest) continue;
      const d3 = twoDart.find((d) => d.score === rest - d2.score);
      if (d3) {
        return {
          darts: [
            { segment: doubleOpener.segment, multiplier: 2 },
            { segment: d2.segment, multiplier: d2.multiplier },
            { segment: d3.segment, multiplier: d3.multiplier },
          ],
          isBust: nextRem < 0 || (outMode !== 'single' && nextRem === 1),
          isCheckout: nextRem === 0,
        };
      }
    }
    return { error: `Punktzahl ${score} mit Double-In nicht darstellbar.` };
  }

  const nextRemaining = remaining - score;

  // Checkout attempt
  if (nextRemaining === 0) {
    const route = solveCheckoutDarts(score, 3, outMode);
    if (!route) {
      return { error: `Finish ${score} ist im Modus ${outMode.toUpperCase()} Out nicht möglich.` };
    }
    return {
      darts: route.map((d) => ({ segment: d.segment, multiplier: d.multiplier })),
      isBust: false,
      isCheckout: true,
    };
  }

  // Bust
  if (nextRemaining < 0 || (outMode !== 'single' && nextRemaining === 1)) {
    const bustDarts = decomposeNonCheckoutScore(score);
    if (!bustDarts) return { error: `${score} ist mit 3 Darts nicht werfbar.` };
    return {
      darts: bustDarts,
      isBust: true,
      isCheckout: false,
    };
  }

  // Normal visit
  const normalDarts = decomposeNonCheckoutScore(score);
  if (!normalDarts) {
    return { error: `${score} ist mit 3 Darts nicht werfbar.` };
  }
  return {
    darts: normalDarts,
    isBust: false,
    isCheckout: false,
  };
}
