// ─── Shared domain types ────────────────────────────────────────────────────

export interface Coordinate {
  lat: number;
  lng: number;
}

export interface Player {
  id: string;
  name: string;
  lat: number;
  lng: number;
  heading: number;       // degrees 0–360
  health: number;
  maxHealth: number;
  isSpectator: boolean;
  isConnected: boolean;
  lootCollected: Set<number>;
  breadcrumb: Array<Coordinate & { timestamp: number }>;
  damageTaken: Array<Coordinate & { timestamp: number; amount: number }>;
  lastPositionUpdate: number;
}

export interface Zombie {
  id: string;
  lat: number;
  lng: number;
  speed: number;         // 1–5: 1 = 0.5 m/s … 5 = 2.5 m/s
  path: Coordinate[];    // A* waypoints
  pathIndex: number;
  targetPlayerId: string | null;
  /** ms each player has been inside damage radius without leaving */
  proximityTimers: Record<string, number>;
  lastPathUpdate: number;
  lastDamageTick: Record<string, number>;
}

export interface LootItem {
  id: number;
  lat: number;
  lng: number;
  type: "medkit" | "ammo" | "weapon" | "supply";
  collected: boolean;
  collectedBy?: string;
  collectedAt?: number;
}

export interface EscapeZone {
  lat: number;
  lng: number;
  radius: number;        // metres
  active: boolean;
  activatedAt?: number;
}

export interface GameSettings {
  zombieCount: number;
  zombieSpeed: number;           // 1–5
  lootCount: number;
  countdownSeconds: number;
  proximityDamageRadius: number; // metres
  proximityDamageDelay: number;  // ms before first damage tick
  proximityDamageAmount: number; // HP per damage tick
  proximityDamageTick: number;   // ms between damage ticks
  warningRadius: number;         // metres → triggers audio warning on client
}

export const DEFAULT_SETTINGS: GameSettings = {
  zombieCount: 10,               // start zombies
  zombieSpeed: 2,
  lootCount: 5,                  // goal zones
  countdownSeconds: 1200,        // 20 min
  proximityDamageRadius: 1,      // 1 m → instant kill + remove zombie
  proximityDamageDelay: 0,
  proximityDamageAmount: 0,      // not used (life system)
  proximityDamageTick: 1000,
  warningRadius: 25,
};

export type GamePhase = "lobby" | "playing" | "ended";

export interface GameRoom {
  code: string;
  hostId: string;
  players: Map<string, Player>;
  zombies: Map<string, Zombie>;
  loot: LootItem[];
  escapeZone: EscapeZone | null;
  phase: GamePhase;
  countdownRemaining: number;    // seconds
  isPaused: boolean;
  sharedLives: number;           // shared hearts (start 3)
  nextZombieWave: number;        // timestamp of next wave spawn
  waveStartTime: number;         // when wave spawning begins
  zombieIdCounter: number;
  settings: GameSettings;
  buildings: BuildingPolygon[];
  createdAt: number;
  gameStartedAt?: number;
  gameEndedAt?: number;
  gameLoop?: ReturnType<typeof setInterval>;
  tick: number;
}

export interface BuildingPolygon {
  id: string;
  coordinates: Coordinate[][];   // [outerRing, ...holes]
  height: number;
}

// ─── Socket payloads ─────────────────────────────────────────────────────────

export interface CreateRoomPayload {
  playerName: string;
  settings?: Partial<GameSettings>;
}

export interface JoinRoomPayload {
  roomCode: string;
  playerName: string;
}

export interface UpdatePositionPayload {
  lat: number;
  lng: number;
  heading: number;
}

export interface CollectLootPayload {
  lootId: number;
}

export interface StartGamePayload {
  centerLat: number;
  centerLng: number;
}

// ─── Snapshot types (serialised for transport) ───────────────────────────────

export interface PlayerSnapshot {
  id: string;
  name: string;
  lat: number;
  lng: number;
  heading: number;
  health: number;
  maxHealth: number;
  isSpectator: boolean;
  lootCollected: number[];
}

export interface ZombieSnapshot {
  id: string;
  lat: number;
  lng: number;
  heading: number;
  speed: number;
  proximityTimers: Record<string, number>;
}

export interface LootSnapshot {
  id: number;
  lat: number;
  lng: number;
  type: string;
  collected: boolean;
  collectedBy?: string;
}

export interface GameStateSnapshot {
  phase: GamePhase;
  players: PlayerSnapshot[];
  zombies: ZombieSnapshot[];
  loot: LootSnapshot[];
  escapeZone: EscapeZone | null;
  countdownRemaining: number;
  isPaused: boolean;
  sharedLives: number;
  tick: number;
}

export interface EndGameData {
  reason: "escaped" | "timeout" | "dead";
  players: Array<{
    id: string;
    name: string;
    breadcrumb: Array<Coordinate & { timestamp: number }>;
    damageTaken: Array<Coordinate & { timestamp: number; amount: number }>;
    lootCollected: number[];
    survived: boolean;
  }>;
  loot: LootSnapshot[];
  escapeZone: EscapeZone | null;
  durationMs: number;
}
