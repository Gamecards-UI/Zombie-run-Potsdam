import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useGameStore } from "../store/useGameStore";

interface Props { onRestart: () => void }

export default function WinScreen({ onRestart }: Props) {
  const { endData, socketId, reset } = useGameStore();
  const mapRef = useRef<HTMLDivElement>(null);
  const me = endData?.players.find((p) => p.id === socketId);

  const totalDist = me ? me.breadcrumb.reduce((s, _, i) =>
    i === 0 ? s : s + Math.sqrt((me.breadcrumb[i].lat - me.breadcrumb[i-1].lat)**2 + (me.breadcrumb[i].lng - me.breadcrumb[i-1].lng)**2) * 111320
  , 0) : 0;

  const mins = Math.floor((endData?.durationMs ?? 0) / 60000);
  const secs = Math.floor(((endData?.durationMs ?? 0) % 60000) / 1000);

  useEffect(() => {
    if (!mapRef.current || !me?.breadcrumb.length) return;
    const c = me.breadcrumb[0];
    const map = new maplibregl.Map({
      container: mapRef.current,
      style: "https://tiles.openfreemap.org/styles/dark",
      center: [c.lng, c.lat], zoom: 14, interactive: false, attributionControl: false,
    });
    map.on("load", () => {
      if (me.breadcrumb.length > 1) {
        map.addSource("r", { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: me.breadcrumb.map((p) => [p.lng, p.lat]) }, properties: {} } });
        map.addLayer({ id: "r", type: "line", source: "r", paint: { "line-color": "#4ade80", "line-width": 3 } });
      }
      // Show collected goals
      const pickedLoot = (endData?.loot ?? []).filter((l) => l.collected);
      if (pickedLoot.length) {
        map.addSource("g", { type: "geojson", data: { type: "FeatureCollection", features: pickedLoot.map((l) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [l.lng, l.lat] }, properties: {} })) } });
        map.addLayer({ id: "g", type: "circle", source: "g", paint: { "circle-radius": 8, "circle-color": "#f59e0b", "circle-stroke-width": 2, "circle-stroke-color": "#fff" } });
      }
    });
    return () => map.remove();
  }, []);

  return (
    <div style={{ height: "100dvh", overflowY: "auto", background: "#0d0d0d", display: "flex", flexDirection: "column", alignItems: "center" }}>
      {/* Win banner */}
      <div style={{ width: "100%", background: "linear-gradient(135deg,#14532d,#166534)", padding: "32px 24px", textAlign: "center" }}>
        <div style={{ fontSize: 72, marginBottom: 8 }}>🏆</div>
        <h1 style={{ color: "#4ade80", fontSize: 32, fontWeight: 900, letterSpacing: 4, margin: 0 }}>IHR HABT GEWONNEN!</h1>
        <p style={{ color: "#86efac", fontSize: 16, marginTop: 8 }}>Alle 5 Ziele eingesammelt</p>
        <p style={{ color: "#4ade80", fontSize: 14, marginTop: 4 }}>Zeit: {mins}m {secs}s</p>
      </div>

      {/* Route map */}
      <div style={{ width: "calc(100% - 32px)", margin: "16px 16px 0", borderRadius: 14, overflow: "hidden", height: 200 }}>
        <div ref={mapRef} style={{ height: "100%" }} />
      </div>

      {/* Stats */}
      <div style={{ display: "flex", gap: 12, margin: "16px", width: "calc(100% - 32px)" }}>
        {[
          { icon: "★", label: "Ziele", value: `${endData?.loot.filter(l => l.collected).length ?? 0}/5`, color: "#f59e0b" },
          { icon: "📍", label: "Gelaufen", value: totalDist < 1000 ? `${Math.round(totalDist)}m` : `${(totalDist/1000).toFixed(1)}km`, color: "#60a5fa" },
          { icon: "⏱", label: "Zeit", value: `${mins}:${secs.toString().padStart(2,"0")}`, color: "#4ade80" },
        ].map(({ icon, label, value, color }) => (
          <div key={label} style={{ flex: 1, background: "#1e293b", borderRadius: 12, padding: "12px 8px", textAlign: "center", border: "1px solid #334155" }}>
            <div style={{ fontSize: 22 }}>{icon}</div>
            <div style={{ color, fontSize: 18, fontWeight: 800, marginTop: 4 }}>{value}</div>
            <div style={{ color: "#64748b", fontSize: 11 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Players */}
      <div style={{ width: "calc(100% - 32px)", margin: "0 16px" }}>
        {endData?.players.map((p) => (
          <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "10px 14px", background: "#1e293b", borderRadius: 10, marginBottom: 8, border: "1px solid #334155" }}>
            <span style={{ color: "#e2e8f0", fontWeight: 600 }}>{p.name}</span>
            <span style={{ color: "#f59e0b" }}>★ {p.lootCollected.length} Ziele</span>
          </div>
        ))}
      </div>

      <button onClick={() => { reset(); onRestart(); }} style={{
        margin: 16, width: "calc(100% - 32px)", background: "#16a34a", color: "#fff",
        border: "none", borderRadius: 14, padding: 16, fontSize: 16, fontWeight: 800,
        letterSpacing: 2, cursor: "pointer",
      }}>
        ↩ NOCHMAL SPIELEN
      </button>
    </div>
  );
}
