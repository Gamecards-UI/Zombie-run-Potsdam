import { useState, useEffect } from "react";
import { useGameStore } from "../store/useGameStore";
import { useSocket } from "../hooks/useSocket";
import { requestCompassPermission } from "../hooks/useHeading";
import ConnectionBadge from "../components/ConnectionBadge";

interface Props { onStart: () => void }

export default function LobbyScreen({ onStart }: Props) {
  const { createRoom, joinRoom, startGame } = useSocket();
  const { roomCode, isHost, roomPlayers, socketId, playerName, setPlayerName, setRoomCode, setIsHost, setRoomPlayers, setMyPosition, phase } = useGameStore();
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [inRoom, setInRoom] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<"unknown" | "ok" | "denied">("unknown");
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  // true = iOS needs permission tap; false = no action needed; null = granted
  const [needsCompass, setNeedsCompass] = useState<boolean>(
    typeof (DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission === "function"
  );

  useEffect(() => { if (phase === "playing") onStart(); }, [phase]);

  // Request GPS for every player as early as possible
  useEffect(() => {
    if (!navigator.geolocation) { setGpsStatus("denied"); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMyPosition(pos.coords.latitude, pos.coords.longitude, 0);
        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus("ok");
      },
      () => setGpsStatus("denied"),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, []);

  const requestGPS = () => {
    setGpsStatus("unknown");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMyPosition(pos.coords.latitude, pos.coords.longitude, 0);
        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus("ok");
      },
      () => setGpsStatus("denied"),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleCreate = async () => {
    if (!playerName.trim()) { setError("Gib deinen Namen ein."); return; }
    setLoading(true); setError("");
    const res = await createRoom(playerName);
    setLoading(false);
    if (res.ok && res.roomCode) {
      setRoomCode(res.roomCode); setIsHost(true);
      setRoomPlayers([{ id: socketId ?? "", name: playerName }]);
      setInRoom(true);
    } else setError(res.error ?? "Fehler beim Erstellen.");
  };

  const handleJoin = async () => {
    if (!playerName.trim()) { setError("Gib deinen Namen ein."); return; }
    if (joinCode.length < 4) { setError("Gib einen gültigen Raum-Code ein."); return; }
    setLoading(true); setError("");
    const res = await joinRoom(joinCode.toUpperCase(), playerName);
    setLoading(false);
    if (res.ok && res.roomCode) {
      setRoomCode(res.roomCode); setIsHost(false);
      if (res.players) setRoomPlayers(res.players as Array<{ id: string; name: string }>);
      setInRoom(true);
    } else setError(res.error ?? "Raum nicht gefunden.");
  };

  const handleStart = async () => {
    setLoading(true);
    const pos = await new Promise<GeolocationPosition>((res, rej) =>
      navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 8000 })
    ).catch(() => null);
    // Fallback: Potsdam Stadtmitte (nicht Brandenburg a.d. Havel!)
    const lat = pos?.coords.latitude  ?? 52.3906;
    const lng = pos?.coords.longitude ?? 13.0645;
    // Store sofort aktualisieren damit Spielermarker & Kamera stimmen
    setMyPosition(lat, lng, 0);
    const result = await startGame(lat, lng);
    setLoading(false);
    if (!result.ok) setError(result.error ?? "Fehler.");
  };

  const activateCompass = async () => {
    const granted = await requestCompassPermission();
    if (granted) setNeedsCompass(false);
  };

  // ── GPS badge ─────────────────────────────────────────────────────────────
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
  const gpsBadge = (
    <div style={{ width:"100%", maxWidth:380, boxSizing:"border-box" as const }}>
      <div onClick={gpsStatus !== "ok" ? requestGPS : undefined}
        style={{ display:"flex", alignItems:"center", gap:8, padding:"10px 16px",
          borderRadius: gpsStatus === "denied" ? "12px 12px 0 0" : 12,
          cursor: gpsStatus !== "ok" ? "pointer" : "default",
          background: gpsStatus === "ok" ? "#14532d" : gpsStatus === "denied" ? "#450a0a" : "#1e293b",
          border: `1px solid ${gpsStatus === "ok" ? "#16a34a" : gpsStatus === "denied" ? "#dc2626" : "#334155"}`,
        }}>
        <span style={{ fontSize:18 }}>
          {gpsStatus === "ok" ? "📍" : gpsStatus === "denied" ? "❌" : "📡"}
        </span>
        <span style={{ color: gpsStatus === "ok" ? "#4ade80" : gpsStatus === "denied" ? "#f87171" : "#94a3b8", fontSize:14, fontWeight:600 }}>
          {gpsStatus === "ok"
            ? `GPS aktiv · ${gpsCoords?.lat.toFixed(5)}, ${gpsCoords?.lng.toFixed(5)}`
            : gpsStatus === "denied" ? "GPS gesperrt"
            : "GPS wird ermittelt…"}
        </span>
      </div>
      {gpsStatus === "denied" && (
        <div style={{ background:"#1c0a0a", border:"1px solid #dc2626", borderTop:"none",
          borderRadius:"0 0 12px 12px", padding:"10px 14px" }}>
          {isIOS ? (
            <p style={{ color:"#fca5a5", fontSize:13, margin:0, lineHeight:1.6 }}>
              <b>iPhone:</b> Einstellungen → Datenschutz & Sicherheit → Ortungsdienste → Safari-Websites → <b>„Beim Verwenden der App"</b> auswählen, dann Seite neu laden.
            </p>
          ) : (
            <p style={{ color:"#fca5a5", fontSize:13, margin:0, lineHeight:1.6 }}>
              In der Adressleiste auf das <b>Schloss-Symbol</b> tippen → Standort → <b>Zulassen</b>, dann Seite neu laden.
            </p>
          )}
        </div>
      )}
    </div>
  );

  // ── Compass badge (iOS only) ──────────────────────────────────────────────
  const compassBadge = needsCompass ? (
    <button onClick={activateCompass} style={{
      display:"flex", alignItems:"center", gap:8, padding:"10px 16px",
      borderRadius:12, cursor:"pointer", width:"100%", maxWidth:380,
      background:"#1c1b0a", border:"1px solid #ca8a04",
      boxSizing:"border-box" as const,
    }}>
      <span style={{ fontSize:18 }}>🧭</span>
      <span style={{ color:"#fbbf24", fontSize:14, fontWeight:600 }}>
        Kompass aktivieren – antippen
      </span>
    </button>
  ) : null;

  // ── Waiting room ──────────────────────────────────────────────────────────
  if (inRoom && roomCode) return (
    <div style={S.page}>
      <h1 style={S.emoji}>🧟</h1>
      {gpsBadge}
      {compassBadge}
      <div style={S.codeBadge}>
        <p style={S.codeLabel}>RAUM-CODE</p>
        <p style={S.code}>{roomCode}</p>
        <p style={S.codeHint}>Teile diesen Code mit deinem Mitspieler</p>
      </div>
      <p style={S.sectionTitle}>Spieler ({roomPlayers.length})</p>
      {roomPlayers.map((p) => (
        <div key={p.id} style={S.playerRow}>
          <span style={{ color: "#4ade80" }}>●</span>
          <span style={S.playerName}>{p.name}</span>
          {p.id === socketId && <span style={S.badge("#3b82f6")}>DU</span>}
          {isHost && p.id === socketId && <span style={S.badge("#f59e0b")}>HOST</span>}
        </div>
      ))}
      {!isHost && <p style={S.waiting}>Warte auf den Host…</p>}
      {isHost && (
        <button style={S.primaryBtn} onClick={handleStart} disabled={loading}>
          {loading ? "Starte…" : "▶ SPIEL STARTEN"}
        </button>
      )}
      {error && <p style={S.error}>{error}</p>}
    </div>
  );

  // ── Home ─────────────────────────────────────────────────────────────────
  return (
    <div style={S.page}>
      <ConnectionBadge />
      <h1 style={S.emoji}>🧟</h1>
      <h2 style={S.title}>ZOMBIE SURVIVAL</h2>
      <p style={S.subtitle}>Potsdam, Germany</p>
      {gpsBadge}
      {compassBadge}
      <input style={S.input} placeholder="Dein Name" value={playerName} onChange={(e) => setPlayerName(e.target.value)} maxLength={20} />
      {error && <p style={S.error}>{error}</p>}
      <button style={S.primaryBtn} onClick={handleCreate} disabled={loading}>
        🏠 RAUM ERSTELLEN
      </button>
      <div style={S.divider}><div style={S.divLine} /><span style={{ color: "#475569", fontSize: 13 }}>oder</span><div style={S.divLine} /></div>
      <input style={S.input} placeholder="Raum-Code (z.B. XKCD2)" value={joinCode}
        onChange={(e) => setJoinCode(e.target.value.toUpperCase())} maxLength={5} />
      <button style={S.secondaryBtn} onClick={handleJoin} disabled={loading}>
        🚪 RAUM BEITRETEN
      </button>
    </div>
  );
}

