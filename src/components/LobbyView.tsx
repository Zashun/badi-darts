import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  FlagOff,
  Play,
  Plus,
  Users,
} from 'lucide-react';
import { AVATAR_COLORS } from '../game/constants';
import { formatMatchModeLabel } from '../game/engine';
import { useWakeLock } from '../hooks/useWakeLock';
import { getCurrentDeviceUid } from '../services/access';
import {
  createPlayer,
  getMatchByJoinCode,
  joinMatchAsPlayer,
  listPlayers,
} from '../services/repository';
import { unlockSpeech } from '../services/speech';
import type { MatchBundle, MatchPlayerRecord, MatchRecord, Player } from '../types/darts';

interface JoinLobbyProps {
  initialCode?: string;
  currentLocalPlayerId: string | null;
  onLocalPlayerSelected: (id: string) => void;
  onJoinedMatch: (matchId: string, asSpectator: boolean) => void;
}

export function JoinLobbyView({
  initialCode = '',
  currentLocalPlayerId,
  onLocalPlayerSelected,
  onJoinedMatch,
}: JoinLobbyProps) {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [foundBundle, setFoundBundle] = useState<MatchBundle | null>(null);
  const [dbPlayers, setDbPlayers] = useState<Player[]>([]);
  const [newName, setNewName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listPlayers().then(setDbPlayers).catch(() => {});
  }, []);

  useEffect(() => {
    if (initialCode.trim().length === 6) {
      handleSearch(initialCode.trim().toUpperCase());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const handleSearch = async (searchCode?: string) => {
    const target = (searchCode ?? code).trim().toUpperCase();
    if (!target) return;
    setError(null);
    setLoading(true);
    try {
      const bundle = await getMatchByJoinCode(target);
      if (!bundle) {
        setFoundBundle(null);
        setError(`Keine Lobby mit Code "${target}" gefunden.`);
      } else {
        setFoundBundle(bundle);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suche fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinAsPlayer = async (player: Player) => {
    if (!foundBundle) return;
    unlockSpeech();
    setError(null);
    setLoading(true);
    try {
      await joinMatchAsPlayer(foundBundle.match.id, player);
      onLocalPlayerSelected(player.id);
      onJoinedMatch(foundBundle.match.id, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Beitreten fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAndJoin = async () => {
    const trimmed = newName.trim();
    if (!trimmed || !foundBundle) return;
    unlockSpeech();
    setLoading(true);
    setError(null);
    try {
      const color = AVATAR_COLORS[dbPlayers.length % AVATAR_COLORS.length];
      const player = await createPlayer(trimmed, color);
      setDbPlayers((prev) => [...prev, player]);
      await handleJoinAsPlayer(player);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Beitreten fehlgeschlagen.');
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4 px-3 py-5 sm:px-5">
      <div className="text-center">
        <h1 className="text-2xl font-black text-white">Live-Lobby beitreten</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Gib den 6-stelligen Join-Code ein oder öffne den Einladungslink.
        </p>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          placeholder="z.B. AB12CD"
          className="min-h-[54px] flex-1 rounded-2xl border border-zinc-700 bg-zinc-900 px-4 text-center font-mono text-xl font-black tracking-[0.2em] text-white uppercase placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => handleSearch()}
          disabled={loading || code.trim().length < 4}
          className="min-h-[54px] rounded-2xl bg-emerald-500 px-5 text-sm font-black text-zinc-950 active:scale-[0.97] disabled:opacity-40"
        >
          Suchen
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-sm font-semibold text-rose-200">
          {error}
        </div>
      )}

      {foundBundle && (
        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/90 p-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-emerald-400">
                Gefunden · {foundBundle.match.join_code}
              </span>
              <span className="text-lg font-black text-white">
                {formatMatchModeLabel(foundBundle.match)}
              </span>
            </div>
            <span className="rounded-full bg-zinc-800 px-2.5 py-1 text-[11px] font-bold uppercase text-zinc-300">
              {foundBundle.match.status === 'lobby'
                ? 'Warteraum'
                : foundBundle.match.status === 'playing'
                  ? 'Läuft'
                  : 'Beendet'}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {foundBundle.matchPlayers.map((mp) => (
              <span
                key={mp.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-zinc-950 px-2.5 py-1 text-xs font-bold text-zinc-200 ring-1 ring-zinc-800"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: mp.player?.avatar_color ?? '#10b981' }}
                />
                {mp.player?.name ?? 'Spieler'}
              </span>
            ))}
          </div>

          {/* Join as Spectator / TV Board (only if Host enabled live viewing) */}
          {foundBundle.match.is_live_public !== false ? (
            <button
              type="button"
              onClick={() => {
                unlockSpeech();
                onJoinedMatch(foundBundle.match.id, true);
              }}
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 text-sm font-black text-sky-300 active:scale-[0.98]"
            >
              <Eye className="h-4 w-4" />
              Als Zuschauer / TV-Board öffnen
            </button>
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-center text-xs font-semibold text-zinc-400">
              Live-Zuschauen ist vom Host deaktiviert.
            </div>
          )}

          {/* Re-join ONLY if this device is already a participant/host of the running match */}
          {foundBundle.match.status === 'playing' && (() => {
            const deviceUid = getCurrentDeviceUid();
            const isHostDevice = Boolean(
              foundBundle.match.host_device_uid &&
                foundBundle.match.host_device_uid === deviceUid
            );
            const myPlayers = foundBundle.matchPlayers.filter(
              (mp) => mp.device_uid && mp.device_uid === deviceUid
            );
            const canRejoin =
              isHostDevice ||
              myPlayers.length > 0 ||
              Boolean(foundBundle.match.participant_device_uids?.includes(deviceUid));

            if (!canRejoin) {
              return (
                <p className="border-t border-zinc-800 pt-3 text-center text-xs text-zinc-400">
                  Dieses Match läuft bereits auf anderen Geräten – du kannst oben im Zuschauer-/TV-Modus live mitverfolgen.
                </p>
              );
            }

            const label = myPlayers[0]?.player?.name;
            return (
              <div className="space-y-2 border-t border-zinc-800 pt-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    unlockSpeech();
                    if (myPlayers[0]) onLocalPlayerSelected(myPlayers[0].player_id);
                    onJoinedMatch(foundBundle.match.id, false);
                  }}
                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-black text-zinc-950 active:scale-[0.98]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {label ? `Als ${label} weiterspielen` : 'Wieder als Teilnehmer einsteigen'}
                </button>
              </div>
            );
          })()}

          {/* Join as new Player (only while in Lobby) */}
          {foundBundle.match.status === 'lobby' && (
            <div className="space-y-3 border-t border-zinc-800 pt-3">
              <span className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
                Als Spieler beitreten
              </span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateAndJoin()}
                  placeholder="Dein Name..."
                  className="min-h-[48px] flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={loading || !newName.trim()}
                  onClick={handleCreateAndJoin}
                  className="flex min-h-[48px] items-center gap-1 rounded-xl bg-emerald-500 px-3.5 text-sm font-black text-zinc-950 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                  Rein
                </button>
              </div>

              {dbPlayers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {dbPlayers.map((p) => {
                    const isMe = p.id === currentLocalPlayerId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={loading}
                        onClick={() => handleJoinAsPlayer(p)}
                        className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                          isMe
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.avatar_color }}
                        />
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface WaitingLobbyProps {
  match: MatchRecord;
  matchPlayers: MatchPlayerRecord[];
  isHost: boolean;
  onStartMatch: () => Promise<void>;
  onAbortLobby: () => Promise<void>;
  onLeave: () => void;
}

export function WaitingLobbyView({
  match,
  matchPlayers,
  isHost,
  onStartMatch,
  onAbortLobby,
  onLeave,
}: WaitingLobbyProps) {
  useWakeLock(true);
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?join=${match.join_code}`
      : `?join=${match.join_code}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-3 py-4 pb-12 sm:px-5">
      <button
        type="button"
        onClick={onLeave}
        className="flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-zinc-400 hover:text-zinc-100"
      >
        <ArrowLeft className="h-4 w-4" />
        Zurück
      </button>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
        <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-5 text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-400">
            {formatMatchModeLabel(match)}
          </span>
          <h1 className="mt-1 text-xl font-black text-white">Live-Lobby Warteraum</h1>

          <div className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-950 py-3">
            <span className="block text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Join-Code
            </span>
            <span className="mt-0.5 block font-mono text-4xl font-black tracking-[0.25em] text-emerald-400">
              {match.join_code}
            </span>
          </div>

          <div className="mt-4 flex justify-center">
            <div className="rounded-2xl bg-white p-3">
              <QRCodeSVG value={shareUrl} size={172} level="M" />
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 text-sm font-bold text-zinc-100 active:scale-[0.98]"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Link kopiert!' : 'Einladungslink kopieren'}
          </button>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400">
              <Users className="h-4 w-4 text-emerald-400" />
              Verbundene Spieler ({matchPlayers.length})
            </h2>
            <div className="space-y-2">
              {matchPlayers.map((mp, idx) => (
                <div
                  key={mp.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-black text-zinc-950"
                      style={{ backgroundColor: mp.player?.avatar_color ?? '#10b981' }}
                    >
                      {idx + 1}
                    </span>
                    <span className="font-bold text-zinc-100">{mp.player?.name ?? 'Spieler'}</span>
                  </div>
                  {mp.is_host && (
                    <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                      Host
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {isHost ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  unlockSpeech();
                  onStartMatch();
                }}
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-lg font-black text-zinc-950 shadow-[0_8px_24px_rgba(16,185,129,0.3)] active:scale-[0.98]"
              >
                <Play className="h-5 w-5 fill-current" />
                Match starten
              </button>
              <button
                type="button"
                onClick={onAbortLobby}
                className="flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
              >
                <FlagOff className="h-4 w-4" />
                Lobby schließen / abbrechen
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-center text-sm font-medium text-zinc-400">
              Warte darauf, dass der Host das Match startet...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
