import { useGameStore } from "../store/useGameStore";

interface Props { onRestart: () => void }

export default function LoseScreen({ onRestart }: Props) {
  const { endData, reset } = useGameStore();

  const eaten   = endData?.reason === "dead";
  const timeout = endData?.reason === "timeout";
  const collected = endData?.loot.filter((l) => l.collected).length ?? 0;

  return (
    <div style={{ height: "100dvh", background: "#0d0d0d", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, gap: 20 }}>

      {/* Icon */}
      <div style={{ fontSize: 88 }}>{eaten ? "🧟" : "⏰"}</div>

      {/* Title */}
      <div style={{ textAlign: "center" }}>
        <h1 style={{ color: "#ef4444", fontSize: 34, fontWeight: 900, letterSpacing: 3, margin: 0 }}>
          {eaten ? "IHR WURDET GEGESSEN" : "ZEIT ABGELAUFEN"}
        </h1>
        <p style={{ color: "#94a3b8", fontSize: 16, marginTop: 10 }}>
          {eaten
            ? "Die Zombies waren zu schnell…"
            : `Ihr habt nur ${collected} von 5 Zielen geschafft.`}
        </p>
      </div>

      {/* Stats */}
      <div style={{ display: "flex", gap: 12, width: "100%", maxWidth: 360 }}>
        <div style={card}>
          <div style={{ fontSize: 28 }}>★</div>
          <div style={{ color: "#f59e0b", fontSize: 22, fontWeight: 800 }}>{collected}/5</div>
          <div style={{ color: "#64748b", fontSize: 11 }}>Ziele</div>
        </div>
        <div style={card}>
          <div style={{ fontSize: 28 }}>❤️</div>
          <div style={{ color: "#ef4444", fontSize: 22, fontWeight: 800 }}>0/3</div>
          <div style={{ color: "#64748b", fontSize: 11 }}>Leben</div>
        </div>
        <div style={card}>
          <div style={{ fontSize: 28 }}>⏱</div>
          <div style={{ color: "#94a3b8", fontSize: 22, fontWeight: 800 }}>
            {Math.floor((endData?.durationMs ?? 0) / 60000)}m
          </div>
          <div style={{ color: "#64748b", fontSize: 11 }}>Gespielt</div>
        </div>
      </div>

      {/* Players */}
      <div style={{ width: "100%", maxWidth: 360 }}>
        {endData?.players.map((p) => (
          <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "10px 14px", background: "#1e293b", borderRadius: 10, marginBottom: 8, border: "1px solid #334155" }}>
            <span style={{ color: "#e2e8f0", fontWeight: 600 }}>{p.name}</span>
            <span style={{ color: "#f59e0b" }}>★ {p.lootCollected.length}</span>
          </div>
        ))}
      </div>

      <button onClick={() => { reset(); onRestart(); }} style={{
        width: "100%", maxWidth: 360,
        background: "#dc2626", color: "#fff", border: "none",
        borderRadius: 14, padding: 16, fontSize: 16, fontWeight: 800,
        letterSpacing: 2, cursor: "pointer",
      }}>
        ↩ NOCHMAL VERSUCHEN
      </button>
    </div>
  );
}

const card: React.CSSProperties = {
  flex: 1, background: "#1e293b", borderRadius: 12, padding: "12px 8px",
  textAlign: "center", border: "1px solid #334155",
};
