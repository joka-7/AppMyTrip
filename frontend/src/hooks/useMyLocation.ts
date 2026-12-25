import { useCallback, useEffect, useState } from "react";
import type { LatLng } from "../services/nearby";

export type MyLocation =
  | { status: "off" }
  | { status: "locating" }
  | { status: "on"; position: LatLng; accuracyMeters: number }
  | { status: "denied" }
  | { status: "unavailable" };

/**
 * Follows the device's location from `start` until `stop` or unmount. It stays
 * in memory: never saved with the trip and never sent anywhere.
 */
export function useMyLocation() {
  const [isWatching, setIsWatching] = useState(false);
  const [location, setLocation] = useState<MyLocation>({ status: "off" });

  const start = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLocation({ status: "unavailable" });
      return;
    }
    setLocation((prev) => (prev.status === "on" ? prev : { status: "locating" }));
    setIsWatching(true);
  }, []);

  const stop = useCallback(() => {
    setIsWatching(false);
    setLocation({ status: "off" });
  }, []);

  useEffect(() => {
    if (!isWatching) return;
    const watchId = navigator.geolocation.watchPosition(
      ({ coords }) =>
        setLocation({
          status: "on",
          position: { lat: coords.latitude, lng: coords.longitude },
          accuracyMeters: coords.accuracy,
        }),
      (error) => {
        const isDenied = error.code === error.PERMISSION_DENIED;
        // A lost signal (a tunnel) keeps the last known spot; a refusal ends the watch.
        setLocation((prev) =>
          !isDenied && prev.status === "on"
            ? prev
            : { status: isDenied ? "denied" : "unavailable" },
        );
        if (isDenied) setIsWatching(false);
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [isWatching]);

  return { location, start, stop };
}