const S = {
  page: { flex: 1, overflowY: "auto" as const, display: "flex", flexDirection: "column" as const, alignItems: "center", padding: "40px 24px 24px", gap: 12, background: "#0d0d0d" },
  emoji: { fontSize: 60 },
  title: { color: "#f8fafc", fontSize: 26, fontWeight: 900, letterSpacing: 4 },
  subtitle: { color: "#475569", fontSize: 13, letterSpacing: 2, marginBottom: 12 },
  input: { width: "100%", maxWidth: 380, background: "#1e293b", color: "#f1f5f9", border: "1px solid #334155", borderRadius: 12, padding: "14px 16px", fontSize: 16 } as React.CSSProperties,
  primaryBtn: { width: "100%", maxWidth: 380, background: "#dc2626", color: "#fff", border: "none", borderRadius: 12, padding: "16px", fontSize: 16, fontWeight: 800, letterSpacing: 1.5, cursor: "pointer" } as React.CSSProperties,
  secondaryBtn: { width: "100%", maxWidth: 380, background: "#1e293b", color: "#94a3b8", border: "1px solid #334155", borderRadius: 12, padding: "16px", fontSize: 16, fontWeight: 700, cursor: "pointer" } as React.CSSProperties,
  error: { color: "#ef4444", fontSize: 13 },
  divider: { display: "flex", alignItems: "center", gap: 12, width: "100%", maxWidth: 380 } as React.CSSProperties,
  divLine: { flex: 1, height: 1, background: "#1e293b" } as React.CSSProperties,
  codeBadge: { background: "#1e293b", borderRadius: 16, padding: 20, textAlign: "center" as const, border: "1px solid #334155", width: "100%", maxWidth: 380 },
  codeLabel: { color: "#64748b", fontSize: 11, letterSpacing: 3, marginBottom: 8 },
  code: { color: "#f8fafc", fontSize: 42, fontWeight: 900, letterSpacing: 8 },
  codeHint: { color: "#475569", fontSize: 12, marginTop: 8 },
  sectionTitle: { color: "#94a3b8", fontSize: 13, letterSpacing: 2, alignSelf: "flex-start" as const },
  playerRow: { display: "flex", alignItems: "center", gap: 10, width: "100%", maxWidth: 380, padding: "10px 0", borderBottom: "1px solid #1e293b" } as React.CSSProperties,
  playerName: { color: "#e2e8f0", fontSize: 16, fontWeight: 600, flex: 1 } as React.CSSProperties,
  badge: (color: string) => ({ color, fontSize: 10, fontWeight: 700, background: color + "26", padding: "2px 6px", borderRadius: 4 } as React.CSSProperties),
  waiting: { color: "#475569", fontSize: 14, fontStyle: "italic" as const, marginTop: 8 },
};
