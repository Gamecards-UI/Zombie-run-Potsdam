import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useGameStore } from "../store/useGameStore";

const STYLE: Record<string, string> = {
  default: "https://tiles.openfreemap.org/styles/liberty",
  dark:    "https://tiles.openfreemap.org/styles/dark",
  mono:    "https://tiles.openfreemap.org/styles/liberty",
};

// ── Marker-Hilfsfunktion ──────────────────────────────────────────────────────
//
// MapLibre wendet transform: translate3d(X,Y,Z) auf das äußerste Element an,
// das wir als `element` übergeben. Wenn wir direkt el.style.transform setzen,
// überschreiben wir diese Positionierung → Marker verschwinden.
//
// Lösung: outer div (MapLibre positioniert), inner div (wir rotieren).

function makeMarkerDivs(size: number, html: string): { outer: HTMLDivElement; inner: HTMLDivElement } {
  const outer = document.createElement("div");
  outer.style.cssText = `width:${size}px;height:${size}px;pointer-events:none;`;
  const inner = document.createElement("div");
  inner.style.cssText = `width:${size}px;height:${size}px;transform-origin:center center;`;
  inner.innerHTML = html;
  outer.appendChild(inner);
  return { outer, inner };
}

function setMarkerRotation(marker: maplibregl.Marker, deg: number) {
  const inner = marker.getElement().firstElementChild as HTMLElement | null;
  if (inner) inner.style.transform = `rotate(${deg}deg)`;
}

// ── SVG-Vorlagen ─────────────────────────────────────────────────────────────

function playerSVG(isMe: boolean) {
  const color = isMe ? "#3b82f6" : "#8b5cf6";
  const cone  = isMe ? "rgba(59,130,246,0.30)" : "rgba(139,92,246,0.25)";
  const pulse = isMe ? `
    <circle r="18" fill="none" stroke="#3b82f6" stroke-width="2.5">
      <animate attributeName="r"       values="14;22;14" dur="2s" repeatCount="indefinite"/>
      <animate attributeName="opacity" values="0.7;0;0.7" dur="2s" repeatCount="indefinite"/>
    </circle>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="-32 -32 64 64">
  ${pulse}
  <path d="M0,0 L-13,-26 A26,26 0 0,1 13,-26 Z" fill="${cone}"/>
  <circle r="14" fill="white" filter="drop-shadow(0 2px 4px rgba(0,0,0,0.5))"/>
  <circle r="11" fill="${color}"/>
  <circle r="4" cx="-3" cy="-3" fill="rgba(255,255,255,0.6)"/>
</svg>`;
}

function zombieSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="-14 -14 28 28">
  <path d="M0,-13 L-5,-5 L5,-5 Z" fill="#ef4444" opacity="0.9"/>
  <circle r="9" fill="white"/>
  <circle r="7" fill="#ef4444"/>
