import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ActiveMatchView } from './components/ActiveMatchView';
import { BottomNav } from './components/BottomNav';
import { Header, type AppTab } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { HomeView } from './components/HomeView';
import { LiveMatchesView } from './components/LiveMatchesView';
import { JoinLobbyView, WaitingLobbyView } from './components/LobbyView';
import { MatchDetailView } from './components/MatchDetailView';
import { MatchSetup } from './components/MatchSetup';
import { PinGate } from './components/PinGate';
import { SettingsView } from './components/SettingsView';
import { formatMatchModeLabel, isMatchEffectivelyLive, isMatchStale } from './game/engine';
import { useMatchSync } from './hooks/useMatchSync';
import {
  checkDeviceAccess,
  getCurrentDeviceUid,
  type DeviceAccessState,
} from './services/access';
import { registerPwaAutoUpdate } from './services/pwa';
import { getMatchBundle, listMatchHistory } from './services/repository';
import { useAppSettings } from './services/settings';
import { unlockSpeech } from './services/speech';
import type { MatchBundle } from './types/darts';

const LOCAL_PLAYER_KEY = 'badi_darts_local_player_id';
const ACTIVE_SESSION_KEY = 'badi_darts_active_session_v1';
const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;

interface SavedSession {
  matchId: string;
  isSpectator: boolean;
  savedAt: number;
}

