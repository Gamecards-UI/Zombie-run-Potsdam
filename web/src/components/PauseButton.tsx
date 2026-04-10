import { useGameStore } from "../store/useGameStore";
import { getSocket } from "../hooks/useSocket";

export default function PauseButton() {
  const { isPaused, phase } = useGameStore();
  if (phase === "lobby" || phase === "ended") return null;

  const handle = () => {
    const s = getSocket();
    isPaused ? s?.emit("game:resume") : s?.emit("game:pause");
  };

  return (
    <button onClick={handle} style={{
      position: "fixed", bottom: 74, right: 16, width: 64, height: 64, borderRadius: "50%",
      background: isPaused ? "rgba(22,78,56,0.95)" : "rgba(15,23,42,0.9)",
      border: `2px solid ${isPaused ? "#4ade80" : "#3b82f6"}`,
      color: "#f8fafc", fontSize: 22, cursor: "pointer",
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
      zIndex: 30, boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
      WebkitTapHighlightColor: "transparent",
    }}>
      <span>{isPaused ? "▶" : "⏸"}</span>
      <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: 0.5, color: "#cbd5e1" }}>
        {isPaused ? "RESUME" : "SAFETY"}
      </span>
    </button>
  );
}
