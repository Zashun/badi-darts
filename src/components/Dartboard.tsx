import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronUp, Target } from 'lucide-react';
import {
  BOARD_CENTER,
  BOARD_RADII,
  BOARD_SIZE,
  DARTBOARD_ORDER,
  formatDartLabel,
  getBoardCoordinates,
} from '../game/constants';
import type { AnimatedDartSignal } from '../hooks/useMatchSync';
import type { Multiplier, ThrowRecord } from '../types/darts';

interface DartboardProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  lastAnimatedDart: AnimatedDartSignal | null;
  currentVisitThrows: ThrowRecord[];
  onSegmentClick?: (segment: number, multiplier: Multiplier) => void;
  interactive?: boolean;
  compactHeader?: boolean;
  maxWidthClass?: string;
  animationsEnabled?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeRingSegment(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number
): string {
  const p1 = polarToCartesian(cx, cy, outerR, startDeg);
  const p2 = polarToCartesian(cx, cy, outerR, endDeg);
  const p3 = polarToCartesian(cx, cy, innerR, endDeg);
  const p4 = polarToCartesian(cx, cy, innerR, startDeg);

  return [
    `M ${p1.x} ${p1.y}`,
    `A ${outerR} ${outerR} 0 0 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${innerR} ${innerR} 0 0 0 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

export function Dartboard({
  isOpen,
  onToggleOpen,
  lastAnimatedDart,
  currentVisitThrows,
  onSegmentClick,
  interactive = false,
  compactHeader = true,
  maxWidthClass = 'max-w-[270px] sm:max-w-[320px] lg:max-w-[380px]',
  animationsEnabled = true,
}: DartboardProps) {
  const sectors = useMemo(() => {
    return DARTBOARD_ORDER.map((value, idx) => {
      const centerDeg = idx * 18 - 90;
      const startDeg = centerDeg - 9;
      const endDeg = centerDeg + 9;
      const isDark = idx % 2 === 0;
      const numPos = polarToCartesian(BOARD_CENTER, BOARD_CENTER, BOARD_RADII.numberRing, centerDeg);

      return {
        value,
        idx,
        isDark,
        numPos,
        doublePath: describeRingSegment(
          BOARD_CENTER,
          BOARD_CENTER,
          BOARD_RADII.outerSingleOuter,
          BOARD_RADII.doubleOuter,
          startDeg,
          endDeg
        ),
        outerSinglePath: describeRingSegment(
          BOARD_CENTER,
          BOARD_CENTER,
          BOARD_RADII.tripleOuter,
          BOARD_RADII.outerSingleOuter,
          startDeg,
          endDeg
        ),
        triplePath: describeRingSegment(
          BOARD_CENTER,
          BOARD_CENTER,
          BOARD_RADII.innerSingleOuter,
          BOARD_RADII.tripleOuter,
          startDeg,
          endDeg
        ),
        innerSinglePath: describeRingSegment(
          BOARD_CENTER,
          BOARD_CENTER,
          BOARD_RADII.outerBull,
          BOARD_RADII.innerSingleOuter,
          startDeg,
          endDeg
        ),
      };
    });
  }, []);

  const hitPos = useMemo(() => {
    if (!lastAnimatedDart) return null;
    return getBoardCoordinates(
      lastAnimatedDart.segment,
      lastAnimatedDart.multiplier,
      lastAnimatedDart.id
    );
  }, [lastAnimatedDart]);

  const lastLabel = lastAnimatedDart
    ? formatDartLabel(lastAnimatedDart.segment, lastAnimatedDart.multiplier)
    : null;

  const isHit = (segment: number, multiplier: Multiplier) =>
    lastAnimatedDart !== null &&
    lastAnimatedDart.segment === segment &&
    (segment === 0 || lastAnimatedDart.multiplier === multiplier);

  const handleClick = (segment: number, multiplier: Multiplier) => {
    if (!interactive || !onSegmentClick) return;
    onSegmentClick(segment, multiplier);
  };

  return (
    <div className="flex flex-col items-center">
      {compactHeader && (
        <button
          type="button"
          onClick={onToggleOpen}
          className="glass-key mb-1 flex min-h-[36px] items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold text-zinc-200 transition"
        >
          <Target className="h-3.5 w-3.5 text-emerald-400" />
          <span>{isOpen ? 'Scheibe einklappen' : 'Scheibe anzeigen'}</span>
          {lastLabel && (
            <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
              {lastLabel}
            </span>
          )}
          {isOpen ? (
            <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
          )}
        </button>
      )}

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="board-wrap"
            initial={{ opacity: 0, height: 0, scale: 0.94 }}
            animate={{ opacity: 1, height: 'auto', scale: 1 }}
            exit={{ opacity: 0, height: 0, scale: 0.94 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="w-full overflow-hidden flex justify-center"
          >
            <div className={`relative w-full ${maxWidthClass} aspect-square`}>
              <svg
                viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
                className="h-full w-full select-none drop-shadow-[0_12px_28px_rgba(0,0,0,0.65)]"
                role="img"
                aria-label="Interaktive Dartscheibe"
              >
                <defs>
                  <filter id="hit-glow" x="-40%" y="-40%" width="180%" height="180%">
                    <feGaussianBlur stdDeviation="3.5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                  <radialGradient id="rim-grad" cx="50%" cy="50%" r="50%">
                    <stop offset="85%" stopColor="#111113" />
                    <stop offset="100%" stopColor="#09090b" />
                  </radialGradient>
                </defs>

                {/* Outer cabinet surround (clickable for Miss) */}
                <circle
                  cx={BOARD_CENTER}
                  cy={BOARD_CENTER}
                  r={BOARD_RADII.outerRim}
                  fill="url(#rim-grad)"
                  stroke={isHit(0, 1) ? '#f43f5e' : '#27272a'}
                  strokeWidth={isHit(0, 1) ? 3 : 2}
                  onClick={() => handleClick(0, 1)}
                  className={interactive ? 'cursor-pointer' : undefined}
                />

                {/* 20 Sectors */}
                {sectors.map((s) => {
                  const doubleFill = s.isDark ? '#e11d48' : '#10b981';
                  const singleFill = s.isDark ? '#141417' : '#e4e4e7';
                  const tripleFill = s.isDark ? '#e11d48' : '#10b981';

                  const hitDouble = isHit(s.value, 2);
                  const hitOuterSingle = isHit(s.value, 1);
                  const hitTriple = isHit(s.value, 3);

                  return (
                    <g key={s.value}>
                      <path
                        d={s.doublePath}
                        fill={hitDouble ? '#facc15' : doubleFill}
                        stroke="#3f3f46"
                        strokeWidth="0.9"
                        filter={hitDouble ? 'url(#hit-glow)' : undefined}
                        onClick={() => handleClick(s.value, 2)}
                        className={interactive ? 'cursor-pointer transition-opacity hover:opacity-85' : undefined}
                      />
                      <path
                        d={s.outerSinglePath}
                        fill={hitOuterSingle ? '#fbbf24' : singleFill}
                        stroke="#3f3f46"
                        strokeWidth="0.9"
                        fillOpacity={hitOuterSingle ? 0.92 : 1}
                        onClick={() => handleClick(s.value, 1)}
                        className={interactive ? 'cursor-pointer transition-opacity hover:opacity-85' : undefined}
                      />
                      <path
                        d={s.triplePath}
                        fill={hitTriple ? '#facc15' : tripleFill}
                        stroke="#3f3f46"
                        strokeWidth="0.9"
                        filter={hitTriple ? 'url(#hit-glow)' : undefined}
                        onClick={() => handleClick(s.value, 3)}
                        className={interactive ? 'cursor-pointer transition-opacity hover:opacity-85' : undefined}
                      />
                      <path
                        d={s.innerSinglePath}
                        fill={hitOuterSingle ? '#fbbf24' : singleFill}
                        stroke="#3f3f46"
                        strokeWidth="0.9"
                        fillOpacity={hitOuterSingle ? 0.85 : 1}
                        onClick={() => handleClick(s.value, 1)}
                        className={interactive ? 'cursor-pointer transition-opacity hover:opacity-85' : undefined}
                      />
                      <text
                        x={s.numPos.x}
                        y={s.numPos.y}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={lastAnimatedDart?.segment === s.value ? '#facc15' : '#f4f4f5'}
                        fontSize="14"
                        fontWeight="800"
                        className="pointer-events-none"
                      >
                        {s.value}
                      </text>
                    </g>
                  );
                })}

                {/* Outer Bull (25) */}
                <circle
                  cx={BOARD_CENTER}
                  cy={BOARD_CENTER}
                  r={BOARD_RADII.outerBull}
                  fill={isHit(25, 1) ? '#facc15' : '#10b981'}
                  stroke="#3f3f46"
                  strokeWidth="1"
                  filter={isHit(25, 1) ? 'url(#hit-glow)' : undefined}
                  onClick={() => handleClick(25, 1)}
                  className={interactive ? 'cursor-pointer hover:opacity-90' : undefined}
                />

                {/* Bullseye (50) */}
                <circle
                  cx={BOARD_CENTER}
                  cy={BOARD_CENTER}
                  r={BOARD_RADII.bullseye}
                  fill={isHit(25, 2) ? '#facc15' : '#e11d48'}
                  stroke="#3f3f46"
                  strokeWidth="1"
                  filter={isHit(25, 2) ? 'url(#hit-glow)' : undefined}
                  onClick={() => handleClick(25, 2)}
                  className={interactive ? 'cursor-pointer hover:opacity-90' : undefined}
                />

                {/* Stuck darts from current visit */}
                {currentVisitThrows.map((t) => {
                  if (lastAnimatedDart && t.id === lastAnimatedDart.id) return null;
                  const pos = getBoardCoordinates(t.segment, t.multiplier, t.id);
                  return (
                    <g key={t.id} transform={`translate(${pos.x}, ${pos.y})`} className="pointer-events-none">
                      <circle r="4.5" fill="#f8fafc" stroke="#09090b" strokeWidth="1.5" />
                      <circle r="1.8" fill="#10b981" />
                    </g>
                  );
                })}

                {/* Impact ripple + Animated flying dart */}
                <AnimatePresence>
                  {lastAnimatedDart && hitPos && (
                    <g key={lastAnimatedDart.id} className="pointer-events-none">
                      <motion.circle
                        cx={hitPos.x}
                        cy={hitPos.y}
                        initial={{ r: 3, opacity: animationsEnabled ? 0.95 : 0 }}
                        animate={{ r: 28, opacity: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{
                          duration: animationsEnabled ? 0.55 : 0,
                          delay: animationsEnabled ? 0.14 : 0,
                          ease: 'easeOut',
                        }}
                        fill="none"
                        stroke={lastAnimatedDart.segment === 0 ? '#f43f5e' : '#facc15'}
                        strokeWidth="3"
                      />
                      <motion.g
                        initial={
                          animationsEnabled
                            ? {
                                x: hitPos.x + (hitPos.x >= BOARD_CENTER ? 90 : -90),
                                y: hitPos.y + 120,
                                scale: 2.1,
                                opacity: 0,
                                rotate: hitPos.x >= BOARD_CENTER ? -25 : 25,
                              }
                            : {
                                x: hitPos.x,
                                y: hitPos.y,
                                scale: 1,
                                opacity: 1,
                                rotate: 0,
                              }
                        }
                        animate={{
                          x: hitPos.x,
                          y: hitPos.y,
                          scale: 1,
                          opacity: 1,
                          rotate: 0,
                        }}
                        transition={
                          animationsEnabled
                            ? {
                                type: 'spring',
                                stiffness: 420,
                                damping: 26,
                                mass: 0.7,
                              }
                            : { duration: 0 }
                        }
                      >
                        {/* Dart shadow + flight + tip */}
                        <line
                          x1="0"
                          y1="0"
                          x2="24"
                          y2="-24"
                          stroke="#f8fafc"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                        <polygon
                          points="18,-18 28,-32 32,-20"
                          fill={lastAnimatedDart.segment === 0 ? '#f43f5e' : '#10b981'}
                          stroke="#09090b"
                          strokeWidth="1"
                        />
                        <circle
                          cx="0"
                          cy="0"
                          r="4.5"
                          fill={lastAnimatedDart.segment === 0 ? '#f43f5e' : '#facc15'}
                          stroke="#09090b"
                          strokeWidth="1.5"
                        />
                      </motion.g>
                    </g>
                  )}
                </AnimatePresence>
              </svg>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
