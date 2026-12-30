import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Radio, RefreshCw, X } from 'lucide-react';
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
import { TournamentView } from './components/TournamentView';
import { TrainingHubView } from './components/TrainingHubView';
import { formatMatchModeLabel, isMatchEffectivelyLive, isMatchStale } from './game/engine';
import {
  clearActiveTournament,
  loadActiveTournament,
  markFixtureActive,
  recordTournamentMatchResult,
  saveActiveTournament,
  type TournamentFixture,
  type TournamentState,
} from './game/tournament';
import { useMatchSync } from './hooks/useMatchSync';
import {
  checkDeviceAccess,
  getCurrentDeviceUid,
  type DeviceAccessState,
} from './services/access';
import { showLiveMatchNotification } from './services/notifications';
import { registerPwaAutoUpdate } from './services/pwa';
import {
  createMatch,
  getMatchBundle,
  listMatchHistory,
  subscribeToNewLiveMatches,
} from './services/repository';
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
    case 'training':
      return 'Training & Warm-up';
    case 'tournament':
      return 'Turnier';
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
  const [activeTournament, setActiveTournament] = useState<TournamentState | null>(() =>
    loadActiveTournament()
  );
  const [activeTournamentFixtureId, setActiveTournamentFixtureId] = useState<string | null>(null);
  const [joinCodeParam, setJoinCodeParam] = useState('');
  const [applyUpdate, setApplyUpdate] = useState<(() => void) | null>(null);
  const [accessState, setAccessState] = useState<'checking' | DeviceAccessState>('checking');
  const [exitHintVisible, setExitHintVisible] = useState(false);
  const [liveCount, setLiveCount] = useState(0);
  const [liveAlert, setLiveAlert] = useState<{
    matchId: string;
    hostName: string;
    modeLabel: string;
  } | null>(null);
  const liveAlertTimerRef = useRef<number | null>(null);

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

  // Handle deep-links ?join=XXXXXX and ?watch=<matchId>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const join = params.get('join');
    if (join) {
      setJoinCodeParam(join.toUpperCase());
      setActiveTab('join');
      return;
    }
    const watch = params.get('watch');
    if (watch && (accessState === 'approved' || accessState === 'local')) {
      setIsSpectator(true);
      setActiveMatchId(watch);
      // Clean ?watch param from URL so reload behaves cleanly
      const cleanUrl = `${window.location.origin}${window.location.pathname}`;
      window.history.replaceState({ badiGuard: 'match' }, '', cleanUrl);
    }
  }, [accessState]);

  // Optional live-match notifications ("X spielt grad Modus – jetzt Live zusehen")
  useEffect(() => {
    if (!settings.liveNotificationsEnabled) return;
    if (accessState !== 'approved') return;

    const unsub = subscribeToNewLiveMatches(({ match, hostName }) => {
      if (matchActiveRef.current) return;
      const modeLabel = formatMatchModeLabel(match);
      setLiveCount((c) => c + 1);
      setLiveAlert({ matchId: match.id, hostName, modeLabel });
      if (liveAlertTimerRef.current) window.clearTimeout(liveAlertTimerRef.current);
      liveAlertTimerRef.current = window.setTimeout(() => {
        setLiveAlert(null);
      }, 12_000);
      void showLiveMatchNotification({ matchId: match.id, hostName, modeLabel });
    });

    return () => {
      unsub();
      if (liveAlertTimerRef.current) window.clearTimeout(liveAlertTimerRef.current);
    };
  }, [settings.liveNotificationsEnabled, accessState]);

  // Auto-resume active match/lobby if PWA was closed and reopened
  useEffect(() => {
    if (restoredSessionRef.current) return;
    if (accessState !== 'approved' && accessState !== 'local') return;

    const params = new URLSearchParams(window.location.search);
    if (params.get('join') || params.get('watch')) {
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
        const existingTournament = loadActiveTournament();
        if (existingTournament) {
          const matchingFixture = existingTournament.fixtures.find(
            (f) => f.activeMatchId === bundle.match.id && f.status !== 'finished'
          );
          if (matchingFixture) {
            setActiveTournamentFixtureId(matchingFixture.id);
          }
        }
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

  const handleCreateTournament = (next: TournamentState) => {
    setActiveTournament(next);
    saveActiveTournament(next);
  };

  const handleResetTournament = () => {
    setActiveTournament(null);
    setActiveTournamentFixtureId(null);
    clearActiveTournament();
  };

  const handleStartTournamentFixture = async (
    fixture: TournamentFixture,
    multiDevice = false
  ) => {
    if (!activeTournament || !fixture.playerAId || !fixture.playerBId) return;
    const pA = activeTournament.participants.find((p) => p.id === fixture.playerAId);
    const pB = activeTournament.participants.find((p) => p.id === fixture.playerBId);
    if (!pA || !pB) return;

    const bundle = await createMatch({
      mode: 'x01',
      isSingleDevice: !multiDevice,
      settings: {
        ...activeTournament.settings,
        legsToWin: fixture.legsToWin,
      },
      // In Multi-Device Live-Lobby mode, start with pA so pB can join via QR/Code on their own device
      players: multiDevice ? [pA] : [pA, pB],
      isLivePublic: true,
      isHistoryPublic: true,
      chatEnabled: true,
    });

    const updated = markFixtureActive(activeTournament, fixture.id, bundle.match.id);
    setActiveTournament(updated);
    saveActiveTournament(updated);
    setActiveTournamentFixtureId(fixture.id);
    openMatch(bundle.match.id, false);
  };

  const handleCompleteTournamentMatch = (winnerId: string, legsA: number, legsB: number) => {
    if (activeTournament && activeTournamentFixtureId) {
      const fixture = activeTournament.fixtures.find((f) => f.id === activeTournamentFixtureId);
      // Map winner reliably even if an external player joined a Multi-Device lobby with another profile ID
      const mappedWinnerId =
        fixture && (winnerId === fixture.playerAId || winnerId === fixture.playerBId)
          ? winnerId
          : fixture
            ? legsA >= legsB
              ? (fixture.playerAId ?? winnerId)
              : (fixture.playerBId ?? winnerId)
            : winnerId;

      const updated = recordTournamentMatchResult(
        activeTournament,
        activeTournamentFixtureId,
        mappedWinnerId,
        legsA,
        legsB
      );
      setActiveTournament(updated);
      saveActiveTournament(updated);
    }
    clearActiveSession();
    setActiveMatchId(null);
    setActiveTournamentFixtureId(null);
    setIsSpectator(false);
    setActiveTab('tournament');
  };

  const activeTournamentFixture =
    activeTournament && activeTournamentFixtureId
      ? activeTournament.fixtures.find((f) => f.id === activeTournamentFixtureId) ?? null
      : null;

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
      <div className="glass-bg-layer" aria-hidden="true" />
      <div className="relative z-10 min-h-dvh">
      {liveAlert && !inActiveMatch && (
        <div className="glass-panel fixed left-1/2 top-16 z-50 flex w-[min(94vw,440px)] -translate-x-1/2 items-center justify-between gap-2.5 rounded-2xl border-emerald-400/55 px-3.5 py-2.5 shadow-2xl">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40">
              <Radio className="h-4 w-4 animate-pulse" />
            </span>
            <div className="min-w-0 text-left">
              <span className="block truncate text-xs font-black text-white">
                {liveAlert.hostName} spielt grad {liveAlert.modeLabel}
              </span>
              <span className="block text-[11px] text-emerald-300">
                Jetzt Live zusehen
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const targetId = liveAlert.matchId;
                setLiveAlert(null);
                unlockSpeech();
                openMatch(targetId, true);
              }}
              className="flex min-h-[34px] items-center gap-1 rounded-xl bg-emerald-400 px-2.5 text-[11px] font-black text-zinc-950 active:scale-95"
            >
              <Eye className="h-3.5 w-3.5" />
              Zusehen
            </button>
            <button
              type="button"
              onClick={() => setLiveAlert(null)}
              aria-label="Hinweis schließen"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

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
              setActiveTournamentFixtureId(null);
              setIsSpectator(false);
              setActiveTab('history');
            }}
            onRematch={() => {
              clearActiveSession();
              setActiveMatchId(null);
              setActiveTournamentFixtureId(null);
              setIsSpectator(false);
              setActiveTab('setup');
            }}
            tournamentContext={
              activeTournament && activeTournamentFixture
                ? {
                    tournamentName: activeTournament.name,
                    roundLabel: activeTournamentFixture.roundLabel,
                    onCompleteAndReturn: handleCompleteTournamentMatch,
                    onBackToTournament: () => {
                      clearActiveSession();
                      setActiveMatchId(null);
                      setActiveTournamentFixtureId(null);
                      setIsSpectator(false);
                      setActiveTab('tournament');
                    },
                  }
                : undefined
            }
          />
        ) : activeTab === 'home' ? (
          <HomeView
            liveCount={liveCount}
            hasActiveTournament={Boolean(activeTournament && !activeTournament.championId)}
            onCreateMatch={() => handleTabChange('setup')}
            onOpenTraining={() => handleTabChange('training')}
            onOpenTournament={() => handleTabChange('tournament')}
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
        ) : activeTab === 'training' ? (
          <TrainingHubView />
        ) : activeTab === 'tournament' ? (
          <TournamentView
            tournament={activeTournament}
            onCreateTournament={handleCreateTournament}
            onResetTournament={handleResetTournament}
            onStartFixture={handleStartTournamentFixture}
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
            onMatchDeleted={() => {
              setSelectedHistoryBundle(null);
              setActiveTab('history');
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
    </div>
  );
}

export default App;
