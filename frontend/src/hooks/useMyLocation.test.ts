import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMyLocation } from "./useMyLocation";

function fakeGeolocation() {
  const watchPosition = vi.fn<Geolocation["watchPosition"]>(() => 7);
  const geolocation = { watchPosition, clearWatch: vi.fn() };
  vi.stubGlobal("navigator", { geolocation });
  const report = (fix: unknown) =>
    act(() => watchPosition.mock.calls[0][0](fix as GeolocationPosition));
  const fail = (error: unknown) =>
    act(() => watchPosition.mock.calls[0][1]?.(error as GeolocationPositionError));
  return { geolocation, report, fail };
}

const FIX = { coords: { latitude: 41.9, longitude: 12.5, accuracy: 20 } };
const failure = (code: number) => ({ code, PERMISSION_DENIED: 1 });

describe("useMyLocation", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for the location only once started, and stops watching on stop", () => {
    const { geolocation, report } = fakeGeolocation();
    const { result } = renderHook(() => useMyLocation());
    expect(geolocation.watchPosition).not.toHaveBeenCalled();

    act(() => result.current.start());
    expect(result.current.location.status).toBe("locating");
    report(FIX);
    expect(result.current.location).toEqual({
      status: "on",
      position: { lat: 41.9, lng: 12.5 },
      accuracyMeters: 20,
    });

    act(() => result.current.stop());
    expect(result.current.location.status).toBe("off");
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
  });

  it("stops watching when the map is left", () => {
    const { geolocation } = fakeGeolocation();
    const { result, unmount } = renderHook(() => useMyLocation());
    act(() => result.current.start());
    unmount();
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
  });

  it("keeps the last spot through a lost signal, but not through a refusal", () => {
    const { report, fail } = fakeGeolocation();
    const { result } = renderHook(() => useMyLocation());
    act(() => result.current.start());
    report(FIX);
    fail(failure(3));
    expect(result.current.location.status).toBe("on");
    fail(failure(1));
    expect(result.current.location.status).toBe("denied");
  });

  it("says so when the device has no location", () => {
    vi.stubGlobal("navigator", {});
    const { result } = renderHook(() => useMyLocation());
    act(() => result.current.start());
    expect(result.current.location.status).toBe("unavailable");
  });
});
