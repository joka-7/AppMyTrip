import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useState } from "react";
import { useTripEditing } from "./useTripEditing";
import type { Activity, Expense, TripData } from "../api";
import { EMPTY_MONEY } from "../services/tripMoney";
import * as tripEnhance from "../services/tripEnhance";

vi.mock("../services/tripEnhance", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/tripEnhance")>();
  return {
    ...actual,
    enhanceActivities: vi.fn(async () => new Map()),
  };
});

const baseTrip = (): TripData => ({
  title: "T",
  dates: "Mon - Wed",
  days: [{ dayNum: 1, activities: [] }],
});

describe("useTripEditing", () => {
  beforeEach(() => {
    vi.mocked(tripEnhance.enhanceActivities).mockResolvedValue(new Map());
  });

  it("updates, adds, and deletes activities through the shared setters", async () => {
    const { result } = renderHook(() => {
      const [trip, setTrip] = useState(baseTrip());
      const editing = useTripEditing(trip, setTrip, { prices: true });
      return { trip, ...editing };
    });

    const activity: Activity = {
      id: "a1",
      time: "10:00",
      title: "Museum",
      desc: "",
      type: "attraction",
    };

    await act(async () => {
      await result.current.handleAddActivity(0, activity);
    });
    expect(result.current.trip.days[0].activities).toHaveLength(1);
    expect(tripEnhance.enhanceActivities).toHaveBeenCalled();

    act(() => {
      result.current.handleUpdateActivity(0, "a1", { title: "Gallery" });
    });
    expect(result.current.trip.days[0].activities[0].title).toBe("Gallery");

    act(() => {
      result.current.handleDeleteActivity(0, "a1");
    });
    expect(result.current.trip.days[0].activities).toHaveLength(0);
  });

  it("adds, deletes, and moves days, keeping dayNum a gapless sequence", () => {
    const { result } = renderHook(() => {
      const [trip, setTrip] = useState<TripData>({
        title: "T",
        dates: "Mon - Wed",
        days: [
          {
            dayNum: 1,
            activities: [{ id: "a1", time: "", title: "Day 1", desc: "", type: "food" }],
          },
          { dayNum: 2, activities: [] },
          { dayNum: 3, activities: [] },
        ],
      });
      const editing = useTripEditing(trip, setTrip, {});
      return { trip, ...editing };
    });

    act(() => {
      result.current.handleAddDay();
    });
    expect(result.current.trip.days).toHaveLength(4);
    expect(result.current.trip.days.map((d) => d.dayNum)).toEqual([1, 2, 3, 4]);

    // Move the original day 1 (with its activity) to the end.
    act(() => {
      result.current.handleMoveDay(0, 3);
    });
    expect(result.current.trip.days.map((d) => d.dayNum)).toEqual([1, 2, 3, 4]);
    expect(result.current.trip.days[3].activities[0]?.title).toBe("Day 1");
    expect(result.current.trip.days[0].activities).toHaveLength(0);

    act(() => {
      result.current.handleDeleteDay(0);
    });
    expect(result.current.trip.days).toHaveLength(3);
    expect(result.current.trip.days.map((d) => d.dayNum)).toEqual([1, 2, 3]);
    // The day that carried the activity (formerly last) is now last again.
    expect(result.current.trip.days[2].activities[0]?.title).toBe("Day 1");
  });

  it("ignores out-of-range handleMoveDay calls", () => {
    const { result } = renderHook(() => {
      const [trip, setTrip] = useState(baseTrip());
      const editing = useTripEditing(trip, setTrip, {});
      return { trip, ...editing };
    });

    act(() => {
      result.current.handleMoveDay(0, 5);
    });
    expect(result.current.trip.days).toEqual(baseTrip().days);
  });

  it("refreshes startWeekday when dates change", () => {
    const { result } = renderHook(() => {
      const [trip, setTrip] = useState(baseTrip());
      const editing = useTripEditing(trip, setTrip, {});
      return { trip, ...editing };
    });

    act(() => {
      result.current.handleUpdateTrip({ dates: "2026-07-20 - 2026-07-22" });
    });
    expect(result.current.trip.dates).toContain("2026-07-20");
    expect(result.current.trip.startWeekday).toBe(1); // Monday
  });

  it("merges enhancement results by id without clobbering later edits to other activities", async () => {
    vi.mocked(tripEnhance.enhanceActivities).mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return new Map([
        [
          "a1",
          {
            id: "a1",
            time: "10:00",
            title: "Museum",
            desc: "enhanced",
            type: "attraction",
            price: 12,
          },
        ],
      ]);
    });

    const { result } = renderHook(() => {
      const [trip, setTrip] = useState<TripData>({
        ...baseTrip(),
        days: [
          {
            dayNum: 1,
            activities: [
              {
                id: "keep",
                time: "09:00",
                title: "Keep me",
                desc: "",
                type: "food",
              },
            ],
          },
        ],
      });
      const editing = useTripEditing(trip, setTrip, { prices: true });
      return { trip, ...editing };
    });

    const addPromise = act(async () => {
      await result.current.handleAddActivity(0, {
        id: "a1",
        time: "10:00",
        title: "Museum",
        desc: "",
        type: "attraction",
      });
    });

    act(() => {
      result.current.handleDeleteActivity(0, "keep");
    });

    await addPromise;
    await waitFor(() => {
      const activities = result.current.trip.days[0].activities;
      expect(activities.map((a) => a.id)).toEqual(["a1"]);
      expect(activities[0]?.price).toBe(12);
    });
  });
});

