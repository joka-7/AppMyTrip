// Builders for external map deep links opened from the itinerary and map views.
//
// These intentionally open the real Google Maps / Waze app or site (rather than
// needing a paid tile embed) so users get turn-by-turn directions, travel times,
// reviews and hours for free, in their own device/account language.
//
// A link names the place whenever we know it (`Activity.place_name`, "Colosseum,
// Rome, Italy"): Google shows only an anonymous pin for a bare "lat,lng", and the
// AI's coordinates are often a few streets off. The name must carry its city and
// country. A bare title is never used: Google would open a same-named place
// elsewhere. Without a place name the link falls back to the coordinates.
//
// `Activity.map_url`, a link the *user* pasted, is a deliberate human override
// and always wins (see googleMapsPlaceUrl).

import type { Activity, TravelMode } from "../api";
import { safeUrl } from "./safeUrl";
import { googleTravelMode } from "./travelMode";

/** What a map app should look up for this stop, or null when its location is unknown. */
function mapQuery(act: Activity): string | null {
  const name = act.place_name?.trim();
  if (name) return name;
  return act.map_coordinates ? `${act.map_coordinates.lat},${act.map_coordinates.lng}` : null;
}

/** A coordinate pair only counts if it's actually on the globe — guards against
 * matching some unrelated number pair elsewhere in a long Maps URL. */
function validCoords(lat: number, lng: number): { lat: number; lng: number } | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

// The shapes Google actually emits, most-precise first. `!3d<lat>!4d<lng>` is
// the resolved place's own coordinates and is more accurate than the `@` viewport
// centre, so it's tried before it.
const COORD_PATTERNS: RegExp[] = [
  /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  /[?&](?:q|query|daddr|ll|sll|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
  /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
];

/**
 * Pulls the coordinates out of a pasted Google Maps URL, so overriding the link
 * also repairs the in-app pin and the day-route link (which can only be built
 * from coordinates, never from an arbitrary URL).
 *
 * Returns null for shortened links (maps.app.goo.gl / goo.gl/maps): they carry
 * no coordinates and can only be resolved by following the redirect, which the
 * browser can't do cross-origin. Those still work fine as a link override.
 */
export function parseMapUrlCoords(url: string | null | undefined): {
  lat: number;
  lng: number;
} | null {
  if (!url) return null;
  const decoded = (() => {
    try {
      return decodeURIComponent(url);
    } catch {
      return url;
    }
  })();
  for (const pattern of COORD_PATTERNS) {
    const match = decoded.match(pattern);
    if (!match) continue;
    const coords = validCoords(Number(match[1]), Number(match[2]));
    if (coords) return coords;
  }
  return null;
}

/**
 * A usable `map_url` override, or null.
 *
 * Stricter than `safeUrl` alone: that resolves relative values against our own
 * origin, so a typo or a pasted fragment ("maps.google.com/…", or any stray
 * text) would pass as a same-origin link and navigate the user back into the
 * app instead of out to a map. An override is only meaningful as an absolute
 * http(s) URL, so anything else falls back to the generated coordinate link.
 */
export function mapUrlOverride(act: Activity): string | null {
  const url = safeUrl(act.map_url);
  if (!url) return null;
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : null;
}

/** True when we can build any kind of map link for this activity. */
export function hasMapLink(act: Activity): boolean {
  return Boolean(mapUrlOverride(act) || mapQuery(act));
}

/** True when directions can start or end here. */
export function canNavigate(act: Activity): boolean {
  return mapQuery(act) !== null && !hasUnverifiedPin(act);
}

/**
 * True when the activity's coordinates should not be trusted for navigation.
 *
 * Pasting a `map_url` is a statement that the generated link went to the wrong
 * place. When that link carries coordinates we lift them out and the pin is
 * repaired, so everything is trustworthy again. When it doesn't — a
 * `maps.app.goo.gl` short link, which can't be resolved from the browser — the
 * override fixes the Google Maps link while `map_coordinates` stays wrong.
 * Anything built from those coordinates (Waze, directions between stops) would
 * still send the user to the wrong place, so callers hide it rather than offer a
 * link they've been told is broken.
 */
export function hasUnverifiedPin(act: Activity): boolean {
  return Boolean(mapUrlOverride(act)) && parseMapUrlCoords(act.map_url) === null;
}

/** Link to a single place. A user-pasted `map_url` wins over the place's name or coordinates. */
export function googleMapsPlaceUrl(act: Activity): string {
  const override = mapUrlOverride(act);
  if (override) return override;
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  url.searchParams.set("query", mapQuery(act) ?? "");
  return url.toString();
}

function directionsUrl(params: Record<string, string | null>): string {
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  for (const [name, value] of Object.entries(params)) {
    if (value) url.searchParams.set(name, value);
  }
  return url.toString();
}

/**
 * Directions to this stop from wherever the traveller is: with no `origin`,
 * Google starts from the device's location. Google picks the mode when it's null.
 */
export function googleMapsNavigateUrl(act: Activity, mode: TravelMode | null): string {
  return directionsUrl({
    destination: mapQuery(act),
    travelmode: mode && googleTravelMode(mode),
  });
}

/**
 * Directions for a single leg — how to get from the previous stop to this one.
 *
 * There is deliberately no whole-day route builder. Google Maps applies one
 * `travelmode` to an entire route, but a real day is mixed — drive to the
 * trailhead, hike, bus back, walk to dinner — so a single day-long link is
 * wrong for most of its legs whichever mode it picks. Per-leg links are the only
 * honest representation.
 */
export function googleMapsLegUrl(from: Activity, to: Activity, mode: TravelMode): string {
  return directionsUrl({
    origin: mapQuery(from),
    destination: mapQuery(to),
    travelmode: googleTravelMode(mode),
  });
}

/**
 * Waze's documented universal link for a single stop.
 *
 * A pin the AI guessed would start guidance to the wrong street, so a stop with a
 * name but no confirmed pin opens Waze's search for that name instead.
 *
 * Built by hand rather than with URLSearchParams: Waze wants a literal comma in
 * `ll`, and the percent-encoded form is what makes the link land on the web map
 * showing a pin instead of handing off to the app and starting guidance.
 *
 * Waze is a driving navigator with no walking/cycling/transit mode, so callers
 * must not offer it for such a leg.
 */
export function wazeUrl(act: Activity): string {
  const name = act.place_name?.trim();
  if (name && !(act.pin_confirmed && act.map_coordinates)) {
    return `https://waze.com/ul?q=${encodeURIComponent(name)}`;
  }
  const { lat, lng } = act.map_coordinates!;
  return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
}
