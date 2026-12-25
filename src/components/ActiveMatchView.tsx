import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  FlagOff,
  History,
  Lock,
  MessageSquare,
  MessageSquareOff,
  Play,
  RotateCcw,
  Send,
  Settings2,
  Share2,
  Sun,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import { formatDartLabel } from '../game/constants';
import { formatMatchModeLabel } from '../game/engine';
import type { UseMatchSyncResult } from '../hooks/useMatchSync';
import { useWakeLock } from '../hooks/useWakeLock';
import { getCurrentDeviceUid } from '../services/access';
import {
  removeSpectatorPresence,
  sendSpectatorChatMessage,
  subscribeToChatMessages,
  subscribeToSpectators,
  upsertSpectatorPresence,
} from '../services/repository';
import { announceChatMessage, unlockSpeech } from '../services/speech';
import type { ChatMessageRecord } from '../types/darts';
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

const CHAT_NAME_KEY = 'badi_darts_spectator_name';
const CHAT_COOLDOWN_SEC = 10;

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
    skipRemainingVisit,
    undoLastThrow,
    abortMatch,
    resumeMatch,
    updateMatchPrivacy,
  } = sync;

  const [boardOpen, setBoardOpen] = useState(() => {
    if (isSpectator) return true;
    if (typeof window !== 'undefined') return window.innerWidth >= 768;
    return false;
  });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showHostControls, setShowHostControls] = useState(false);
  const [showAbortConfirm, setShowAbortConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hostCanScoreAll, setHostCanScoreAll] = useState(true);

  // Spectator count & chat state
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [chatMessages, setChatMessages] = useState<ChatMessageRecord[]>([]);
  const [latestChatBanner, setLatestChatBanner] = useState<ChatMessageRecord | null>(null);
  const [chatName, setChatName] = useState(() => {
    try {
      return window.localStorage.getItem(CHAT_NAME_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [chatInput, setChatInput] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);
  const [chatCooldown, setChatCooldown] = useState(0);

  const bannerTimerRef = useRef<number | null>(null);
  const isHostDeviceRef = useRef(false);

  const isAbortedEarly = Boolean(
    match && matchState && match.status === 'finished' && !matchState.isFinished
  );
  const wakeLock = useWakeLock(
    Boolean(match && matchState && !matchState.isFinished && !isAbortedEarly)
  );

  const deviceUid = getCurrentDeviceUid();
  const isHostDevice = Boolean(match?.host_device_uid && match.host_device_uid === deviceUid);
  const myOwnedPlayerIds = new Set(
    matchPlayers
      .filter((mp) => mp.device_uid && mp.device_uid === deviceUid)
      .map((mp) => mp.player_id)
  );
  const isParticipantDevice =
    isHostDevice ||
    myOwnedPlayerIds.size > 0 ||
    Boolean(match?.participant_device_uids?.includes(deviceUid));

  const effectiveSpectator = isSpectator || !isParticipantDevice;
  const isLivePublic = match?.is_live_public !== false;
  const isChatEnabled = match?.chat_enabled !== false;

  useEffect(() => {
    isHostDeviceRef.current = isHostDevice;
  }, [isHostDevice]);

  // Spectator presence heartbeat (when watching live)
  useEffect(() => {
    if (!match?.id || !effectiveSpectator || !isLivePublic || match.status === 'finished') return;

    void upsertSpectatorPresence(match.id);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void upsertSpectatorPresence(match.id);
      }
    }, 25_000);

    return () => {
      window.clearInterval(interval);
      void removeSpectatorPresence(match.id);
    };
  }, [match?.id, effectiveSpectator, isLivePublic, match?.status]);

  // Subscribe to live spectator count
  useEffect(() => {
    if (!match?.id) return;
    return subscribeToSpectators(match.id, setSpectatorCount);
  }, [match?.id]);

  // Subscribe to live spectator chat (Host reads new messages aloud!)
  useEffect(() => {
    if (!match?.id) return;
    return subscribeToChatMessages(match.id, {
      onMessages: (msgs) => setChatMessages(msgs),
      onNewMessage: (msg) => {
        setLatestChatBanner(msg);
        if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = window.setTimeout(() => {
          setLatestChatBanner(null);
        }, 5500);

        if (isHostDeviceRef.current) {
          announceChatMessage(msg.sender_name, msg.text);
        }
      },
    });
  }, [match?.id]);

  // Chat cooldown countdown timer
  useEffect(() => {
    if (chatCooldown <= 0) return;
    const t = window.setTimeout(() => setChatCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [chatCooldown]);

  if (!match || !matchState) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6 text-zinc-400">
        {sync.loading ? 'Match wird geladen...' : sync.error ?? 'Match nicht gefunden.'}
      </div>
    );
  }

  // If Host turned off Live viewing, block non-participant spectators immediately
  if (effectiveSpectator && !isLivePublic) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-900 text-zinc-400 ring-1 ring-zinc-700">
          <EyeOff className="h-7 w-7" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-black text-white">Live-Ansicht deaktiviert</h2>
          <p className="max-w-xs text-xs text-zinc-400">
            Der Host hat das Live-Zuschauen für dieses Match ausgeschaltet.
          </p>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="min-h-[46px] rounded-xl bg-zinc-800 px-5 text-sm font-bold text-zinc-100"
        >
          Zurück zum Menü
        </button>
      </div>
    );
  }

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

  const handleSendChat = async () => {
    if (chatSending || chatCooldown > 0) return;
    setChatError(null);

    if (/\d/.test(chatInput) || /\d/.test(chatName)) {
      setChatError('Zahlen sind im Chat nicht erlaubt.');
      return;
    }

    try {
      window.localStorage.setItem(CHAT_NAME_KEY, chatName.trim());
    } catch {
      // Ignore
    }

    setChatSending(true);
    const res = await sendSpectatorChatMessage(match.id, chatName, chatInput);
    setChatSending(false);
    if (res.error) {
      setChatError(res.error);
    } else {
      setChatInput('');
      setChatCooldown(CHAT_COOLDOWN_SEC);
    }
  };

  const recentVisits = [...matchState.visits].reverse();

  return (
    <div className="flex h-[calc(100dvh-57px)] flex-col overflow-hidden">
      {/* Live Chat Toast Banner (visible for Host & participants when a spectator writes) */}
      {latestChatBanner && !effectiveSpectator && (
        <div className="shrink-0 border-b border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-center text-xs font-bold text-sky-200">
          <span className="mr-1.5 inline-flex items-center gap-1 rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-black uppercase text-sky-300">
            <MessageSquare className="h-3 w-3" />
            {latestChatBanner.sender_name}
          </span>
          <span>{latestChatBanner.text}</span>
        </div>
      )}

      {/* Compact match bar with bigger Round Counter & Spectator Counter */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/70 bg-zinc-950/90 px-2.5 py-1.5">
        <button
          type="button"
          onClick={onExit}
          className="flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Menü</span>
        </button>

        <div className="flex min-w-0 items-center gap-2 text-center">
          <span className="hidden truncate text-xs font-black text-zinc-300 sm:inline">
            {formatMatchModeLabel(match)}
          </span>
          {/* Prominent Round Counter */}
          <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-mono text-sm font-black text-emerald-300 tabular-nums">
            Runde {matchState.currentRound}
          </span>
          {/* Live Spectator Counter for participants */}
          {!effectiveSpectator && isLivePublic && (
            <span
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold tabular-nums ${
                spectatorCount > 0
                  ? 'border border-sky-500/40 bg-sky-500/15 text-sky-300'
                  : 'bg-zinc-900 text-zinc-500'
              }`}
              title={
                spectatorCount === 1
                  ? '1 Zuschauer schaut live zu'
                  : `${spectatorCount} Zuschauer schauen live zu`
              }
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{spectatorCount}</span>
            </span>
          )}
          {!effectiveSpectator && !isLivePublic && (
            <span
              className="flex items-center gap-1 rounded-lg bg-zinc-900 px-2 py-1 text-[10px] font-bold text-zinc-400 ring-1 ring-zinc-800"
              title="Live-Zuschauen ist deaktiviert"
            >
              <Lock className="h-3 w-3" />
              Privat
            </span>
          )}
          {effectiveSpectator && (
            <span className="flex items-center gap-1 rounded-lg bg-sky-500/20 px-2 py-1 text-xs font-bold text-sky-300">
              <Eye className="h-3.5 w-3.5" />
              TV ({spectatorCount})
            </span>
          )}
          {wakeLock.isActive && (
            <span
              className="hidden items-center text-amber-300/80 sm:flex"
              title="Bildschirm bleibt wach"
            >
              <Sun className="h-3.5 w-3.5" />
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {isHostDevice && !matchState.isFinished && !isAborted && (
            <button
              type="button"
              onClick={() => setShowHostControls(true)}
              className="flex min-h-[36px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-zinc-300 hover:bg-zinc-800"
              title="Live-, Historie- & Chat-Einstellungen"
              aria-label="Match-Einstellungen"
            >
              <Settings2 className="h-4 w-4 text-emerald-400" />
            </button>
          )}
          {!effectiveSpectator && !matchState.isFinished && !isAborted && (
            <button
              type="button"
              onClick={() => setShowAbortConfirm(true)}
              className="flex min-h-[36px] items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
              title="Match beenden / abbrechen"
            >
              <FlagOff className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Beenden</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="flex min-h-[36px] items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs font-bold text-zinc-300 hover:bg-zinc-800"
          >
            <Share2 className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden font-mono sm:inline">{match.join_code}</span>
          </button>
        </div>
      </div>

      {/* Main Content Area:
          - Mobile portrait (< md): stacked (Scoreboard + Board + Live History on top, Sticky Thumb-Zone Keypad below)
          - Tablet landscape & PC (>= md): full-height 2-column dashboard (Left: Scoreboard + Board + History, Right: Ergonomic Keypad or Spectator Chat) */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row md:overflow-hidden">
        {/* Left / Top Column: Scoreboard + Dartboard + Collapsible Live History */}
        <div className="no-scrollbar flex-1 overflow-y-auto px-2.5 py-2 sm:px-4 md:py-3">
          <div className="mx-auto flex max-w-5xl flex-col gap-2.5 xl:grid xl:grid-cols-12 xl:items-start xl:gap-4">
            <div className="w-full space-y-2.5 xl:col-span-7">
              <Scoreboard matchState={matchState} />

              {/* Collapsible Live Throw History */}
              <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/70">
                <button
                  type="button"
                  onClick={() => setHistoryOpen((o) => !o)}
                  className="flex min-h-[38px] w-full items-center justify-between px-3 py-1.5 text-xs font-bold text-zinc-300"
                >
                  <span className="flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Live-Historie ({matchState.visits.length} Aufnahmen)</span>
                  </span>
                  {historyOpen ? (
                    <ChevronUp className="h-4 w-4 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-400" />
                  )}
                </button>

                {historyOpen && (
                  <div className="max-h-44 space-y-1 overflow-y-auto border-t border-zinc-800/80 px-2.5 py-2 md:max-h-56">
                    {recentVisits.length === 0 ? (
                      <p className="py-2 text-center text-xs text-zinc-500">
                        Noch keine abgeschlossenen Aufnahmen.
                      </p>
                    ) : (
                      recentVisits.map((visit) => (
                        <div
                          key={visit.key}
                          className="flex items-center justify-between gap-2 rounded-lg bg-zinc-950/80 px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold text-zinc-500">
                              R{visit.roundNumber}
                            </span>
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: visit.playerColor }}
                            />
                            <span className="truncate font-bold text-zinc-200">
                              {visit.playerName}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {visit.darts.map((d) => (
                              <span
                                key={d.id}
                                className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-200"
                              >
                                {formatDartLabel(d.segment, d.multiplier)}
                              </span>
                            ))}
                            <span
                              className={`min-w-[36px] text-right font-mono text-xs font-black tabular-nums ${
                                visit.isBust
                                  ? 'text-rose-400'
                                  : visit.isCheckout
                                    ? 'text-emerald-400'
                                    : visit.is180
                                      ? 'text-amber-300'
                                      : 'text-zinc-100'
                              }`}
                            >
                              {visit.isBust
                                ? 'BUST'
                                : visit.isCheckout
                                  ? `CO ${visit.visitSum}`
                                  : visit.visitSum}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="w-full xl:col-span-5">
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
                    ? 'max-w-[300px] sm:max-w-[360px] md:max-w-[380px] xl:max-w-[440px]'
                    : 'max-w-[230px] sm:max-w-[280px] md:max-w-[310px] xl:max-w-[360px]'
                }
              />
            </div>
          </div>
        </div>

        {/* Right / Bottom Column: Thumb-Zone Keypad (Players) */}
        {!effectiveSpectator && !matchState.isFinished && !isAborted && (
          <div className="pb-safe shrink-0 border-t border-zinc-800/90 bg-zinc-950/95 px-2.5 pt-2 md:flex md:w-[370px] md:flex-col md:justify-center md:overflow-y-auto md:border-l md:border-t-0 md:px-4 md:py-3 lg:w-[420px] xl:w-[450px]">
            <div className="mx-auto w-full max-w-2xl">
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
                onSkipVisit={async () => {
                  unlockSpeech();
                  return skipRemainingVisit();
                }}
                onUndo={undoLastThrow}
              />
            </div>
          </div>
        )}

        {/* Right / Bottom Column: Spectator Footer + Live Voice Chat */}
        {effectiveSpectator && !matchState.isFinished && !isAborted && (
          <div className="pb-safe shrink-0 border-t border-zinc-800 bg-zinc-950 px-3 py-2 md:flex md:w-[330px] md:flex-col md:justify-between md:border-l md:border-t-0 md:p-3 lg:w-[370px]">
            <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 md:h-full">
              {isChatEnabled ? (
                <>
                  <div className="hidden items-center justify-between border-b border-zinc-800 pb-2 md:flex">
                    <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-sky-300">
                      <MessageSquare className="h-3.5 w-3.5" />
                      Zuschauer-Chat
                    </span>
                    <span className="text-[10px] font-semibold text-zinc-500">
                      Ohne Zahlen · Live vorgelesen
                    </span>
                  </div>

                  {chatMessages.length > 0 ? (
                    <div className="no-scrollbar flex max-h-16 flex-col gap-1 overflow-y-auto rounded-xl bg-zinc-900/70 px-2.5 py-1.5 text-[11px] md:max-h-none md:flex-1 md:gap-2 md:p-3 md:text-xs">
                      {(chatMessages.length > 20 ? chatMessages.slice(-20) : chatMessages).map((m) => (
                        <div key={m.id} className="break-words text-zinc-300">
                          <strong className="text-sky-300">{m.sender_name}:</strong> {m.text}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="hidden flex-1 items-center justify-center rounded-xl bg-zinc-900/40 p-4 text-center text-xs text-zinc-500 md:flex">
                      Schreib eine Nachricht ohne Zahlen – sie wird beim Host live vorgelesen!
                    </div>
                  )}

                  {chatError && (
                    <div className="text-center text-[11px] font-semibold text-rose-400">
                      {chatError}
                    </div>
                  )}

                  <div className="flex flex-row gap-1.5 md:flex-col">
                    <input
                      type="text"
                      value={chatName}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\d/g, '').slice(0, 20);
                        setChatName(val);
                      }}
                      placeholder="Dein Name"
                      className="min-h-[44px] w-24 shrink-0 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-semibold text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none sm:w-28 md:w-full"
                    />
                    <div className="flex flex-1 gap-1.5">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (/\d/.test(raw)) {
                            setChatError('Zahlen sind im Chat nicht erlaubt.');
                            setChatInput(raw.replace(/\d/g, '').slice(0, 120));
                          } else {
                            setChatError(null);
                            setChatInput(raw.slice(0, 120));
                          }
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && void handleSendChat()}
                        placeholder="Nachricht (ohne Zahlen)..."
                        className="min-h-[44px] flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={chatSending || chatCooldown > 0 || !chatInput.trim()}
                        onClick={() => void handleSendChat()}
                        className="flex min-h-[44px] min-w-[54px] items-center justify-center gap-1 rounded-xl bg-sky-500 px-3 text-xs font-black text-zinc-950 active:scale-[0.97] disabled:opacity-40"
                        title="Nachricht senden (alle 10 Sek.)"
                      >
                        {chatCooldown > 0 ? (
                          <span className="font-mono tabular-nums">{chatCooldown}s</span>
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center gap-1.5 py-1 text-center text-xs font-semibold text-zinc-400">
                  <MessageSquareOff className="h-4 w-4 shrink-0" />
                  <span>
                    Zuschauer-Modus · Am Zug:{' '}
                    <strong className="text-emerald-400">
                      {activePlayerObj?.player.name ?? '...'}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Winner Overlay with Total Rounds Played */}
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
              <p className="mt-1 font-mono text-xs font-bold text-zinc-400 tabular-nums">
                Beendet in{' '}
                <span className="text-emerald-300">
                  {matchState.totalRoundsPlayed}{' '}
                  {matchState.totalRoundsPlayed === 1 ? 'Runde' : 'Runden'}
                </span>{' '}
                · {matchState.activeThrows.length} Darts
              </p>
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
                          <span>Höchst {p.stats.highestVisit}</span>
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
                Nach {matchState.totalRoundsPlayed}{' '}
                {matchState.totalRoundsPlayed === 1 ? 'Runde' : 'Runden'} beendet. Wird nicht mehr
                als Live angezeigt.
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

      {/* Host Live / Privacy / Chat Controls Modal */}
      {showHostControls && isHostDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xs space-y-3 rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-white">Live &amp; Privatsphäre</span>
              <button
                type="button"
                onClick={() => setShowHostControls(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                aria-label="Schließen"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <label className="flex min-h-[50px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3">
              <div>
                <span className="block text-xs font-bold text-zinc-100">Live-Zuschauen</span>
                <span className="block text-[10px] text-zinc-400">
                  Andere dürfen live zusehen ({spectatorCount} aktiv)
                </span>
              </div>
              <input
                type="checkbox"
                checked={isLivePublic}
                onChange={(e) => void updateMatchPrivacy({ is_live_public: e.target.checked })}
                className="h-5 w-5 accent-emerald-500"
              />
            </label>

            <label className="flex min-h-[50px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3">
              <div>
                <span className="block text-xs font-bold text-zinc-100">Zuschauer-Chat</span>
                <span className="block text-[10px] text-zinc-400">
                  Wird bei dir live vorgelesen (ohne Zahlen)
                </span>
              </div>
              <input
                type="checkbox"
                checked={isChatEnabled}
                onChange={(e) => void updateMatchPrivacy({ chat_enabled: e.target.checked })}
                className="h-5 w-5 accent-emerald-500"
              />
            </label>

            <label className="flex min-h-[50px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3">
              <div>
                <span className="block text-xs font-bold text-zinc-100">Öffentliche Historie</span>
                <span className="block text-[10px] text-zinc-400">
                  Wenn aus: nur unter „Private Matches“
                </span>
              </div>
              <input
                type="checkbox"
                checked={match.is_history_public !== false}
                onChange={(e) => void updateMatchPrivacy({ is_history_public: e.target.checked })}
                className="h-5 w-5 accent-emerald-500"
              />
            </label>

            <button
              type="button"
              onClick={() => setShowHostControls(false)}
              className="min-h-[44px] w-full rounded-xl bg-emerald-500 text-xs font-black text-zinc-950"
            >
              Fertig
            </button>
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
