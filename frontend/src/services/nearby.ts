import type { Activity, TripDay } from "../api";
import { canNavigate } from "./mapLinks";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface NearbyStop {
  act: Activity;
  dayNum: number;
  meters: number;
}

const EARTH_RADIUS_METERS = 6_371_000;

/** Straight-line distance: roads and paths are longer. */
export function distanceMeters(from: LatLng, to: LatLng): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const halfLat = Math.sin(rad(to.lat - from.lat) / 2);
  const halfLng = Math.sin(rad(to.lng - from.lng) / 2);
  const a = halfLat ** 2 + Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * halfLng ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The stops closest to `position` that map apps can navigate to, nearest first. */
export function nearestStops(
  days: readonly TripDay[],
  position: LatLng,
  limit: number,
): NearbyStop[] {
  return days
    .flatMap(({ dayNum, activities }) =>
      activities.flatMap((act) =>
        act.map_coordinates && canNavigate(act)
          ? [{ act, dayNum, meters: distanceMeters(position, act.map_coordinates) }]
          : [],
      ),
    )
    .sort((a, b) => a.meters - b.meters)
    .slice(0, limit);
}
