import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import BuilderStep4 from "./BuilderStep4";
import * as trips from "../services/tripsStore";
import type { TripData } from "../api";
import { DEFAULT_APP_DESIGN } from "../services/appDesign";

vi.mock("../services/tripsStore", () => ({
  getCurrentSession: vi.fn(),
  signInWithGoogle: vi.fn(),
  shareTrip: vi.fn(),
}));

const trip: TripData = { title: "Design Trip", dates: "Mon", days: [] };

describe("BuilderStep4", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("renders design controls and deploys a new trip", async () => {
    vi.mocked(trips.getCurrentSession).mockReturnValue({
      uid: "u1",
      email: "a@b.com",
      displayName: "A",
    });
    vi.mocked(trips.shareTrip).mockResolvedValue("https://example.com/?shared=trip-9");
    const onSave = vi.fn(async () => "trip-9");

    render(
      <BuilderStep4
        appDesign={DEFAULT_APP_DESIGN}
        onChangeAppDesign={vi.fn()}
        tripData={trip}
        onUpdateTrip={vi.fn()}
        tripId={null}
        onSave={onSave}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText(/שלב אחרון: עיצוב האפליקציה/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /שגר למכשיר/ }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Design Trip", stage: "final" }),
      );
      expect(trips.shareTrip).toHaveBeenCalledWith("trip-9", trip, DEFAULT_APP_DESIGN, undefined);
    });
    await waitFor(() => {
      expect(screen.getByDisplayValue("https://example.com/?shared=trip-9")).toBeInTheDocument();
    });
  });

  it("calls onBack when the back button is pressed", () => {
    const onBack = vi.fn();
    render(
      <BuilderStep4
        appDesign={DEFAULT_APP_DESIGN}
        onChangeAppDesign={vi.fn()}
        tripData={trip}
        onUpdateTrip={vi.fn()}
        tripId={null}
        onSave={vi.fn()}
        onBack={onBack}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "חזרה" }));
    expect(onBack).toHaveBeenCalled();
  });
});