function saveActiveSession(matchId: string, isSpectator: boolean): void {
  try {
    const payload: SavedSession = { matchId, isSpectator, savedAt: Date.now() };
    window.localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

function clearActiveSession(): void {
  try {
    window.localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

function loadActiveSession(): SavedSession | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSession>;
    if (
      typeof parsed.matchId === 'string' &&
      typeof parsed.savedAt === 'number' &&
      Date.now() - parsed.savedAt < SESSION_MAX_AGE_MS
    ) {
      return {
        matchId: parsed.matchId,
        isSpectator: Boolean(parsed.isSpectator),
        savedAt: parsed.savedAt,
      };
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

function getTabTitle(tab: AppTab): string {
  switch (tab) {
    case 'home':
      return 'BaDi Darts';
    case 'setup':
      return 'Spiel erstellen';
    case 'join':
      return 'Lobby beitreten';
    case 'live':
      return 'Live-Matches';
    case 'history':
      return 'Historie';
    case 'settings':
      return 'Einstellungen';
  }
}

export function App() {
  const [settings, updateSettings] = useAppSettings();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(LOCAL_PLAYER_KEY);
    } catch {
      return null;
    }
  });

  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);
  const [selectedHistoryBundle, setSelectedHistoryBundle] = useState<MatchBundle | null>(null);
  const [joinCodeParam, setJoinCodeParam] = useState('');
  const [applyUpdate, setApplyUpdate] = useState<(() => void) | null>(null);
  const [accessState, setAccessState] = useState<'checking' | DeviceAccessState>('checking');
  const [exitHintVisible, setExitHintVisible] = useState(false);
  const [liveCount, setLiveCount] = useState(0);

  const matchSync = useMatchSync(activeMatchId);

  const matchActiveRef = useRef(false);
  const activeTabRef = useRef<AppTab>('home');
  const selectedBundleRef = useRef<MatchBundle | null>(null);
  const exitGuardArmedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const restoredSessionRef = useRef(false);

  useEffect(() => {
    matchActiveRef.current = Boolean(activeMatchId);
    activeTabRef.current = activeTab;
    selectedBundleRef.current = selectedHistoryBundle;
  }, [activeMatchId, activeTab, selectedHistoryBundle]);

  // Clear persisted session automatically if active match finishes
  useEffect(() => {
    if (matchSync.match?.status === 'finished') {
      clearActiveSession();
    }
  }, [matchSync.match?.status]);

  // Check Club-PIN / Anonymous Auth access on mount
  useEffect(() => {
    let active = true;
    checkDeviceAccess().then((state) => {
      if (active) setAccessState(state);
    });
    return () => {
      active = false;
    };
  }, []);

  // Load live match count badge for Home & BottomNav
  useEffect(() => {
    if (accessState !== 'approved' && accessState !== 'local') return;
    if (activeMatchId) return;
    const deviceUid = getCurrentDeviceUid();
    let cancelled = false;
    listMatchHistory(25)
      .then((list) => {
        if (cancelled) return;
        const count = list.filter((b) => {
          if (!isMatchEffectivelyLive(b.match, b.throws)) return false;
          const mine =
            b.match.host_device_uid === deviceUid ||
            b.match.participant_device_uids?.includes(deviceUid);
          return mine || b.match.is_live_public !== false;
        }).length;
        setLiveCount(count);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [accessState, activeTab, activeMatchId]);

  // Register PWA auto-update
  useEffect(() => {
    return registerPwaAutoUpdate({
      isMatchActive: () => matchActiveRef.current,
      onUpdateReady: (apply) => setApplyUpdate(() => apply),
    });
  }, []);

  // Handle deep-link ?join=XXXXXX
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const join = params.get('join');
    if (join) {
      setJoinCodeParam(join.toUpperCase());
      setActiveTab('join');
    }
  }, []);

  // Auto-resume active match/lobby if PWA was closed and reopened
  useEffect(() => {
    if (restoredSessionRef.current) return;
    if (accessState !== 'approved' && accessState !== 'local') return;

    const params = new URLSearchParams(window.location.search);
    if (params.get('join')) {
      restoredSessionRef.current = true;
      return;
    }

    const saved = loadActiveSession();
    restoredSessionRef.current = true;
    if (!saved) return;

    getMatchBundle(saved.matchId)
      .then((bundle) => {
        if (!bundle || bundle.match.status === 'finished' || isMatchStale(bundle.match, bundle.throws)) {
          clearActiveSession();
          return;
        }
        const deviceUid = getCurrentDeviceUid();
        const canPlay =
          bundle.match.host_device_uid === deviceUid ||
          bundle.matchPlayers.some((mp) => mp.device_uid === deviceUid) ||
          Boolean(bundle.match.participant_device_uids?.includes(deviceUid));

        setIsSpectator(saved.isSpectator || !canPlay);
        setActiveMatchId(bundle.match.id);
        window.history.pushState({ badiView: 'match' }, '');
      })
      .catch(() => {
        clearActiveSession();
      });
  }, [accessState]);

  // Double-back-to-exit & back-to-home navigation guard for mobile PWAs
  useEffect(() => {
    window.history.replaceState({ badiGuard: 'root' }, '');
    window.history.pushState({ badiGuard: 'home' }, '');

    const onPopState = () => {
      if (selectedBundleRef.current) {
        setSelectedHistoryBundle(null);
        window.history.pushState({ badiGuard: 'sub' }, '');
        return;
      }

      if (matchActiveRef.current || activeTabRef.current !== 'home') {
        setActiveMatchId(null);
        setIsSpectator(false);
        setSelectedHistoryBundle(null);
        setActiveTab('home');
        window.history.pushState({ badiGuard: 'home' }, '');
        return;
      }

      if (!exitGuardArmedRef.current) {
        exitGuardArmedRef.current = true;
        setExitHintVisible(true);
        if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = window.setTimeout(() => {
          exitGuardArmedRef.current = false;
          setExitHintVisible(false);
          window.history.pushState({ badiGuard: 'home' }, '');
        }, 2500);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  const openMatch = useCallback((matchId: string, spectator: boolean) => {
    setIsSpectator(spectator);
    setActiveMatchId(matchId);
    saveActiveSession(matchId, spectator);
    window.history.pushState({ badiGuard: 'match' }, '');
  }, []);

  const handleSelectLocalPlayer = (id: string) => {
    setLocalPlayerId(id);
    try {
      window.localStorage.setItem(LOCAL_PLAYER_KEY, id);
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleMute = () => {
    unlockSpeech();
    updateSettings({ voiceEnabled: !settings.voiceEnabled });
  };

  const handleExitMatch = () => {
    clearActiveSession();
    setActiveMatchId(null);
    setIsSpectator(false);
    setSelectedHistoryBundle(null);
    setActiveTab('home');
  };

  const handleTabChange = (tab: AppTab) => {
    if (activeMatchId) clearActiveSession();
    setActiveMatchId(null);
    setIsSpectator(false);
    setSelectedHistoryBundle(null);
    setActiveTab(tab);
    if (tab !== 'home') {
      window.history.pushState({ badiGuard: tab }, '');
    }
  };

  const handleHeaderBack = () => {
    if (selectedHistoryBundle) {
      setSelectedHistoryBundle(null);
      return;
    }
    if (activeMatchId) {
      handleExitMatch();
      return;
    }
    handleTabChange('home');
  };

  const inLobbyWaiting =
    activeMatchId &&
    matchSync.match &&
    matchSync.match.status === 'lobby' &&
    !isSpectator;

  const inActiveMatch = Boolean(activeMatchId && !inLobbyWaiting);

  const deviceUid = getCurrentDeviceUid();
  const isHost = Boolean(
    matchSync.match?.host_device_uid && matchSync.match.host_device_uid === deviceUid
  );

  if (accessState === 'checking') {
    return (
      <div className="glass-backdrop flex min-h-dvh flex-col items-center justify-center gap-3 text-zinc-300">
        <img
          src="./logo.png"
          alt="BaDi Darts"
          className="h-16 w-16 rounded-2xl object-cover shadow-[0_0_28px_rgba(16,185,129,0.28)] ring-1 ring-emerald-400/40"
        />
        <span className="text-xs font-semibold tracking-wide">BaDi Darts wird geladen...</span>
      </div>
    );
  }

  if (accessState === 'locked') {
    return <PinGate onUnlocked={() => setAccessState('approved')} />;
  }

  const headerTitle = inLobbyWaiting
    ? 'Live-Lobby'
    : inActiveMatch && matchSync.match
      ? formatMatchModeLabel(matchSync.match)
      : selectedHistoryBundle
        ? 'Match-Details'
        : getTabTitle(activeTab);

  const showHeaderBack = Boolean(inActiveMatch || inLobbyWaiting || selectedHistoryBundle || activeTab !== 'home');

  return (
    <div className="glass-backdrop min-h-dvh text-zinc-50">
      {applyUpdate && (
        <div className="glass-panel fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border-emerald-400/50 px-4 py-2 text-xs font-bold text-emerald-300 shadow-2xl">
          <span>Neue Version verfügbar</span>
          <button
            type="button"
            onClick={() => applyUpdate()}
            className="flex min-h-[30px] items-center gap-1 rounded-full bg-emerald-400 px-3 text-[11px] font-black text-zinc-950 active:scale-95"
          >
            <RefreshCw className="h-3 w-3" />
            Aktualisieren
          </button>
        </div>
      )}

      {exitHintVisible && (
        <div className="glass-panel fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-xs font-bold text-zinc-100 shadow-2xl">
          Nochmals Zurück drücken zum Schließen
        </div>
      )}

      <Header
        title={headerTitle}
        showBack={showHeaderBack}
        onBack={handleHeaderBack}
        onLogoClick={() => handleTabChange('home')}
        onOpenSettings={activeTab !== 'settings' ? () => handleTabChange('settings') : undefined}
        muted={!settings.voiceEnabled}
        onToggleMute={handleToggleMute}
        compact={inActiveMatch}
        realtimeStatus={matchSync.realtimeStatus}
      />

      <main>
        {inLobbyWaiting && matchSync.match ? (
          <WaitingLobbyView
            match={matchSync.match}
            matchPlayers={matchSync.matchPlayers}
            isHost={isHost}
            onStartMatch={matchSync.startLobbyMatch}
            onAbortLobby={async () => {
              await matchSync.abortMatch();
              clearActiveSession();
              setActiveMatchId(null);
              setIsSpectator(false);
              setActiveTab('history');
            }}
            onLeave={handleExitMatch}
          />
        ) : inActiveMatch ? (
          <ActiveMatchView
            sync={matchSync}
            isSpectator={isSpectator}
            onExit={handleExitMatch}
            onOpenHistory={() => {
              clearActiveSession();
              setActiveMatchId(null);
              setIsSpectator(false);
              setActiveTab('history');
            }}
            onRematch={() => {
              clearActiveSession();
              setActiveMatchId(null);
              setIsSpectator(false);
              setActiveTab('setup');
            }}
          />
        ) : activeTab === 'home' ? (
          <HomeView
            liveCount={liveCount}
            onCreateMatch={() => handleTabChange('setup')}
            onJoinLobby={() => handleTabChange('join')}
            onOpenLive={() => handleTabChange('live')}
            onOpenHistory={() => handleTabChange('history')}
            onOpenSettings={() => handleTabChange('settings')}
          />
        ) : activeTab === 'setup' ? (
          <MatchSetup
            currentLocalPlayerId={localPlayerId}
            onLocalPlayerSelected={handleSelectLocalPlayer}
            onMatchCreated={(bundle) => openMatch(bundle.match.id, false)}
          />
        ) : activeTab === 'join' ? (
          <JoinLobbyView
            initialCode={joinCodeParam}
            currentLocalPlayerId={localPlayerId}
            onLocalPlayerSelected={handleSelectLocalPlayer}
            onJoinedMatch={(id, spectator) => openMatch(id, spectator)}
          />
        ) : selectedHistoryBundle ? (
          <MatchDetailView
            bundle={selectedHistoryBundle}
            currentLocalPlayerId={localPlayerId}
            onSelectLocalPlayer={handleSelectLocalPlayer}
            onBack={() => setSelectedHistoryBundle(null)}
            onOpenLive={(id, spectator) => {
              setSelectedHistoryBundle(null);
              openMatch(id, spectator);
            }}
            onMatchUpdated={(updated) => {
              setSelectedHistoryBundle((prev) =>
                prev ? { ...prev, match: updated } : prev
              );
            }}
          />
        ) : activeTab === 'live' ? (
          <LiveMatchesView
            onOpenMatch={(id, spectator) => openMatch(id, spectator)}
            onOpenDetail={(bundle) => {
              setSelectedHistoryBundle(bundle);
              window.history.pushState({ badiGuard: 'detail' }, '');
            }}
            onCreateMatch={() => handleTabChange('setup')}
          />
        ) : activeTab === 'settings' ? (
          <SettingsView />
        ) : (
          <HistoryView
            onSelectMatch={(bundle) => {
              setSelectedHistoryBundle(bundle);
              window.history.pushState({ badiGuard: 'detail' }, '');
            }}
          />
        )}
      </main>

      {/* Persistent Bottom Navigation (hidden during active match to protect keypad thumb-zone) */}
      {!inActiveMatch && (
        <BottomNav
          activeTab={activeTab}
          onTabChange={handleTabChange}
          liveCount={liveCount}
        />
      )}
    </div>
  );
}

export default App;
