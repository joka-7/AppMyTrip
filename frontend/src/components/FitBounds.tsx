import { useEffect } from "react";
import { useMap } from "react-leaflet";
import type { Activity } from "../api";

/** Zooms the map to the activities' pins, again only when a pin moves. */
export default function FitBounds({ activities }: { activities: readonly Activity[] }) {
  const map = useMap();
  // Compared by value: the array is new on every render, and refitting each
  // time would throw away the user's zoom while they name a new activity.
  const coordsKey = JSON.stringify(
    activities.flatMap((a) =>
      a.map_coordinates ? [[a.map_coordinates.lat, a.map_coordinates.lng]] : [],
    ),
  );
  useEffect(() => {
    const coords = JSON.parse(coordsKey) as [number, number][];
    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.setView(coords[0], 14);
    } else {
      // Room for the zoom buttons, the pins above their spot and the names below it.
      map.fitBounds(coords, { paddingTopLeft: [64, 44], paddingBottomRight: [56, 60] });
    }
  }, [coordsKey, map]);
  return null;
}
