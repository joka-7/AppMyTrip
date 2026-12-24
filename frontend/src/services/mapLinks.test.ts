import { describe, it, expect } from "vitest";
import {
  canNavigate,
  googleMapsNavigateUrl,
  googleMapsPlaceUrl,
  googleMapsLegUrl,
  hasMapLink,
  hasUnverifiedPin,
  parseMapUrlCoords,
  wazeUrl,
} from "./mapLinks";
import type { Activity } from "../api";

const ROME = "Colosseum, Rome, Italy";

function act(id: string, title: string, lat: number, lng: number): Activity {
  return { id, time: "10:00", title, desc: "", type: "attraction", map_coordinates: { lat, lng } };
}

describe("googleMapsPlaceUrl", () => {
  it("looks the place up by its full name, so Google shows the place and not a bare pin", () => {
    const colosseum = { ...act("a1", "Morning visit", 41.89, 12.49), place_name: ROME };
    expect(new URL(googleMapsPlaceUrl(colosseum)).searchParams.get("query")).toBe(ROME);
  });

  it("falls back to the exact coordinates, never to the bare title", () => {
    // A title alone can open a same-named place in another city.
    const url = googleMapsPlaceUrl(act("a1", "Colosseum", 41.89, 12.49));
    expect(new URL(url).searchParams.get("query")).toBe("41.89,12.49");
    expect(url).not.toContain("Colosseum");
  });
});

describe("googleMapsNavigateUrl", () => {
  const stop = { ...act("a1", "Visit", 41.89, 12.49), place_name: ROME };

  it("starts from wherever the traveller is", () => {
    const params = new URL(googleMapsNavigateUrl(stop, "hiking")).searchParams;
    expect(params.get("destination")).toBe(ROME);
    expect(params.has("origin")).toBe(false);
    expect(params.get("travelmode")).toBe("walking");
  });

  it("leaves the mode to Google when it's unknown", () => {
    expect(new URL(googleMapsNavigateUrl(stop, null)).searchParams.has("travelmode")).toBe(false);
  });
});

describe("googleMapsLegUrl", () => {
  it("routes from the previous stop to this one in the given mode", () => {
    const url = new URL(
      googleMapsLegUrl(act("a1", "Start", 41.9, 12.5), act("a2", "End", 41.92, 12.52), "driving"),
    );
    expect(url.searchParams.get("origin")).toBe("41.9,12.5");
    expect(url.searchParams.get("destination")).toBe("41.92,12.52");
    expect(url.searchParams.get("travelmode")).toBe("driving");
    expect(url.searchParams.get("waypoints")).toBeNull();
  });
});

describe("wazeUrl", () => {
  // Waze's documented universal link. The comma in `ll` has to stay literal —
  // percent-encoded, the link lands on the web map showing a pin instead of
  // handing off to the app, which is what "opens but doesn't navigate" was.
  it("uses the literal-comma universal link so the app starts guidance", () => {
    expect(wazeUrl(act("a1", "Parking", 32.08, 34.78))).toBe(
      "https://waze.com/ul?ll=32.08,34.78&navigate=yes",
    );
  });

  it("keeps negative coordinates intact", () => {
    expect(wazeUrl(act("a1", "Sydney", -33.8688, 151.2093))).toBe(
      "https://waze.com/ul?ll=-33.8688,151.2093&navigate=yes",
    );
  });
});

describe("wazeUrl for a named place", () => {
  const named = { ...act("a1", "Visit", 41.89, 12.49), place_name: ROME };

  it("searches by name while the pin is only the AI's guess", () => {
    const url = new URL(wazeUrl(named));
    expect(url.searchParams.get("q")).toBe(ROME);
    expect(url.searchParams.has("ll")).toBe(false);
  });

  it("navigates straight to a confirmed pin", () => {
    expect(wazeUrl({ ...named, pin_confirmed: true })).toContain("ll=41.89,12.49&navigate=yes");
  });
});

describe("canNavigate", () => {
  it.each([
    ["coordinates", {}, true],
    ["a name only", { map_coordinates: null, place_name: ROME }, true],
    ["no location", { map_coordinates: null }, false],
    ["a pin reported as wrong", { map_url: "https://maps.app.goo.gl/x" }, false],
  ])("with %s", (_name, over, expected) => {
    expect(canNavigate({ ...act("a1", "Stop", 41.89, 12.49), ...over })).toBe(expected);
  });
});

