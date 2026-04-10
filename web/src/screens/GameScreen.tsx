import { useEffect, useRef } from "react";
import { useGameStore } from "../store/useGameStore";
import { useSocket } from "../hooks/useSocket";
import { useGPS } from "../hooks/useGPS";
import { useHeading } from "../hooks/useHeading";
import GameMap from "../components/GameMap";
import HUD from "../components/HUD";
import PauseButton from "../components/PauseButton";
import BottomNavBar from "../components/BottomNavBar";

interface Props { onEnd: () => void; onSpectate: () => void }

export default function GameScreen({ onEnd, onSpectate }: Props) {
  const { sendPosition, collectLoot } = useSocket();
  const { phase, myLat, myLng, myHeading, isPaused, loot, zombies, settings, socketId, setDangerLevel, isSpectator } = useGameStore();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Keep screen awake
  useEffect(() => {
    let wakeLock: WakeLockSentinel | null = null;
    (async () => {
      try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
    })();
    return () => { wakeLock?.release(); };
  }, []);

  // GPS
  useGPS(!isPaused, (lat, lng) => {
    sendPosition(lat, lng, myHeading);
    if (!isPaused && (phase === "playing" || phase === "countdown")) {
      for (const item of loot) {
        if (item.collected) continue;
        const dlat = lat - item.lat, dlng = lng - item.lng;
        const dist = Math.sqrt(dlat * dlat + dlng * dlng) * 111320;
        if (dist <= 10) collectLoot(item.id);
      }
    }
  });

  // Compass
  useHeading(!isPaused);

  // Position broadcast loop
  useEffect(() => {
    intervalRef.current = setInterval(() => {
      if (!isPaused) sendPosition(myLat, myLng, myHeading);
    }, 500);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [isPaused, myLat, myLng, myHeading]);

  // Danger level (client-side estimate for vignette)
  useEffect(() => {
    if (!settings) return;
    let minDist = Infinity;
    for (const z of zombies) {
      const d = Math.sqrt((myLat - z.lat) ** 2 + (myLng - z.lng) ** 2) * 111320;
      if (d < minDist) minDist = d;
    }
    const danger = minDist >= settings.warningRadius ? 0 : 1 - minDist / settings.warningRadius;
    setDangerLevel(Math.max(0, Math.min(1, danger)));
  }, [zombies, myLat, myLng]);

  // Phase transitions
  useEffect(() => { if (phase === "ended") onEnd(); }, [phase]);
  useEffect(() => { if (isSpectator) onSpectate(); }, [isSpectator]);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh" }}>
      <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
        <GameMap follow={!isPaused} />
        <HUD />
        <PauseButton />
      </div>
      <BottomNavBar />
    </div>
  );
}
