// Where an activity is: its map pin, and the name a map app can look it up by.
//
// Pins written by the AI are guesses, often a few streets off. A pin becomes
// `pin_confirmed` once a person set it or a place search found it.
import type { Activity, TripData } from "../api";
import type { Lang } from "../i18n/store";
import { mapUrlOverride } from "./mapLinks";
import { type Place, searchPlaces } from "./placeSearch";

type Coordinates = { lat: number; lng: number };

export type Pin = Pick<Activity, "map_coordinates" | "place_name" | "pin_confirmed">;

/** An exact spot chosen on a map: it has no name, so map links open the spot itself. */
export function pointPin(coords: Coordinates): Pin {
  return { map_coordinates: coords, place_name: null, pin_confirmed: true };
}

export function placePin(place: Place): Pin {
  return { map_coordinates: place.coords, place_name: place.mapName, pin_confirmed: true };
}

/** No location; an undefined name lets the AI look for one again. */
export const NO_PIN: Pin = {
  map_coordinates: null,
  place_name: undefined,
  pin_confirmed: undefined,
};

export function pinOf(act: Partial<Activity>): Pin {
  return {
    map_coordinates: act.map_coordinates,
    place_name: act.place_name,
    pin_confirmed: act.pin_confirmed,
  };
}

/** True when the pin may be off and a place search could still improve it. */
export function needsLocating(act: Activity): boolean {
  return !act.pin_confirmed && !mapUrlOverride(act);
}

const comparable = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Free-text titles ("Dinner") can match an unrelated business, so the names must agree. */
function isNamedIn(title: string, placeName: string): boolean {
  const [a, b] = [comparable(title), comparable(placeName)];
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= 3 && long.includes(short);
}

/** Searches for the activity's place around `near`. Null when nothing fits. Throws PlaceSearchError. */
export async function findPin(
  act: Activity,
  near: Coordinates | null,
  lang: Lang,
): Promise<Pin | null> {
  const name = act.place_name?.trim();
  if (name) {
    const nearby = near ? await searchPlaces(name, lang, near) : [];
    const place = nearby[0] ?? (await searchPlaces(name, lang))[0];
    return place ? { ...placePin(place), place_name: name } : null;
  }
  if (!near || !act.title.trim()) return null;
  const places = await searchPlaces(act.title, lang, near);
  const place = places.find((candidate) => isNamedIn(act.title, candidate.name));
  return place ? placePin(place) : null;
}

/**
 * Restores pins an AI edit left where they were: its reply carries no
 * `pin_confirmed` and may forget the name.
 */
export function keepPins(before: TripData, after: TripData): TripData {
  const known = new Map(before.days.flatMap((d) => d.activities).map((a) => [a.id, a] as const));
  return {
    ...after,
    days: after.days.map((day) => ({
      ...day,
      activities: day.activities.map((act) => {
        const old = known.get(act.id);
        const isSameSpot =
          old?.map_coordinates?.lat === act.map_coordinates?.lat &&
          old?.map_coordinates?.lng === act.map_coordinates?.lng;
        const isKnownBetter = old?.pin_confirmed || !act.place_name;
        return old && isSameSpot && isKnownBetter ? { ...act, ...pinOf(old) } : act;
      }),
    })),
  };
}
