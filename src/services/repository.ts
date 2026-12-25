import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  limit as fsLimit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getCurrentDeviceUid } from './access';
import { auth, db, isFirebaseConfigured } from './firebase';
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

function writeLocalDb(localDb: LocalDatabase): void {
  try {
    window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(localDb));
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
  const deviceUid = getCurrentDeviceUid();
  if (!db) {
    return readLocalDb()
      .players.filter((p) => !p.owner_device_uid || p.owner_device_uid === deviceUid)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const uid = auth?.currentUser?.uid;
  if (!uid) return [];

  const q = query(collection(db, 'players'), where('owner_device_uid', '==', uid));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => d.data() as Player)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createPlayer(name: string, avatarColor: string): Promise<Player> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Spielername darf nicht leer sein.');

  const deviceUid = getCurrentDeviceUid();
  const newPlayer: Player = {
    id: crypto.randomUUID(),
    name: trimmed,
    avatar_color: avatarColor,
    created_at: new Date().toISOString(),
    owner_device_uid: deviceUid,
  };

  if (!db) {
    const localDb = readLocalDb();
    localDb.players.push(newPlayer);
    writeLocalDb(localDb);
    return newPlayer;
  }

  const uid = auth?.currentUser?.uid;
  if (!uid) {
    throw new Error('Gerät ist nicht freigeschaltet. Bitte Club-PIN eingeben.');
  }

  const firebasePlayer: Player = {
    ...newPlayer,
    owner_device_uid: uid,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'players', firebasePlayer.id), firebasePlayer);
    batch.update(doc(db, 'members', uid), { last_player_at: serverTimestamp() });
    await batch.commit();
    return firebasePlayer;
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
    if (code.includes('permission-denied')) {
      throw new Error('Bitte kurz warten (Rate-Limit: max. 1 neuer Spieler alle 2 Sekunden).');
    }
    throw err;
  }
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
  const deviceUid = getCurrentDeviceUid();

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
    host_device_uid: deviceUid,
    participant_device_uids: [deviceUid],
  };

  const matchPlayers: MatchPlayerRecord[] = input.players.map((p, idx) => ({
    id: crypto.randomUUID(),
    match_id: matchId,
    player_id: p.id,
    turn_order: idx,
    is_host: idx === 0,
    device_uid: deviceUid,
    player: {
      id: p.id,
      name: p.name,
      avatar_color: p.avatar_color,
      created_at: p.created_at,
    },
  }));

  if (!db) {
    const localDb = readLocalDb();
    localDb.matches.unshift(match);
    localDb.match_players.push(
      ...matchPlayers.map(({ player: _p, ...rest }) => rest)
    );
    writeLocalDb(localDb);
    return { match, matchPlayers, throws: [] };
  }

  const uid = auth?.currentUser?.uid;
  if (!uid) {
    throw new Error('Gerät ist nicht freigeschaltet. Bitte Club-PIN eingeben.');
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'matches', match.id), match);
    for (const mp of matchPlayers) {
      batch.set(doc(db, 'matches', match.id, 'match_players', mp.id), mp);
    }
    batch.update(doc(db, 'members', uid), { last_match_at: serverTimestamp() });
    await batch.commit();
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
    if (code.includes('permission-denied')) {
      throw new Error('Bitte kurz warten (Rate-Limit: max. 1 neues Match alle 5 Sekunden).');
    }
    throw err;
  }

  return { match, matchPlayers, throws: [] };
}

export async function getMatchBundle(matchId: string): Promise<MatchBundle | null> {
  if (!db) {
    const localDb = readLocalDb();
    const match = localDb.matches.find((m) => m.id === matchId);
    if (!match) return null;
    const pMap = new Map(localDb.players.map((p) => [p.id, p]));
    const matchPlayers = localDb.match_players
      .filter((mp) => mp.match_id === matchId)
      .sort((a, b) => a.turn_order - b.turn_order)
      .map((mp) => ({ ...mp, player: pMap.get(mp.player_id) }));
    const throws = localDb.throws.filter((t) => t.match_id === matchId);
    return { match, matchPlayers, throws };
  }

  const [matchSnap, mpSnap, throwsSnap] = await Promise.all([
    getDoc(doc(db, 'matches', matchId)),
    getDocs(
      query(
        collection(db, 'matches', matchId, 'match_players'),
        orderBy('turn_order', 'asc')
      )
    ),
    getDocs(
      query(
        collection(db, 'matches', matchId, 'throws'),
        orderBy('created_at', 'asc')
      )
    ),
  ]);

  if (!matchSnap.exists()) return null;

  return {
    match: matchSnap.data() as MatchRecord,
    matchPlayers: mpSnap.docs.map((d) => d.data() as MatchPlayerRecord),
    throws: throwsSnap.docs.map((d) => d.data() as ThrowRecord),
  };
}

