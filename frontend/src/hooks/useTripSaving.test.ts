import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TripData } from "../api";
import { DEFAULT_APP_DESIGN } from "../services/appDesign";
import * as store from "../services/tripsStore";
import { AUTOSAVE_DELAY_MS, useTripSaving } from "./useTripSaving";

const auth = vi.hoisted(() => ({
  notify: (() => {}) as (user: { uid: string } | null) => void,
}));
vi.mock("../services/tripsStore", () => ({
  onAuthChange: (callback: (user: { uid: string } | null) => void) => {
    auth.notify = callback;
    callback({ uid: "u1" });
    return () => {};
  },
  saveTrip: vi.fn(),
  TripConflictError: class extends Error {
    constructor(readonly reason: "changed" | "deleted") {
      super(reason);
    }
  },
}));

const trip = (title: string): TripData => ({
  title,
  dates: "",
  days: [{ dayNum: 1, activities: [] }],
});

function setup(options: { tripId?: string | null; isSafe?: boolean } = {}) {
  const { tripId = "t1", isSafe = true } = options;
  const { result } = renderHook(() => {
    const [tripData, setTripData] = useState(trip("Rome"));
    return { tripData, setTripData, ...useTripSaving(tripData, setTripData, DEFAULT_APP_DESIGN) };
  });
  act(() =>
    result.current.startEditing({
      trip: trip("Rome"),
      appDesign: DEFAULT_APP_DESIGN,
      tripId,
      isSafe,
    }),
  );
  const edit = (title: string) => act(() => result.current.setTripData(trip(title)));
  const wait = (ms = AUTOSAVE_DELAY_MS) => act(() => vi.advanceTimersByTimeAsync(ms));
  return { result, edit, wait };
}

const savedTitles = () => vi.mocked(store.saveTrip).mock.calls.map(([saved]) => saved.title);

describe("useTripSaving", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(store.saveTrip)
      .mockReset()
      .mockImplementation(async (_trip, options) => options?.tripId ?? "new-id");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("autosave", () => {
    it("saves once, after the edits settle, into the same trip", async () => {
      const { result, edit, wait } = setup();
      expect(result.current.status).toBe("saved");
      edit("Rome 1");
      await wait(AUTOSAVE_DELAY_MS - 1);
      edit("Rome 2");
      expect(result.current.status).toBe("pending");
      await wait();
      expect(savedTitles()).toEqual(["Rome 2"]);
      expect(vi.mocked(store.saveTrip).mock.calls[0]?.[1]).toMatchObject({ tripId: "t1" });
      expect(result.current.status).toBe("saved");
      await wait(60_000);
      expect(savedTitles()).toHaveLength(1);
    });

    it("saves again an edit made while a save was running", async () => {
      const { result, edit, wait } = setup();
      let finish: (id: string) => void = () => {};
      vi.mocked(store.saveTrip).mockImplementationOnce(() => new Promise((r) => (finish = r)));
      edit("Rome 1");
      await wait();
      edit("Rome 2");
      await act(async () => finish("t1"));
      expect(result.current.status).toBe("pending");
      await wait();
      expect(savedTitles()).toEqual(["Rome 1", "Rome 2"]);
    });

    it("never saves on its own a trip the user has not saved yet", async () => {
      const { result, edit, wait } = setup({ tripId: null });
      edit("Rome 1");
      await wait(60_000);
      expect(store.saveTrip).not.toHaveBeenCalled();
      expect(result.current).toMatchObject({ status: "local", hasUnsavedChanges: true });
    });

    it("saves at once when the page is hidden", async () => {
      const { edit } = setup();
      edit("Rome 1");
      const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      await act(async () => document.dispatchEvent(new Event("visibilitychange")));
      expect(savedTitles()).toEqual(["Rome 1"]);
      visibility.mockRestore();
    });

    it("waits for a sign-in, then saves", async () => {
      const { result, edit, wait } = setup();
      act(() => auth.notify(null));
      edit("Rome 1");
      await wait();
      expect(result.current.status).toBe("signedOut");
      expect(store.saveTrip).not.toHaveBeenCalled();
      act(() => auth.notify({ uid: "u1" }));
      await wait();
      expect(savedTitles()).toEqual(["Rome 1"]);
    });

    it.each([
      ["the next edit", (edit: (title: string) => void) => edit("Rome 2")],
      ["coming back online", () => act(() => window.dispatchEvent(new Event("online")))],
    ])("stops after a failure until %s", async (_name, recover) => {
      const { result, edit, wait } = setup();
      vi.mocked(store.saveTrip).mockRejectedValueOnce(new Error("offline"));
      edit("Rome 1");
      await wait(60_000);
      expect(result.current.status).toBe("failed");
      expect(savedTitles()).toHaveLength(1);
      recover(edit);
      await wait();
      expect(savedTitles()).toHaveLength(2);
      expect(result.current.status).toBe("saved");
    });

    it("stops on a conflict, and saving a copy moves on to the copy", async () => {
      const { result, edit, wait } = setup();
      vi.mocked(store.saveTrip).mockRejectedValueOnce(new store.TripConflictError("changed"));
      edit("Rome 1");
      await wait();
      edit("Rome 2");
      await wait(60_000);
      expect(result.current.conflict?.reason).toBe("changed");
      expect(savedTitles()).toHaveLength(1);
      await act(async () => void (await result.current.save({ asCopy: true, title: "Copy" })));
      expect(vi.mocked(store.saveTrip).mock.calls[1]?.[1]?.tripId).toBeUndefined();
      expect(result.current).toMatchObject({ tripId: "new-id", status: "saved", conflict: null });
      expect(result.current.tripData.title).toBe("Copy");
    });
  });

  it("does not give a trip opened during a save the old trip's id", async () => {
    const { result, edit, wait } = setup();
    let finish: (id: string) => void = () => {};
    vi.mocked(store.saveTrip).mockImplementationOnce(() => new Promise((r) => (finish = r)));
    edit("Rome 1");
    await wait();
    act(() => {
      result.current.setTripData(trip("Paris"));
      result.current.startEditing({
        trip: trip("Paris"),
        appDesign: DEFAULT_APP_DESIGN,
        tripId: null,
        isSafe: false,
      });
    });
    await act(async () => finish("t1"));
    expect(result.current).toMatchObject({ tripId: null, status: "local" });
  });

  it("keeps the trip on screen but forgets its id when detached", async () => {
    const { result, wait } = setup();
    act(() => result.current.detach());
    await wait(60_000);
    expect(result.current).toMatchObject({ tripId: null, hasUnsavedChanges: true });
    expect(store.saveTrip).not.toHaveBeenCalled();
  });
});
