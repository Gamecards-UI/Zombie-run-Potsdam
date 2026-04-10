import {
  GameRoom,
  Player,
  GameSettings,
  DEFAULT_SETTINGS,
  Coordinate,
} from "./types";

const rooms = new Map<string, GameRoom>();

// ─── Code generation ─────────────────────────────────────────────────────────

function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function uniqueCode(): string {
  let code = generateCode();
  while (rooms.has(code)) code = generateCode();
  return code;
}

// ─── Player factory ──────────────────────────────────────────────────────────

export function createPlayer(socketId: string, name: string): Player {
  return {
    id: socketId,
    name: name.trim().slice(0, 20) || "Survivor",
    lat: 0,
    lng: 0,
    heading: 0,
    health: 100,
    maxHealth: 100,
    isSpectator: false,
    isConnected: true,
    lootCollected: new Set(),
    breadcrumb: [],
    damageTaken: [],
    lastPositionUpdate: Date.now(),
  };
}

// ─── Room CRUD ───────────────────────────────────────────────────────────────

export function createRoom(hostId: string, hostName: string, settings?: Partial<GameSettings>): GameRoom {
  const code = uniqueCode();
  const room: GameRoom = {
    code,
    hostId,
    players: new Map([[hostId, createPlayer(hostId, hostName)]]),
    zombies: new Map(),
    loot: [],
    escapeZone: null,
    phase: "lobby",
    countdownRemaining: 1200,
    isPaused: false,
    sharedLives: 3,
    nextZombieWave: 0,
    waveStartTime: 0,
    zombieIdCounter: 0,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    buildings: [],
    createdAt: Date.now(),
    tick: 0,
  };
  rooms.set(code, room);
  return room;
}

export function getRoom(code: string): GameRoom | undefined {
  return rooms.get(code.toUpperCase());
}

export function deleteRoom(code: string): void {
  const room = rooms.get(code);
  if (room?.gameLoop) clearInterval(room.gameLoop);
  rooms.delete(code);
}

export function addPlayer(room: GameRoom, socketId: string, name: string): Player {
  const player = createPlayer(socketId, name);
  room.players.set(socketId, player);
  return player;
}

export function removePlayer(room: GameRoom, socketId: string): void {
  const player = room.players.get(socketId);
  if (player) {
    player.isConnected = false;
    // If all players disconnected for 60s the room will be cleaned up
  }
}

// ─── Stale room cleanup (runs every 5 min) ──────────────────────────────────

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const allGone = [...room.players.values()].every((p) => !p.isConnected);
    const stale = now - room.createdAt > 60 * 60 * 1000; // 1 h
    if (allGone || stale) deleteRoom(code);
  }
}, 5 * 60 * 1000);

// ─── Snapshot helpers ────────────────────────────────────────────────────────

export function roomPlayerCount(room: GameRoom): number {
  return [...room.players.values()].filter((p) => p.isConnected).length;
}

export function allPlayersReady(room: GameRoom): boolean {
  return roomPlayerCount(room) >= 1;
}
