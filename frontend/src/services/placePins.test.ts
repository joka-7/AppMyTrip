import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Activity, TripData } from "../api";
import { findPin, keepPins, needsLocating } from "./placePins";
import { type Place, searchPlaces } from "./placeSearch";

vi.mock("./placeSearch", () => ({ searchPlaces: vi.fn() }));
const search = vi.mocked(searchPlaces);

const NEAR = { lat: 41.9, lng: 12.5 };
const place = (name: string): Place => ({
  name,
  address: `${name}, Rome`,
  mapName: `${name}, Rome, Italy`,
  coords: { lat: 41.8902, lng: 12.4922 },
});
const act = (over: Partial<Activity> = {}): Activity => ({
  id: "a",
  time: "",
  title: "Visit the Colosseum",
  desc: "",
  type: "attraction",
  map_coordinates: NEAR,
  ...over,
});

beforeEach(() => search.mockReset());

describe("findPin", () => {
  it("looks near the current pin first, then anywhere, and keeps the known name", async () => {
    search.mockResolvedValueOnce([]).mockResolvedValueOnce([place("Colosseum")]);
    const pin = await findPin(act({ place_name: "Colosseo, Roma" }), NEAR, "en");
    expect(search.mock.calls).toEqual([
      ["Colosseo, Roma", "en", NEAR],
      ["Colosseo, Roma", "en"],
    ]);
    expect(pin).toEqual({
      map_coordinates: { lat: 41.8902, lng: 12.4922 },
      place_name: "Colosseo, Roma",
      pin_confirmed: true,
    });
  });

  it.each([
    ["a place the title names", "Colosseum", "Colosseum, Rome, Italy"],
    ["an unrelated place", "Pizzeria Luigi", undefined],
  ])("searching by title alone, handles %s", async (_name, found, expected) => {
    search.mockResolvedValue([place(found)]);
    expect((await findPin(act(), NEAR, "en"))?.place_name).toBe(expected);
  });

  it("never searches the whole world for a bare title", async () => {
    expect(await findPin(act(), null, "en")).toBeNull();
    expect(search).not.toHaveBeenCalled();
  });
});

describe("needsLocating", () => {
  it.each([
    ["an AI pin", {}, true],
    ["a confirmed pin", { pin_confirmed: true }, false],
    ["a pasted link", { map_url: "https://maps.app.goo.gl/x" }, false],
  ])("for %s", (_name, over, expected) => {
    expect(needsLocating(act(over))).toBe(expected);
  });
});

describe("keepPins", () => {
  const trip = (activity: Activity): TripData => ({
    title: "",
    dates: "",
    days: [{ dayNum: 1, activities: [activity] }],
  });
  const old = act({ place_name: "Colosseum, Rome", pin_confirmed: true });

  it("restores what an AI reply left out about an unmoved stop", () => {
    const after = keepPins(trip(old), trip(act({ title: "Renamed", place_name: null })));
    expect(after.days[0].activities[0]).toEqual({ ...old, title: "Renamed" });
  });

  it("doesn't vouch for a stop the AI moved", () => {
    const moved = act({ map_coordinates: { lat: 1, lng: 2 }, place_name: "Louvre, Paris" });
    expect(keepPins(trip(old), trip(moved)).days[0].activities[0]).toEqual(moved);
  });
});
