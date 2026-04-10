import { useState } from "react";
import { useGameStore, VisualMode } from "../store/useGameStore";
import { getSocket } from "../hooks/useSocket";

type Tab = "map" | "view" | "settings" | "players";

export default function BottomNavBar() {
  const [tab, setTab] = useState<Tab>("map");
  const [open, setOpen] = useState(false);
  const { visualMode, setVisualMode, toggle3D, show3D, settings, isHost, players } = useGameStore();

  const handleTab = (t: Tab) => { setTab(t); setOpen(t !== "map"); };

  return (
    <>
      {/* Nav bar */}
      <nav style={{
        display: "flex", background: "#0f172a", borderTop: "1px solid #1e293b",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}>
        {(["map","view","settings","players"] as Tab[]).map((t) => (
          <button key={t} onClick={() => handleTab(t)} style={{
            flex: 1, padding: "8px 0 6px", background: "none", cursor: "pointer",
            borderTop: tab === t ? "2px solid #3b82f6" : "2px solid transparent",
            display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
          }}>
            <span style={{ fontSize: 20 }}>{ICONS[t]}</span>
            <span style={{ fontSize: 10, fontWeight: 600, color: tab === t ? "#3b82f6" : "#64748b" }}>
              {LABELS[t]}
            </span>
          </button>
        ))}
      </nav>

      {/* Sheet */}
      {open && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 50, display: "flex", flexDirection: "column", justifyContent: "flex-end",
        }}>
          <div onClick={() => setOpen(false)} style={{ flex: 1 }} />
          <div style={{ background: "#0f172a", borderTop: "1px solid #1e293b", borderRadius: "20px 20px 0 0", padding: "12px 20px 32px", maxHeight: "55vh", overflowY: "auto" }}>
            <div style={{ width: 40, height: 4, background: "#334155", borderRadius: 2, margin: "0 auto 16px" }} />

            {tab === "view" && (
              <>
                <p style={S.title}>Visual Mode</p>
                {(["default","dark","mono"] as VisualMode[]).map((m) => (
                  <button key={m} onClick={() => { setVisualMode(m); setOpen(false); }} style={{
                    ...S.row, background: visualMode === m ? "rgba(59,130,246,0.1)" : "none",
                  }}>
                    <span style={{ fontSize: 20 }}>{MICONS[m]}</span>
                    <span style={{ flex: 1, color: "#cbd5e1", fontSize: 15 }}>{MLABELS[m]}</span>
                    {visualMode === m && <span style={{ color: "#3b82f6", fontWeight: 700 }}>✓</span>}
                  </button>
                ))}
                <button onClick={toggle3D} style={S.row}>
                  <span style={{ fontSize: 20 }}>🏢</span>
                  <span style={{ flex: 1, color: "#cbd5e1", fontSize: 15 }}>3D Buildings</span>
                  <span style={{ color: "#3b82f6", fontWeight: 700 }}>{show3D ? "✓" : "○"}</span>
                </button>
              </>
            )}

            {tab === "settings" && (
              <>
                <p style={S.title}>Settings</p>
                <p style={{ color: "#94a3b8", fontSize: 14, marginBottom: 8 }}>
                  Zombie Speed: {settings?.zombieSpeed ?? 2} / 5
                </p>
                {isHost ? (
                  <input type="range" min={1} max={5} step={1} defaultValue={settings?.zombieSpeed ?? 2}
                    onChange={(e) => getSocket()?.emit("settings:zombieSpeed", Number(e.target.value))}
                    style={{ width: "100%", accentColor: "#ef4444", marginBottom: 16 }} />
                ) : (
                  <p style={{ color: "#475569", fontSize: 13, fontStyle: "italic" }}>Only the host can change settings.</p>
                )}
                <p style={{ color: "#64748b", fontSize: 13 }}>Damage radius: {settings?.proximityDamageRadius ?? 8} m</p>
                <p style={{ color: "#64748b", fontSize: 13, marginTop: 4 }}>Warning radius: {settings?.warningRadius ?? 25} m</p>
                <p style={{ color: "#64748b", fontSize: 13, marginTop: 4 }}>Countdown: {Math.floor((settings?.countdownSeconds ?? 240) / 60)} min</p>
              </>
            )}

            {tab === "players" && (
              <>
                <p style={S.title}>Players ({players.length})</p>
                {players.map((p) => (
                  <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid #1e293b" }}>
                    <span style={{ color: "#e2e8f0", fontSize: 15, fontWeight: 600 }}>{p.name}</span>
                    <span style={{ color: "#94a3b8", fontSize: 13 }}>{p.isSpectator ? "👁 Spectator" : `❤️ ${p.health}`}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const S = {
  title: { color: "#f1f5f9", fontSize: 18, fontWeight: 700, marginBottom: 16 } as React.CSSProperties,
  row: { display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "12px 8px", background: "none", cursor: "pointer", borderBottom: "1px solid #1e293b", borderRadius: 8 } as React.CSSProperties,
};
const ICONS: Record<Tab, string> = { map: "🗺", view: "🎨", settings: "⚙️", players: "👥" };
const LABELS: Record<Tab, string> = { map: "Map", view: "View", settings: "Settings", players: "Players" };
const MICONS: Record<VisualMode, string> = { default: "🌍", dark: "🌑", mono: "⬜" };
const MLABELS: Record<VisualMode, string> = { default: "Default", dark: "Dark", mono: "Monochrome" };