describe("useTripEditing checklists", () => {
  function renderChecklistEditing() {
    return renderHook(() => {
      const [trip, setTrip] = useState<TripData>({
        title: "T",
        dates: "Mon - Wed",
        days: [
          { dayNum: 1, activities: [] },
          { dayNum: 2, activities: [] },
        ],
      });
      const editing = useTripEditing(trip, setTrip, {});
      return { trip, ...editing };
    });
  }

  it("adds trip-wide items with a null target and day items by index", () => {
    const { result } = renderChecklistEditing();

    act(() => result.current.handleAddChecklistItem(null, "Passport"));
    act(() => result.current.handleAddChecklistItem(1, "Swimsuit"));

    expect(result.current.trip.checklist?.map((i) => i.text)).toEqual(["Passport"]);
    expect(result.current.trip.days[0].checklist ?? []).toEqual([]);
    expect(result.current.trip.days[1].checklist?.map((i) => i.text)).toEqual(["Swimsuit"]);
  });

  it("trims text and ignores a blank item", () => {
    const { result } = renderChecklistEditing();

    act(() => result.current.handleAddChecklistItem(null, "  Charger  "));
    act(() => result.current.handleAddChecklistItem(null, "   "));

    expect(result.current.trip.checklist?.map((i) => i.text)).toEqual(["Charger"]);
  });

  it("updates and deletes an item without touching the other list", () => {
    const { result } = renderChecklistEditing();

    act(() => result.current.handleAddChecklistItem(null, "Passport"));
    act(() => result.current.handleAddChecklistItem(0, "Boots"));
    const tripItemId = result.current.trip.checklist![0].id;
    const dayItemId = result.current.trip.days[0].checklist![0].id;

    act(() =>
      result.current.handleUpdateChecklistItem(0, dayItemId, {
        text: "Trail shoes",
        bringer: " Dana ",
      }),
    );
    expect(result.current.trip.days[0].checklist?.[0]).toMatchObject({
      text: "Trail shoes",
      bringer: "Dana",
    });
    expect(result.current.trip.checklist?.[0].text).toBe("Passport");

    act(() => result.current.handleDeleteChecklistItem(null, tripItemId));
    expect(result.current.trip.checklist).toEqual([]);
    expect(result.current.trip.days[0].checklist).toHaveLength(1);
  });

  it("gives every item a distinct id so ticks can key off it", () => {
    const { result } = renderChecklistEditing();

    act(() => result.current.handleAddChecklistItem(null, "One"));
    act(() => result.current.handleAddChecklistItem(null, "Two"));

    const [first, second] = result.current.trip.checklist!;
    expect(first.id).not.toBe(second.id);
  });
});

