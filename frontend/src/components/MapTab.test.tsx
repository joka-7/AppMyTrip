import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Activity, TripData } from "../api";
import MapTab from "./MapTab";

// Leaflet draws lines and circles in SVG, which jsdom has no renderer for.
vi.mock("./MyLocationLayer", () => ({ default: () => null }));

const stop = (title: string, lat: number): Activity => ({
  id: title,
  time: "",
  title,
  desc: "",
  type: "food",
  map_coordinates: { lat, lng: 12.5 },
});

const trip: TripData = {
  title: "Rome",
  dates: "",
  days: [
    { dayNum: 1, activities: [stop("Cafe", 41.9)] },
    { dayNum: 2, activities: [stop("Museum", 41.92), stop("Park", 41.95)] },
  ],
};

function setup() {
  const watchPosition = vi.fn<Geolocation["watchPosition"]>(() => 1);
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition, clearWatch: vi.fn() },
  });
  const onSelectDay = vi.fn();
  const { container } = render(
    <MapTab
      tripData={trip}
      dayIndex={0}
      onSelectDay={onSelectDay}
      mapTileStyle="streets"
      showRoutes={false}
    />,
  );
  return {
    onSelectDay,
    watchPosition,
    pins: () => container.querySelectorAll(".leaflet-marker-icon").length,
  };
}

describe("MapTab", () => {
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(navigator, "geolocation");
  });

  it("switches from the day's stops to the whole trip, and back into one day", () => {
    const { pins, onSelectDay } = setup();
    expect(pins()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "כל הטיול" }));
    expect(pins()).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: "פתיחת המפה של יום 2" }));
    expect(onSelectDay).toHaveBeenCalledWith(1);
    expect(pins()).toBe(1);
  });

  it("lists the closest stops only after the traveller asks where they are", () => {
    const { watchPosition } = setup();
    expect(watchPosition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "איפה אני?" }));
    act(() =>
      watchPosition.mock.calls[0][0]({
        coords: { latitude: 41.949, longitude: 12.5, accuracy: 10 },
      } as GeolocationPosition),
    );
    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      expect.stringMatching(/^Park110/),
      expect.stringMatching(/^Museum3\.2/),
      expect.stringMatching(/^Cafe5\.4/),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "הפסקת הצגת המיקום שלי" }));
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("explains what to do when location access is refused", () => {
    const { watchPosition } = setup();
    fireEvent.click(screen.getByRole("button", { name: "איפה אני?" }));
    act(() =>
      watchPosition.mock.calls[0][1]?.({
        code: 1,
        PERMISSION_DENIED: 1,
      } as GeolocationPositionError),
    );
    expect(screen.getByRole("status")).toHaveTextContent("אין הרשאה למיקום");
  });
});
