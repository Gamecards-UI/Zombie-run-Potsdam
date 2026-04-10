import { useEffect } from "react";
import { useGameStore } from "../store/useGameStore";

export function useGPS(enabled = true, onPosition?: (lat: number, lng: number) => void) {
  const setMyPosition = useGameStore((s) => s.setMyPosition);

  useEffect(() => {
    if (!enabled || !navigator.geolocation) return;

    const success = (pos: GeolocationPosition) => {
      const { latitude, longitude } = pos.coords;
      // getState() liest immer den aktuellen Wert – kein staler Closure
      const heading = useGameStore.getState().myHeading;
      setMyPosition(latitude, longitude, heading);
      onPosition?.(latitude, longitude);
    };

    const error = (e: GeolocationPositionError) => {
      console.warn("GPS Fehler:", e.message);
    };

    // Sofortiger Fix
    navigator.geolocation.getCurrentPosition(success, error, {
      enableHighAccuracy: true,
      timeout: 10000,
    });

    // Kontinuierliches Tracking
    const watchId = navigator.geolocation.watchPosition(success, error, {
      enableHighAccuracy: true,
      maximumAge: 500,
      timeout: 10000,
    });

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [enabled]);
}
