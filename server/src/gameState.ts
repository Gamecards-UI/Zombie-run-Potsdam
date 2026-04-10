/**
 * Server-side game loop – Potsdam edition
 *
 * Rules:
 *  - 20 min countdown (1200 s)
 *  - 5 golden goal zones within 2–3 km of start, 10 m collection radius
 *  - Shared 3 lives for all players
 *  - Start: 10 zombies in 200 m radius of players
 *  - After 5 min: +1 zombie every 2 min, spawned near closest player (200 m)
 *  - Zombie within 1 m of a player → zombie removed, -1 shared life
 *  - Win:  all 5 goals collected
 *  - Lose: timer 0  OR  lives 0
 */

import {
  GameRoom, Zombie, Player, Coordinate,
  GameStateSnapshot, EndGameData, BuildingPolygon,
} from "./types";

const TICK_MS = 100;
const GOAL_COLLECTION_RADIUS = 10;   // metres
const ZOMBIE_KILL_RADIUS      = 1;   // metres – instant kill
const ZOMBIE_SPAWN_RADIUS     = 200; // metres from nearest player
const WAVE_START_DELAY        = 5 * 60 * 1000; // 5 min
const WAVE_INTERVAL           = 2 * 60 * 1000; // every 2 min

// ─── Geo helpers ─────────────────────────────────────────────────────────────

