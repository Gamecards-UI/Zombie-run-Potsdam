import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useGameStore } from "../store/useGameStore";

interface Props { onRestart: () => void }

const OUTCOME = {
  escaped: { emoji: "🏆", title: "ESCAPED!", color: "#4ade80" },
  timeout: { emoji: "⏰", title: "TIME'S UP", color: "#f97316" },
  dead:    { emoji: "💀", title: "ALL DEAD",  color: "#ef4444" },
} as const;

function dist(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  return Math.sqrt((a.lat - b.lat) ** 2 + (a.lng - b.lng) ** 2) * 111320;
}

export default function EndScreen({ onRestart }: Props) {
  const { endData, socketId, reset } = useGameStore();
  const mapRef = useRef<HTMLDivElement>(null);

  const outcome = OUTCOME[endData?.reason ?? "dead"];
  const me = endData?.players.find((p) => p.id === socketId);
  const totalDist = me ? me.breadcrumb.reduce((s, _, i) => i === 0 ? s : s + dist(me.breadcrumb[i - 1], me.breadcrumb[i]), 0) : 0;
  const totalDmg = me?.damageTaken.reduce((s, d) => s + d.amount, 0) ?? 0;

  useEffect(() => {
    if (!mapRef.current || !me) return;
    const center = me.breadcrumb[0] ?? { lat: 52.4123, lng: 12.5375 };
    const map = new maplibregl.Map({
      container: mapRef.current,
      style: "https://tiles.openfreemap.org/styles/dark",
      center: [center.lng, center.lat],
      zoom: 15, interactive: false, attributionControl: false,
    });
    map.on("load", () => {
      // Route line
      if (me.breadcrumb.length > 1) {
        map.addSource("route", { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: me.breadcrumb.map((c) => [c.lng, c.lat]) }, properties: {} } });
        map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#4ade80", "line-width": 3, "line-opacity": 0.85 } });
      }
      // Damage spots
      if (me.damageTaken.length > 0) {
        map.addSource("dmg", { type: "geojson", data: { type: "FeatureCollection", features: me.damageTaken.map((d) => ({ type: "Feature", geometry: { type: "Point", coordinates: [d.lng, d.lat] }, properties: {} })) } });
        map.addLayer({ id: "dmg", type: "circle", source: "dmg", paint: { "circle-radius": 7, "circle-color": "#ef4444", "circle-opacity": 0.85 } });
      }
      // Loot pickups
      const pickedLoot = (endData?.loot ?? []).filter((l) => l.collected && me.lootCollected.includes(l.id));
      if (pickedLoot.length > 0) {
        map.addSource("loot", { type: "geojson", data: { type: "FeatureCollection", features: pickedLoot.map((l) => ({ type: "Feature", geometry: { type: "Point", coordinates: [l.lng, l.lat] }, properties: {} })) } });
        map.addLayer({ id: "loot", type: "circle", source: "loot", paint: { "circle-radius": 7, "circle-color": "#facc15", "circle-opacity": 0.9 } });
      }
    });
    return () => map.remove();
  }, []);

  const handleRestart = () => { reset(); onRestart(); };
  const mins = Math.floor((endData?.durationMs ?? 0) / 60000);
  const secs = Math.floor(((endData?.durationMs ?? 0) % 60000) / 1000);

  return (
    <div style={{ height: "100dvh", overflowY: "auto", background: "#0d0d0d", display: "flex", flexDirection: "column" }}>
      {/* Outcome */}
      <div style={{ margin: 16, padding: 16, borderRadius: 14, border: `1.5px solid ${outcome.color}`, background: outcome.color + "22", display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ fontSize: 30 }}>{outcome.emoji}</span>
        <span style={{ fontSize: 22, fontWeight: 900, color: outcome.color, letterSpacing: 3, flex: 1 }}>{outcome.title}</span>
        <span style={{ color: "#64748b", fontSize: 13 }}>{mins}m {secs}s</span>
      </div>

      {/* Breadcrumb map */}
      <div style={{ marginInline: 16, borderRadius: 14, overflow: "hidden", height: 200, position: "relative" }}>
        <div ref={mapRef} style={{ height: "100%" }} />
        <div style={{ position: "absolute", bottom: 8, left: 8, background: "rgba(0,0,0,0.7)", borderRadius: 8, padding: "4px 10px", display: "flex", gap: 8, fontSize: 11 }}>
          <span>🟢 Route</span><span>🔴 Damage</span><span>🟡 Loot</span>
        </div>
      </div>

      {/* Stats per player */}
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        {endData?.players.map((p) => (
          <div key={p.id} style={{ background: "#1e293b", borderRadius: 12, padding: 14, border: "1px solid #334155" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ color: "#f1f5f9", fontSize: 16, fontWeight: 700 }}>{p.name}</span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: p.survived ? "rgba(74,222,128,0.15)" : "rgba(239,68,68,0.15)", color: p.survived ? "#4ade80" : "#ef4444" }}>
                {p.survived ? "✓ SURVIVED" : "✕ DEAD"}
              </span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {[
                { icon: "🎒", label: "Loot", value: String(p.lootCollected.length) },
                { icon: "💥", label: "Schaden", value: `${p.damageTaken.reduce((s, d) => s + d.amount, 0)} HP` },
                { icon: "📍", label: "Weg", value: p.id === socketId ? (totalDist < 1000 ? `${Math.round(totalDist)} m` : `${(totalDist / 1000).toFixed(1)} km`) : "–" },
              ].map(({ icon, label, value }) => (
                <div key={label} style={{ flex: 1, background: "#0f172a", borderRadius: 8, padding: 8, textAlign: "center" }}>
                  <div style={{ fontSize: 18 }}>{icon}</div>
                  <div style={{ color: "#f8fafc", fontSize: 14, fontWeight: 700 }}>{value}</div>
                  <div style={{ color: "#64748b", fontSize: 10 }}>{label}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <button onClick={handleRestart} style={{ margin: 16, marginTop: "auto", background: "#dc2626", color: "#fff", border: "none", borderRadius: 14, padding: "16px", fontSize: 16, fontWeight: 800, letterSpacing: 2, cursor: "pointer" }}>
        ↩ NOCHMAL SPIELEN
      </button>
    </div>
  );
}
