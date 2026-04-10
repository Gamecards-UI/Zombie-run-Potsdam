import { useEffect } from "react";
import { useGameStore } from "../store/useGameStore";
import GameMap from "../components/GameMap";

interface Props { onEnd: () => void }

export default function SpectatorScreen({ onEnd }: Props) {
  const { phase, countdownRemaining, players } = useGameStore();
  useEffect(() => { if (phase === "ended") onEnd(); }, [phase]);
  const alive = players.filter((p) => !p.isSpectator && p.health > 0).length;
  const t = Math.max(0, Math.ceil(countdownRemaining));
  const cd = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;

  return (
    <div style={{ height: "100dvh", position: "relative", overflow: "hidden" }}>
      <GameMap follow={false} />
      <div style={{ position: "fixed", top: 20, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, pointerEvents: "none", zIndex: 10 }}>
        <div style={{ background: "rgba(0,0,0,0.75)", border: "1px solid #7f1d1d", borderRadius: 16, padding: "16px 28px", textAlign: "center" }}>
          <div style={{ fontSize: 40 }}>💀</div>
          <div style={{ color: "#ef4444", fontSize: 24, fontWeight: 900, letterSpacing: 4 }}>YOU DIED</div>
          <div style={{ color: "#94a3b8", fontSize: 13, marginTop: 4 }}>Watching teammates…</div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          {phase === "countdown" && <div style={{ background: "rgba(0,0,0,0.7)", borderRadius: 8, padding: "6px 12px", color: "#facc15", fontSize: 18, fontWeight: 700 }}>⏱ {cd}</div>}
          <div style={{ background: "rgba(0,0,0,0.7)", borderRadius: 8, padding: "6px 12px", color: "#4ade80", fontSize: 13, fontWeight: 600 }}>{alive} survivor{alive !== 1 ? "s" : ""} left</div>
        </div>
      </div>
    </div>
  );
}