export function haversine(a: Coordinate, b: Coordinate): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function bearingTo(from: Coordinate, to: Coordinate): number {
  const dLng = ((to.lng - from.lng) * Math.PI) / 180;
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function moveCoord(c: Coordinate, dx: number, dy: number): Coordinate {
  const R = 6371000;
  return {
    lat: c.lat + (dy / R) * (180 / Math.PI),
    lng: c.lng + (dx / R) * (180 / Math.PI) / Math.cos((c.lat * Math.PI) / 180),
  };
}

export function midpoint(a: Coordinate, b: Coordinate): Coordinate {
  return { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
}

// ─── Potsdam boundary ────────────────────────────────────────────────────────

const POTSDAM_BOUNDS = {
  minLat: 52.320, maxLat: 52.460,
  minLng: 12.930, maxLng: 13.160,
};

function clampToBounds(c: Coordinate): Coordinate {
  return {
    lat: Math.min(POTSDAM_BOUNDS.maxLat, Math.max(POTSDAM_BOUNDS.minLat, c.lat)),
    lng: Math.min(POTSDAM_BOUNDS.maxLng, Math.max(POTSDAM_BOUNDS.minLng, c.lng)),
  };
}

function inBounds(c: Coordinate): boolean {
  return c.lat >= POTSDAM_BOUNDS.minLat && c.lat <= POTSDAM_BOUNDS.maxLat &&
         c.lng >= POTSDAM_BOUNDS.minLng && c.lng <= POTSDAM_BOUNDS.maxLng;
}

// ─── Goal zone spawn (2–3 km, spread in different directions, within Potsdam) ──

export function spawnLoot(room: GameRoom, center: Coordinate): void {
  room.loot = [];
  const count = room.settings.lootCount;
  let placed = 0;
  let attempts = 0;

  while (placed < count && attempts < 200) {
    attempts++;
    const angle = Math.random() * 2 * Math.PI;   // fully random direction
    const dist  = 80 + Math.random() * 120;       // 80–200 m
    const pos   = moveCoord(center, Math.cos(angle) * dist, Math.sin(angle) * dist);

    // Only place if inside Potsdam bounds
    if (!inBounds(pos)) continue;

    room.loot.push({ id: placed, lat: pos.lat, lng: pos.lng, type: "supply", collected: false });
    placed++;
  }

  // Fallback: if bounds rejected too many, place near center
  while (placed < count) {
    const angle = Math.random() * 2 * Math.PI;
    const dist  = 80 + Math.random() * 120;
    const pos   = clampToBounds(moveCoord(center, Math.cos(angle) * dist, Math.sin(angle) * dist));
    room.loot.push({ id: placed, lat: pos.lat, lng: pos.lng, type: "supply", collected: false });
    placed++;
  }

  console.log(`[LOOT] center=${center.lat.toFixed(5)},${center.lng.toFixed(5)} goals:`, room.loot.map(l => {
    const d = Math.round(haversine(center, l));
    return `#${l.id}=${d}m`;
  }).join(" "));
}

// ─── Zombie spawn ─────────────────────────────────────────────────────────────

function spawnZombieNear(room: GameRoom, center: Coordinate): void {
  const angle = Math.random() * 2 * Math.PI;
  const dist = 80 + Math.random() * (ZOMBIE_SPAWN_RADIUS - 80);
  const pos = moveCoord(center, Math.cos(angle) * dist, Math.sin(angle) * dist);
  const id = `z${room.zombieIdCounter++}`;
  room.zombies.set(id, {
    id,
    lat: pos.lat,
    lng: pos.lng,
    speed: room.settings.zombieSpeed,
    path: [],
    pathIndex: 0,
    targetPlayerId: null,
    proximityTimers: {},
    lastPathUpdate: 0,
    lastDamageTick: {},
  });
}

export function spawnZombies(room: GameRoom, center: Coordinate): void {
  room.zombies.clear();
  room.zombieIdCounter = 0;
  for (let i = 0; i < room.settings.zombieCount; i++) {
    spawnZombieNear(room, center);
  }
}

// ─── A* pathfinding (same as before) ─────────────────────────────────────────

const GRID_RESOLUTION = 4;
const GRID_SIZE = 500;
type Grid = Uint8Array;

function latLngToCell(origin: Coordinate, c: Coordinate) {
  const R = 6371000;
  const dx = ((c.lng - origin.lng) * Math.PI) / 180 * R * Math.cos((origin.lat * Math.PI) / 180);
  const dy = ((c.lat - origin.lat) * Math.PI) / 180 * R;
  return {
    cx: Math.round(dx / GRID_RESOLUTION + GRID_SIZE / 2),
    cy: Math.round(dy / GRID_RESOLUTION + GRID_SIZE / 2),
  };
}

function cellToLatLng(origin: Coordinate, cx: number, cy: number): Coordinate {
  const R = 6371000;
  const dx = (cx - GRID_SIZE / 2) * GRID_RESOLUTION;
  const dy = (cy - GRID_SIZE / 2) * GRID_RESOLUTION;
  return {
    lat: origin.lat + (dy / R) * (180 / Math.PI),
    lng: origin.lng + (dx / R) * (180 / Math.PI) / Math.cos((origin.lat * Math.PI) / 180),
  };
}

function pointInPolygon(pt: { x: number; y: number }, poly: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    if ((yi > pt.y) !== (yj > pt.y) && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

function buildGrid(origin: Coordinate, buildings: BuildingPolygon[]): Grid {
  const grid = new Uint8Array(GRID_SIZE * GRID_SIZE);
  for (const b of buildings) {
    const outer = b.coordinates[0];
    if (!outer || outer.length < 3) continue;
    const cells = outer.map((c) => latLngToCell(origin, c));
    const minX = Math.max(0, Math.min(...cells.map((c) => c.cx)) - 1);
    const maxX = Math.min(GRID_SIZE - 1, Math.max(...cells.map((c) => c.cx)) + 1);
    const minY = Math.max(0, Math.min(...cells.map((c) => c.cy)) - 1);
    const maxY = Math.min(GRID_SIZE - 1, Math.max(...cells.map((c) => c.cy)) + 1);
    const poly = cells.map((c) => ({ x: c.cx, y: c.cy }));
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++)
        if (pointInPolygon({ x, y }, poly)) grid[y * GRID_SIZE + x] = 1;
  }
  return grid;
}

interface ANode { cx: number; cy: number; g: number; f: number; parent: ANode | null; }

function astar(grid: Grid, s: { cx: number; cy: number }, g: { cx: number; cy: number }): Array<{ cx: number; cy: number }> | null {
  const key = (cx: number, cy: number) => cy * GRID_SIZE + cx;
  const h = (cx: number, cy: number) => Math.abs(cx - g.cx) + Math.abs(cy - g.cy);
  const open = new Map<number, ANode>();
  const closed = new Set<number>();
  open.set(key(s.cx, s.cy), { ...s, g: 0, f: h(s.cx, s.cy), parent: null });
  let iter = 0;
  while (open.size > 0 && iter++ < 4000) {
    let cur: ANode | null = null;
    for (const n of open.values()) if (!cur || n.f < cur.f) cur = n;
    if (!cur) break;
    if (cur.cx === g.cx && cur.cy === g.cy) {
      const path: Array<{ cx: number; cy: number }> = [];
      let n: ANode | null = cur;
      while (n) { path.unshift({ cx: n.cx, cy: n.cy }); n = n.parent; }
      return path;
    }
    open.delete(key(cur.cx, cur.cy));
    closed.add(key(cur.cx, cur.cy));
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const nx = cur.cx + dx, ny = cur.cy + dy;
      if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE) continue;
      if (grid[ny * GRID_SIZE + nx]) continue;
      const k = key(nx, ny);
      if (closed.has(k)) continue;
      const ng = cur.g + (Math.abs(dx) + Math.abs(dy) === 2 ? 1.414 : 1);
      const ex = open.get(k);
      if (!ex || ng < ex.g) open.set(k, { cx: nx, cy: ny, g: ng, f: ng + h(nx, ny), parent: cur });
    }
  }
  return null;
}

const gridCache = new Map<string, { grid: Grid; origin: Coordinate }>();
function getGrid(room: GameRoom, origin: Coordinate): Grid {
  const c = gridCache.get(room.code);
  if (c) return c.grid;
  const grid = buildGrid(origin, room.buildings);
  gridCache.set(room.code, { grid, origin });
  return grid;
}

const SPEED_MPS: Record<number, number> = { 1: 1.0, 2: 1.8, 3: 2.5, 4: 3.5, 5: 4.5 };

// ─── Zombie movement ──────────────────────────────────────────────────────────

function updateZombie(zombie: Zombie, room: GameRoom, now: number, grid: Grid, origin: Coordinate): number {
  const alive = [...room.players.values()].filter((p) => p.isConnected && !p.isSpectator && p.health > 0);
  if (alive.length === 0) return zombie.targetPlayerId ? 0 : 0;

  // Find nearest player
  let nearest: Player | null = null;
  let nearestDist = Infinity;
  for (const p of alive) {
    const d = haversine({ lat: zombie.lat, lng: zombie.lng }, { lat: p.lat, lng: p.lng });
    if (d < d && d < nearestDist) { nearestDist = d; nearest = p; }
    if (d < nearestDist) { nearestDist = d; nearest = p; }
  }
  if (!nearest) return 0;

  zombie.targetPlayerId = nearest.id;

  // Recalculate path every 3 s
  if (now - zombie.lastPathUpdate > 1500) {
    zombie.lastPathUpdate = now;
    const sc = latLngToCell(origin, { lat: zombie.lat, lng: zombie.lng });
    const gc = latLngToCell(origin, { lat: nearest.lat, lng: nearest.lng });
    const path = astar(grid, sc, gc);
    if (path) { zombie.path = path.map((c) => cellToLatLng(origin, c.cx, c.cy)); zombie.pathIndex = 1; }
  }

  // Move along path
  const mpt = (SPEED_MPS[zombie.speed] ?? 1.0) * (TICK_MS / 1000);
  let rem = mpt;
  while (rem > 0 && zombie.pathIndex < zombie.path.length) {
    const next = zombie.path[zombie.pathIndex];
    const d = haversine({ lat: zombie.lat, lng: zombie.lng }, next);
    if (d <= rem) { zombie.lat = next.lat; zombie.lng = next.lng; zombie.pathIndex++; rem -= d; }
    else { const r = rem / d; zombie.lat += (next.lat - zombie.lat) * r; zombie.lng += (next.lng - zombie.lng) * r; rem = 0; }
  }

  return nearestDist;
}

// ─── Goal collection ──────────────────────────────────────────────────────────

export function tryCollectLoot(room: GameRoom, playerId: string, lootId: number): boolean {
  const loot = room.loot.find((l) => l.id === lootId && !l.collected);
  if (!loot) return false;
  const player = room.players.get(playerId);
  if (!player || player.isSpectator) return false;
  const dist = haversine({ lat: player.lat, lng: player.lng }, { lat: loot.lat, lng: loot.lng });
  if (dist > GOAL_COLLECTION_RADIUS) return false;
  loot.collected = true;
  loot.collectedBy = playerId;
  loot.collectedAt = Date.now();
  player.lootCollected.add(lootId);
  return true;
}

// ─── Snapshot ────────────────────────────────────────────────────────────────

export function buildSnapshot(room: GameRoom): GameStateSnapshot {
  return {
    phase: room.phase,
    players: [...room.players.values()].map((p) => ({
      id: p.id, name: p.name, lat: p.lat, lng: p.lng, heading: p.heading,
      health: p.health, maxHealth: p.maxHealth, isSpectator: p.isSpectator,
      lootCollected: [...p.lootCollected],
    })),
    zombies: [...room.zombies.values()].map((z) => {
      // Calculate heading towards target player
      let heading = 0;
      if (z.targetPlayerId) {
        const tp = room.players.get(z.targetPlayerId);
        if (tp) heading = bearingTo({ lat: z.lat, lng: z.lng }, { lat: tp.lat, lng: tp.lng });
      }
      return { id: z.id, lat: z.lat, lng: z.lng, heading, speed: z.speed, proximityTimers: z.proximityTimers };
    }),
    loot: room.loot.map((l) => ({ id: l.id, lat: l.lat, lng: l.lng, type: l.type, collected: l.collected, collectedBy: l.collectedBy })),
    escapeZone: room.escapeZone,
    countdownRemaining: room.countdownRemaining,
    isPaused: room.isPaused,
    sharedLives: room.sharedLives,
    tick: room.tick,
  };
}

export function buildEndData(room: GameRoom, reason: EndGameData["reason"]): EndGameData {
  return {
    reason,
    players: [...room.players.values()].map((p) => ({
      id: p.id, name: p.name,
      breadcrumb: p.breadcrumb, damageTaken: p.damageTaken,
      lootCollected: [...p.lootCollected], survived: p.health > 0,
    })),
    loot: room.loot.map((l) => ({ id: l.id, lat: l.lat, lng: l.lng, type: l.type, collected: l.collected, collectedBy: l.collectedBy })),
    escapeZone: room.escapeZone,
    durationMs: Date.now() - (room.gameStartedAt ?? Date.now()),
  };
}

// ─── Main game loop ───────────────────────────────────────────────────────────

type BroadcastFn = (room: GameRoom, snap: GameStateSnapshot) => void;
type EndGameFn   = (room: GameRoom, data: EndGameData) => void;

export function startGameLoop(room: GameRoom, origin: Coordinate, broadcast: BroadcastFn, onEnd: EndGameFn): void {
  if (room.gameLoop) clearInterval(room.gameLoop);

  spawnLoot(room, origin);
  spawnZombies(room, origin);
  room.phase             = "playing";
  room.sharedLives       = 3;
  room.countdownRemaining = room.settings.countdownSeconds; // ← reset to full 20 min
  room.gameStartedAt     = Date.now();
  room.nextZombieWave    = Date.now() + WAVE_START_DELAY + WAVE_INTERVAL;
  room.waveStartTime     = Date.now() + WAVE_START_DELAY;
  gridCache.delete(room.code);

  room.gameLoop = setInterval(() => {
    if (room.isPaused) return;
    const now = Date.now();
    room.tick++;

    const grid = getGrid(room, origin);

    // ── Zombie wave spawning ──────────────────────────────────────────────
    if (now >= room.waveStartTime && now >= room.nextZombieWave) {
      // Find nearest player to spawn near
      const alive = [...room.players.values()].filter((p) => p.isConnected && !p.isSpectator);
      if (alive.length > 0) {
        const target = alive[Math.floor(Math.random() * alive.length)];
        spawnZombieNear(room, { lat: target.lat, lng: target.lng });
        room.nextZombieWave = now + WAVE_INTERVAL;
      }
    }

    // ── Update zombies + check kill radius ────────────────────────────────
    const toRemove: string[] = [];
    for (const [id, zombie] of room.zombies) {
      updateZombie(zombie, room, now, grid, origin);

      // Check 1 m kill radius against all players
      for (const [, player] of room.players) {
        if (!player.isConnected || player.isSpectator) continue;
        const dist = haversine({ lat: zombie.lat, lng: zombie.lng }, { lat: player.lat, lng: player.lng });
        if (dist <= ZOMBIE_KILL_RADIUS) {
          toRemove.push(id);
          room.sharedLives = Math.max(0, room.sharedLives - 1);
          player.damageTaken.push({ lat: player.lat, lng: player.lng, timestamp: now, amount: 1 });
          break;
        }
      }
    }
    for (const id of toRemove) room.zombies.delete(id);

    // ── Countdown ─────────────────────────────────────────────────────────
    room.countdownRemaining -= TICK_MS / 1000;

    // ── Win condition: all goals collected ────────────────────────────────
    if (room.loot.length > 0 && room.loot.every((l) => l.collected)) {
      clearInterval(room.gameLoop!);
      room.phase = "ended";
      onEnd(room, buildEndData(room, "escaped"));
      return;
    }

    // ── Lose: timer ran out ───────────────────────────────────────────────
    if (room.countdownRemaining <= 0) {
      clearInterval(room.gameLoop!);
      room.phase = "ended";
      onEnd(room, buildEndData(room, "timeout"));
      return;
    }

    // ── Lose: all lives gone ──────────────────────────────────────────────
    if (room.sharedLives <= 0) {
      clearInterval(room.gameLoop!);
      room.phase = "ended";
      onEnd(room, buildEndData(room, "dead"));
      return;
    }

    broadcast(room, buildSnapshot(room));
  }, TICK_MS);
}
