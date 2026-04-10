import { useState } from "react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { useSocketInit } from "./hooks/useSocket";
import { useGameStore } from "./store/useGameStore";
import LobbyScreen    from "./screens/LobbyScreen";
import GameScreen     from "./screens/GameScreen";
import SpectatorScreen from "./screens/SpectatorScreen";
import WinScreen      from "./screens/WinScreen";
import LoseScreen     from "./screens/LoseScreen";

type Screen = "lobby" | "game" | "spectator" | "win" | "lose";

export default function App() {
  useSocketInit();
  const [screen, setScreen] = useState<Screen>("lobby");
  const endData = useGameStore((s) => s.endData);

  const handleEnd = () => {
    if (endData?.reason === "escaped") setScreen("win");
    else setScreen("lose");
  };

  return (
    <>
      {screen === "lobby"     && <LobbyScreen     onStart={() => setScreen("game")} />}
      {screen === "game"      && <GameScreen       onEnd={handleEnd} onSpectate={() => setScreen("spectator")} />}
      {screen === "spectator" && <SpectatorScreen  onEnd={handleEnd} />}
      {screen === "win"       && <WinScreen        onRestart={() => setScreen("lobby")} />}
      {screen === "lose"      && <LoseScreen       onRestart={() => setScreen("lobby")} />}
      <SpeedInsights />
    </>
  );
}
