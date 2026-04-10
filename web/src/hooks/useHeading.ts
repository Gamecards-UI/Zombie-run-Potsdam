import { useEffect } from "react";
import { useGameStore } from "../store/useGameStore";

// iOS 13+ requires a user-gesture to request DeviceOrientation permission.
// Call this from a button-tap handler in the lobby.
export async function requestCompassPermission(): Promise<boolean> {
  const DOE = DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<string>;
  };
  if (typeof DOE.requestPermission === "function") {
    try {
      const result = await DOE.requestPermission();
      return result === "granted";
    } catch {
      return false;
    }
  }
  return true; // Android / desktop: no prompt needed
}

export function useHeading(enabled = true) {
  useEffect(() => {
    if (!enabled) return;

    const handleOrientation = (e: DeviceOrientationEvent) => {
      // webkitCompassHeading = iOS compass (0 = North, CW). Prefer it.
      // For deviceorientationabsolute on Android: alpha is already a CW heading from North.
      // For relative deviceorientation: 360 - alpha is an approximation.
      const wch = (e as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      const heading = wch != null
        ? wch
        : (e as DeviceOrientationEvent & { absolute?: boolean }).absolute
          ? (e.alpha ?? 0)
          : (360 - (e.alpha ?? 0));

      // Use getState() so we never capture stale lat/lng
      const { myLat, myLng, setMyPosition } = useGameStore.getState();
      setMyPosition(myLat, myLng, heading);
    };

    const start = () => {
      window.addEventListener("deviceorientationabsolute", handleOrientation, true);
      window.addEventListener("deviceorientation",         handleOrientation, true);
    };

    const DOE = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<string>;
    };

    if (typeof DOE.requestPermission === "function") {
      // iOS: try silently – will only work if permission was already granted
      DOE.requestPermission()
        .then((r) => { if (r === "granted") start(); })
        .catch(() => {});
    } else {
      start();
    }

    return () => {
      window.removeEventListener("deviceorientationabsolute", handleOrientation, true);
      window.removeEventListener("deviceorientation",         handleOrientation, true);
    };
  }, [enabled]); // No myLat/myLng here – using getState() avoids the stale-closure trap
}
