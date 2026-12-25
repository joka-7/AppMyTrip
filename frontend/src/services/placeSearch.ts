// Finds a place by name, so a location can be set without hunting for it on a
// world map. Uses OpenStreetMap's public Nominatim server: free, no key, and
// callable from the browser.
//
// Its usage policy (https://operations.osmfoundation.org/policies/nominatim/)
// is for light, user-triggered use: search only when the user asks (never as
// they type), at most one request a second, show the OpenStreetMap credit. Keep
// it that way, and move to a hosted or paid geocoder before traffic grows.
import type { Lang } from "../i18n/store";

const SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const MIN_INTERVAL_MS = 1000;
const MAX_RESULTS = 5;
/** Half the side of the box searched around `near`, in degrees (about 25 km). */
const NEARBY_DEGREES = 0.25;

export interface Place {
  name: string;
  /** Full address line, to tell same-named places apart. */
  address: string;
  /** Name, street, city and country: enough for another map app to find the same place. */
  mapName: string;
  coords: { lat: number; lng: number };
}

export class PlaceSearchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlaceSearchError";
  }
}

function toMapName(name: string, details: unknown): string {
  const parts = (typeof details === "object" ? (details ?? {}) : {}) as Record<string, unknown>;
  const street = [parts.road, parts.house_number].filter(Boolean).join(" ");
  const city = parts.city ?? parts.town ?? parts.village ?? parts.municipality;
  const all = [name, street, city, parts.country];
  return all
    .filter((part, i) => typeof part === "string" && part && all.indexOf(part) === i)
    .join(", ");
}

function toPlace(value: unknown): Place | null {
  if (typeof value !== "object" || value === null) return null;
  const {
    lat,
    lon,
    name,
    display_name: address,
    address: details,
  } = value as Record<string, unknown>;
  if (typeof address !== "string" || !address) return null;
  if (typeof lat !== "string" || typeof lon !== "string" || !lat || !lon) return null;
  const coords = { lat: Number(lat), lng: Number(lon) };
  if (!(Math.abs(coords.lat) <= 90 && Math.abs(coords.lng) <= 180)) return null;
  const isNamed = typeof name === "string" && name !== "";
  return {
    name: isNamed ? name : address.split(",")[0],
    address,
    mapName: isNamed && details ? toMapName(name, details) : address,
    coords,
  };
}

const cache = new Map<string, Place[]>();
let nextRequestAt = 0;

/**
 * Places matching `query`, best first; empty when there are none. With `near`,
 * only those around it. Throws PlaceSearchError.
 */
export async function searchPlaces(
  query: string,
  lang: Lang,
  near?: { lat: number; lng: number },
): Promise<Place[]> {
  const params = new URLSearchParams({
    q: query.trim(),
    format: "jsonv2",
    limit: String(MAX_RESULTS),
    "accept-language": lang,
    addressdetails: "1",
  });
  if (near) {
    const { lat, lng } = near;
    const box = [
      lng - NEARBY_DEGREES,
      lat - NEARBY_DEGREES,
      lng + NEARBY_DEGREES,
      lat + NEARBY_DEGREES,
    ];
    params.set("viewbox", box.join(","));
    params.set("bounded", "1");
  }
  const url = `${SEARCH_URL}?${params}`;
  const cached = cache.get(url);
  if (cached) return cached;

  const now = Date.now();
  const wait = Math.max(0, nextRequestAt - now);
  nextRequestAt = now + wait + MIN_INTERVAL_MS;
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));

  let body: unknown;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new PlaceSearchError(`Place search answered ${response.status}.`);
    body = await response.json();
  } catch (err) {
    if (err instanceof PlaceSearchError) throw err;
    throw new PlaceSearchError("Place search could not be reached.");
  }
  if (!Array.isArray(body)) throw new PlaceSearchError("Place search sent an unexpected reply.");
  const places = body.map(toPlace).filter((place) => place !== null);
  cache.set(url, places);
  return places;
}
