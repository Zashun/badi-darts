import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  HelpCircle,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Smartphone,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  BOT_DEFAULT_AVERAGE,
  BOT_DYNAMICS_OPTIONS,
  BOT_MAX_AVERAGE,
  BOT_MIN_AVERAGE,
  BOT_PRESETS,
  createBotPlayer,
  getBotDifficultyLabel,
  getBotDynamics,
  getBotDynamicsLabel,
  isBotPlayerId,
  type BotDynamics,
} from '../game/bot';
import { AVATAR_COLORS } from '../game/constants';
import {
  computeLeagueStandings,
  createTournament,
  getNextPlayableFixture,
  getTournamentProgress,
  type TournamentFixture,
  type TournamentState,
  type TournamentType,
} from '../game/tournament';
import { getCurrentDeviceUid } from '../services/access';
import { isFirebaseConfigured } from '../services/firebase';
import {
  createMatch,
  createPlayer,
  forceCloseMatch,
  listPlayers,
  subscribeToMatch,
} from '../services/repository';
import { useAppSettings } from '../services/settings';
import { unlockSpeech } from '../services/speech';
import type { Player, X01Settings } from '../types/darts';

interface TournamentViewProps {
  tournament: TournamentState | null;
  onCreateTournament: (tournament: TournamentState) => void;
  onResetTournament: () => void;
  onStartFixture: (fixture: TournamentFixture, multiDevice?: boolean) => Promise<void>;
}

const TOURNAMENT_HELP_KEY = 'badi_darts_tournament_help_seen_v1';

const BEST_OF_OPTIONS: Array<{ legsToWin: 1 | 2 | 3; label: string }> = [
  { legsToWin: 1, label: 'Best of 1' },
  { legsToWin: 2, label: 'Best of 3' },
  { legsToWin: 3, label: 'Best of 5' },
];

