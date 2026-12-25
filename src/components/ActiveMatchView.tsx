import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  FlagOff,
  Play,
  RotateCcw,
  Share2,
  Sun,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import { formatMatchModeLabel } from '../game/engine';
import type { UseMatchSyncResult } from '../hooks/useMatchSync';
import { useWakeLock } from '../hooks/useWakeLock';
import { getCurrentDeviceUid } from '../services/access';
import { unlockSpeech } from '../services/speech';
import { Dartboard } from './Dartboard';
import { Keypad } from './Keypad';
import { Scoreboard } from './Scoreboard';

interface ActiveMatchViewProps {
  sync: UseMatchSyncResult;
  isSpectator: boolean;
  onExit: () => void;
  onOpenHistory: () => void;
  onRematch: () => void;
}

export function ActiveMatchView({
  sync,
  isSpectator,
  onExit,
  onOpenHistory,
  onRematch,
}: ActiveMatchViewProps) {
  const {
    match,
    matchState,
    matchPlayers,
    lastAnimatedDart,
    submitDart,
    submitVisitScore,
    undoLastThrow,
    abortMatch,
    resumeMatch,
  } = sync;

  // Open by default on tablets/desktop (>= 768px) and always for Spectators/TV-Board
  const [boardOpen, setBoardOpen] = useState(() => {
    if (isSpectator) return true;
    if (typeof window !== 'undefined') return window.innerWidth >= 768;
    return false;
  });
  const [showShareModal, setShowShareModal] = useState(false);
  const [showAbortConfirm, setShowAbortConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hostCanScoreAll, setHostCanScoreAll] = useState(true);

  const isAbortedEarly = Boolean(match && matchState && match.status === 'finished' && !matchState.isFinished);
  const wakeLock = useWakeLock(Boolean(match && matchState && !matchState.isFinished && !isAbortedEarly));

  if (!match || !matchState) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6 text-zinc-400">
        {sync.loading ? 'Match wird geladen...' : sync.error ?? 'Match nicht gefunden.'}
      </div>
    );
  }

  const deviceUid = getCurrentDeviceUid();
  const isHostDevice = Boolean(match.host_device_uid && match.host_device_uid === deviceUid);
  const myOwnedPlayerIds = new Set(
    matchPlayers
      .filter((mp) => mp.device_uid && mp.device_uid === deviceUid)
      .map((mp) => mp.player_id)
  );
  const isParticipantDevice =
    isHostDevice ||
    myOwnedPlayerIds.size > 0 ||
    Boolean(match.participant_device_uids?.includes(deviceUid));

  const effectiveSpectator = isSpectator || !isParticipantDevice;

  const isMyTurn = match.is_single_device
    ? isHostDevice
    : (matchState.currentTurnPlayerId !== null &&
        myOwnedPlayerIds.has(matchState.currentTurnPlayerId)) ||
      (isHostDevice && hostCanScoreAll);

  const isAborted = match.status === 'finished' && !matchState.isFinished;
  const inputDisabled = effectiveSpectator || matchState.isFinished || isAborted || !isMyTurn;
  const activePlayerObj = matchState.players.find(
    (p) => p.player.id === matchState.currentTurnPlayerId
  );

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?join=${match.join_code}`
      : `?join=${match.join_code}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="flex h-[calc(100dvh-57px)] flex-col overflow-hidden">
      {/* Compact match bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/70 bg-zinc-950/90 px-3 py-1.5">
        <button
          type="button"
          onClick={onExit}
          className="flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Menü</span>
        </button>

        <div className="flex min-w-0 items-center gap-2 text-center">
          <span className="truncate text-xs font-black text-zinc-200">
            {formatMatchModeLabel(match)}
          </span>
          <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-400">
            R{matchState.currentRound}
          </span>
          {effectiveSpectator && (
            <span className="flex items-center gap-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
              <Eye className="h-3 w-3" />
              TV
            </span>
          )}
          {wakeLock.isActive && (
            <span
              className="flex items-center text-amber-300/80"
              title="Bildschirm bleibt wach"
            >
              <Sun className="h-3.5 w-3.5" />
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!effectiveSpectator && !matchState.isFinished && !isAborted && (
            <button
              type="button"
              onClick={() => setShowAbortConfirm(true)}
              className="flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
              title="Match beenden / abbrechen"
            >
              <FlagOff className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Beenden</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-bold text-zinc-300 hover:bg-zinc-800"
          >
            <Share2 className="h-3.5 w-3.5 text-emerald-400" />
            <span className="font-mono">{match.join_code}</span>
          </button>
        </div>
      </div>

      {/* Upper half: Scoreboard + Collapsible SVG Dartboard */}
      <div className="no-scrollbar flex-1 overflow-y-auto px-2.5 py-2 sm:px-4">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 md:flex-row md:items-start md:gap-4">
          <div className="w-full md:flex-1">
            <Scoreboard matchState={matchState} />
          </div>
          <div className={`w-full shrink-0 ${effectiveSpectator ? 'md:w-[400px]' : 'md:w-[320px]'}`}>
            <Dartboard
              isOpen={boardOpen}
              onToggleOpen={() => setBoardOpen((o) => !o)}
              lastAnimatedDart={lastAnimatedDart}
              currentVisitThrows={matchState.currentVisitThrows}
              interactive={!inputDisabled}
              onSegmentClick={(seg, mult) => {
                unlockSpeech();
                submitDart(seg, mult);
              }}
              maxWidthClass={
                effectiveSpectator
                  ? 'max-w-[340px] sm:max-w-[400px]'
                  : 'max-w-[230px] sm:max-w-[290px] md:max-w-[320px]'
              }
            />
          </div>
        </div>
      </div>

      {/* Lower half: Thumb-Zone Keypad */}
      {!effectiveSpectator && !matchState.isFinished && !isAborted && (
        <div className="pb-safe shrink-0 border-t border-zinc-800/90 bg-zinc-950/95 px-2.5 pt-2">
          <div className="mx-auto max-w-2xl">
            {!match.is_single_device && !isMyTurn && (
              <div className="mb-2 flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs">
                <span className="font-semibold text-zinc-300">
                  Am Zug: <strong className="text-emerald-400">{activePlayerObj?.player.name}</strong>
                </span>
                {isHostDevice && (
                  <button
                    type="button"
                    onClick={() => setHostCanScoreAll(true)}
                    className="rounded-lg bg-zinc-800 px-2 py-1 text-[11px] font-bold text-zinc-200"
                  >
                    Für ihn eingeben
                  </button>
                )}
              </div>
            )}

            <Keypad
              matchState={matchState}
              disabled={inputDisabled}
              onDart={async (seg, mult) => {
                unlockSpeech();
                return submitDart(seg, mult);
              }}
              onVisitScore={async (score) => {
                unlockSpeech();
                return submitVisitScore(score);
              }}
              onUndo={undoLastThrow}
            />
          </div>
        </div>
      )}

      {/* Spectator footer */}
      {effectiveSpectator && !matchState.isFinished && !isAborted && (
        <div className="pb-safe shrink-0 border-t border-zinc-800 bg-zinc-950 px-3 py-2.5 text-center text-xs font-semibold text-zinc-400">
          Zuschauer-Modus (Read-Only) · Live-Update bei jedem Wurf von{' '}
          <strong className="text-emerald-400">{activePlayerObj?.player.name ?? '...'}</strong>
        </div>
      )}

      {/* Winner Overlay */}
      {matchState.isFinished && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-emerald-500/40 bg-zinc-900 p-5 shadow-2xl">
            <div className="text-center">
              <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/40">
                <Trophy className="h-8 w-8" />
              </div>
              <span className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                Game Shot!
              </span>
              <h2 className="mt-1 text-2xl font-black text-white">
                {matchState.winnerName ?? 'Gewinner'} gewinnt!
              </h2>
            </div>

            <div className="space-y-1.5">
              {matchState.players.map((p) => {
                const isWinner = p.player.id === matchState.winnerId;
                return (
                  <div
                    key={p.player.id}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-sm ${
                      isWinner
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-zinc-800 bg-zinc-950'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-zinc-100">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: p.player.avatar_color }}
                      />
                      {p.player.name}
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs text-zinc-300 tabular-nums">
                      {match.mode === 'x01' && (
                        <>
                          <span>Ø {p.stats.average3Dart.toFixed(1)}</span>
                          <span>High {p.stats.highestVisit}</span>
                          {p.stats.highestCheckout > 0 && (
                            <span className="text-emerald-300">CO {p.stats.highestCheckout}</span>
                          )}
                        </>
                      )}
                      {match.mode === 'cricket' && (
                        <>
                          <span>{p.stats.cricketPoints} Pkt</span>
                          <span>MPR {p.stats.cricketMpr.toFixed(2)}</span>
                        </>
                      )}
                      {match.mode === 'around_the_clock' && (
                        <span>{p.stats.dartsThrown} Darts</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2">
              {!effectiveSpectator && (
                <button
                  type="button"
                  onClick={onRematch}
                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-black text-zinc-950 active:scale-[0.98]"
                >
                  <RotateCcw className="h-4 w-4" />
                  Neues Match / Revanche
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                {!effectiveSpectator && (
                  <button
                    type="button"
                    onClick={undoLastThrow}
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 text-xs font-bold text-amber-300"
                  >
                    <Undo2 className="h-4 w-4" />
                    Letzten Wurf Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenHistory}
                  className={`flex min-h-[48px] items-center justify-center rounded-xl border border-zinc-700 bg-zinc-800 text-xs font-bold text-zinc-100 ${
                    effectiveSpectator ? 'col-span-2' : ''
                  }`}
                >
                  Zur Historie
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Aborted Match Overlay */}
      {isAborted && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-zinc-700 bg-zinc-900 p-5 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/35">
              <FlagOff className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-black text-white">Match abgebrochen</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Dieses Spiel wird in der Historie nicht mehr als Live angezeigt.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {!effectiveSpectator && (
                <button
                  type="button"
                  onClick={resumeMatch}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-black text-zinc-950 active:scale-[0.98]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Wieder aufnehmen
                </button>
              )}
              <button
                type="button"
                onClick={onOpenHistory}
                className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-zinc-700 bg-zinc-800 text-sm font-bold text-zinc-100"
              >
                Zur Historie
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Abort Modal */}
      {showAbortConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xs space-y-4 rounded-3xl border border-rose-500/35 bg-zinc-900 p-5 text-center">
            <h3 className="text-base font-black text-white">Match beenden / abbrechen?</h3>
            <p className="text-xs leading-relaxed text-zinc-400">
              Danach wird es in der Historie nicht mehr als <strong className="text-zinc-200">Live</strong> angezeigt. Du kannst es dort bei Bedarf jederzeit wieder aufnehmen.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowAbortConfirm(false)}
                className="min-h-[46px] rounded-xl border border-zinc-700 bg-zinc-800 text-xs font-bold text-zinc-200"
              >
                Weiter spielen
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowAbortConfirm(false);
                  await abortMatch();
                }}
                className="min-h-[46px] rounded-xl bg-rose-500 text-xs font-black text-white active:scale-[0.97]"
              >
                Ja, beenden
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share / QR Modal */}
      {showShareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xs space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900 p-5 text-center">
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-white">Live teilen</span>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                aria-label="Schließen"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="rounded-xl bg-zinc-950 py-2 font-mono text-3xl font-black tracking-[0.22em] text-emerald-400">
              {match.join_code}
            </div>
            <div className="flex justify-center">
              <div className="rounded-2xl bg-white p-3">
                <QRCodeSVG value={shareUrl} size={156} level="M" />
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-black text-zinc-950"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Link kopiert!' : 'Einladungslink kopieren'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
