import { create } from "zustand";

export type GamePhase = "lobby" | "playing" | "countdown" | "ended";
export type VisualMode = "default" | "dark" | "mono";

export interface PlayerState {
  id: string; name: string;
  lat: number; lng: number; heading: number;
  health: number; maxHealth: number;
  isSpectator: boolean; lootCollected: number[];
}

export interface ZombieState {
  id: string;
  lat: number; lng: number;
  renderLat: number; renderLng: number;
  heading: number;
  speed: number;
  proximityTimers: Record<string, number>;
}

export interface LootState {
  id: number; lat: number; lng: number;
  type: string; collected: boolean; collectedBy?: string;
}

export interface EscapeZone {
  lat: number; lng: number; radius: number; active: boolean;
}

export interface GameSettings {
  zombieCount: number; zombieSpeed: number; lootCount: number;
  countdownSeconds: number; proximityDamageRadius: number;
  proximityDamageDelay: number; proximityDamageAmount: number;
  proximityDamageTick: number; warningRadius: number;
}

export interface EndData {
  reason: "escaped" | "timeout" | "dead";
  players: Array<{
    id: string; name: string; survived: boolean;
    lootCollected: number[];
    breadcrumb: Array<{ lat: number; lng: number; timestamp: number }>;
    damageTaken: Array<{ lat: number; lng: number; timestamp: number; amount: number }>;
  }>;
  loot: LootState[];
  escapeZone: EscapeZone | null;
  durationMs: number;
}

interface Store {
  // Connection
  socketId: string | null;
  isConnected: boolean;
  roomCode: string | null;
  playerName: string;
  isHost: boolean;
  roomPlayers: Array<{ id: string; name: string }>;
  settings: GameSettings | null;

  // My position
  myLat: number; myLng: number; myHeading: number;
  myHealth: number; myMaxHealth: number;
  isSpectator: boolean;

  // World
  phase: GamePhase;
  players: PlayerState[];
  zombies: ZombieState[];
  loot: LootState[];
  escapeZone: EscapeZone | null;
  countdownRemaining: number;
  isPaused: boolean;
  sharedLives: number;
  dangerLevel: number;

  // End
  endData: EndData | null;

  // Visual
  visualMode: VisualMode;
  show3D: boolean;
  mapPitch: number;

  // Actions
  setSocketId: (id: string) => void;
  setConnected: (v: boolean) => void;
  setRoomCode: (c: string) => void;
  setPlayerName: (n: string) => void;
  setIsHost: (v: boolean) => void;
  setRoomPlayers: (p: Array<{ id: string; name: string }>) => void;
  setSettings: (s: GameSettings) => void;
  setMyPosition: (lat: number, lng: number, heading: number) => void;
  applySnapshot: (snap: {
    phase: GamePhase; players: PlayerState[]; zombies: ZombieState[];
    loot: LootState[]; escapeZone: EscapeZone | null;
    countdownRemaining: number; isPaused: boolean; tick: number;
  }) => void;
  setEndData: (d: EndData) => void;
  setDangerLevel: (v: number) => void;
  setPaused: (v: boolean) => void;
  setVisualMode: (m: VisualMode) => void;
  toggle3D: () => void;
  reset: () => void;
}

const defaults = {
  socketId: null, isConnected: false, roomCode: null,
  playerName: "Survivor", isHost: false, roomPlayers: [], settings: null,
  myLat: 52.3906, myLng: 13.0645, myHeading: 0, // Potsdam center
  myHealth: 100, myMaxHealth: 100, isSpectator: false,
  phase: "lobby" as GamePhase,
  players: [], zombies: [], loot: [], escapeZone: null,
  countdownRemaining: 1200, isPaused: false, sharedLives: 3, dangerLevel: 0,
  endData: null, visualMode: "default" as VisualMode, show3D: true, mapPitch: 45,
};

export const useGameStore = create<Store>((set, get) => ({
  ...defaults,

  setSocketId: (id) => set({ socketId: id }),
  setConnected: (v) => set({ isConnected: v }),
  setRoomCode: (c) => set({ roomCode: c }),
  setPlayerName: (n) => set({ playerName: n }),
  setIsHost: (v) => set({ isHost: v }),
  setRoomPlayers: (p) => set({ roomPlayers: p }),
  setSettings: (s) => set({ settings: s }),
  setMyPosition: (lat, lng, heading) => set({ myLat: lat, myLng: lng, myHeading: heading }),

  applySnapshot: (snap) => {
    const { socketId, zombies: prev } = get();
    const me = snap.players.find((p) => p.id === socketId);
    const zombies = snap.zombies.map((z) => {
      const e = prev.find((p) => p.id === z.id);
      return {
        ...z,
        heading: (z as typeof z & { heading?: number }).heading ?? 0,
        renderLat: e ? e.renderLat + (z.lat - e.renderLat) * 0.25 : z.lat,
        renderLng: e ? e.renderLng + (z.lng - e.renderLng) * 0.25 : z.lng,
      };
    });
    set({
      phase: snap.phase, players: snap.players, zombies,
      loot: snap.loot, escapeZone: snap.escapeZone,
      countdownRemaining: snap.countdownRemaining, isPaused: snap.isPaused,
      sharedLives: (snap as typeof snap & { sharedLives?: number }).sharedLives ?? 3,
      ...(me ? { myHealth: me.health, myMaxHealth: me.maxHealth, isSpectator: me.isSpectator } : {}),
    });
  },

  setEndData: (d) => set({ endData: d, phase: "ended" }),
  setDangerLevel: (v) => set({ dangerLevel: v }),
  setPaused: (v) => set({ isPaused: v }),
  setVisualMode: (m) => set({ visualMode: m, mapPitch: m === "default" ? 45 : 0 }),
  toggle3D: () => set((s) => ({ show3D: !s.show3D })),
  reset: () => set(defaults),
}));
