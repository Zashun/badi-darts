import { supabase, isSupabaseConfigured } from './supabase';
import type {
  GameMode,
  MatchBundle,
  MatchPlayerRecord,
  MatchRecord,
  MatchSettings,
  MatchStatus,
  Player,
  ThrowRecord,
} from '../types/darts';

const LOCAL_STORE_KEY = 'badi_darts_local_db_v1';

interface LocalDatabase {
  players: Player[];
  matches: MatchRecord[];
  match_players: MatchPlayerRecord[];
  throws: ThrowRecord[];
}

function readLocalDb(): LocalDatabase {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
      return {
        players: parsed.players ?? [],
        matches: parsed.matches ?? [],
        match_players: parsed.match_players ?? [],
        throws: parsed.throws ?? [],
      };
    }
  } catch {
    // Fallback to empty DB
  }
  return { players: [], matches: [], match_players: [], throws: [] };
}

function writeLocalDb(db: LocalDatabase): void {
  try {
    window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota errors
  }
}

export function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function listPlayers(): Promise<Player[]> {
  if (!supabase) {
    return readLocalDb().players.sort((a, b) => a.name.localeCompare(b.name));
  }

  const { data, error } = await supabase
    .from('players')
    .select('id, name, avatar_color, created_at')
    .order('name', { ascending: true });

  if (error) throw new Error(`Spieler laden fehlgeschlagen: ${error.message}`);
  return (data ?? []) as Player[];
}

export async function createPlayer(name: string, avatarColor: string): Promise<Player> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Spielername darf nicht leer sein.');

  const newPlayer: Player = {
    id: crypto.randomUUID(),
    name: trimmed,
    avatar_color: avatarColor,
    created_at: new Date().toISOString(),
  };

  if (!supabase) {
    const db = readLocalDb();
    db.players.push(newPlayer);
    writeLocalDb(db);
    return newPlayer;
  }

  const { data, error } = await supabase
    .from('players')
    .insert({
      id: newPlayer.id,
      name: newPlayer.name,
      avatar_color: newPlayer.avatar_color,
    })
    .select('id, name, avatar_color, created_at')
    .single();

  if (error) throw new Error(`Spieler anlegen fehlgeschlagen: ${error.message}`);
  return data as Player;
}

export interface CreateMatchInput {
  mode: GameMode;
  isSingleDevice: boolean;
  settings: MatchSettings;
  players: Player[]; // First player is host
}

export async function createMatch(input: CreateMatchInput): Promise<MatchBundle> {
  if (input.players.length === 0) {
    throw new Error('Mindestens ein Spieler ist erforderlich.');
  }

  const now = new Date().toISOString();
  const matchId = crypto.randomUUID();
  const joinCode = generateJoinCode();
  const status: MatchStatus = input.isSingleDevice ? 'playing' : 'lobby';

  const match: MatchRecord = {
    id: matchId,
    join_code: joinCode,
    mode: input.mode,
    is_single_device: input.isSingleDevice,
    settings: input.settings,
    status,
    current_turn_player_id: input.players[0].id,
    winner_id: null,
    created_at: now,
  };

  const matchPlayers: MatchPlayerRecord[] = input.players.map((p, idx) => ({
    id: crypto.randomUUID(),
    match_id: matchId,
    player_id: p.id,
    turn_order: idx,
    is_host: idx === 0,
    player: p,
  }));

  if (!supabase) {
    const db = readLocalDb();
    db.matches.unshift(match);
    db.match_players.push(
      ...matchPlayers.map(({ player: _p, ...rest }) => rest)
    );
    writeLocalDb(db);
    return { match, matchPlayers, throws: [] };
  }

  const { error: matchError } = await supabase.from('matches').insert({
    id: match.id,
    join_code: match.join_code,
    mode: match.mode,
    is_single_device: match.is_single_device,
    settings: match.settings,
    status: match.status,
    current_turn_player_id: match.current_turn_player_id,
    winner_id: null,
  });

  if (matchError) {
    throw new Error(`Match erstellen fehlgeschlagen: ${matchError.message}`);
  }

  const { error: mpError } = await supabase.from('match_players').insert(
    matchPlayers.map((mp) => ({
      id: mp.id,
      match_id: mp.match_id,
      player_id: mp.player_id,
      turn_order: mp.turn_order,
      is_host: mp.is_host,
    }))
  );

  if (mpError) {
    throw new Error(`Spieler zuordnen fehlgeschlagen: ${mpError.message}`);
  }

  return { match, matchPlayers, throws: [] };
}