</svg>`;
}

function geoCircle(lat: number, lng: number, radiusM: number, steps = 64): [number, number][] {
  const R = 6371000;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    pts.push([
      lng + (Math.cos(a) * radiusM / R) * (180 / Math.PI) / Math.cos(lat * Math.PI / 180),
      lat + (Math.sin(a) * radiusM / R) * (180 / Math.PI),
    ]);
  }
  return pts;
}

// ─────────────────────────────────────────────────────────────────────────────

export default function GameMap({ follow = true }: { follow?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef       = useRef<maplibregl.Map | null>(null);
  const myMarkerRef  = useRef<maplibregl.Marker | null>(null);
  const otherRefs    = useRef<Map<string, maplibregl.Marker>>(new Map());
  const zombieRefs   = useRef<Map<string, maplibregl.Marker>>(new Map());
  const lootRefs     = useRef<Map<number, maplibregl.Marker>>(new Map());

  const { myLat, myLng, myHeading, players, zombies, loot,
          socketId, visualMode, show3D, mapPitch } = useGameStore();

  // Refs damit Map-Init den aktuellen GPS-Stand bekommt
  const latRef = useRef(myLat);
  const lngRef = useRef(myLng);
  useEffect(() => { latRef.current = myLat; lngRef.current = myLng; }, [myLat, myLng]);

  // ── Karte + Spieler-Marker initialisieren ─────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE[visualMode],
      center: [lngRef.current, latRef.current],
      zoom: 15,
      minZoom: 12,
      maxZoom: 19,
      pitch: mapPitch,
      attributionControl: false,
      maxBounds: [[12.880, 52.290], [13.220, 52.490]],
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");

    // Spieler-Marker: outer = MapLibre positioniert, inner = wir rotieren
    const { outer, inner } = makeMarkerDivs(64, playerSVG(true));
    // inner ref speichern damit wir später rotieren können
    ;(outer as HTMLDivElement & { _rotateEl: HTMLElement })._rotateEl = inner;
    myMarkerRef.current = new maplibregl.Marker({ element: outer, anchor: "center" })
      .setLngLat([lngRef.current, latRef.current])
      .addTo(map);

    map.on("load", () => { if (show3D) add3DBuildings(map); });
    return () => {
      myMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // ── Visual mode ───────────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    map.setStyle(STYLE[visualMode]);
    map.once("styledata", () => {
      (map.getCanvas() as HTMLCanvasElement).style.filter =
        visualMode === "mono" ? "grayscale(100%) contrast(0.9)" : "";
      if (show3D && visualMode !== "mono") add3DBuildings(map);
    });
  }, [visualMode]);

  useEffect(() => {
    const map = mapRef.current; if (!map || !map.isStyleLoaded()) return;
    if (show3D) { if (!map.getLayer("3d-buildings")) add3DBuildings(map); }
    else        { if ( map.getLayer("3d-buildings")) map.removeLayer("3d-buildings"); }
  }, [show3D]);

  useEffect(() => { mapRef.current?.setPitch(mapPitch); }, [mapPitch]);

  // ── Eigene Position & Richtung aktualisieren ──────────────────────────────
  useEffect(() => {
    const marker = myMarkerRef.current; if (!marker) return;
    marker.setLngLat([myLng, myLat]);
    setMarkerRotation(marker, myHeading);
    if (follow) mapRef.current?.easeTo({ center: [myLng, myLat], duration: 200 });
  }, [myLat, myLng, myHeading, follow]);

  // ── Andere Spieler ────────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const seen = new Set<string>();
    for (const p of players) {
      if (p.id === socketId || p.isSpectator) continue;
      seen.add(p.id);
      const ex = otherRefs.current.get(p.id);
      if (ex) {
        ex.setLngLat([p.lng, p.lat]);
        setMarkerRotation(ex, p.heading);
      } else {
        const { outer } = makeMarkerDivs(64, playerSVG(false));
        outer.title = p.name;
        otherRefs.current.set(p.id,
          new maplibregl.Marker({ element: outer, anchor: "center" })
            .setLngLat([p.lng, p.lat]).addTo(map));
      }
    }
    for (const [id, m] of otherRefs.current) {
      if (!seen.has(id)) { m.remove(); otherRefs.current.delete(id); }
    }
  }, [players, socketId]);

  // ── Zombies ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const seen = new Set<string>();
    for (const z of zombies) {
      seen.add(z.id);
      const ex = zombieRefs.current.get(z.id);
      if (ex) {
        ex.setLngLat([z.renderLng, z.renderLat]);
        setMarkerRotation(ex, z.heading ?? 0);
      } else {
        const { outer } = makeMarkerDivs(28, zombieSVG());
        zombieRefs.current.set(z.id,
          new maplibregl.Marker({ element: outer, anchor: "center" })
            .setLngLat([z.renderLng, z.renderLat]).addTo(map));
      }
    }
    for (const [id, m] of zombieRefs.current) {
      if (!seen.has(id)) { m.remove(); zombieRefs.current.delete(id); }
    }
  }, [zombies]);

  // ── Ziel-Zonen (goldener Pin + Radius-Kreis) ─────────────────────────────
  useEffect(() => {
    const map = mapRef.current; if (!map || !map.isStyleLoaded()) return;

    for (const item of loot) {
      if (!item.collected) continue;
      lootRefs.current.get(item.id)?.remove();
      lootRefs.current.delete(item.id);
      if (map.getLayer(`goal-fill-${item.id}`))   map.removeLayer(`goal-fill-${item.id}`);
      if (map.getLayer(`goal-border-${item.id}`)) map.removeLayer(`goal-border-${item.id}`);
      if (map.getSource(`goal-${item.id}`))        map.removeSource(`goal-${item.id}`);
    }

    for (const item of loot.filter((l) => !l.collected)) {
      if (!lootRefs.current.has(item.id)) {
        const el = document.createElement("div");
        el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40">
          <circle cx="16" cy="16" r="14" fill="#f59e0b" stroke="white" stroke-width="2.5"/>
          <text x="16" y="21" text-anchor="middle" font-size="14" fill="white">★</text>
          <path d="M16,30 L12,20 H20 Z" fill="#f59e0b"/>
        </svg>`;
        el.style.cursor = "pointer";
        lootRefs.current.set(item.id,
          new maplibregl.Marker({ element: el, anchor: "bottom" })
            .setLngLat([item.lng, item.lat]).addTo(map));
      }

      const srcId = `goal-${item.id}`;
      if (!map.getSource(srcId)) {
        map.addSource(srcId, {
          type: "geojson",
          data: { type: "Feature", geometry: { type: "Polygon", coordinates: [geoCircle(item.lat, item.lng, 10)] }, properties: {} },
        });
        map.addLayer({ id: `goal-fill-${item.id}`,   type: "fill", source: srcId, paint: { "fill-color": "#f59e0b", "fill-opacity": 0.18 } });
        map.addLayer({ id: `goal-border-${item.id}`, type: "line", source: srcId, paint: { "line-color": "#f59e0b", "line-width": 2, "line-opacity": 0.8 } });
      }
    }
  }, [loot, mapRef.current?.isStyleLoaded()]);

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}

function add3DBuildings(map: maplibregl.Map) {
  if (map.getLayer("3d-buildings") || !map.getSource("openmaptiles")) return;
  map.addLayer({
    id: "3d-buildings", source: "openmaptiles", "source-layer": "building",
    type: "fill-extrusion", minzoom: 14,
    paint: {
      "fill-extrusion-color": "#2c2c2c",
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 10],
      "fill-extrusion-base":   ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": 0.85,
    },
  });
}