export async function getMatchByJoinCode(joinCode: string): Promise<MatchBundle | null> {
  const normalized = joinCode.trim().toUpperCase();
  if (!normalized) return null;

  if (!db) {
    const localDb = readLocalDb();
    const match = localDb.matches.find((m) => m.join_code.toUpperCase() === normalized);
    if (!match) return null;
    return getMatchBundle(match.id);
  }

  const q = query(
    collection(db, 'matches'),
    where('join_code', '==', normalized),
    fsLimit(1)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return getMatchBundle(snap.docs[0].id);
}

export async function joinMatchAsPlayer(
  matchId: string,
  player: Player
): Promise<MatchPlayerRecord> {
  const bundle = await getMatchBundle(matchId);
  if (!bundle) throw new Error('Match wurde nicht gefunden.');
  if (bundle.match.status !== 'lobby') {
    throw new Error('Dieses Match läuft bereits. Neue Spieler können nur in der Lobby beitreten.');
  }

  const deviceUid = getCurrentDeviceUid();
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
    device_uid: deviceUid,
    player: {
      id: player.id,
      name: player.name,
      avatar_color: player.avatar_color,
      created_at: player.created_at,
    },
  };

  if (!db) {
    const localDb = readLocalDb();
    const { player: _p, ...raw } = record;
    localDb.match_players.push(raw);
    const mIdx = localDb.matches.findIndex((m) => m.id === matchId);
    if (mIdx !== -1) {
      const existingUids = localDb.matches[mIdx].participant_device_uids ?? [];
      if (!existingUids.includes(deviceUid)) {
        localDb.matches[mIdx] = {
          ...localDb.matches[mIdx],
          participant_device_uids: [...existingUids, deviceUid],
        };
      }
    }
    writeLocalDb(localDb);
    return record;
  }

  const uid = auth?.currentUser?.uid;
  if (!uid) {
    throw new Error('Gerät ist nicht freigeschaltet. Bitte Club-PIN eingeben.');
  }

  const firebaseRecord: MatchPlayerRecord = {
    ...record,
    device_uid: uid,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'matches', matchId, 'match_players', firebaseRecord.id), firebaseRecord);
  batch.update(doc(db, 'matches', matchId), {
    participant_device_uids: arrayUnion(uid),
  });
  await batch.commit();
  return firebaseRecord;
}

export async function updateMatchStatus(
  matchId: string,
  updates: Partial<Pick<MatchRecord, 'status' | 'current_turn_player_id' | 'winner_id'>>
): Promise<void> {
  if (!db) {
    const localDb = readLocalDb();
    const idx = localDb.matches.findIndex((m) => m.id === matchId);
    if (idx !== -1) {
      localDb.matches[idx] = { ...localDb.matches[idx], ...updates };
      writeLocalDb(localDb);
    }
    return;
  }

  await updateDoc(doc(db, 'matches', matchId), updates);
}

export async function insertThrows(rows: ThrowRecord[]): Promise<void> {
  if (rows.length === 0) return;

  if (!db) {
    const localDb = readLocalDb();
    for (const r of rows) {
      if (!localDb.throws.some((t) => t.id === r.id)) localDb.throws.push(r);
    }
    writeLocalDb(localDb);
    return;
  }

  const batch = writeBatch(db);
  for (const r of rows) {
    batch.set(doc(db, 'matches', r.match_id, 'throws', r.id), r);
  }
  await batch.commit();
}

