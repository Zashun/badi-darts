export type GameMode = 'x01' | 'cricket' | 'around_the_clock';
export type MatchStatus = 'lobby' | 'playing' | 'finished';
export type Multiplier = 1 | 2 | 3;

export interface X01Settings {
  startScore: 301 | 501 | 701;
  inMode: 'single' | 'double';
  outMode: 'single' | 'double' | 'master';
  legsToWin: 1 | 2 | 3 | 4 | 5;
}

export interface CricketSettings {
  variant: 'standard' | 'cut_throat';
}

export interface AroundTheClockSettings {
  includeBull: boolean;
}

export type MatchSettings = X01Settings | CricketSettings | AroundTheClockSettings;

export interface Player {
  id: string;
  name: string;
  avatar_color: string;
  created_at: string;
  owner_device_uid?: string;
}

export interface MatchRecord {
  id: string;
  join_code: string;
  mode: GameMode;
  is_single_device: boolean;
  settings: MatchSettings;
  status: MatchStatus;
  current_turn_player_id: string | null;
  winner_id: string | null;
  created_at: string;
  host_device_uid?: string;
  participant_device_uids?: string[];
  is_live_public?: boolean;
  is_history_public?: boolean;
  chat_enabled?: boolean;
}

export interface SpectatorRecord {
  uid: string;
  last_seen_at: string | number;
}

export interface ChatMessageRecord {
  id: string;
  match_id: string;
  sender_uid: string;
  sender_name: string;
  text: string;
  created_at: string;
}

export interface MatchPlayerRecord {
  id: string;
  match_id: string;
  player_id: string;
  turn_order: number;
  is_host: boolean;
  device_uid?: string;
  player?: Player;
}

export interface ThrowRecord {
  id: string;
  match_id: string;
  leg_number: number;
  round_number: number;
  player_id: string;
  dart_index: 1 | 2 | 3;
  segment: number; // 0 = Miss, 1-20 = Segment, 25 = Bull/Bullseye
  multiplier: Multiplier; // 1 = Single, 2 = Double/Bullseye, 3 = Triple
  score_value: number;
  is_bust: boolean;
  is_undone: boolean;
  created_at: string;
}

export interface DartInput {
  segment: number;
  multiplier: Multiplier;
}

export interface ThrowEvent {
  is180: boolean;
  isBust: boolean;
  isLegWon: boolean;
  isMatchWon: boolean;
  winnerName?: string;
  checkoutScore?: number;
  visitSum?: number;
  isLastDartOfVisit?: boolean;
}

export interface X01PlayerState {
  remaining: number;
  hasOpened: boolean;
  legsWon: number;
  checkoutSuggestion: string[] | null;
  lastVisitSum: number | null;
  lastVisitWasBust: boolean;
}

export interface CricketPlayerState {
  marks: Record<number, number>; // 0..3 for targets 20,19,18,17,16,15,25
  points: number;
  lastVisitPoints: number | null;
}

export interface AroundTheClockPlayerState {
  targetIndex: number;
  currentTarget: number | null; // null = finished
  totalTargets: number;
  completedTargets: number[];
  lastVisitHits: number | null;
}

export interface PlayerMatchStats {
  playerId: string;
  name: string;
  avatarColor: string;
  dartsThrown: number;
  totalPointsScored: number;
  average3Dart: number;
  highestVisit: number;
  highestCheckout: number;
  count180: number;
  count140Plus: number;
  count100Plus: number;
  cricketMarks: number;
  cricketMpr: number;
  legsWon: number;
  cricketPoints: number;
  atcProgress: number;
  atcTotal: number;
}

export interface PlayerGameState {
  player: Player;
  turnOrder: number;
  isHost: boolean;
  x01?: X01PlayerState;
  cricket?: CricketPlayerState;
  atc?: AroundTheClockPlayerState;
  stats: PlayerMatchStats;
}

export interface VisitGroup {
  key: string;
  legNumber: number;
  roundNumber: number;
  playerId: string;
  playerName: string;
  playerColor: string;
  darts: ThrowRecord[];
  visitSum: number;
  isBust: boolean;
  isCheckout: boolean;
  is180: boolean;
}

export interface MatchState {
  match: MatchRecord;
  players: PlayerGameState[];
  orderedMatchPlayers: MatchPlayerRecord[];
  activeThrows: ThrowRecord[];
  currentLeg: number;
  currentRound: number;
  currentTurnPlayerId: string | null;
  currentDartIndex: 1 | 2 | 3;
  currentVisitThrows: ThrowRecord[];
  lastActiveThrow: ThrowRecord | null;
  lastCompletedVisit: VisitGroup | null;
  isFinished: boolean;
  winnerId: string | null;
  winnerName: string | null;
  cricketClosedByAll: Record<number, boolean>;
  visits: VisitGroup[];
  totalRoundsPlayed: number;
}

export interface MatchBundle {
  match: MatchRecord;
  matchPlayers: MatchPlayerRecord[];
  throws: ThrowRecord[];
}