describe("useTripEditing arranging and undo", () => {
  const stop = (id: string, time = ""): Activity => ({
    id,
    time,
    title: `Stop ${id}`,
    desc: "",
    type: "food",
  });

  const expense = (id: string): Expense => ({
    id,
    title: id,
    amount: 1,
    currency: "₪",
    category: "food",
    dayNum: null,
    paidBy: null,
    sharedBy: [],
  });

  function renderEditing() {
    return renderHook(() => {
      const [trip, setTrip] = useState<TripData>({
        title: "T",
        dates: "",
        days: [
          { dayNum: 1, activities: [stop("a", "09:00"), stop("b", "12:00"), stop("c", "18:00")] },
          { dayNum: 2, activities: [stop("d", "10:00"), stop("e", "20:00")] },
        ],
        checklist: [
          { id: "i1", text: "Passport" },
          { id: "i2", text: "Charger" },
        ],
        money: { ...EMPTY_MONEY, expenses: [expense("e1"), expense("e2")] },
      });
      return { trip, ...useTripEditing(trip, setTrip, {}) };
    });
  }
  const order = (trip: TripData) =>
    trip.days.map((d) => d.activities.map((a) => a.id).join("")).join("|");

  afterEach(() => vi.useRealTimers());

  it.each([
    ["between timed stops", "15:30", "abnc|de"],
    ["last when it has no time", "", "abcn|de"],
    ["first when it is the earliest", "07:00", "nabc|de"],
    ["after a stop at the same time", "12:00", "abnc|de"],
  ])("adds a new activity %s", async (_name, time, expected) => {
    const { result } = renderEditing();
    await act(async () => result.current.handleAddActivity(0, stop("n", time)));
    expect(order(result.current.trip)).toBe(expected);
  });

  it.each<[string, Parameters<ReturnType<typeof useTripEditing>["handleMoveActivity"]>, string]>([
    ["down within the day", [0, "a", 0, 1], "bac|de"],
    ["up within the day", [0, "c", 0, 1], "acb|de"],
    ["to another day, by its time", [0, "b", 1], "ac|dbe"],
    ["nowhere when the day doesn't exist", [0, "b", 7], "abc|de"],
    ["nowhere when the activity is gone", [0, "zz", 1], "abc|de"],
  ])("moves an activity %s", (_name, args, expected) => {
    const { result } = renderEditing();
    act(() => result.current.handleMoveActivity(...args));
    expect(order(result.current.trip)).toBe(expected);
  });

  it.each<[string, (editing: ReturnType<typeof useTripEditing>) => void]>([
    ["activityDeleted", (e) => e.handleDeleteActivity(0, "b")],
    ["activityMoved", (e) => e.handleMoveActivity(0, "b", 1)],
    ["dayDeleted", (e) => e.handleDeleteDay(0)],
    ["checklistItemDeleted", (e) => e.handleDeleteChecklistItem(null, "i1")],
    ["expenseDeleted", (e) => e.handleDeleteExpense("e1")],
  ])("undoes %s, restoring the original trip", (kind, edit) => {
    const { result } = renderEditing();
    const original = result.current.trip;

    act(() => edit(result.current));
    expect(result.current.trip).not.toEqual(original);
    expect(result.current.undo?.kind).toBe(kind);
    act(() => result.current.handleUndo());

    expect(result.current.trip).toEqual(original);
    expect(result.current.undo).toBeNull();
  });

  it("keeps edits made between the delete and the undo", () => {
    const { result } = renderEditing();
    act(() => result.current.handleDeleteActivity(0, "b"));
    act(() => result.current.handleUpdateActivity(0, "a", { title: "Renamed" }));
    act(() => result.current.handleUndo());
    expect(order(result.current.trip)).toBe("abc|de");
    expect(result.current.trip.days[0].activities[0].title).toBe("Renamed");
  });

  it("drops the undo once days are reordered or time runs out", () => {
    vi.useFakeTimers();
    const { result } = renderEditing();
    act(() => result.current.handleDeleteActivity(0, "b"));
    act(() => result.current.handleMoveDay(0, 1));
    expect(result.current.undo).toBeNull();

    act(() => result.current.handleDeleteActivity(0, "d"));
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current.undo).toBeNull();
  });
});