export async function markThrowUndone(matchId: string, throwId: string): Promise<void> {
  if (!db) {
    const localDb = readLocalDb();
    const idx = localDb.throws.findIndex((t) => t.id === throwId);
    if (idx !== -1) {
      localDb.throws[idx] = { ...localDb.throws[idx], is_undone: true };
      writeLocalDb(localDb);
    }
    return;
  }

  await updateDoc(doc(db, 'matches', matchId, 'throws', throwId), {
    is_undone: true,
  });
}

export async function listMatchHistory(maxItems = 40): Promise<MatchBundle[]> {
  if (!db) {
    const localDb = readLocalDb();
    const pMap = new Map(localDb.players.map((p) => [p.id, p]));
    return localDb.matches
      .slice(0, maxItems)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map((match) => ({
        match,
        matchPlayers: localDb.match_players
          .filter((mp) => mp.match_id === match.id)
          .sort((a, b) => a.turn_order - b.turn_order)
          .map((mp) => ({ ...mp, player: pMap.get(mp.player_id) })),
        throws: localDb.throws.filter((t) => t.match_id === match.id),
      }));
  }

  const matchesSnap = await getDocs(
    query(collection(db, 'matches'), orderBy('created_at', 'desc'), fsLimit(maxItems))
  );
  const matches = matchesSnap.docs.map((d) => d.data() as MatchRecord);
  if (matches.length === 0) return [];

  const firestore = db;
  const bundles = await Promise.all(
    matches.map(async (match) => {
      const [mpSnap, throwsSnap] = await Promise.all([
        getDocs(
          query(
            collection(firestore, 'matches', match.id, 'match_players'),
            orderBy('turn_order', 'asc')
          )
        ),
        getDocs(
          query(
            collection(firestore, 'matches', match.id, 'throws'),
            orderBy('created_at', 'asc')
          )
        ),
      ]);

      return {
        match,
        matchPlayers: mpSnap.docs.map((d) => d.data() as MatchPlayerRecord),
        throws: throwsSnap.docs
          .map((d) => d.data() as ThrowRecord)
          .filter((t) => !t.is_undone),
      };
    })
  );

  return bundles;
}

export interface MatchRealtimeCallbacks {
  onMatchChange: (record: MatchRecord) => void;
  onMatchPlayersChange: (players: MatchPlayerRecord[]) => void;
  onThrowInsert: (record: ThrowRecord, isInitial: boolean) => void;
  onThrowUpdate: (record: ThrowRecord) => void;
  onStatusChange?: (status: string) => void;
}

export function subscribeToMatch(
  matchId: string,
  callbacks: MatchRealtimeCallbacks
): () => void {
  if (!db || !isFirebaseConfigured) {
    callbacks.onStatusChange?.('LOCAL');
    return () => {};
  }

  let initialThrowsLoaded = false;

  const unsubMatch = onSnapshot(
    doc(db, 'matches', matchId),
    (snapshot) => {
      if (snapshot.exists()) {
        callbacks.onMatchChange(snapshot.data() as MatchRecord);
      }
      callbacks.onStatusChange?.('SUBSCRIBED');
    },
    () => {
      callbacks.onStatusChange?.('ERROR');
    }
  );

  const unsubPlayers = onSnapshot(
    query(
      collection(db, 'matches', matchId, 'match_players'),
      orderBy('turn_order', 'asc')
    ),
    (snapshot) => {
      const players = snapshot.docs.map((d) => d.data() as MatchPlayerRecord);
      callbacks.onMatchPlayersChange(players);
    },
    () => {
      callbacks.onStatusChange?.('ERROR');
    }
  );

  const unsubThrows = onSnapshot(
    query(
      collection(db, 'matches', matchId, 'throws'),
      orderBy('created_at', 'asc')
    ),
    (snapshot) => {
      const isInitial = !initialThrowsLoaded;
      for (const change of snapshot.docChanges()) {
        const record = change.doc.data() as ThrowRecord;
        if (change.type === 'added') {
          callbacks.onThrowInsert(record, isInitial);
        } else if (change.type === 'modified') {
          callbacks.onThrowUpdate(record);
        }
      }
      initialThrowsLoaded = true;
    },
    () => {
      callbacks.onStatusChange?.('ERROR');
    }
  );

  return () => {
    unsubMatch();
    unsubPlayers();
    unsubThrows();
  };
}
