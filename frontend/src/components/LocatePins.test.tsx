import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Activity } from "../api";
import { type Pin, findPin } from "../services/placePins";
import LocatePins from "./LocatePins";

vi.mock("../services/placePins", async (original) => ({
  ...(await original<typeof import("../services/placePins")>()),
  findPin: vi.fn(),
}));
const find = vi.mocked(findPin);

const guess = (id: string, title: string): Activity => ({
  id,
  time: "",
  title,
  desc: "",
  type: "attraction",
  map_coordinates: { lat: 1, lng: 1 },
});
const FOUND: Pin = {
  map_coordinates: { lat: 2, lng: 2 },
  place_name: "Museum, Rome, Italy",
  pin_confirmed: true,
};

function setup(activities: Activity[]) {
  const onUpdateActivity = vi.fn();
  const view = render(
    <LocatePins
      activities={activities}
      tripMeta={{ title: "Rome", dates: "" }}
      onUpdateActivity={onUpdateActivity}
    />,
  );
  return { ...view, onUpdateActivity };
}
const start = () => fireEvent.click(screen.getByRole("button", { name: "מציאת המיקום המדויק" }));

beforeEach(() => {
  localStorage.clear();
  find.mockReset();
});

describe("LocatePins", () => {
  it("corrects what it finds, names what it doesn't, and can be undone", async () => {
    find.mockResolvedValueOnce(FOUND).mockResolvedValueOnce(null);
    const { onUpdateActivity } = setup([guess("m", "Museum"), guess("d", "Dinner")]);
    start();
    expect(await screen.findByText(/עודכנו 1 מיקומים.*Dinner/)).toBeInTheDocument();
    expect(onUpdateActivity.mock.calls).toEqual([["m", FOUND]]);

    fireEvent.click(screen.getByRole("button", { name: "ביטול השינוי" }));
    expect(onUpdateActivity).toHaveBeenLastCalledWith(
      "m",
      expect.objectContaining({ map_coordinates: { lat: 1, lng: 1 }, pin_confirmed: undefined }),
    );
  });

  it("stops and says so when the search fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    find.mockRejectedValue(new Error("offline"));
    setup([guess("m", "Museum"), guess("d", "Dinner")]);
    start();
    expect(await screen.findByText(/החיפוש נעצר באמצע/)).toBeInTheDocument();
    expect(find).toHaveBeenCalledTimes(1);
  });

  it("isn't shown when every pin is confirmed", () => {
    const { container } = setup([{ ...guess("m", "Museum"), pin_confirmed: true }]);
    expect(container).toBeEmptyDOMElement();
  });
});
