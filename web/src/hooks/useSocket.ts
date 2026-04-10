import { useEffect, useRef, useCallback } from "react";
import { io, Socket } from "socket.io-client";
import { useGameStore } from "../store/useGameStore";

// Empty string = connect to current origin (proxied through Vite → localhost:4000)
const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? "";

// ── Singleton socket – only ONE connection for the whole app ──────────────
let globalSocket: Socket | null = null;

export function getSocket() { return globalSocket; }

/** Call this ONCE in App.tsx to initialise the connection */
export function useSocketInit() {
  useEffect(() => {
    if (globalSocket?.connected) return; // already connected

    const socket = io(SERVER_URL, {
      transports: ["websocket", "polling"],
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
    globalSocket = socket;

    const store = useGameStore.getState();

    socket.on("connect", () => {
      console.log("✅ Connected:", socket.id);
      store.setSocketId(socket.id ?? "");
      store.setConnected(true);
    });

    socket.on("connect_error", (err) => {
      console.error("❌ Connection error:", err.message);
      store.setConnected(false);
    });

    socket.on("disconnect", () => {
      console.log("❌ Disconnected");
      store.setConnected(false);
    });

    socket.on("game:state",   (snap) => useGameStore.getState().applySnapshot(snap));
    socket.on("game:started", ({ settings }: { settings: unknown }) => {
      const s = settings as ReturnType<typeof useGameStore.getState>["settings"] & { countdownSeconds?: number };
      useGameStore.getState().setSettings(s as NonNullable<ReturnType<typeof useGameStore.getState>["settings"]>);
      // countdownRemaining explizit zurücksetzen – sonst blinkt Timer vom letzten Spiel rot
      useGameStore.setState({
        phase: "playing",
        countdownRemaining: s?.countdownSeconds ?? 1200,
        zombies: [],
        loot: [],
        sharedLives: 3,
      });
    });
    socket.on("game:end",     (data) => useGameStore.getState().setEndData(data));
    socket.on("game:paused",  () => useGameStore.getState().setPaused(true));
    socket.on("game:resumed", () => useGameStore.getState().setPaused(false));

    socket.on("room:playerJoined", ({ id, name }: { id: string; name: string }) => {
      const cur = useGameStore.getState().roomPlayers;
      if (!cur.find((p) => p.id === id))
        useGameStore.getState().setRoomPlayers([...cur, { id, name }]);
    });
    socket.on("room:playerLeft", ({ id }: { id: string }) => {
      useGameStore.getState().setRoomPlayers(
        useGameStore.getState().roomPlayers.filter((p) => p.id !== id)
      );
    });
    socket.on("room:hostChanged", ({ newHostId }: { newHostId: string }) => {
      if (newHostId === socket.id) useGameStore.getState().setIsHost(true);
    });
    socket.on("loot:collected", ({ lootId, escapeZone, phase }: { lootId: number; escapeZone: unknown; phase: string }) => {
      const loot = useGameStore.getState().loot.map((l) =>
        l.id === lootId ? { ...l, collected: true } : l
      );
      useGameStore.setState({
        loot,
        escapeZone: (escapeZone ?? null) as ReturnType<typeof useGameStore.getState>["escapeZone"],
        phase: phase as ReturnType<typeof useGameStore.getState>["phase"],
      });
    });
    socket.on("settings:updated", ({ zombieSpeed }: { zombieSpeed: number }) => {
      const s = useGameStore.getState().settings;
      if (s) useGameStore.getState().setSettings({ ...s, zombieSpeed });
    });

    return () => { /* keep alive across screen changes */ };
  }, []);
}

/** Use anywhere to get typed emit helpers – does NOT create a new socket */
export function useSocket() {
  const createRoom = useCallback((playerName: string) =>
    new Promise<{ ok: boolean; roomCode?: string; error?: string }>((resolve) => {
      if (!globalSocket?.connected) { resolve({ ok: false, error: "Nicht verbunden mit Server." }); return; }
      globalSocket.emit("room:create", { playerName }, resolve);
    }), []);

  const joinRoom = useCallback((roomCode: string, playerName: string) =>
    new Promise<{ ok: boolean; roomCode?: string; players?: unknown[]; error?: string }>((resolve) => {
      if (!globalSocket?.connected) { resolve({ ok: false, error: "Nicht verbunden mit Server." }); return; }
      globalSocket.emit("room:join", { roomCode, playerName }, resolve);
    }), []);

  const startGame = useCallback((centerLat: number, centerLng: number) =>
    new Promise<{ ok: boolean; error?: string }>((resolve) => {
      if (!globalSocket?.connected) { resolve({ ok: false, error: "Nicht verbunden mit Server." }); return; }
      globalSocket.emit("room:start", { centerLat, centerLng }, resolve);
    }), []);

  const sendPosition = useCallback((lat: number, lng: number, heading: number) =>
    globalSocket?.emit("player:position", { lat, lng, heading }), []);

  const collectLoot = useCallback((lootId: number) =>
    new Promise<{ ok: boolean }>((resolve) => {
      globalSocket?.emit("loot:collect", { lootId }, resolve);
    }), []);

  const pauseGame  = useCallback(() => globalSocket?.emit("game:pause"), []);
  const resumeGame = useCallback(() => globalSocket?.emit("game:resume"), []);
  const setZombieSpeed = useCallback((s: number) => globalSocket?.emit("settings:zombieSpeed", s), []);

  return { createRoom, joinRoom, startGame, sendPosition, collectLoot, pauseGame, resumeGame, setZombieSpeed };
}