export async function getMatchBundle(matchId: string): Promise<MatchBundle | null> {
  if (!supabase) {
    const db = readLocalDb();
    const match = db.matches.find((m) => m.id === matchId);
    if (!match) return null;
    const pMap = new Map(db.players.map((p) => [p.id, p]));
    const matchPlayers = db.match_players
      .filter((mp) => mp.match_id === matchId)
      .sort((a, b) => a.turn_order - b.turn_order)
      .map((mp) => ({ ...mp, player: pMap.get(mp.player_id) }));
    const throws = db.throws.filter((t) => t.match_id === matchId);
    return { match, matchPlayers, throws };
  }

  const [matchRes, mpRes, throwsRes] = await Promise.all([
    supabase.from('matches').select('*').eq('id', matchId).maybeSingle(),
    supabase
      .from('match_players')
      .select('id, match_id, player_id, turn_order, is_host, players(id, name, avatar_color, created_at)')
      .eq('match_id', matchId)
      .order('turn_order', { ascending: true }),
    supabase
      .from('throws')
      .select('*')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true }),
  ]);

  if (matchRes.error) throw new Error(matchRes.error.message);
  if (!matchRes.data) return null;
  if (mpRes.error) throw new Error(mpRes.error.message);
  if (throwsRes.error) throw new Error(throwsRes.error.message);

  const matchPlayers: MatchPlayerRecord[] = (mpRes.data ?? []).map((row) => {
    const playerData = Array.isArray(row.players) ? row.players[0] : row.players;
    return {
      id: row.id as string,
      match_id: row.match_id as string,
      player_id: row.player_id as string,
      turn_order: row.turn_order as number,
      is_host: row.is_host as boolean,
      player: playerData as Player | undefined,
    };
  });

  return {
    match: matchRes.data as MatchRecord,
    matchPlayers,
    throws: (throwsRes.data ?? []) as ThrowRecord[],
  };
}

export async function getMatchByJoinCode(joinCode: string): Promise<MatchBundle | null> {
  const normalized = joinCode.trim().toUpperCase();
  if (!normalized) return null;

  if (!supabase) {
    const db = readLocalDb();
    const match = db.matches.find((m) => m.join_code.toUpperCase() === normalized);
    if (!match) return null;
    return getMatchBundle(match.id);
  }

  const { data, error } = await supabase
    .from('matches')
    .select('id')
    .eq('join_code', normalized)
    .maybeSingle();

  if (error) throw new Error(`Lobby-Suche fehlgeschlagen: ${error.message}`);
  if (!data) return null;
  return getMatchBundle(data.id as string);
}

export async function joinMatchAsPlayer(
  matchId: string,
  player: Player
): Promise<MatchPlayerRecord> {
  const bundle = await getMatchBundle(matchId);
  if (!bundle) throw new Error('Match wurde nicht gefunden.');

  const existing = bundle.matchPlayers.find((mp) => mp.player_id === player.id);
  if (existing) return existing;

  const nextOrder =
    bundle.matchPlayers.length > 0
      ? Math.max(...bundle.matchPlayers.map((mp) => mp.turn_order)) + 1
      : 0;

  const record: MatchPlayerRecord = {
    id: crypto.randomUUID(),
    match_id: matchId,
    player_id: player.id,
    turn_order: nextOrder,
    is_host: false,
    player,
  };

  if (!supabase) {
    const db = readLocalDb();
    const { player: _p, ...raw } = record;
    db.match_players.push(raw);
    writeLocalDb(db);
    return record;
  }

  const { error } = await supabase.from('match_players').insert({
    id: record.id,
    match_id: record.match_id,
    player_id: record.player_id,
    turn_order: record.turn_order,
    is_host: false,
  });

  if (error) throw new Error(`Beitreten fehlgeschlagen: ${error.message}`);
  return record;
}

export async function updateMatchStatus(
  matchId: string,
  updates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>>
): Promise<void> {
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.matches.findIndex((m) => m.id === matchId);
    if (idx !== -1) {
      db.matches[idx] = { ...db.matches[idx], ...updates };
      writeLocalDb(db);
    }
    return;
  }

  const { error } = await supabase.from('matches').update(updates).eq('id', matchId);
  if (error) throw new Error(`Match-Update fehlgeschlagen: ${error.message}`);
}

export async function insertThrows(rows: ThrowRecord[]): Promise<void> {
  if (rows.length === 0) return;

  if (!supabase) {
    const db = readLocalDb();
    for (const r of rows) {
      if (!db.throws.some((t) => t.id === r.id)) db.throws.push(r);
    }
    writeLocalDb(db);
    return;
  }

  const { error } = await supabase.from('throws').insert(rows);
  if (error) throw new Error(`Wurf speichern fehlgeschlagen: ${error.message}`);
}

