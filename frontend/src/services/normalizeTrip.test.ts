import { describe, it, expect } from "vitest";
import {
  ensureActivityIds,
  ensureStartWeekday,
  normalizeTripForLoad,
  repairTrip,
} from "./normalizeTrip";
import type { TripData } from "../api";

function trip(activities: Array<Partial<{ id: string; title: string }>>): TripData {
  return {
    title: "T",
    dates: "d",
    days: [
      {
        dayNum: 1,
        // Cast: the whole point is tolerating activities that omit fields like id.
        activities: activities.map((a) => ({
          time: "10:00",
          title: a.title ?? "x",
          desc: "",
          type: "attraction" as const,
          map_coordinates: { lat: 1, lng: 2 },
          ...a,
        })),
      },
    ],
  } as TripData;
}

describe("ensureActivityIds", () => {
  it("assigns ids to activities that are missing them", () => {
    const result = ensureActivityIds(trip([{}, {}, {}]));
    const ids = result.days[0].activities.map((a) => a.id);
    expect(ids.every((id) => typeof id === "string" && id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(3); // all unique
  });

  it("keeps existing unique ids unchanged", () => {
    const result = ensureActivityIds(trip([{ id: "a" }, { id: "b" }]));
    expect(result.days[0].activities.map((a) => a.id)).toEqual(["a", "b"]);
  });

  it("replaces duplicate ids so every activity ends up unique", () => {
    const result = ensureActivityIds(trip([{ id: "dup" }, { id: "dup" }, { id: "dup" }]));
    const ids = result.days[0].activities.map((a) => a.id);
    expect(ids[0]).toBe("dup");
    expect(new Set(ids).size).toBe(3);
  });
});

describe("ensureStartWeekday", () => {
  it("fills startWeekday from parseable dates when missing", () => {
    const result = ensureStartWeekday({ ...trip([]), dates: "Mon - Wed" });
    expect(result.startWeekday).toBe(1);
  });

  it("keeps an existing startWeekday on saved JSON", () => {
    const saved = { ...trip([]), dates: "12-19 ביולי", startWeekday: 4 };
    expect(ensureStartWeekday(saved).startWeekday).toBe(4);
  });

  it("leaves startWeekday unset when dates cannot be parsed", () => {
    const result = ensureStartWeekday({ ...trip([]), dates: "12-19 ביולי" });
    expect(result.startWeekday).toBeUndefined();
  });
});

describe("normalizeTripForLoad", () => {
  it("assigns ids and weekday together on import", () => {
    const result = normalizeTripForLoad({
      ...trip([{ title: "x" }]),
      dates: "יום א׳ – יום ג׳",
    });
    expect(result.days[0].activities[0].id).toBeTruthy();
    expect(result.startWeekday).toBe(0);
  });
});

describe("repairTrip", () => {
  it("returns a healthy trip unchanged, including fields it does not know", () => {
    const healthy = {
      ...trip([{ id: "a", title: "x".repeat(9000) }]),
      language: "he",
      startWeekday: 0,
      futureField: { keep: "me" },
    };
    expect(repairTrip(healthy)).toEqual(healthy);
  });

  it.each([
    ["a missing day", { days: [null, { dayNum: 2, activities: [] }] }, [2]],
    ["a day with no activity list", { days: [{ dayNum: 1, activities: "x" }] }, [1]],
    ["a day with no number", { days: [{ activities: [] }] }, [1]],
    ["no day list at all", { days: "x" }, []],
  ])("survives %s", (_name, broken, dayNums) => {
    const fixed = repairTrip(broken);
    expect(fixed.days.map((d) => d.dayNum)).toEqual(dayNums);
    expect(fixed.days.every((d) => Array.isArray(d.activities))).toBe(true);
    expect([fixed.title, fixed.dates]).toEqual(["", ""]);
  });

  it("repairs damaged spending without losing valid expenses", () => {
    const valid = {
      id: "e",
      title: "Ice cream",
      amount: 4.5,
      currency: "€",
      category: "food",
      dayNum: 1,
      paidBy: "a",
      sharedBy: ["a"],
    };
    const fixed = repairTrip({
      title: "",
      dates: "",
      days: [],
      money: {
        expenses: [valid, null, { id: "x", amount: "oops", category: "?", sharedBy: "a" }],
        travelers: [{ id: "a", name: "Ana" }, 5],
        budget: -3,
        rates: { "€": 4, $: "x" },
        ratesCurrency: "₪",
      },
    });
    expect(fixed.money).toEqual({
      expenses: [
        valid,
        {
          id: "x",
          title: "",
          amount: 0,
          currency: "",
          category: "other",
          dayNum: null,
          paidBy: null,
          sharedBy: [],
        },
      ],
      travelers: [{ id: "a", name: "Ana" }],
      budget: null,
      rates: { "€": 4 },
      ratesCurrency: "₪",
    });
  });

  it("replaces only the wrongly typed fields of an activity", () => {
    const fixed = repairTrip({
      title: 7,
      dates: {},
      startWeekday: "3",
      checklist: [null, { id: "c", text: "Passport" }, { id: "d", text: {} }],
      days: [
        {
          dayNum: 1,
          checklist: "x",
          activities: [
            null,
            {
              id: "a",
              time: 9,
              title: { a: 1 },
              desc: "kept",
              type: "sightseeing",
              price: "25",
              url: 5,
              map_coordinates: { lat: "x", lng: 500 },
              travel_mode: "teleport",
            },
          ],
        },
      ],
    });
    expect(fixed).toEqual({
      title: "7",
      dates: "",
      startWeekday: null,
      checklist: [{ id: "c", text: "Passport" }],
      days: [
        {
          dayNum: 1,
          checklist: [],
          activities: [
            {
              id: "a",
              time: "9",
              title: "",
              desc: "kept",
              type: "attraction",
              price: 25,
              url: null,
              map_coordinates: null,
              travel_mode: null,
            },
          ],
        },
      ],
    });
  });
});
