import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Bot,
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
  Pause,
  Play,
  RotateCcw,
  Send,
  Settings2,
  Share2,
  Sun,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BOT_TURN_SWITCH_DELAY_MS,
  getBotDifficultyLabel,
  getBotDynamics,
  getBotDynamicsLabel,
  getBotTargetAverage,
  getBotThrowDelayMs,
  isBotPlayerId,
  simulateBotThrow,
} from '../game/bot';
import { calculateScoreValue, formatDartLabel } from '../game/constants';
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
import { useAppSettings } from '../services/settings';
import { announceChatMessage, ensureSpeechAutoUnlock, unlockSpeech } from '../services/speech';
import { prefetchMatchPlayerVoices } from '../services/voiceCache';
import type { ChatMessageRecord } from '../types/darts';
import { Dartboard } from './Dartboard';
import { Keypad } from './Keypad';
import { Scoreboard } from './Scoreboard';

export interface TournamentMatchContext {
  tournamentName: string;
  roundLabel: string;
  onCompleteAndReturn: (winnerId: string, legsA: number, legsB: number) => void;
  onBackToTournament: () => void;
}

interface ActiveMatchViewProps {
  sync: UseMatchSyncResult;
  isSpectator: boolean;
  onExit: () => void;
  onOpenHistory: () => void;
  onRematch: () => void;
  tournamentContext?: TournamentMatchContext;
}

const CHAT_NAME_KEY = 'badi_darts_spectator_name';
const CHAT_COOLDOWN_SEC = 10;

