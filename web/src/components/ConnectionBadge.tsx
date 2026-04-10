import { useGameStore } from "../store/useGameStore";

export default function ConnectionBadge() {
  const isConnected = useGameStore((s) => s.isConnected);
  const serverUrl = import.meta.env.VITE_SERVER_URL ?? "http://localhost:4000";

  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 6,
      background: "#1e293b", borderRadius: 20, padding: "5px 12px",
      border: `1px solid ${isConnected ? "#166534" : "#7f1d1d"}`,
    }}>
      <div style={{
        width: 8, height: 8, borderRadius: "50%",
        background: isConnected ? "#4ade80" : "#ef4444",
        boxShadow: isConnected ? "0 0 6px #4ade80" : "0 0 6px #ef4444",
      }} />
      <span style={{ color: isConnected ? "#4ade80" : "#ef4444", fontSize: 12, fontWeight: 600 }}>
        {isConnected ? "Server verbunden" : "Kein Server – prüfe IP in .env"}
      </span>
    </div>
  );
}
