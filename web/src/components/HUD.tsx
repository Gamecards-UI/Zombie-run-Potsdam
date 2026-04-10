import { useGameStore } from "../store/useGameStore";

function fmt(s: number) {
  const t = Math.max(0, Math.floor(s));
  const m = Math.floor(t / 60).toString().padStart(2, "0");
  const sec = (t % 60).toString().padStart(2, "0");
  return `${m}:${sec}`;
}

export default function HUD() {
  const { sharedLives, loot, countdownRemaining, isPaused, dangerLevel, settings, phase } = useGameStore();

  const collected = loot.filter((l) => l.collected).length;
  const total     = loot.length || settings?.lootCount || 5;
  const isActive  = phase === "playing" || phase === "countdown";
  const cdColor   = countdownRemaining < 60  ? "#ef4444"
                  : countdownRemaining < 180 ? "#facc15"
                  : "#ffffff";
  const isUrgent  = isActive && countdownRemaining < 60;

  return (
    <>
      {/* Danger vignette */}
      {dangerLevel > 0 && (
        <div style={{
          position: "fixed", inset: 0, pointerEvents: "none", zIndex: 5,
          background: `radial-gradient(ellipse at center, transparent 30%, rgba(239,68,68,${dangerLevel * 0.55}) 100%)`,
        }} />
      )}

      {/* Paused banner */}
      {isPaused && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, background: "#0f172a", padding: 10, textAlign: "center", zIndex: 20, fontSize: 15, fontWeight: 700, letterSpacing: 2, color: "#f8fafc" }}>
          ⏸  PAUSED – STAY SAFE
        </div>
      )}

      {/* Top bar */}
      <div style={{
        position: "fixed", top: 12, left: 12, right: 12,
        display: "flex", justifyContent: "space-between", alignItems: "center",
        zIndex: 10, gap: 8, pointerEvents: "none",
      }}>

        {/* Shared hearts */}
        <div style={{ display: "flex", gap: 4, background: "rgba(0,0,0,0.6)", borderRadius: 12, padding: "6px 12px", alignItems: "center" }}>
          {[1, 2, 3].map((i) => (
            <span key={i} style={{ fontSize: 22, filter: i <= sharedLives ? "none" : "grayscale(1) opacity(0.3)" }}>
              ❤️
            </span>
          ))}
        </div>

        {/* Timer – server sends every 100 ms, display is always fresh */}
        <div style={{
          background: isActive ? "rgba(0,0,0,0.75)" : "rgba(0,0,0,0.35)",
          borderRadius: 12, padding: "6px 14px",
          fontSize: 24, fontWeight: 800,
          color: isActive ? cdColor : "#4b5563",
          letterSpacing: 2,
          animation: isUrgent ? "pulse 0.8s ease-in-out infinite" : "none",
          transition: "color 0.3s",
        }}>
          ⏱ {fmt(countdownRemaining)}
        </div>

        {/* Goal counter */}
        <div style={{ background: "rgba(0,0,0,0.6)", borderRadius: 12, padding: "6px 12px", display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 18 }}>★</span>
          <span style={{ color: "#f59e0b", fontWeight: 800, fontSize: 16 }}>{collected}</span>
          <span style={{ color: "#64748b", fontSize: 14 }}>/</span>
          <span style={{ color: "#94a3b8", fontWeight: 600, fontSize: 16 }}>{total}</span>
        </div>
      </div>

      <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }`}</style>
    </>
  );
}
