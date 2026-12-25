import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const COLOSSEUM = {
  lat: "41.8902",
  lon: "12.4922",
  name: "Colosseum",
  display_name: "Colosseum, Rome, Italy",
};

describe("searchPlaces", () => {
  const fetchMock = vi.fn();
  const reply = (body: unknown, status = 200) =>
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(body), { status }));
  // The cache and the rate limit live in the module, so each test gets a new one.
  const load = async () => {
    vi.resetModules();
    return import("./placeSearch");
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("asks in the user's language and returns the places found", async () => {
    reply([COLOSSEUM]);
    const { searchPlaces } = await load();

    await expect(searchPlaces(" קולוסיאום ", "he")).resolves.toEqual([
      {
        name: "Colosseum",
        address: "Colosseum, Rome, Italy",
        mapName: "Colosseum, Rome, Italy",
        coords: { lat: 41.8902, lng: 12.4922 },
      },
    ]);
    const params = new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(params.get("q")).toBe("קולוסיאום");
    expect(params.get("accept-language")).toBe("he");
  });

  it("names a place by its street, city and country, for other map apps", async () => {
    const address = { road: "Via Roma", house_number: "5", town: "Assisi", country: "Italy" };
    reply([{ ...COLOSSEUM, name: "Bar", address }]);
    const { searchPlaces } = await load();
    const [place] = await searchPlaces("bar", "en");
    expect(place.mapName).toBe("Bar, Via Roma 5, Assisi, Italy");
  });

  it("looks only around the given spot when asked to", async () => {
    reply([]);
    const { searchPlaces } = await load();
    await searchPlaces("bar", "en", { lat: 41, lng: 12 });
    const params = new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(params.get("viewbox")).toBe("11.75,40.75,12.25,41.25");
    expect(params.get("bounded")).toBe("1");
  });

  it.each([
    ["has no name", { ...COLOSSEUM, name: "" }, ["Colosseum"]],
    ["is off the globe", { ...COLOSSEUM, lat: "123" }, []],
    ["has no coordinates", { ...COLOSSEUM, lat: "" }, []],
    ["isn't an object", "nope", []],
  ])("handles a result that %s", async (_name, result, expected) => {
    reply([result]);
    const { searchPlaces } = await load();
    expect((await searchPlaces("x", "en")).map((place) => place.name)).toEqual(expected);
  });

  it.each([
    ["refuses the request", () => reply({}, 429)],
    ["replies with something else", () => reply({ error: "x" })],
    ["is unreachable", () => fetchMock.mockRejectedValue(new TypeError("Failed to fetch"))],
  ])("throws PlaceSearchError when the server %s", async (_name, arrange) => {
    arrange();
    const { searchPlaces, PlaceSearchError } = await load();
    await expect(searchPlaces("x", "en")).rejects.toBeInstanceOf(PlaceSearchError);
  });

  it("answers a repeated search from memory", async () => {
    reply([COLOSSEUM]);
    const { searchPlaces } = await load();
    await searchPlaces("Rome", "en");
    await searchPlaces("Rome", "en");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("sends at most one request a second", async () => {
    reply([]);
    const { searchPlaces } = await load();
    const searches = Promise.all([searchPlaces("a", "en"), searchPlaces("b", "en")]);

    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await searches;
  });
});
