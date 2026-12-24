import { describe, it, expect } from "vitest";
import { buildManualTrip } from "./manualTrip";

describe("buildManualTrip", () => {
  it.each([
    ["across a year boundary", "2026-12-30", 4, "30/12/2026 - 02/01/2027", 3, 4],
    ["for a single day", "2026-12-30", 1, "30/12/2026", 3, 1],
    ["without a start date", "", 3, "", null, 3],
    ["with too many days", "", 500, "", null, 60],
    ["with no valid day count", "", NaN, "", null, 1],
  ])("builds empty days %s", (_name, startDate, dayCount, dates, startWeekday, expectedDays) => {
    const trip = buildManualTrip({ title: " Rome ", startDate, dayCount, language: "en" });

    expect(trip).toMatchObject({ title: "Rome", dates, startWeekday, language: "en" });
    expect(trip.days.map((d) => d.dayNum)).toEqual(
      Array.from({ length: expectedDays }, (_, i) => i + 1),
    );
  });
});
