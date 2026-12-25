import type { Activity, ChecklistItem, TripData, TripDay } from "../api";
import { tripStartWeekdayIndex } from "./hebrewDate";
import { newActivityId } from "./id";
import { EXPENSE_CATEGORIES } from "./tripMoney";

/**
 * Returns a trip in which every activity has a unique, non-empty `id`.
 *
 * New trips get their ids from the parser, but trip JSON loaded from an older
 * export, the cloud, or a hand-edited file can omit them (or repeat them).
 * Without unique ids the map's A/B/C order badges collapse (all stops resolve
 * to the same letter), Leaflet marker keys collide, and per-activity edits —
 * which target an activity by id — misfire. Normalizing on the way in fixes all
 * three at once.
 */
export function ensureActivityIds(trip: TripData): TripData {
  const seen = new Set<string>();
  return {
    ...trip,
    days: (trip.days ?? []).map((day) => ({
      ...day,
      activities: (day.activities ?? []).map((act) => {
        const id = act.id && !seen.has(act.id) ? act.id : newActivityId();
        seen.add(id);
        return act.id === id ? act : { ...act, id };
      }),
    })),
  };
}

/** Fills `startWeekday` from `dates` when missing — keeps tab labels on import/save. */
export function ensureStartWeekday(trip: TripData): TripData {
  if (trip.startWeekday != null && trip.startWeekday >= 0 && trip.startWeekday <= 6) {
    return trip;
  }
  const computed = tripStartWeekdayIndex(trip.dates ?? "");
  if (computed == null) return trip;
  return { ...trip, startWeekday: computed };
}

const ACTIVITY_TYPES: readonly unknown[] = ["attraction", "food", "lodging", "transport"];
const TRAVEL_MODES: readonly unknown[] = ["driving", "walking", "bicycling", "transit", "hiking"];

type Fix = (value: unknown) => unknown;

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const objects = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isObject) : [];

const text: Fix = (value) =>
  typeof value === "string" ? value : typeof value === "number" ? String(value) : "";

const textOrNull: Fix = (value) => (typeof value === "string" ? value : null);

function numberOrNull(value: unknown): number | null {
  const parsed = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

const coordinatesOrNull: Fix = (value) => {
  if (!isObject(value)) return null;
  const { lat, lng } = value;
  const inRange = (n: unknown, max: number) => typeof n === "number" && Math.abs(n) <= max;
  return inRange(lat, 90) && inRange(lng, 180) ? value : null;
};

const checklist: Fix = (value) =>
  objects(value)
    .map(({ bringer, ...item }) => ({
      ...item,
      id: text(item.id) || newActivityId(),
      text: text(item.text),
      ...(text(bringer) && { bringer: text(bringer) }),
    }))
    .filter((item) => (item as ChecklistItem).text);

/** Applies `required` always and `optional` only to fields that are set, keeping every other field. */
function repairFields(
  value: Record<string, unknown>,
  required: Record<string, Fix>,
  optional: Record<string, Fix>,
): Record<string, unknown> {
  const fixed = { ...value };
  for (const [field, fix] of Object.entries(required)) fixed[field] = fix(value[field]);
  for (const [field, fix] of Object.entries(optional)) {
    if (value[field] != null) fixed[field] = fix(value[field]);
  }
  return fixed;
}

const repairActivity = (value: Record<string, unknown>) =>
  repairFields(
    value,
    {
      id: text,
      time: text,
      title: text,
      desc: text,
      type: (type) => (ACTIVITY_TYPES.includes(type) ? type : "attraction"),
    },
    {
      podcast_url: textOrNull,
      podcast_brief: textOrNull,
      map_coordinates: coordinatesOrNull,
      place_name: textOrNull,
      pin_confirmed: (confirmed) => confirmed === true,
      price: numberOrNull,
      url: textOrNull,
      directions_car: textOrNull,
      directions_transit: textOrNull,
      map_url: textOrNull,
      travel_mode: (mode) => (TRAVEL_MODES.includes(mode) ? mode : null),
    },
  ) as unknown as Activity;

const repairDay = (value: Record<string, unknown>, index: number) =>
  repairFields(
    value,
    {
      dayNum: (dayNum) => (Number.isInteger(dayNum) ? dayNum : index + 1),
      activities: (activities) => objects(activities).map(repairActivity),
    },
    { checklist },
  ) as unknown as TripDay;

const positiveOrNull: Fix = (value) => {
  const parsed = numberOrNull(value);
  return parsed !== null && parsed > 0 ? parsed : null;
};

const repairExpense = (value: Record<string, unknown>) =>
  repairFields(
    value,
    {
      id: (id) => text(id) || newActivityId(),
      title: text,
      amount: (amount) => positiveOrNull(amount) ?? 0,
      currency: text,
      category: (category) =>
        (EXPENSE_CATEGORIES as readonly unknown[]).includes(category) ? category : "other",
      dayNum: (dayNum) => (Number.isInteger(dayNum) ? dayNum : null),
      paidBy: textOrNull,
      sharedBy: (ids) => (Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : []),
    },
    {},
  );

const repairMoney: Fix = (value) =>
  repairFields(
    isObject(value) ? value : {},
    {
      expenses: (expenses) => objects(expenses).map(repairExpense),
      travelers: (travelers) =>
        objects(travelers).map((traveler) =>
          repairFields(traveler, { id: (id) => text(id) || newActivityId(), name: text }, {}),
        ),
      budget: positiveOrNull,
      rates: (rates) =>
        Object.fromEntries(
          Object.entries(isObject(rates) ? rates : {}).filter(([, rate]) => positiveOrNull(rate)),
        ),
      ratesCurrency: textOrNull,
    },
    {},
  );

/**
 * Makes trip JSON from outside this app (a shared link, an imported file, a
 * Drive record) safe to render: a wrongly typed field crashes the whole screen.
 * Replaces only what is broken. Unlike `sanitizeTrip`, which rebuilds an AI
 * reply, it never truncates or drops a valid value, because the result is
 * saved back over the user's own trip.
 */
export function repairTrip(value: unknown): TripData {
  return repairFields(
    isObject(value) ? value : {},
    { title: text, dates: text, days: (days) => objects(days).map(repairDay) },
    {
      language: textOrNull,
      photo_album_url: textOrNull,
      startWeekday: (day) =>
        Number.isInteger(day) && (day as number) >= 0 && (day as number) <= 6 ? day : null,
      checklist,
      money: repairMoney,
    },
  ) as unknown as TripData;
}

/** Normalize a trip loaded from JSON, Firestore, or the API before editing. */
export function normalizeTripForLoad(trip: TripData): TripData {
  return ensureStartWeekday(ensureActivityIds(repairTrip(trip)));
}