export function ActiveMatchView({
  sync,
  isSpectator,
  onExit,
  onOpenHistory,
  onRematch,
  tournamentContext,
}: ActiveMatchViewProps) {
  const [settings, updateSettings] = useAppSettings();
  const isArena = settings.theme === 'pro_arena';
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
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [participantChatOpen, setParticipantChatOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showHostControls, setShowHostControls] = useState(false);
  const [showAbortConfirm, setShowAbortConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hostCanScoreAll, setHostCanScoreAll] = useState(true);
  const [botPaused, setBotPaused] = useState(false);
  const [botCountdownSec, setBotCountdownSec] = useState<number | null>(null);
  const botThrowingRef = useRef(false);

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
  const isEffectiveSpectatorRef = useRef(isSpectator);
  const chatDisplayEnabledRef = useRef(settings.chatDisplayEnabled);
  const chatVoiceEnabledRef = useRef(settings.chatVoiceEnabled);
  const voiceEnabledRef = useRef(settings.voiceEnabled);
  const participantChatOpenRef = useRef(false);

  const isAbortedEarly = Boolean(
    match && matchState && match.status === 'finished' && !matchState.isFinished
  );
  const wakeLock = useWakeLock(
    settings.wakeLockEnabled &&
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
    isEffectiveSpectatorRef.current = effectiveSpectator;
  }, [isHostDevice, effectiveSpectator]);

  useEffect(() => {
    chatDisplayEnabledRef.current = settings.chatDisplayEnabled;
    chatVoiceEnabledRef.current = settings.chatVoiceEnabled;
    voiceEnabledRef.current = settings.voiceEnabled;
  }, [settings.chatDisplayEnabled, settings.chatVoiceEnabled, settings.voiceEnabled]);

  useEffect(() => {
    participantChatOpenRef.current = participantChatOpen;
    if (participantChatOpen) {
      setUnreadChatCount(0);
    }
  }, [participantChatOpen]);

  // Unlock speech synthesis on first user tap (vital for auto-resumed tablet matches)
  useEffect(() => {
    ensureSpeechAutoUnlock();
  }, []);

  // Prefetch dynamic player name voice clips silently in background (cached cross-match in IndexedDB)
  useEffect(() => {
    if (!match?.id || matchPlayers.length === 0) return;
    if (!settings.voiceEnabled || !settings.ttsWorkerUrl) return;
    const names = matchPlayers
      .filter((mp) => mp.player && !isBotPlayerId(mp.player.id))
      .map((mp) => mp.player?.name);
    void prefetchMatchPlayerVoices(names, settings.voiceLanguage);
  }, [match?.id, matchPlayers, settings.voiceEnabled, settings.ttsWorkerUrl, settings.voiceLanguage]);

  const isAbortedForBot = Boolean(
    match && matchState && match.status === 'finished' && !matchState.isFinished
  );
  const currentTurnBot = Boolean(
    match &&
      matchState &&
      match.status === 'playing' &&
      !matchState.isFinished &&
      !isAbortedForBot &&
      isBotPlayerId(matchState.currentTurnPlayerId)
  );

  // Resume bot automatically whenever a human turn is active again
  useEffect(() => {
    if (!currentTurnBot) {
      setBotPaused(false);
    }
  }, [currentTurnBot]);

  // Execute realistic coordinate-based Bot throws with 3s turn-switch countdown & 1.3-1.65s per dart (Host device only)
  useEffect(() => {
    if (!match || !matchState) {
      setBotCountdownSec(null);
      return;
    }
    if (!isHostDevice || effectiveSpectator || !currentTurnBot || botPaused) {
      setBotCountdownSec(null);
      return;
    }
    const botId = matchState.currentTurnPlayerId;
    if (!botId) {
      setBotCountdownSec(null);
      return;
    }

    let cancelled = false;
    const isTurnStart = matchState.currentDartIndex === 1;
    const delayMs = getBotThrowDelayMs(matchState.currentDartIndex);

    let countdownInterval: number | null = null;
    if (isTurnStart) {
      const startSecs = Math.ceil(BOT_TURN_SWITCH_DELAY_MS / 1000);
      setBotCountdownSec(startSecs);
      let remaining = startSecs;
      countdownInterval = window.setInterval(() => {
        remaining -= 1;
        if (!cancelled) {
          setBotCountdownSec(remaining > 0 ? remaining : null);
        }
        if (remaining <= 0 && countdownInterval !== null) {
          window.clearInterval(countdownInterval);
          countdownInterval = null;
        }
      }, 1000);
    } else {
      setBotCountdownSec(null);
    }

    const timer = window.setTimeout(() => {
      if (cancelled || botThrowingRef.current) return;
      setBotCountdownSec(null);
      botThrowingRef.current = true;
      const { hit } = simulateBotThrow(matchState, botId);
      unlockSpeech();
      void submitDart(hit.segment, hit.multiplier).finally(() => {
        botThrowingRef.current = false;
      });
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (countdownInterval !== null) window.clearInterval(countdownInterval);
    };
  }, [
    match?.id,
    match?.status,
    matchState?.currentTurnPlayerId,
    matchState?.currentDartIndex,
    matchState?.activeThrows.length,
    matchState?.isFinished,
    isHostDevice,
    effectiveSpectator,
    currentTurnBot,
    botPaused,
    submitDart,
  ]);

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

  // Subscribe to live spectator chat (Host & participants display banner + speak queued message)
  useEffect(() => {
    if (!match?.id) return;
    return subscribeToChatMessages(match.id, {
      onMessages: (msgs) => setChatMessages(msgs),
      onNewMessage: (msg) => {
        if (!isEffectiveSpectatorRef.current) {
          if (chatDisplayEnabledRef.current) {
            setLatestChatBanner(msg);
            if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
            bannerTimerRef.current = window.setTimeout(() => {
              setLatestChatBanner(null);
            }, 8000);
          }

          if (!participantChatOpenRef.current) {
            setUnreadChatCount((c) => c + 1);
          }

          if (voiceEnabledRef.current && chatVoiceEnabledRef.current) {
            announceChatMessage(msg.sender_name, msg.text);
          }
        } else {
          setLatestChatBanner(msg);
          if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
          bannerTimerRef.current = window.setTimeout(() => {
            setLatestChatBanner(null);
          }, 8000);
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
        <div className="glass-card flex h-14 w-14 items-center justify-center rounded-full text-zinc-400">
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
          className="glass-key min-h-[46px] rounded-xl px-5 text-sm font-bold text-zinc-100"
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
  const isCurrentTurnBot =
    !matchState.isFinished &&
    !isAborted &&
    match.status === 'playing' &&
    isBotPlayerId(matchState.currentTurnPlayerId);
  const inputDisabled = effectiveSpectator || matchState.isFinished || isAborted || !isMyTurn;
  const keypadDisabled = inputDisabled || isCurrentTurnBot;
  const activePlayerObj = matchState.players.find(
    (p) => p.player.id === matchState.currentTurnPlayerId
  );
  const activeBotAvg = isCurrentTurnBot
    ? getBotTargetAverage(matchState.currentTurnPlayerId)
    : null;

  const handleUndo = async () => {
    const lastThrow = matchState.lastActiveThrow;
    if (isCurrentTurnBot || (lastThrow && isBotPlayerId(lastThrow.player_id))) {
      setBotPaused(true);
    }
    return undoLastThrow();
  };

  // Current visit total score for the CurrentVisitBar above the Keypad
  const currentVisitSum = matchState.currentVisitThrows.reduce(
    (sum, t) => sum + calculateScoreValue(t.segment, t.multiplier),
    0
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
      {/* Live Chat Toast Banner (for Host & participants, respecting hide toggle) */}
      {latestChatBanner && !effectiveSpectator && settings.chatDisplayEnabled && (
        <div
          className={`flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5 text-xs font-bold ${
            isArena
              ? 'border-sky-500/60 bg-zinc-900 text-sky-100'
              : 'border-sky-400/35 bg-sky-500/15 text-sky-100 backdrop-blur-md'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setLatestChatBanner(null);
              setParticipantChatOpen(true);
            }}
            className="min-w-0 flex-1 truncate text-left"
          >
            <span className="mr-1.5 inline-flex items-center gap-1 rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-black uppercase text-sky-200">
              <MessageSquare className="h-3 w-3" />
              {latestChatBanner.sender_name}
            </span>
            <span>{latestChatBanner.text}</span>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => updateSettings({ chatVoiceEnabled: !settings.chatVoiceEnabled })}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-sky-200 hover:bg-white/20"
              aria-label={settings.chatVoiceEnabled ? 'Chat stummschalten' : 'Chat vorlesen'}
              title={settings.chatVoiceEnabled ? 'Chat-Sprache aus' : 'Chat-Sprache an'}
            >
              {settings.chatVoiceEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setLatestChatBanner(null);
                updateSettings({ chatDisplayEnabled: false });
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-zinc-300 hover:bg-white/20"
              aria-label="Chat ausblenden"
              title="Chat-Banner ausblenden"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLatestChatBanner(null)}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-zinc-300 hover:bg-white/20"
              aria-label="Banner schließen"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Compact Match Bar */}
      <div className="glass-panel flex shrink-0 items-center justify-between gap-2 border-x-0 border-t-0 px-2.5 py-1.5">
        <button
          type="button"
          onClick={tournamentContext ? tournamentContext.onBackToTournament : onExit}
          className="glass-key flex min-h-[36px] items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-zinc-200"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">{tournamentContext ? 'Turnier' : 'Menü'}</span>
        </button>

        <div className="flex min-w-0 items-center gap-2 text-center">
          {tournamentContext && (
            <span className="hidden rounded-lg border border-amber-400/45 bg-amber-500/15 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-amber-300 sm:inline">
              {tournamentContext.roundLabel}
            </span>
          )}
          <span className="hidden truncate text-xs font-bold text-zinc-300 lg:inline">
            {formatMatchModeLabel(match)}
          </span>
          <span className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 font-mono text-sm font-black text-emerald-300 tabular-nums">
            Runde {matchState.currentRound}
          </span>

          {!effectiveSpectator && isLivePublic && (
            <span
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold tabular-nums ${
                spectatorCount > 0
                  ? 'border border-sky-400/40 bg-sky-500/15 text-sky-200'
                  : 'border border-white/10 bg-white/5 text-zinc-400'
              }`}
              title={`${spectatorCount} Zuschauer live`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{spectatorCount}</span>
            </span>
          )}
          {!effectiveSpectator && !isLivePublic && (
            <span className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold text-zinc-300">
              <Lock className="h-3 w-3" />
              Privat
            </span>
          )}
          {effectiveSpectator && (
            <span className="flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/20 px-2 py-1 text-xs font-bold text-sky-200">
              <Eye className="h-3.5 w-3.5" />
              {spectatorCount} Zuschauer
            </span>
          )}
          {wakeLock.isActive && (
            <span className="hidden items-center text-amber-300/80 sm:flex" title="Bildschirm wach">
              <Sun className="h-3.5 w-3.5" />
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {!effectiveSpectator && isLivePublic && isChatEnabled && !matchState.isFinished && !isAborted && (
            <button
              type="button"
              onClick={() => setParticipantChatOpen(true)}
              className={`relative flex min-h-[36px] items-center justify-center gap-1 px-2 text-xs font-bold ${
                isArena ? 'rounded-lg border border-zinc-800 bg-zinc-900' : 'glass-key rounded-xl'
              } ${
                !settings.chatDisplayEnabled
                  ? 'text-zinc-500'
                  : !settings.chatVoiceEnabled
                    ? 'text-amber-300'
                    : 'text-sky-300'
              }`}
              aria-label="Zuschauer-Chat anzeigen & steuern"
              title="Zuschauer-Chat (ausblendbar & mutebar)"
            >
              {settings.chatDisplayEnabled ? (
                <MessageSquare className="h-4 w-4" />
              ) : (
                <MessageSquareOff className="h-4 w-4" />
              )}
              {unreadChatCount > 0 && (
                <span className="rounded-full bg-sky-400 px-1.5 py-0.5 font-mono text-[10px] font-black leading-none text-zinc-950">
                  {unreadChatCount}
                </span>
              )}
            </button>
          )}
          {isHostDevice && !matchState.isFinished && !isAborted && (
            <button
              type="button"
              onClick={() => setShowHostControls(true)}
              className="glass-key flex min-h-[36px] items-center justify-center rounded-xl px-2 text-zinc-200"
              aria-label="Live & Privatsphäre"
            >
              <Settings2 className="h-4 w-4 text-emerald-300" />
            </button>
          )}
          {!effectiveSpectator && !matchState.isFinished && !isAborted && (
            <button
              type="button"
              onClick={() => setShowAbortConfirm(true)}
              className="flex min-h-[36px] items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/15 px-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
              title="Match beenden / abbrechen"
            >
              <FlagOff className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Beenden</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="glass-key flex min-h-[36px] items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-zinc-200"
          >
            <Share2 className="h-3.5 w-3.5 text-emerald-300" />
            <span className="hidden font-mono sm:inline">{match.join_code}</span>
          </button>
        </div>
      </div>

      {/* Dismissible Sync Warning Banner (ensures no throw can fail silently) */}
      {sync.error && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rose-500/45 bg-rose-950/75 px-3 py-1.5 text-xs font-bold text-rose-100">
          <span className="truncate">{sync.error}</span>
          <button
            type="button"
            onClick={sync.clearError}
            className="shrink-0 rounded-lg bg-rose-500/25 px-2 py-0.5 text-[11px] font-black text-rose-100 hover:bg-rose-500/40"
          >
            OK
          </button>
        </div>
      )}

      {/* Main Content Area:
          - Mobile (< md): stacked (Scoreboard + Board + Live History on top, CurrentVisitBar + Keypad below)
          - Tablet Landscape & PC (>= md): fluid animated split (right keypad expands when board collapses) */}
      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row md:overflow-hidden">
        {/* Left / Top Column */}
        <div className="no-scrollbar min-w-0 flex-1 overflow-y-auto px-2.5 py-2 sm:px-4 md:py-3">
          <div
            className={`mx-auto flex max-w-6xl flex-col gap-2.5 transition-all duration-300 ${
              effectiveSpectator
                ? 'md:grid md:grid-cols-12 md:items-start md:gap-4'
                : boardOpen
                  ? 'xl:grid xl:grid-cols-12 xl:items-start xl:gap-4'
                  : ''
            }`}
          >
            {/* Scoreboard + Live History */}
            <div
              className={`w-full space-y-2.5 ${
                effectiveSpectator
                  ? 'md:col-span-6 lg:col-span-6'
                  : boardOpen
                    ? 'xl:col-span-7'
                    : ''
              }`}
            >
              <Scoreboard matchState={matchState} />

              {/* Collapsible Live History */}
              <div className="glass-card rounded-2xl">
                <button
                  type="button"
                  onClick={() => setHistoryOpen((o) => !o)}
                  className="flex min-h-[38px] w-full items-center justify-between px-3 py-1.5 text-xs font-bold text-zinc-200"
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

                {(historyOpen || (effectiveSpectator && typeof window !== 'undefined' && window.innerWidth >= 768)) && (
                  <div className="max-h-48 space-y-1 overflow-y-auto border-t border-white/10 px-2.5 py-2 md:max-h-64">
                    {recentVisits.length === 0 ? (
                      <p className="py-2 text-center text-xs text-zinc-400">
                        Noch keine abgeschlossenen Aufnahmen.
                      </p>
                    ) : (
                      recentVisits.map((visit) => (
                        <div
                          key={visit.key}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/30 px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold text-zinc-400">
                              R{visit.roundNumber}
                            </span>
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: visit.playerColor }}
                            />
                            <span className="truncate font-bold text-zinc-100">
                              {visit.playerName}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {visit.darts.map((d) => (
                              <span
                                key={d.id}
                                className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-100"
                              >
                                {formatDartLabel(d.segment, d.multiplier)}
                              </span>
                            ))}
                            <span
                              className={`min-w-[38px] text-right font-mono text-xs font-black tabular-nums ${
                                visit.isBust
                                  ? 'text-rose-400'
                                  : visit.isCheckout
                                    ? 'text-emerald-300'
                                    : visit.is180
                                      ? 'text-amber-300'
                                      : 'text-white'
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

            {/* Live SVG Dartboard */}
            <div
              className={`w-full ${
                effectiveSpectator ? 'md:col-span-6 lg:col-span-6' : 'xl:col-span-5'
              }`}
            >
              <Dartboard
                isOpen={boardOpen}
                onToggleOpen={() => setBoardOpen((o) => !o)}
                lastAnimatedDart={lastAnimatedDart}
                currentVisitThrows={matchState.currentVisitThrows}
                interactive={!keypadDisabled}
                animationsEnabled={settings.animationsEnabled}
                onSegmentClick={(seg, mult) => {
                  unlockSpeech();
                  void submitDart(seg, mult);
                }}
                maxWidthClass={
                  effectiveSpectator
                    ? 'max-w-[320px] sm:max-w-[380px] md:max-w-[430px] lg:max-w-[470px]'
                    : 'max-w-[230px] sm:max-w-[280px] md:max-w-[310px] xl:max-w-[360px]'
                }
              />
            </div>
          </div>
        </div>

        {/* Right / Bottom Column: Fluid animated width & full-height Keypad */}
        {!effectiveSpectator && !matchState.isFinished && !isAborted && (
          <div
            className={`glass-panel pb-safe shrink-0 border-x-0 border-b-0 px-2.5 pt-2 transition-[width,padding] duration-300 ease-out md:flex md:h-full md:flex-col md:overflow-y-auto md:border-l md:border-t-0 md:px-4 md:py-3 ${
              boardOpen
                ? 'md:w-[45%] lg:w-[46%] xl:w-[46%]'
                : 'md:w-[58%] lg:w-[60%] xl:w-[60%]'
            }`}
          >
            <div className="mx-auto flex min-h-0 w-full flex-1 flex-col gap-2">
              {!match.is_single_device && !isMyTurn && (
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs">
                  <span className="font-semibold text-zinc-200">
                    Am Zug:{' '}
                    <strong className="text-emerald-300">{activePlayerObj?.player.name}</strong>
                  </span>
                  {isHostDevice && (
                    <button
                      type="button"
                      onClick={() => setHostCanScoreAll(true)}
                      className="rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-white"
                    >
                      Für ihn eingeben
                    </button>
                  )}
                </div>
              )}

              {isCurrentTurnBot && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 border-2 border-cyan-400/70 bg-cyan-950/50 px-3 py-2.5 text-xs ${
                    isArena ? 'rounded-lg' : 'rounded-2xl shadow-[0_0_20px_rgba(34,211,238,0.18)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-300/50 bg-cyan-500/20"
                      style={{
                        boxShadow: activePlayerObj?.player.avatar_color
                          ? `0 0 12px ${activePlayerObj.player.avatar_color}55`
                          : undefined,
                      }}
                    >
                      <Bot
                        className={`h-4 w-4 text-cyan-200 ${
                          botPaused ? '' : 'animate-pulse'
                        }`}
                      />
                    </span>
                    <div className="min-w-0 leading-tight">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-black text-white">
                          {activePlayerObj?.player.name}
                        </span>
                        {botPaused ? (
                          <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-200">
                            Pausiert
                          </span>
                        ) : botCountdownSec !== null ? (
                          <span className="rounded bg-cyan-400 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase text-zinc-950 tabular-nums">
                            Startet in {botCountdownSec}s
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-400/25 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase text-emerald-200 tabular-nums">
                            Wirft Dart {matchState.currentDartIndex}/3
                          </span>
                        )}
                      </div>
                      {activeBotAvg !== null && (
                        <span className="mt-0.5 block text-[10px] text-cyan-200/80">
                          {getBotDifficultyLabel(activeBotAvg)} · Ziel Ø {activeBotAvg} ·{' '}
                          {getBotDynamicsLabel(getBotDynamics(matchState.currentTurnPlayerId))}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isHostDevice && (
                      <button
                        type="button"
                        onClick={() => setBotPaused((p) => !p)}
                        className="flex min-h-[34px] items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2.5 text-[11px] font-bold text-cyan-100 active:scale-95"
                      >
                        {botPaused ? (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" />
                            Weiter
                          </>
                        ) : (
                          <>
                            <Pause className="h-3.5 w-3.5" />
                            Pause
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={matchState.activeThrows.length === 0}
                      onClick={() => void handleUndo()}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 text-[11px] font-bold text-amber-200 active:scale-95 disabled:opacity-40"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      Undo
                    </button>
                  </div>
                </div>
              )}

              {/* CurrentVisitBar: Active player total, 3 dart chips, big live sum & last visit */}
              <div
                className={`space-y-2 px-3 py-2.5 ${
                  isArena
                    ? 'rounded-lg border border-emerald-400/60 bg-zinc-900'
                    : 'rounded-2xl border border-emerald-400/35 bg-black/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex min-w-0 items-center gap-1.5 font-bold text-zinc-200">
                    {isCurrentTurnBot ? (
                      <Bot className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                    ) : (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: activePlayerObj?.player.avatar_color ?? '#10b981' }}
                      />
                    )}
                    <span className="truncate">{activePlayerObj?.player.name ?? 'Spieler'}</span>
                  </div>
                  <span className="shrink-0 font-mono font-bold text-zinc-300 tabular-nums">
                    Gesamt: <strong className="text-white">{activePlayerObj?.stats.totalPointsScored ?? 0}</strong> Pkt
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {[0, 1, 2].map((slot) => {
                      const dart = matchState.currentVisitThrows[slot];
                      return (
                        <span
                          key={`cvb-${slot}`}
                          className={`flex h-9 min-w-[46px] items-center justify-center rounded-lg px-2 font-mono text-xs font-black ${
                            dart
                              ? dart.is_bust
                                ? 'bg-rose-500/25 text-rose-300 ring-1 ring-rose-500/40'
                                : 'bg-white/12 text-white ring-1 ring-white/15'
                              : 'border border-dashed border-white/15 text-zinc-500'
                          }`}
                        >
                          {dart ? formatDartLabel(dart.segment, dart.multiplier) : '•'}
                        </span>
                      );
                    })}
                  </div>
                  <div className="text-right leading-none">
                    <span className="block text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                      Aufnahme
                    </span>
                    <span className="font-mono text-3xl font-black text-emerald-300 tabular-nums">
                      {currentVisitSum}
                    </span>
                  </div>
                </div>

                {matchState.currentVisitThrows.length === 0 && matchState.lastCompletedVisit && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/10 pt-1.5 text-[11px]">
                    <span className="truncate text-zinc-400">
                      Letzte (<strong className="text-zinc-200">{matchState.lastCompletedVisit.playerName}</strong>):
                    </span>
                    <div className="flex items-center gap-1">
                      {matchState.lastCompletedVisit.darts.map((d) => (
                        <span
                          key={`lv-${d.id}`}
                          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-200"
                        >
                          {formatDartLabel(d.segment, d.multiplier)}
                        </span>
                      ))}
                      <span
                        className={`ml-0.5 font-mono font-black tabular-nums ${
                          matchState.lastCompletedVisit.isBust
                            ? 'text-rose-400'
                            : matchState.lastCompletedVisit.isCheckout
                              ? 'text-emerald-300'
                              : 'text-sky-200'
                        }`}
                      >
                        = {matchState.lastCompletedVisit.isBust ? 'BUST' : matchState.lastCompletedVisit.visitSum}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <Keypad
                matchState={matchState}
                disabled={keypadDisabled}
                expanded={!boardOpen}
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
                onUndo={handleUndo}
              />
            </div>
          </div>
        )}

        {/* Spectator Bottom-Right Floating Live-Chat Toggle Pill & Drawer */}
        {effectiveSpectator && !matchState.isFinished && !isAborted && isChatEnabled && (
          <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end gap-2">
            {chatDrawerOpen && (
              <div className="glass-panel flex w-[min(92vw,340px)] flex-col gap-2 rounded-3xl p-3 shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                  <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-sky-300">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Live-Chat (ohne Zahlen)
                  </span>
                  <button
                    type="button"
                    onClick={() => setChatDrawerOpen(false)}
                    className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                    aria-label="Chat schließen"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="no-scrollbar flex max-h-44 min-h-[72px] flex-col gap-1.5 overflow-y-auto rounded-xl bg-black/30 p-2.5 text-xs">
                  {chatMessages.length === 0 ? (
                    <span className="text-center text-[11px] text-zinc-400">
                      Wird beim Host live vorgelesen!
                    </span>
                  ) : (
                    chatMessages.slice(-20).map((m) => (
                      <div key={m.id} className="break-words text-zinc-200">
                        <strong className="text-sky-300">{m.sender_name}:</strong> {m.text}
                      </div>
                    ))
                  )}
                </div>

                {chatError && (
                  <div className="text-center text-[11px] font-semibold text-rose-400">
                    {chatError}
                  </div>
                )}

                <input
                  type="text"
                  value={chatName}
                  onChange={(e) => setChatName(e.target.value.replace(/\d/g, '').slice(0, 20))}
                  placeholder="Dein Name"
                  className="min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs font-semibold text-zinc-100 placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                />
                <div className="flex gap-1.5">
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
                    className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={chatSending || chatCooldown > 0 || !chatInput.trim()}
                    onClick={() => void handleSendChat()}
                    className="flex min-h-[44px] min-w-[52px] items-center justify-center rounded-xl bg-sky-400 px-3 text-xs font-black text-zinc-950 active:scale-95 disabled:opacity-40"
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
            )}

            <button
              type="button"
              onClick={() => setChatDrawerOpen((o) => !o)}
              className="glass-panel flex min-h-[48px] items-center gap-2 rounded-full border-sky-400/45 px-4 text-xs font-black text-sky-200 shadow-[0_0_24px_rgba(14,165,233,0.28)] active:scale-95"
            >
              <MessageSquare className="h-4 w-4 text-sky-300" />
              <span>Live-Chat</span>
              {chatMessages.length > 0 && (
                <span className="rounded-full bg-sky-400 px-1.5 py-0.5 font-mono text-[10px] font-black text-zinc-950">
                  {chatMessages.length}
                </span>
              )}
            </button>
          </div>
        )}

        {effectiveSpectator && !matchState.isFinished && !isAborted && !isChatEnabled && (
          <div className="glass-panel pb-safe fixed bottom-3 right-3 z-20 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-zinc-300">
            <MessageSquareOff className="h-3.5 w-3.5 text-zinc-400" />
            <span>Chat aus</span>
          </div>
        )}
      </div>

      {/* Winner Overlay */}
      {matchState.isFinished && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-md space-y-4 rounded-3xl border-emerald-400/45 p-5 shadow-2xl">
            <div className="text-center">
              <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40">
                <Trophy className="h-8 w-8" />
              </div>
              <span className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                Game Shot!
              </span>
              <h2 className="mt-1 text-2xl font-black text-white">
                {matchState.winnerName ?? 'Gewinner'} gewinnt!
              </h2>
              <p className="mt-1 font-mono text-xs font-bold text-zinc-300 tabular-nums">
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
                        ? 'border-emerald-400/50 bg-emerald-500/15'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-zinc-100">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: p.player.avatar_color }}
                      />
                      {p.player.name}
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs text-zinc-200 tabular-nums">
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
              {!effectiveSpectator && tournamentContext && matchState.winnerId ? (
                <button
                  type="button"
                  onClick={() => {
                    const legsA = matchState.players[0]?.stats.legsWon ?? 0;
                    const legsB = matchState.players[1]?.stats.legsWon ?? 0;
                    tournamentContext.onCompleteAndReturn(
                      matchState.winnerId!,
                      legsA,
                      legsB
                    );
                  }}
                  className={`flex min-h-[52px] w-full items-center justify-center gap-2 text-sm font-black text-zinc-950 active:scale-[0.98] ${
                    isArena ? 'rounded-lg bg-amber-400 uppercase tracking-wide' : 'rounded-xl bg-emerald-400'
                  }`}
                >
                  <Trophy className="h-4 w-4" />
                  Ergebnis speichern &amp; zurück zum Turnier →
                </button>
              ) : (
                !effectiveSpectator && (
                  <button
                    type="button"
                    onClick={onRematch}
                    className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 text-sm font-black text-zinc-950 active:scale-[0.98]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Neues Match / Revanche
                  </button>
                )
              )}
              <div className="grid grid-cols-2 gap-2">
                {!effectiveSpectator && (
                  <button
                    type="button"
                    onClick={undoLastThrow}
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 text-xs font-bold text-amber-200"
                  >
                    <Undo2 className="h-4 w-4" />
                    Letzten Wurf Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenHistory}
                  className={`glass-key flex min-h-[48px] items-center justify-center rounded-xl text-xs font-bold text-zinc-100 ${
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
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-sm space-y-4 rounded-3xl p-5 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/35">
              <FlagOff className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-black text-white">Match abgebrochen</h2>
              <p className="mt-1 text-xs text-zinc-300">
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
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 text-sm font-black text-zinc-950 active:scale-[0.98]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Wieder aufnehmen
                </button>
              )}
              <button
                type="button"
                onClick={onOpenHistory}
                className="glass-key flex min-h-[48px] w-full items-center justify-center rounded-xl text-sm font-bold text-zinc-100"
              >
                Zur Historie
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Participant / Host Chat Feed & Mute/Hide Controls Modal */}
      {participantChatOpen && !effectiveSpectator && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div
            className={`glass-panel flex max-h-[85vh] w-full max-w-sm flex-col gap-3 p-4 shadow-2xl ${
              isArena ? 'rounded-lg' : 'rounded-3xl'
            }`}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="flex items-center gap-1.5 text-sm font-black text-sky-300">
                <MessageSquare className="h-4 w-4" />
                Live-Chat ({chatMessages.length})
              </span>
              <button
                type="button"
                onClick={() => setParticipantChatOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                aria-label="Schließen"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateSettings({ chatDisplayEnabled: !settings.chatDisplayEnabled })}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 border text-xs font-bold transition ${
                  isArena ? 'rounded-lg' : 'rounded-xl'
                } ${
                  settings.chatDisplayEnabled
                    ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                }`}
              >
                {settings.chatDisplayEnabled ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span>{settings.chatDisplayEnabled ? 'Banner an' : 'Ausgeblendet'}</span>
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ chatVoiceEnabled: !settings.chatVoiceEnabled })}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 border text-xs font-bold transition ${
                  isArena ? 'rounded-lg' : 'rounded-xl'
                } ${
                  settings.chatVoiceEnabled
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                }`}
              >
                {settings.chatVoiceEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                <span>{settings.chatVoiceEnabled ? 'Vorlesen an' : 'Chat stumm'}</span>
              </button>
            </div>

            <div className="no-scrollbar flex max-h-64 min-h-[120px] flex-col gap-2 overflow-y-auto rounded-xl border border-white/10 bg-black/35 p-3 text-xs">
              {chatMessages.length === 0 ? (
                <p className="py-6 text-center text-zinc-400">
                  Noch keine Zuschauer-Nachrichten. Neue Nachrichten erscheinen hier und werden
                  optional vorgelesen.
                </p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="break-words rounded-lg bg-white/[0.04] px-2.5 py-1.5">
                    <span className="font-black text-sky-300">{m.sender_name}: </span>
                    <span className="text-zinc-100">{m.text}</span>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={() => setParticipantChatOpen(false)}
              className={`min-h-[42px] w-full bg-emerald-400 text-xs font-black text-zinc-950 ${
                isArena ? 'rounded-lg uppercase tracking-wider' : 'rounded-xl'
              }`}
            >
              Schließen
            </button>
          </div>
        </div>
      )}

      {/* Host Live / Privacy / Chat Controls Modal */}
      {showHostControls && isHostDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-xs space-y-3 rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-white">Live &amp; Privatsphäre</span>
              <button
                type="button"
                onClick={() => setShowHostControls(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                aria-label="Schließen"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <label className="flex min-h-[50px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-3">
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
                className="h-5 w-5 accent-emerald-400"
              />
            </label>

            <label className="flex min-h-[50px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-3">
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
                className="h-5 w-5 accent-emerald-400"
              />
            </label>

            <label className="flex min-h-[50px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-3">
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
                className="h-5 w-5 accent-emerald-400"
              />
            </label>

            <button
              type="button"
              onClick={() => setShowHostControls(false)}
              className="min-h-[44px] w-full rounded-xl bg-emerald-400 text-xs font-black text-zinc-950"
            >
              Fertig
            </button>
          </div>
        </div>
      )}

      {/* Confirm Abort Modal */}
      {showAbortConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-xs space-y-4 rounded-3xl border-rose-500/35 p-5 text-center">
            <h3 className="text-base font-black text-white">Match beenden / abbrechen?</h3>
            <p className="text-xs leading-relaxed text-zinc-300">
              Danach wird es in der Historie nicht mehr als{' '}
              <strong className="text-white">Live</strong> angezeigt. Du kannst es dort bei Bedarf
              jederzeit wieder aufnehmen.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowAbortConfirm(false)}
                className="glass-key min-h-[46px] rounded-xl text-xs font-bold text-zinc-200"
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
          <div className="glass-panel w-full max-w-xs space-y-4 rounded-3xl p-5 text-center">
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-white">Live teilen</span>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                aria-label="Schließen"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/40 py-2 font-mono text-3xl font-black tracking-[0.22em] text-emerald-300">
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
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 text-sm font-black text-zinc-950"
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