describe("hasUnverifiedPin", () => {
  const bare = (over: Partial<Activity> = {}): Activity => ({
    ...act("a1", "Stop", 41.89, 12.49),
    ...over,
  });

  // Pasting an override link is the user telling us the generated one was wrong.
  // If we couldn't lift coordinates out of it, the pin is still wrong, and
  // anything built from it (Waze, directions) would keep sending them astray.
  it("flags a stop whose override carries no coordinates", () => {
    expect(hasUnverifiedPin(bare({ map_url: "https://maps.app.goo.gl/aBcDeF" }))).toBe(true);
  });

  it("clears once the override's coordinates repaired the pin", () => {
    expect(
      hasUnverifiedPin(
        bare({ map_url: "https://www.google.com/maps/place/X/@41.8902,12.4922,17z" }),
      ),
    ).toBe(false);
  });

  it("is false for a stop with no override at all", () => {
    expect(hasUnverifiedPin(bare())).toBe(false);
    expect(hasUnverifiedPin(bare({ map_url: "   " }))).toBe(false);
  });
});

describe("map_url override", () => {
  it("wins over the generated coordinate link", () => {
    const pasted = "https://www.google.com/maps/place/Real+Spot/@41.5,12.1,17z";
    const withOverride: Activity = { ...act("a1", "Wrong pin", 41.89, 12.49), map_url: pasted };
    expect(googleMapsPlaceUrl(withOverride)).toBe(pasted);
  });

  // Only an absolute http(s) URL is a real override. A relative-looking value
  // would otherwise resolve against our own origin and navigate back into the
  // app instead of out to a map.
  it("falls back to coordinates for an unsafe, relative or empty override", () => {
    const coordUrl = googleMapsPlaceUrl(act("a1", "Colosseum", 41.89, 12.49));
    for (const bad of [
      "javascript:alert(1)",
      "   ",
      "not a url at all",
      "maps.google.com/?q=1,2",
      "/maps/place/X",
    ]) {
      const activity: Activity = { ...act("a1", "Colosseum", 41.89, 12.49), map_url: bad };
      expect(googleMapsPlaceUrl(activity)).toBe(coordUrl);
    }
  });

  it("still builds directions from coordinates, not the override", () => {
    const from: Activity = {
      ...act("a1", "Start", 41.9, 12.5),
      map_url: "https://maps.app.goo.gl/abc",
    };
    const url = new URL(googleMapsLegUrl(from, act("a2", "End", 41.92, 12.52), "driving"));
    expect(url.searchParams.get("origin")).toBe("41.9,12.5");
  });
});

describe("parseMapUrlCoords", () => {
  it("reads the resolved place coordinates in preference to the viewport centre", () => {
    // !3d/!4d is the place itself; @ is wherever the map happened to be centred.
    expect(
      parseMapUrlCoords(
        "https://www.google.com/maps/place/X/@41.5,12.1,17z/data=!3d41.8902!4d12.4922",
      ),
    ).toEqual({ lat: 41.8902, lng: 12.4922 });
  });

  it.each([
    ["https://www.google.com/maps/place/Colosseo/@41.8902,12.4922,17z", 41.8902, 12.4922],
    ["https://www.google.com/maps/search/?api=1&query=41.8902,12.4922", 41.8902, 12.4922],
    ["https://maps.google.com/?q=-33.8688,151.2093", -33.8688, 151.2093],
    ["https://maps.google.com/?ll=51.5074,-0.1278&z=12", 51.5074, -0.1278],
    ["https://www.google.com/maps?daddr=48.8584,2.2945", 48.8584, 2.2945],
  ])("parses %s", (url, lat, lng) => {
    expect(parseMapUrlCoords(url)).toEqual({ lat, lng });
  });

  it("handles a percent-encoded query", () => {
    expect(
      parseMapUrlCoords("https://www.google.com/maps/search/?api=1&query=41.89%2C12.49"),
    ).toEqual({ lat: 41.89, lng: 12.49 });
  });

  // Short links carry no coordinates — they still work as a link override, the
  // pin just can't be repaired from them.
  it("returns null for shortened links and for nonsense", () => {
    expect(parseMapUrlCoords("https://maps.app.goo.gl/aBcDeF123")).toBeNull();
    expect(parseMapUrlCoords("https://goo.gl/maps/aBcDeF123")).toBeNull();
    expect(parseMapUrlCoords("https://example.com/no-coords-here")).toBeNull();
    expect(parseMapUrlCoords("")).toBeNull();
    expect(parseMapUrlCoords(null)).toBeNull();
  });

  it("rejects number pairs that aren't valid coordinates", () => {
    expect(parseMapUrlCoords("https://www.google.com/maps/@999.5,12.1,17z")).toBeNull();
    expect(parseMapUrlCoords("https://maps.google.com/?q=41.5,900.2")).toBeNull();
  });
});

describe("hasMapLink", () => {
  it("is true with coordinates, with an override, and false with neither", () => {
    const bare: Activity = { id: "a", time: "", title: "T", desc: "", type: "attraction" };
    expect(hasMapLink(act("a1", "X", 1, 2))).toBe(true);
    expect(hasMapLink({ ...bare, map_url: "https://maps.app.goo.gl/x" })).toBe(true);
    expect(hasMapLink(bare)).toBe(false);
  });
});
