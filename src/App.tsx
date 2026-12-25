import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ActiveMatchView } from './components/ActiveMatchView';
import { Header, type AppTab } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { JoinLobbyView, WaitingLobbyView } from './components/LobbyView';
import { MatchDetailView } from './components/MatchDetailView';
import { MatchSetup } from './components/MatchSetup';
import { PinGate } from './components/PinGate';
import { useMatchSync } from './hooks/useMatchSync';
import { checkDeviceAccess, type DeviceAccessState } from './services/access';
import { registerPwaAutoUpdate } from './services/pwa';
import { isSpeechMuted, setSpeechMuted, unlockSpeech } from './services/speech';
import type { MatchBundle } from './types/darts';

const LOCAL_PLAYER_KEY = 'badi_darts_local_player_id';

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('play');
  const [muted, setMuted] = useState(() => isSpeechMuted());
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

  useEffect(() => {
    let active = true;
    checkDeviceAccess().then((state) => {
      if (active) setAccessState(state);
    });
    return () => {
      active = false;
    };
  }, []);

  const matchActiveRef = useRef(false);
  useEffect(() => {
    matchActiveRef.current = Boolean(activeMatchId);
  }, [activeMatchId]);

  useEffect(() => {
    return registerPwaAutoUpdate({
      isMatchActive: () => matchActiveRef.current,
      onUpdateReady: (apply) => setApplyUpdate(() => apply),
    });
  }, []);

  const matchSync = useMatchSync(activeMatchId);

  // Handle deep-link ?join=XXXXXX
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const join = params.get('join');
    if (join) {
      setJoinCodeParam(join.toUpperCase());
      setActiveTab('join');
    }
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
    const next = !muted;
    setMuted(next);
    setSpeechMuted(next);
  };

  const handleExitMatch = () => {
    setActiveMatchId(null);
    setIsSpectator(false);
    setSelectedHistoryBundle(null);
    setActiveTab('play');
  };

  const handleTabChange = (tab: AppTab) => {
    setActiveMatchId(null);
    setIsSpectator(false);
    setSelectedHistoryBundle(null);
    setActiveTab(tab);
  };

  const inLobbyWaiting =
    activeMatchId &&
    matchSync.match &&
    matchSync.match.status === 'lobby' &&
    !isSpectator;

  const inActiveMatch = activeMatchId && !inLobbyWaiting;

  const isHost = matchSync.matchPlayers.some(
    (mp) => mp.player_id === localPlayerId && mp.is_host
  );

  if (accessState === 'checking') {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-zinc-950 text-zinc-400">
        <img
          src="./logo.png"
          alt="BaDi Darts"
          className="h-14 w-14 rounded-2xl object-cover opacity-90 ring-1 ring-emerald-500/30"
        />
        <span className="text-xs font-semibold tracking-wide">BaDi Darts wird geladen...</span>
      </div>
    );
  }

  if (accessState === 'locked') {
    return <PinGate onUnlocked={() => setAccessState('approved')} />;
  }

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-50">
      {applyUpdate && (
        <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-400/50 bg-zinc-900/95 px-4 py-2 text-xs font-bold text-emerald-300 shadow-2xl backdrop-blur-md">
          <span>Neue Version verfügbar</span>
          <button
            type="button"
            onClick={() => applyUpdate()}
            className="flex min-h-[30px] items-center gap-1 rounded-full bg-emerald-500 px-3 text-[11px] font-black text-zinc-950 active:scale-95"
          >
            <RefreshCw className="h-3 w-3" />
            Jetzt aktualisieren
          </button>
        </div>
      )}
      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        muted={muted}
        onToggleMute={handleToggleMute}
        compact={Boolean(inActiveMatch)}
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
              setActiveMatchId(null);
              setIsSpectator(false);
              setActiveTab('history');
            }}
            onLeave={handleExitMatch}
          />
        ) : inActiveMatch ? (
          <ActiveMatchView
            sync={matchSync}
            currentLocalPlayerId={localPlayerId}
            isSpectator={isSpectator}
            onExit={handleExitMatch}
            onOpenHistory={() => {
              setActiveMatchId(null);
              setIsSpectator(false);
              setActiveTab('history');
            }}
            onRematch={() => {
              setActiveMatchId(null);
              setIsSpectator(false);
              setActiveTab('play');
            }}
          />
        ) : activeTab === 'play' ? (
          <MatchSetup
            currentLocalPlayerId={localPlayerId}
            onLocalPlayerSelected={handleSelectLocalPlayer}
            onMatchCreated={(bundle) => {
              setIsSpectator(false);
              setActiveMatchId(bundle.match.id);
            }}
          />
        ) : activeTab === 'join' ? (
          <JoinLobbyView
            initialCode={joinCodeParam}
            currentLocalPlayerId={localPlayerId}
            onLocalPlayerSelected={handleSelectLocalPlayer}
            onJoinedMatch={(id, spectator) => {
              setIsSpectator(spectator);
              setActiveMatchId(id);
            }}
          />
        ) : selectedHistoryBundle ? (
          <MatchDetailView
            bundle={selectedHistoryBundle}
            currentLocalPlayerId={localPlayerId}
            onSelectLocalPlayer={handleSelectLocalPlayer}
            onBack={() => setSelectedHistoryBundle(null)}
            onOpenLive={(id, spectator) => {
              setSelectedHistoryBundle(null);
              setIsSpectator(spectator);
              setActiveMatchId(id);
            }}
            onMatchUpdated={(updated) => {
              setSelectedHistoryBundle((prev) =>
                prev ? { ...prev, match: updated } : prev
              );
            }}
          />
        ) : (
          <HistoryView onSelectMatch={setSelectedHistoryBundle} />
        )}
      </main>
    </div>
  );
}

export default App;
