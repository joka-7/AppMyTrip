import { describe, expect, it } from "vitest";
import type { Activity, TripDay } from "../api";
import { distanceMeters, nearestStops } from "./nearby";

const stop = (id: string, coords: Activity["map_coordinates"]): Activity => ({
  id,
  time: "",
  title: id,
  desc: "",
  type: "food",
  map_coordinates: coords,
});

describe("distanceMeters", () => {
  it.each([
    ["the same spot", { lat: 41.9, lng: 12.5 }, { lat: 41.9, lng: 12.5 }, 0],
    ["Colosseum to Pantheon", { lat: 41.8902, lng: 12.4922 }, { lat: 41.8986, lng: 12.4769 }, 1575],
    ["across the date line", { lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 }, 22_239],
  ])("measures %s", (_name, from, to, expected) => {
    expect(Math.abs(distanceMeters(from, to) - expected)).toBeLessThan(15);
  });
});

describe("nearestStops", () => {
  it("orders stops of every day by distance and leaves out those without a location", () => {
    const days: TripDay[] = [
      { dayNum: 1, activities: [stop("far", { lat: 41.95, lng: 12.5 }), stop("unknown", null)] },
      { dayNum: 2, activities: [stop("near", { lat: 41.901, lng: 12.5 })] },
    ];
    const found = nearestStops(days, { lat: 41.9, lng: 12.5 }, 5);
    expect(found.map(({ act, dayNum }) => [act.id, dayNum])).toEqual([
      ["near", 2],
      ["far", 1],
    ]);
    expect(nearestStops(days, { lat: 41.9, lng: 12.5 }, 1)).toHaveLength(1);
  });
});