export function TournamentView({
  tournament,
  onCreateTournament,
  onResetTournament,
  onStartFixture,
}: TournamentViewProps) {
  const [settings] = useAppSettings();
  const isArena = settings.theme === 'pro_arena';

  const cardRadius = isArena ? 'rounded-lg' : 'rounded-3xl';
  const btnRadius = isArena ? 'rounded-lg' : 'rounded-xl';

  // Setup state
  const [type, setType] = useState<TournamentType>('league');
  const [tournamentName, setTournamentName] = useState('');
  const [startScore, setStartScore] = useState<301 | 501 | 701>(501);
  const [inMode, setInMode] = useState<'single' | 'double'>('single');
  const [outMode, setOutMode] = useState<'single' | 'double' | 'master'>('double');
  const [legsToWin, setLegsToWin] = useState<1 | 2 | 3>(2);
  const [randomDraw, setRandomDraw] = useState(true);
  const [doubleRoundRobin, setDoubleRoundRobin] = useState(false);
  const [longerFinal, setLongerFinal] = useState(true);
  const [defaultMultiDevice, setDefaultMultiDevice] = useState(false);

  const [dbPlayers, setDbPlayers] = useState<Player[]>([]);
  const [selectedPlayers, setSelectedPlayers] = useState<Player[]>([]);
  const [externalPlayerIds, setExternalPlayerIds] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(AVATAR_COLORS[0]);
  const [showBotPicker, setShowBotPicker] = useState(false);
  const [botAverage, setBotAverage] = useState<number>(BOT_DEFAULT_AVERAGE);
  const [botDynamics, setBotDynamics] = useState<BotDynamics>('normal');
  const [inviteLobby, setInviteLobby] = useState<{ matchId: string; joinCode: string } | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const inviteLobbyRef = useRef<{ matchId: string; joinCode: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [startingFixtureId, setStartingFixtureId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [helpOpen, setHelpOpen] = useState(() => {
    try {
      return window.localStorage.getItem(TOURNAMENT_HELP_KEY) !== 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    let active = true;
    listPlayers()
      .then((list) => {
        if (active) setDbPlayers(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    inviteLobbyRef.current = inviteLobby;
  }, [inviteLobby]);

  // Clean up any open tournament invite lobby on unmount
  useEffect(() => {
    return () => {
      if (inviteLobbyRef.current) {
        void forceCloseMatch(inviteLobbyRef.current.matchId).catch(() => {});
      }
    };
  }, []);

  // Listen for external players joining the temporary tournament invite lobby
  useEffect(() => {
    if (!inviteLobby) return;
    const myUid = getCurrentDeviceUid();
    const unsub = subscribeToMatch(inviteLobby.matchId, {
      onMatchChange: () => {},
      onMatchPlayersChange: (mps) => {
        const joinedExternals = mps
          .filter(
            (mp) =>
              mp.player &&
              mp.player.id !== 'trn-invite-anchor' &&
              mp.device_uid &&
              mp.device_uid !== myUid
          )
          .map((mp) => mp.player!);

        if (joinedExternals.length === 0) return;

        setSelectedPlayers((prev) => {
          const next = [...prev];
          for (const ext of joinedExternals) {
            if (next.length >= 8) break;
            if (!next.some((p) => p.id === ext.id)) {
              next.push(ext);
            }
          }
          return next;
        });

        setExternalPlayerIds((prev) => {
          const set = new Set(prev);
          for (const ext of joinedExternals) set.add(ext.id);
          return Array.from(set);
        });
      },
      onThrowInsert: () => {},
      onThrowUpdate: () => {},
    });
    return () => unsub();
  }, [inviteLobby]);

  const handleOpenInviteLobby = async () => {
    if (!isFirebaseConfigured) {
      setError('QR-/Code-Einladung ist nur im Online-Modus verfügbar.');
      return;
    }
    if (inviteLobby) return;
    setError(null);
    setInviteLoading(true);
    try {
      const anchorPlayer: Player = selectedPlayers[0] ??
        dbPlayers[0] ?? {
          id: 'trn-invite-anchor',
          name: 'Turnier-Host',
          avatar_color: '#10b981',
          created_at: new Date().toISOString(),
        };
      const bundle = await createMatch({
        mode: 'x01',
        isSingleDevice: false,
        settings: { startScore, inMode, outMode, legsToWin },
        players: [anchorPlayer],
        isLivePublic: false,
        isHistoryPublic: false,
        chatEnabled: false,
      });
      setInviteLobby({ matchId: bundle.match.id, joinCode: bundle.match.join_code });
      setDefaultMultiDevice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Einladungs-Lobby konnte nicht erstellt werden.');
    } finally {
      setInviteLoading(false);
    }
  };

  const handleCloseInviteLobby = () => {
    if (inviteLobby) {
      void forceCloseMatch(inviteLobby.matchId).catch(() => {});
      setInviteLobby(null);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!inviteLobby || typeof window === 'undefined') return;
    const url = `${window.location.origin}${window.location.pathname}?join=${inviteLobby.joinCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const markHelpSeen = (open: boolean) => {
    setHelpOpen(open);
    try {
      window.localStorage.setItem(TOURNAMENT_HELP_KEY, 'true');
    } catch {
      // Ignore
    }
  };

  const handleTogglePlayer = (player: Player) => {
    setError(null);
    setSelectedPlayers((prev) => {
      if (prev.some((p) => p.id === player.id)) {
        return prev.filter((p) => p.id !== player.id);
      }
      if (prev.length >= 8) {
        setError('Maximal 8 Teilnehmer pro Turnier.');
        return prev;
      }
      return [...prev, player];
    });
  };

  const handleAddNewPlayer = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setError(null);
    if (selectedPlayers.length >= 8) {
      setError('Maximal 8 Teilnehmer pro Turnier.');
      return;
    }
    try {
      const created = await createPlayer(trimmed, newColor);
      setDbPlayers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedPlayers((prev) => [...prev, created]);
      setNewName('');
      setNewColor(AVATAR_COLORS[(dbPlayers.length + 1) % AVATAR_COLORS.length]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spieler konnte nicht angelegt werden.');
    }
  };

  const handleAddBot = (customAvg?: number) => {
    setError(null);
    if (selectedPlayers.length >= 8) {
      setError('Maximal 8 Teilnehmer pro Turnier.');
      return;
    }
    const existingBotCount = selectedPlayers.filter((p) => isBotPlayerId(p.id)).length;
    const bot = createBotPlayer(customAvg ?? botAverage, existingBotCount, botDynamics);
    setSelectedPlayers((prev) => [...prev, bot]);
    setShowBotPicker(false);
  };

  const handleStartTournament = () => {
    setError(null);
    if (selectedPlayers.length < 3) {
      setError('Bitte mindestens 3 Teilnehmer (inkl. Bots) auswählen.');
      return;
    }
    if (inviteLobby) {
      void forceCloseMatch(inviteLobby.matchId).catch(() => {});
      setInviteLobby(null);
    }
    const x01Settings: X01Settings = {
      startScore,
      inMode,
      outMode,
      legsToWin,
    };
    const created = createTournament({
      name: tournamentName.trim() || undefined,
      type,
      participants: selectedPlayers,
      externalPlayerIds,
      defaultMultiDevice,
      settings: x01Settings,
      doubleRoundRobin: type === 'league' ? doubleRoundRobin : false,
      longerFinal: type === 'knockout' ? longerFinal : false,
      randomDraw,
    });
    onCreateTournament(created);
  };

  // Active tournament helpers
  const playerMap = useMemo(() => {
    const map = new Map<string, Player>();
    if (!tournament) return map;
    for (const p of tournament.participants) map.set(p.id, p);
    return map;
  }, [tournament]);

  const standings = useMemo(() => {
    if (!tournament || tournament.type !== 'league') return [];
    return computeLeagueStandings(tournament.participants, tournament.fixtures);
  }, [tournament]);

  const nextFixture = useMemo(() => {
    if (!tournament) return null;
    return getNextPlayableFixture(tournament);
  }, [tournament]);

  const progress = useMemo(() => {
    if (!tournament) return { played: 0, total: 0 };
    return getTournamentProgress(tournament);
  }, [tournament]);

  // ---------------------------------------------------------------------------
  // Active Tournament Hub (League / Knockout Bracket)
  // ---------------------------------------------------------------------------
  if (tournament) {
    const champion = tournament.championId ? playerMap.get(tournament.championId) ?? null : null;
    const groupedRounds = new Map<number, { label: string; fixtures: TournamentFixture[] }>();
    for (const f of tournament.fixtures) {
      if (!groupedRounds.has(f.roundIndex)) {
        groupedRounds.set(f.roundIndex, { label: f.roundLabel, fixtures: [] });
      }
      groupedRounds.get(f.roundIndex)!.fixtures.push(f);
    }
    const rounds = Array.from(groupedRounds.entries()).sort((a, b) => a[0] - b[0]);

    const handleLaunch = async (f: TournamentFixture, forceMultiDevice?: boolean) => {
      setError(null);
      setStartingFixtureId(f.id);
      unlockSpeech();
      try {
        const hasBot =
          isBotPlayerId(f.playerAId) || isBotPlayerId(f.playerBId);
        const useMulti = !hasBot && (forceMultiDevice ?? Boolean(tournament.defaultMultiDevice));
        await onStartFixture(f, useMulti);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Match konnte nicht gestartet werden.');
      } finally {
        setStartingFixtureId(null);
      }
    };

    return (
      <div className="mx-auto max-w-6xl space-y-4 px-3 py-4 pb-24 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className={`text-xl font-black text-white sm:text-2xl ${isArena ? 'uppercase tracking-wide' : ''}`}>
              {tournament.name}
            </h1>
            <p className="text-xs text-zinc-400">
              {tournament.type === 'league' ? 'Liga (Jeder gegen Jeden)' : 'K.o.-Baum'} ·{' '}
              {tournament.settings.startScore}{' '}
              {tournament.settings.inMode === 'double' ? 'Double In' : 'Single In'} /{' '}
              {tournament.settings.outMode === 'double'
                ? 'Double Out'
                : tournament.settings.outMode === 'master'
                  ? 'Master Out'
                  : 'Single Out'}{' '}
              · {progress.played}/{progress.total} Matches
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className={`glass-key flex min-h-[42px] items-center gap-1.5 px-3 text-xs font-bold text-rose-300 ${btnRadius}`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Neues Turnier</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-xs font-semibold text-rose-200">
            {error}
          </div>
        )}

        {/* Champion Celebration */}
        {champion && (
          <div
            className={`glass-card flex flex-col items-center gap-2 p-5 text-center sm:flex-row sm:justify-between sm:text-left ${cardRadius} ${
              isArena
                ? 'border-2 border-amber-400 bg-amber-500/10'
                : 'border-emerald-400/60 bg-gradient-to-r from-emerald-500/20 to-amber-500/15 shadow-[0_0_32px_rgba(16,185,129,0.25)]'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-400 text-zinc-950">
                <Trophy className="h-6 w-6" />
              </span>
              <div>
                <span className="block text-[11px] font-black uppercase tracking-widest text-amber-300">
                  Turniersieger!
                </span>
                <span className="block text-2xl font-black text-white">{champion.name}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onResetTournament}
              className={`flex min-h-[48px] items-center gap-2 bg-emerald-400 px-5 text-xs font-black text-zinc-950 ${btnRadius}`}
            >
              <RotateCcw className="h-4 w-4" />
              Neues Turnier starten
            </button>
          </div>
        )}

        {/* League View */}
        {tournament.type === 'league' ? (
          <div className="space-y-4">
            {/* Live Standings Table */}
            <section className={`glass-card overflow-hidden ${cardRadius}`}>
              <div className="border-b border-white/10 px-4 py-2.5">
                <h2 className="text-xs font-black uppercase tracking-widest text-emerald-400">
                  Live-Tabelle (Sieg = 2 Pkt)
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-xs sm:text-sm">
                  <thead className="border-b border-white/10 bg-black/25 text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    <tr>
                      <th className="w-10 px-3 py-2 text-center">#</th>
                      <th className="px-3 py-2">Spieler</th>
                      <th className="px-2 py-2 text-center">S</th>
                      <th className="px-2 py-2 text-center">N</th>
                      <th className="px-2 py-2 text-center">Legs</th>
                      <th className="px-2 py-2 text-center">Diff</th>
                      <th className="px-3 py-2 text-right">Pkt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {standings.map((row) => (
                      <tr
                        key={row.playerId}
                        className={row.rank === 1 && row.played > 0 ? 'bg-emerald-500/10' : ''}
                      >
                        <td className="px-3 py-2.5 text-center font-mono font-black text-zinc-300 tabular-nums">
                          {row.rank}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2 font-bold text-white">
                            {isBotPlayerId(row.playerId) ? (
                              <Bot className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                            ) : (
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: row.avatarColor }}
                              />
                            )}
                            <span className="truncate">{row.name}</span>
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-center font-mono text-zinc-200 tabular-nums">
                          {row.wins}
                        </td>
                        <td className="px-2 py-2.5 text-center font-mono text-zinc-400 tabular-nums">
                          {row.losses}
                        </td>
                        <td className="px-2 py-2.5 text-center font-mono text-zinc-200 tabular-nums">
                          {row.legsFor}:{row.legsAgainst}
                        </td>
                        <td
                          className={`px-2 py-2.5 text-center font-mono font-bold tabular-nums ${
                            row.legDiff > 0
                              ? 'text-emerald-300'
                              : row.legDiff < 0
                                ? 'text-rose-400'
                                : 'text-zinc-400'
                          }`}
                        >
                          {row.legDiff > 0 ? `+${row.legDiff}` : row.legDiff}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-base font-black text-amber-300 tabular-nums">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Match Schedule */}
            <section className="space-y-3">
              {rounds.map(([roundIdx, group]) => (
                <div key={roundIdx} className={`glass-card space-y-2 p-3.5 sm:p-4 ${cardRadius}`}>
                  <h3 className="text-[11px] font-black uppercase tracking-widest text-zinc-400">
                    {group.label}
                  </h3>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {group.fixtures.map((f) => {
                      const pA = f.playerAId ? playerMap.get(f.playerAId) : null;
                      const pB = f.playerBId ? playerMap.get(f.playerBId) : null;
                      const isNext = nextFixture?.id === f.id;
                      const isDone = f.status === 'finished';

                      return (
                        <div
                          key={f.id}
                          className={`flex items-center justify-between gap-2 border p-3 ${btnRadius} ${
                            isNext
                              ? isArena
                                ? 'border-amber-400/80 bg-amber-500/10'
                                : 'border-emerald-400/70 bg-emerald-500/15 shadow-[0_0_18px_rgba(16,185,129,0.2)]'
                              : 'border-white/10 bg-black/25'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                              <span
                                className={`truncate font-bold ${
                                  isDone && f.winnerId === f.playerAId
                                    ? 'text-amber-300'
                                    : 'text-zinc-100'
                                }`}
                              >
                                {pA?.name ?? 'TBD'}
                              </span>
                              <span className="font-mono font-black text-zinc-300 tabular-nums">
                                {isDone ? `${f.legsA} : ${f.legsB}` : 'vs'}
                              </span>
                              <span
                                className={`truncate text-right font-bold ${
                                  isDone && f.winnerId === f.playerBId
                                    ? 'text-amber-300'
                                    : 'text-zinc-100'
                                }`}
                              >
                                {pB?.name ?? 'TBD'}
                              </span>
                            </div>
                          </div>

                          {!isDone && pA && pB && (
                            <div className="flex shrink-0 items-center gap-1.5">
                              {isFirebaseConfigured &&
                                !isBotPlayerId(pA.id) &&
                                !isBotPlayerId(pB.id) && (
                                  <button
                                    type="button"
                                    disabled={startingFixtureId === f.id}
                                    onClick={() => void handleLaunch(f, true)}
                                    title="Als Multi-Device Live-Lobby mit QR-Code starten"
                                    aria-label="Als Multi-Device Live-Lobby mit QR-Code starten"
                                    className={`glass-key flex min-h-[44px] items-center justify-center px-2.5 text-sky-300 active:scale-95 disabled:opacity-50 ${btnRadius}`}
                                  >
                                    <QrCode className="h-4 w-4" />
                                  </button>
                                )}
                              <button
                                type="button"
                                disabled={startingFixtureId === f.id}
                                onClick={() => void handleLaunch(f, false)}
                                className={`flex min-h-[44px] shrink-0 items-center gap-1 px-3 text-xs font-black text-zinc-950 active:scale-95 disabled:opacity-50 ${btnRadius} ${
                                  isNext
                                    ? isArena
                                      ? 'bg-amber-400'
                                      : 'bg-emerald-400'
                                    : 'bg-zinc-200'
                                }`}
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                                <span>Spielen</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          </div>
        ) : (
          /* Knockout Bracket View (horizontally scrollable) */
          <div className="overflow-x-auto pb-2">
            <div className="flex min-w-max items-stretch gap-4">
              {rounds.map(([roundIdx, group]) => (
                <div key={roundIdx} className="flex w-[260px] flex-col gap-3 sm:w-[290px]">
                  <div className="text-center text-xs font-black uppercase tracking-widest text-emerald-400">
                    {group.label}
                  </div>
                  <div className="flex flex-1 flex-col justify-around gap-3">
                    {group.fixtures.map((f) => {
                      const pA = f.playerAId ? playerMap.get(f.playerAId) : null;
                      const pB = f.playerBId ? playerMap.get(f.playerBId) : null;
                      const isNext = nextFixture?.id === f.id;
                      const isDone = f.status === 'finished';
                      const canPlay = !isDone && Boolean(pA && pB);
                      const bestOf = f.legsToWin * 2 - 1;

                      return (
                        <div
                          key={f.id}
                          className={`glass-card space-y-2 p-3 ${cardRadius} ${
                            isNext
                              ? isArena
                                ? 'border-2 border-amber-400 bg-amber-500/10'
                                : 'border-2 border-emerald-400/80 bg-emerald-500/15 shadow-[0_0_24px_rgba(16,185,129,0.25)]'
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-zinc-400">
                            <span>{f.isBye ? 'Freilos' : `Best of ${bestOf}`}</span>
                            {isNext && (
                              <span className={isArena ? 'text-amber-300' : 'text-emerald-300'}>
                                Nächstes Match
                              </span>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            {[
                              { p: pA, id: f.playerAId, legs: f.legsA },
                              { p: pB, id: f.playerBId, legs: f.legsB },
                            ].map((slot, sIdx) => {
                              const won = isDone && slot.id !== null && f.winnerId === slot.id;
                              return (
                                <div
                                  key={`${f.id}-s${sIdx}`}
                                  className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-bold ${
                                    won
                                      ? isArena
                                        ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50'
                                        : 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40'
                                      : 'bg-black/30 text-zinc-200'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                                    {slot.p && isBotPlayerId(slot.p.id) && (
                                      <Bot className="h-3 w-3 shrink-0 text-cyan-300" />
                                    )}
                                    <span className="truncate">
                                      {slot.p?.name ?? (f.isBye && sIdx === 1 ? 'Freilos' : 'TBD')}
                                    </span>
                                  </span>
                                  {!f.isBye && isDone && (
                                    <span className="font-mono text-sm font-black tabular-nums">
                                      {slot.legs}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {canPlay && (
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={startingFixtureId === f.id}
                                onClick={() => void handleLaunch(f, false)}
                                className={`flex min-h-[48px] flex-1 items-center justify-center gap-1.5 text-xs font-black text-zinc-950 active:scale-95 disabled:opacity-50 ${btnRadius} ${
                                  isNext && isArena ? 'bg-amber-400' : 'bg-emerald-400'
                                }`}
                              >
                                <Play className="h-4 w-4 fill-current" />
                                <span>Spielen</span>
                              </button>
                              {isFirebaseConfigured &&
                                pA &&
                                pB &&
                                !isBotPlayerId(pA.id) &&
                                !isBotPlayerId(pB.id) && (
                                  <button
                                    type="button"
                                    disabled={startingFixtureId === f.id}
                                    onClick={() => void handleLaunch(f, true)}
                                    title="Als Multi-Device Live-Lobby mit QR-Code starten"
                                    aria-label="Als Multi-Device Live-Lobby mit QR-Code starten"
                                    className={`glass-key flex min-h-[48px] items-center justify-center gap-1 px-3 text-xs font-bold text-sky-300 active:scale-95 disabled:opacity-50 ${btnRadius}`}
                                  >
                                    <QrCode className="h-4 w-4" />
                                    <span>QR</span>
                                  </button>
                                )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Confirm Reset Modal */}
        {confirmReset && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className={`glass-panel w-full max-w-xs space-y-4 p-5 text-center ${cardRadius}`}>
              <h3 className="text-base font-black text-white">Aktuelles Turnier beenden?</h3>
              <p className="text-xs text-zinc-300">
                Der aktuelle Turnierplan wird verworfen und du kehrst zur Turnier-Erstellung zurück.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className={`glass-key min-h-[48px] text-xs font-bold text-zinc-200 ${btnRadius}`}
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetTournament();
                  }}
                  className={`min-h-[48px] bg-rose-500 text-xs font-black text-white ${btnRadius}`}
                >
                  Verwerfen
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Setup Screen (when no active tournament)
  // ---------------------------------------------------------------------------
  const nextKoSize = selectedPlayers.length <= 4 ? 4 : 8;
  const koMissingBots = nextKoSize - selectedPlayers.length;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-3 py-4 pb-28 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className={`text-2xl font-black text-white ${isArena ? 'uppercase tracking-wide' : 'tracking-tight'}`}>
            Turnier starten
          </h1>
          <p className="text-xs text-zinc-400 sm:text-sm">
            Liga oder K.o.-Baum (3–8 Spieler, inkl. Bots) – lokal gespeichert, Matches laufen live in der Scoreboard-Ansicht.
          </p>
        </div>
        <button
          type="button"
          onClick={() => markHelpSeen(!helpOpen)}
          className={`glass-key flex min-h-[42px] items-center gap-1.5 px-3 text-xs font-bold text-sky-300 ${btnRadius}`}
        >
          <HelpCircle className="h-4 w-4" />
          <span>Erklärung</span>
        </button>
      </div>

      {/* Collapsible Mode Explanation */}
      <div className={`border border-sky-400/30 bg-sky-500/10 ${btnRadius}`}>
        <button
          type="button"
          onClick={() => markHelpSeen(!helpOpen)}
          className="flex min-h-[44px] w-full items-center justify-between px-3.5 text-xs font-bold text-sky-200"
        >
          <span className="flex items-center gap-1.5">
            <HelpCircle className="h-4 w-4" />
            So funktioniert&apos;s ({type === 'league' ? 'Liga' : 'K.o.-Baum'})
          </span>
          {helpOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {helpOpen && (
          <div className="border-t border-sky-400/20 px-3.5 py-3 text-xs leading-relaxed text-zinc-200">
            {type === 'league'
              ? 'Jeder spielt einmal (oder Hin-/Rückrunde) gegen jeden. Sieg = 2 Punkte, bei Gleichstand entscheidet die Leg-Differenz.'
              : 'Wer verliert, scheidet aus. Der Sieger rückt automatisch eine Runde weiter bis ins Finale. Fehlende Plätze können mit Freilos oder Bots gefüllt werden.'}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start lg:gap-5">
        {/* Left Column: Mode & Match Rules */}
        <section className={`glass-card space-y-4 p-4 sm:p-5 ${cardRadius}`}>
          <div className="space-y-2">
            <h2 className="text-[11px] font-black uppercase tracking-widest text-emerald-300">
              Turnier-Modus
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'league' as const, title: 'Liga', desc: 'Jeder gegen Jeden' },
                { id: 'knockout' as const, title: 'K.o.-Baum', desc: 'Single Elimination' },
              ]).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setType(m.id)}
                  className={`flex min-h-[64px] flex-col items-center justify-center border p-2 transition ${btnRadius} ${
                    type === m.id
                      ? isArena
                        ? 'border-amber-400/80 bg-amber-500/15 text-amber-200'
                        : 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-black/25 text-zinc-200'
                  }`}
                >
                  <span className={`text-sm font-black ${isArena ? 'uppercase tracking-wide' : ''}`}>
                    {m.title}
                  </span>
                  <span className="text-[10px] text-zinc-400">{m.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Turniername (optional)
            </label>
            <input
              type="text"
              maxLength={32}
              value={tournamentName}
              onChange={(e) => setTournamentName(e.target.value)}
              placeholder={type === 'league' ? 'BaDi Liga' : 'BaDi K.o.-Cup'}
              className={`min-h-[48px] w-full border border-white/10 bg-black/35 px-3 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none ${btnRadius}`}
            />
          </div>

          <div className="space-y-3 border-t border-white/10 pt-3">
            <span className="block text-[11px] font-black uppercase tracking-widest text-zinc-400">
              X01 Match-Regeln
            </span>
            <div className="grid grid-cols-3 gap-2">
              {([301, 501, 701] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStartScore(s)}
                  className={`min-h-[48px] text-sm font-black tabular-nums ${btnRadius} ${
                    startScore === s
                      ? 'bg-emerald-400 text-zinc-950'
                      : 'border border-white/10 bg-black/30 text-zinc-200'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'single', label: 'Single In' },
                { id: 'double', label: 'Double In' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInMode(opt.id)}
                  className={`min-h-[48px] text-xs font-extrabold ${btnRadius} ${
                    inMode === opt.id
                      ? 'bg-emerald-400 text-zinc-950'
                      : 'border border-white/10 bg-black/30 text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'single', label: 'Single Out' },
                { id: 'double', label: 'Double Out' },
                { id: 'master', label: 'Master Out' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOutMode(opt.id)}
                  className={`min-h-[48px] text-xs font-extrabold ${btnRadius} ${
                    outMode === opt.id
                      ? 'bg-emerald-400 text-zinc-950'
                      : 'border border-white/10 bg-black/30 text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {BEST_OF_OPTIONS.map((opt) => (
                <button
                  key={opt.legsToWin}
                  type="button"
                  onClick={() => setLegsToWin(opt.legsToWin)}
                  className={`min-h-[48px] text-xs font-extrabold ${btnRadius} ${
                    legsToWin === opt.legsToWin
                      ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border border-white/10 bg-black/30 text-zinc-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-white/10 pt-3">
            <label className={`flex min-h-[48px] cursor-pointer items-center justify-between border border-white/10 bg-black/25 px-3 ${btnRadius}`}>
              <span className="text-xs font-bold text-zinc-100">Zufällige Auslosung</span>
              <input
                type="checkbox"
                checked={randomDraw}
                onChange={(e) => setRandomDraw(e.target.checked)}
                className="h-5 w-5 accent-emerald-400"
              />
            </label>
            {type === 'league' ? (
              <label className={`flex min-h-[48px] cursor-pointer items-center justify-between border border-white/10 bg-black/25 px-3 ${btnRadius}`}>
                <span className="text-xs font-bold text-zinc-100">Hin- &amp; Rückrunde</span>
                <input
                  type="checkbox"
                  checked={doubleRoundRobin}
                  onChange={(e) => setDoubleRoundRobin(e.target.checked)}
                  className="h-5 w-5 accent-emerald-400"
                />
              </label>
            ) : (
              <label className={`flex min-h-[48px] cursor-pointer items-center justify-between border border-white/10 bg-black/25 px-3 ${btnRadius}`}>
                <span className="text-xs font-bold text-zinc-100">
                  Finale auf mehr Legs (+1 Leg)
                </span>
                <input
                  type="checkbox"
                  checked={longerFinal}
                  onChange={(e) => setLongerFinal(e.target.checked)}
                  className="h-5 w-5 accent-emerald-400"
                />
              </label>
            )}
          </div>
        </section>

        {/* Right Column: Participants (3-8) + Bot Picker */}
        <section className={`glass-card space-y-3 p-4 sm:p-5 ${cardRadius}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-emerald-300">
              <Users className="h-4 w-4" />
              Teilnehmer ({selectedPlayers.length}/8)
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {isFirebaseConfigured && (
                <button
                  type="button"
                  disabled={inviteLoading || selectedPlayers.length >= 8}
                  onClick={() =>
                    inviteLobby ? handleCloseInviteLobby() : void handleOpenInviteLobby()
                  }
                  className={`flex min-h-[40px] items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition disabled:opacity-40 ${
                    inviteLobby
                      ? 'border-sky-300 bg-sky-400 text-zinc-950'
                      : 'border-sky-400/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>{inviteLoading ? 'Öffne...' : inviteLobby ? 'QR aktiv' : '+ QR / Code'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={selectedPlayers.length >= 8}
                onClick={() => setShowBotPicker((o) => !o)}
                className="flex min-h-[40px] items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 text-xs font-bold text-cyan-200 disabled:opacity-40"
              >
                <Bot className="h-3.5 w-3.5" />
                <span>+ Bot</span>
              </button>
            </div>
          </div>

          {inviteLobby && (
            <div className="space-y-3 rounded-2xl border border-sky-400/40 bg-sky-950/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-black text-sky-200">
                  <Smartphone className="h-4 w-4 text-sky-300" />
                  Externe Spieler einladen
                </span>
                <button
                  type="button"
                  onClick={handleCloseInviteLobby}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                  aria-label="Einladung schließen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-[11px] leading-snug text-zinc-300">
                Andere Geräte scannen den QR-Code oder geben den Code unter{' '}
                <strong className="text-white">Beitreten</strong> ein – sie erscheinen automatisch
                in der Teilnehmerliste.
              </p>
              <div className="flex flex-col items-center gap-3 sm:flex-row">
                <div className="shrink-0 rounded-xl bg-white p-2">
                  <QRCodeSVG
                    value={
                      typeof window !== 'undefined'
                        ? `${window.location.origin}${window.location.pathname}?join=${inviteLobby.joinCode}`
                        : `?join=${inviteLobby.joinCode}`
                    }
                    size={112}
                    level="M"
                  />
                </div>
                <div className="w-full flex-1 space-y-2 text-center sm:text-left">
                  <div className="rounded-xl border border-white/10 bg-black/40 py-2 text-center font-mono text-2xl font-black tracking-[0.22em] text-sky-300">
                    {inviteLobby.joinCode}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteLink()}
                    className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-sky-400 text-xs font-black text-zinc-950 active:scale-[0.98]"
                  >
                    {inviteCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{inviteCopied ? 'Link kopiert!' : 'Einladungslink kopieren'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {type === 'knockout' && selectedPlayers.length >= 2 && koMissingBots > 0 && (
            <button
              type="button"
              onClick={() => handleAddBot()}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-950/30 text-xs font-bold text-cyan-200"
            >
              <Bot className="h-3.5 w-3.5" />
              Mit Bot auf {nextKoSize} Spieler auffüllen (noch {koMissingBots} frei)
            </button>
          )}

          {showBotPicker && (
            <div className="space-y-2.5 rounded-2xl border border-cyan-400/35 bg-cyan-950/25 p-3">
              <div className="flex items-center justify-between text-xs font-black text-cyan-200">
                <span>Dart-Bot</span>
                <span className="font-mono">
                  Ø {botAverage} · {getBotDifficultyLabel(botAverage)}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {BOT_PRESETS.map((p) => (
                  <button
                    key={p.average}
                    type="button"
                    onClick={() => setBotAverage(p.average)}
                    className={`min-h-[38px] rounded-lg border text-[10px] font-bold ${
                      botAverage === p.average
                        ? 'border-cyan-300 bg-cyan-400 text-zinc-950'
                        : 'border-white/10 bg-black/30 text-zinc-200'
                    }`}
                  >
                    Ø {p.average}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={BOT_MIN_AVERAGE}
                max={BOT_MAX_AVERAGE}
                step={5}
                value={botAverage}
                onChange={(e) => setBotAverage(Number.parseInt(e.target.value, 10))}
                className="w-full accent-cyan-400"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {BOT_DYNAMICS_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBotDynamics(opt.id)}
                    className={`min-h-[40px] rounded-lg border text-[11px] font-bold ${
                      botDynamics === opt.id
                        ? 'border-cyan-300 bg-cyan-400 text-zinc-950'
                        : 'border-white/10 bg-black/30 text-zinc-200'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleAddBot()}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-400 text-xs font-black text-zinc-950"
              >
                <Bot className="h-4 w-4" />
                Bot (Ø {botAverage} · {getBotDynamicsLabel(botDynamics)}) hinzufügen
              </button>
            </div>
          )}

          {selectedPlayers.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selectedPlayers.map((p) => {
                const isBot = isBotPlayerId(p.id);
                const isExternal = !isBot && externalPlayerIds.includes(p.id);
                return (
                  <span
                    key={p.id}
                    className={`inline-flex items-center gap-1.5 rounded-full border py-1 pl-2.5 pr-1 text-xs font-bold ${
                      isBot
                        ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100'
                        : isExternal
                          ? 'border-sky-400/45 bg-sky-500/15 text-sky-100'
                          : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100'
                    }`}
                  >
                    {isBot ? (
                      <Bot className="h-3.5 w-3.5 text-cyan-300" />
                    ) : isExternal ? (
                      <Smartphone className="h-3.5 w-3.5 text-sky-300" />
                    ) : (
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: p.avatar_color }}
                      />
                    )}
                    <span>{p.name}</span>
                    {isBot && (
                      <span className="rounded bg-black/30 px-1.5 py-0.5 text-[9px] uppercase text-cyan-200">
                        {getBotDynamicsLabel(getBotDynamics(p.id))}
                      </span>
                    )}
                    {isExternal && (
                      <span className="rounded bg-black/30 px-1.5 py-0.5 text-[9px] uppercase text-sky-200">
                        Extern
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedPlayers((prev) => prev.filter((x) => x.id !== p.id))}
                      className="rounded-full p-1 hover:bg-black/30 hover:text-rose-300"
                      aria-label={`${p.name} entfernen`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleAddNewPlayer()}
              placeholder="Neuer Spielername..."
              maxLength={30}
              className={`min-h-[48px] flex-1 border border-white/10 bg-black/35 px-3 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none ${btnRadius}`}
            />
            <button
              type="button"
              disabled={!newName.trim()}
              onClick={() => void handleAddNewPlayer()}
              className={`flex min-h-[48px] items-center gap-1 border border-emerald-400/40 bg-emerald-500/20 px-3 text-xs font-bold text-emerald-200 disabled:opacity-40 ${btnRadius}`}
            >
              <Plus className="h-4 w-4" />
              <span>Neu</span>
            </button>
          </div>

          {dbPlayers.length > 0 && (
            <div>
              <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Profile auf diesem Gerät
              </span>
              <div className="flex flex-wrap gap-1.5">
                {dbPlayers.map((p) => {
                  const selected = selectedPlayers.some((sp) => sp.id === p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleTogglePlayer(p)}
                      className={`flex min-h-[42px] items-center gap-1.5 border px-3 text-xs font-bold transition ${btnRadius} ${
                        selected
                          ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                          : 'border-white/10 bg-black/30 text-zinc-300'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: p.avatar_color }}
                      />
                      <span>{p.name}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-emerald-300" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-sm font-semibold text-rose-200">
          {error}
        </div>
      )}

      <button
        type="button"
        onClick={handleStartTournament}
        className={`flex min-h-[58px] w-full items-center justify-center gap-2 bg-emerald-400 text-lg font-black text-zinc-950 transition hover:bg-emerald-300 active:scale-[0.98] ${btnRadius} ${
          isArena
            ? 'uppercase tracking-wider'
            : 'shadow-[0_8px_32px_rgba(52,211,153,0.38)]'
        }`}
      >
        <span>Turnier starten</span>
        <ArrowRight className="h-5 w-5 stroke-[2.5]" />
      </button>
    </div>
  );
}