export async function markThrowUndone(throwId: string): Promise<void> {
  if (!supabase) {
    const db = readLocalDb();
    const idx = db.throws.findIndex((t) => t.id === throwId);
    if (idx !== -1) {
      db.throws[idx] = { ...db.throws[idx], is_undone: true };
      writeLocalDb(db);
    }
    return;
  }

  const { error } = await supabase
    .from('throws')
    .update({ is_undone: true })
    .eq('id', throwId);

  if (error) throw new Error(`Undo fehlgeschlagen: ${error.message}`);
}

export async function listMatchHistory(limit = 40): Promise<MatchBundle[]> {
  if (!supabase) {
    const db = readLocalDb();
    const pMap = new Map(db.players.map((p) => [p.id, p]));
    return db.matches
      .slice(0, limit)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map((match) => ({
        match,
        matchPlayers: db.match_players
          .filter((mp) => mp.match_id === match.id)
          .sort((a, b) => a.turn_order - b.turn_order)
          .map((mp) => ({ ...mp, player: pMap.get(mp.player_id) })),
        throws: db.throws.filter((t) => t.match_id === match.id),
      }));
  }

  const { data: matchesData, error: mErr } = await supabase
    .from('matches')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (mErr) throw new Error(`Historie laden fehlgeschlagen: ${mErr.message}`);
  const matches = (matchesData ?? []) as MatchRecord[];
  if (matches.length === 0) return [];

  const matchIds = matches.map((m) => m.id);

  const [mpRes, tRes] = await Promise.all([
    supabase
      .from('match_players')
      .select('id, match_id, player_id, turn_order, is_host, players(id, name, avatar_color, created_at)')
      .in('match_id', matchIds)
      .order('turn_order', { ascending: true }),
    supabase
      .from('throws')
      .select('*')
      .in('match_id', matchIds)
      .eq('is_undone', false)
      .order('created_at', { ascending: true }),
  ]);

  if (mpRes.error) throw new Error(mpRes.error.message);
  if (tRes.error) throw new Error(tRes.error.message);

  const mpByMatch = new Map<string, MatchPlayerRecord[]>();
  for (const row of mpRes.data ?? []) {
    const playerData = Array.isArray(row.players) ? row.players[0] : row.players;
    const rec: MatchPlayerRecord = {
      id: row.id as string,
      match_id: row.match_id as string,
      player_id: row.player_id as string,
      turn_order: row.turn_order as number,
      is_host: row.is_host as boolean,
      player: playerData as Player | undefined,
    };
    const arr = mpByMatch.get(rec.match_id) ?? [];
    arr.push(rec);
    mpByMatch.set(rec.match_id, arr);
  }

  const throwsByMatch = new Map<string, ThrowRecord[]>();
  for (const t of (tRes.data ?? []) as ThrowRecord[]) {
    const arr = throwsByMatch.get(t.match_id) ?? [];
    arr.push(t);
    throwsByMatch.set(t.match_id, arr);
  }

  return matches.map((match) => ({
    match,
    matchPlayers: mpByMatch.get(match.id) ?? [],
    throws: throwsByMatch.get(match.id) ?? [],
  }));
}

export interface MatchRealtimeCallbacks {
  onMatchChange: (record: MatchRecord) => void;
  onMatchPlayersChange: () => void;
  onThrowInsert: (record: ThrowRecord) => void;
  onThrowUpdate: (record: ThrowRecord) => void;
  onStatusChange?: (status: string) => void;
}

export function subscribeToMatch(
  matchId: string,
  callbacks: MatchRealtimeCallbacks
): () => void {
  if (!supabase || !isSupabaseConfigured) {
    callbacks.onStatusChange?.('LOCAL');
    return () => {};
  }

  const channel = supabase
    .channel(`badi-match-${matchId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'matches',
        filter: `id=eq.${matchId}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
          callbacks.onMatchChange(payload.new as MatchRecord);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'match_players',
        filter: `match_id=eq.${matchId}`,
      },
      () => {
        callbacks.onMatchPlayersChange();
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'throws',
        filter: `match_id=eq.${matchId}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
          callbacks.onThrowInsert(payload.new as ThrowRecord);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'throws',
        filter: `match_id=eq.${matchId}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
          callbacks.onThrowUpdate(payload.new as ThrowRecord);
        }
      }
    )
    .subscribe((status) => {
      callbacks.onStatusChange?.(status);
    });

  return () => {
    supabase?.removeChannel(channel);
  };
}
