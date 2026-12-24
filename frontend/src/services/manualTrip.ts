import type { TripData } from "../api";
import { tripStartWeekdayIndex } from "./hebrewDate";

export const MAX_MANUAL_TRIP_DAYS = 60;

/** `DD/MM/YYYY`, one of the forms `parseTripStartDate` and `tripStartWeekdayIndex` read back. */
function formatDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/**
 * An empty trip to fill in by hand, for users without an AI key.
 *
 * Args:
 *   startDate: a date input's value (`YYYY-MM-DD`), or "" when not decided yet.
 *   dayCount: clamped to 1..MAX_MANUAL_TRIP_DAYS.
 */
export function buildManualTrip({
  title,
  startDate,
  dayCount,
  language,
}: {
  title: string;
  startDate: string;
  dayCount: number;
  language: string;
}): TripData {
  const count = Math.min(MAX_MANUAL_TRIP_DAYS, Math.max(1, Math.floor(dayCount) || 1));
  let dates = "";
  if (startDate) {
    const [year, month, day] = startDate.split("-").map(Number);
    const start = formatDate(new Date(year, month - 1, day));
    const end = formatDate(new Date(year, month - 1, day + count - 1));
    dates = count === 1 ? start : `${start} - ${end}`;
  }
  return {
    title: title.trim(),
    dates,
    language,
    startWeekday: tripStartWeekdayIndex(dates),
    days: Array.from({ length: count }, (_, idx) => ({ dayNum: idx + 1, activities: [] })),
  };
}
