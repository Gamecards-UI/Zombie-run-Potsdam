import express from "express";
import { createServer } from "http";
import { Server, Socket } from "socket.io";
import cors from "cors";
import {
  createRoom,
  getRoom,
  addPlayer,
  removePlayer,
  roomPlayerCount,
} from "./rooms";
import {
  startGameLoop,
  buildSnapshot,
  buildEndData,
  tryCollectLoot,
  haversine,
  midpoint,
} from "./gameState";
import {
  CreateRoomPayload,
  JoinRoomPayload,
  UpdatePositionPayload,
  CollectLootPayload,
  StartGamePayload,
  GameRoom,
  GameStateSnapshot,
  EndGameData,
} from "./types";

// ─── Express + Socket.io ──────────────────────────────────────────────────────

const app = express();
app.use(cors());
app.use(express.json());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
  transports: ["websocket", "polling"],
});

const PORT = process.env.PORT ?? 4000;

// ─── Health check ─────────────────────────────────────────────────────────────

app.get("/health", (_req, res) => res.json({ status: "ok", ts: Date.now() }));

// ─── Helper: broadcast game state to all room members ─────────────────────────

function broadcastState(room: GameRoom, snapshot: GameStateSnapshot) {
  io.to(room.code).emit("game:state", snapshot);
}

function broadcastEnd(room: GameRoom, data: EndGameData) {
  io.to(room.code).emit("game:end", data);
}

// ─── Socket events ────────────────────────────────────────────────────────────

io.on("connection", (socket: Socket) => {
  console.log(`[+] ${socket.id} connected`);

  // ----- Create room -----
  socket.on("room:create", (payload: CreateRoomPayload, ack) => {
    const room = createRoom(socket.id, payload.playerName, payload.settings);
    socket.join(room.code);
    console.log(`[ROOM] ${socket.id} created room ${room.code}`);
    ack?.({
      ok: true,
      roomCode: room.code,
      playerId: socket.id,
      settings: room.settings,
    });
  });

  // ----- Join room -----
  socket.on("room:join", (payload: JoinRoomPayload, ack) => {
    const room = getRoom(payload.roomCode);
    if (!room) {
      ack?.({ ok: false, error: "Room not found" });
      return;
    }
    if (room.phase !== "lobby") {
      ack?.({ ok: false, error: "Game already started" });
      return;
    }
    if (roomPlayerCount(room) >= 4) {
      ack?.({ ok: false, error: "Room full" });
      return;
    }

    const player = addPlayer(room, socket.id, payload.playerName);
    socket.join(room.code);
    console.log(`[ROOM] ${socket.id} joined room ${room.code}`);

    // Notify existing players
    socket.to(room.code).emit("room:playerJoined", {
      id: player.id,
      name: player.name,
    });

    ack?.({
      ok: true,
      roomCode: room.code,
      playerId: socket.id,
      settings: room.settings,
      players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name })),
    });
  });

  // ----- Start game (host only) -----
  socket.on("room:start", (payload: StartGamePayload, ack) => {
    const room = findPlayerRoom(socket.id);
    if (!room || room.hostId !== socket.id) {
      ack?.({ ok: false, error: "Not host or room not found" });
      return;
    }
    if (room.phase !== "lobby") {
      ack?.({ ok: false, error: "Already started" });
      return;
    }

    // Set initial player positions to the provided GPS centre
    for (const [, player] of room.players) {
      if (player.lat === 0) {
        player.lat = payload.centerLat;
        player.lng = payload.centerLng;
      }
    }

    const origin = { lat: payload.centerLat, lng: payload.centerLng };
    startGameLoop(
      room,
      origin,
      broadcastState,
      (r, data) => broadcastEnd(r, data)
    );

    io.to(room.code).emit("game:started", { origin, settings: room.settings });
    ack?.({ ok: true });
    console.log(`[GAME] Room ${room.code} started`);
  });

  // ----- Player position update -----
  socket.on("player:position", (payload: UpdatePositionPayload) => {
    const room = findPlayerRoom(socket.id);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;

    player.lat = payload.lat;
    player.lng = payload.lng;
    player.heading = payload.heading;
    player.lastPositionUpdate = Date.now();

    // Record breadcrumb every 5 s
    const last = player.breadcrumb[player.breadcrumb.length - 1];
    if (!last || Date.now() - last.timestamp > 5000) {
      player.breadcrumb.push({ lat: payload.lat, lng: payload.lng, timestamp: Date.now() });
    }

    // Broadcast this player's position to others
    socket.to(room.code).emit("player:moved", {
      id: socket.id,
      lat: payload.lat,
      lng: payload.lng,
      heading: payload.heading,
    });
  });

  // ----- Collect loot -----
  socket.on("loot:collect", (payload: CollectLootPayload, ack) => {
    const room = findPlayerRoom(socket.id);
    if (!room) { ack?.({ ok: false }); return; }

    const collected = tryCollectLoot(room, socket.id, payload.lootId);
    if (collected) {
      io.to(room.code).emit("loot:collected", {
        lootId: payload.lootId,
        playerId: socket.id,
        escapeZone: room.escapeZone,
        phase: room.phase,
      });
    }
    ack?.({ ok: collected });
  });

  // ----- Pause / Resume -----
  socket.on("game:pause", () => {
    const room = findPlayerRoom(socket.id);
    if (!room || room.phase === "lobby" || room.phase === "ended") return;
    room.isPaused = true;
    io.to(room.code).emit("game:paused", { by: socket.id });
  });

  socket.on("game:resume", () => {
    const room = findPlayerRoom(socket.id);
    if (!room) return;
    room.isPaused = false;
    io.to(room.code).emit("game:resumed");
  });

  // ----- Zombie speed override (host only) -----
  socket.on("settings:zombieSpeed", (speed: number) => {
    const room = findPlayerRoom(socket.id);
    if (!room || room.hostId !== socket.id) return;
    room.settings.zombieSpeed = Math.min(5, Math.max(1, speed));
    for (const [, z] of room.zombies) z.speed = room.settings.zombieSpeed;
    io.to(room.code).emit("settings:updated", { zombieSpeed: room.settings.zombieSpeed });
  });

  // ----- Disconnect -----
  socket.on("disconnect", () => {
    console.log(`[-] ${socket.id} disconnected`);
    const room = findPlayerRoom(socket.id);
    if (!room) return;

    removePlayer(room, socket.id);
    socket.to(room.code).emit("room:playerLeft", { id: socket.id });

    // If host left during lobby → migrate host
    if (socket.id === room.hostId && room.phase === "lobby") {
      const nextPlayer = [...room.players.values()].find((p) => p.isConnected);
      if (nextPlayer) {
        room.hostId = nextPlayer.id;
        io.to(room.code).emit("room:hostChanged", { newHostId: nextPlayer.id });
      }
    }
  });
});

// ─── Find which room a socket belongs to ─────────────────────────────────────

function findPlayerRoom(socketId: string): GameRoom | null {
  // Iterate all rooms – small N, acceptable
  for (const [code] of (io.sockets.adapter.rooms ?? new Map())) {
    // code is either a socket id or room code (5-char uppercase)
    if (code.length === 5 && /^[A-Z0-9]{5}$/.test(code)) {
      const sockets = io.sockets.adapter.rooms.get(code);
      if (sockets?.has(socketId)) {
        const { getRoom: gr } = require("./rooms");
        return gr(code) ?? null;
      }
    }
  }
  return null;
}

// ─── Start ────────────────────────────────────────────────────────────────────

httpServer.listen(PORT, () => {
  console.log(`🧟 Zombie Survival server running on port ${PORT}`);
});
