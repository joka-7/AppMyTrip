import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type {
  Activity,
  ChecklistItem,
  EnhanceOptions,
  Expense,
  TripData,
  TripDay,
  TripMoney,
} from "../api";
import type { ChecklistItemEdit, ChecklistTarget } from "../components/ChecklistPanel";
import { tripStartWeekdayIndex } from "../services/hebrewDate";
import { parseActivityStartTime } from "../services/icsExport";
import { newActivityId } from "../services/id";
import { normalizeTripForLoad } from "../services/normalizeTrip";
import { enhanceActivities, mergeEnhancedActivities } from "../services/tripEnhance";
import { translate } from "../i18n/store";
import { EMPTY_MONEY, EXPENSE_CATEGORY_LABEL_KEYS } from "../services/tripMoney";

type TripUpdater = Dispatch<SetStateAction<TripData>>;

/** Keeps `dayNum` equal to `index + 1` after an add/delete/reorder — day tabs,
 * the print view, and `icsExport`'s calendar-date math all key off `dayNum`
 * being a gapless 1..N sequence matching array order. */
function renumberDays(days: TripDay[]): TripDay[] {
  return days.map((d, idx) => (d.dayNum === idx + 1 ? d : { ...d, dayNum: idx + 1 }));
}

function insertAt<T>(items: T[], index: number, item: T): T[] {
  return [...items.slice(0, index), item, ...items.slice(index)];
}

/** Adds `activity` before the first one that starts later, or last when it has no start time. */
function insertByTime(activities: Activity[], activity: Activity): Activity[] {
  const minutes = (a: Activity) => {
    const start = parseActivityStartTime(a.time ?? "");
    return start && start.hours * 60 + start.minutes;
  };
  const added = minutes(activity);
  const laterIndex =
    added === null
      ? -1
      : activities.findIndex((a) => {
          const existing = minutes(a);
          return existing !== null && existing > added;
        });
  return laterIndex === -1 ? [...activities, activity] : insertAt(activities, laterIndex, activity);
}

const UNDO_VISIBLE_MS = 10_000;

/** The last destructive edit, and how to reverse it on whatever the trip looks like by then. */
export interface TripUndo {
  kind:
    "activityDeleted" | "activityMoved" | "dayDeleted" | "checklistItemDeleted" | "expenseDeleted";
  /** The deleted/moved thing's name, or the day's number for `dayDeleted`. */
  name: string;
  restore: (trip: TripData) => TripData;
}

/**
 * Shared activity/trip mutation handlers used by both the builder preview and
 * the shared-trip viewer — keeps the enhance-on-add race-safe pattern in one
 * place instead of duplicating ~100 lines across App.tsx.
 */
export function useTripEditing(
  trip: TripData,
  setTrip: TripUpdater,
  enhanceOptions: EnhanceOptions,
) {
  const [undo, setUndo] = useState<TripUndo | null>(null);
  const dismissUndo = useCallback(() => setUndo(null), []);

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(dismissUndo, UNDO_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [undo, dismissUndo]);

  const handleUndo = () => {
    if (!undo) return;
    setTrip(undo.restore);
    setUndo(null);
  };

  const handleUpdateActivity = useCallback(
    (dayIndex: number, activityId: string, patch: Partial<Activity>) => {
      setTrip((prev) => ({
        ...prev,
        days: prev.days.map((d, idx) =>
          idx !== dayIndex
            ? d
            : {
                ...d,
                activities: d.activities.map((a) => (a.id === activityId ? { ...a, ...patch } : a)),
              },
        ),
      }));
    },
    [setTrip],
  );

  const handleAddActivity = useCallback(
    async (dayIndex: number, activity: Activity) => {
      // Applied immediately via a functional update — safe against whatever
      // else happens to the trip while the enhancement call below is in flight.
      setTrip((prev) =>
        normalizeTripForLoad({
          ...prev,
          days: prev.days.map((d, idx) =>
            idx !== dayIndex ? d : { ...d, activities: insertByTime(d.activities, activity) },
          ),
        }),
      );
      const enhancedById = await enhanceActivities([activity], trip, enhanceOptions);
      if (enhancedById.size === 0) return;
      // Patches by id into whatever the trip looks like *now* — not a snapshot
      // captured before the await — so edits made in the meantime survive.
      setTrip((prev) => normalizeTripForLoad(mergeEnhancedActivities(prev, enhancedById)));
    },
    [trip, setTrip, enhanceOptions],
  );

  const handleDeleteActivity = useCallback(
    (dayIndex: number, activityId: string) => {
      const activities = trip.days[dayIndex]?.activities ?? [];
      const position = activities.findIndex((a) => a.id === activityId);
      const deleted = activities[position];
      if (!deleted) return;
      setUndo({
        kind: "activityDeleted",
        name: deleted.title,
        restore: (current) => ({
          ...current,
          days: current.days.map((d, idx) =>
            idx !== dayIndex ? d : { ...d, activities: insertAt(d.activities, position, deleted) },
          ),
        }),
      });
      setTrip((prev) => ({
        ...prev,
        days: prev.days.map((d, idx) =>
          idx !== dayIndex
            ? d
            : { ...d, activities: d.activities.filter((a) => a.id !== activityId) },
        ),
      }));
    },
    [trip, setTrip],
  );

  /** Moves an activity to `toIndex` in day `toDay`; without `toIndex` it lands by its start time. */
  const handleMoveActivity = useCallback(
    (fromDay: number, activityId: string, toDay: number, toIndex?: number) => {
      const move = (current: TripData, from: number, to: number, index?: number): TripData => {
        const moved = current.days[from]?.activities.find((a) => a.id === activityId);
        if (!moved || !current.days[to]) return current;
        return {
          ...current,
          days: current.days.map((d, idx) => {
            if (idx !== from && idx !== to) return d;
            const others = d.activities.filter((a) => a.id !== activityId);
            if (idx !== to) return { ...d, activities: others };
            return {
              ...d,
              activities:
                index === undefined
                  ? insertByTime(others, moved)
                  : insertAt(others, Math.max(0, index), moved),
            };
          }),
        };
      };
      const activities = trip.days[fromDay]?.activities ?? [];
      const position = activities.findIndex((a) => a.id === activityId);
      if (fromDay !== toDay && activities[position] && trip.days[toDay]) {
        setUndo({
          kind: "activityMoved",
          name: activities[position].title,
          restore: (current) => move(current, toDay, fromDay, position),
        });
      }
      setTrip((prev) => move(prev, fromDay, toDay, toIndex));
    },
    [trip, setTrip],
  );

  const handleUpdateTrip = useCallback(
    (patch: Partial<Pick<TripData, "title" | "dates" | "photo_album_url">>) => {
      setTrip((prev) => {
        const next = { ...prev, ...patch };
        if (patch.dates !== undefined) {
          next.startWeekday = tripStartWeekdayIndex(patch.dates);
        }
        return next;
      });
    },
    [setTrip],
  );

  const handleAddDay = useCallback(() => {
    setTrip((prev) => ({
      ...prev,
      days: [...prev.days, { dayNum: prev.days.length + 1, activities: [] }],
    }));
  }, [setTrip]);

  const handleDeleteDay = useCallback(
    (dayIndex: number) => {
      const deleted = trip.days[dayIndex];
      if (!deleted) return;
      setUndo({
        kind: "dayDeleted",
        name: String(deleted.dayNum),
        restore: (current) => ({
          ...current,
          days: renumberDays(insertAt(current.days, dayIndex, deleted)),
        }),
      });
      setTrip((prev) => ({
        ...prev,
        days: renumberDays(prev.days.filter((_, idx) => idx !== dayIndex)),
      }));
    },
    [trip, setTrip],
  );

  /** Moves the day at `fromIndex` to `toIndex`, shifting the days in between —
   * covers "move earlier/later" (adjacent index) and "move to start/end"
   * (index 0 / last index) with one primitive. */
  const handleMoveDay = useCallback(
    (fromIndex: number, toIndex: number) => {
      // A pending undo points at days by index, which is about to change.
      setUndo(null);
      setTrip((prev) => {
        if (
          fromIndex === toIndex ||
          fromIndex < 0 ||
          fromIndex >= prev.days.length ||
          toIndex < 0 ||
          toIndex >= prev.days.length
        ) {
          return prev;
        }
        const days = [...prev.days];
        const [moved] = days.splice(fromIndex, 1);
        days.splice(toIndex, 0, moved);
        return { ...prev, days: renumberDays(days) };
      });
    },
    [setTrip],
  );

  // Checklist edits. `target` is a day index, or null for the trip-wide list —
  // the two live on different objects (TripDay.checklist / TripData.checklist)
  // but are the same edit from the user's point of view, so one set of handlers
  // covers both rather than duplicating three functions per scope.
  const patchChecklist = useCallback(
    (target: ChecklistTarget, update: (items: ChecklistItem[]) => ChecklistItem[]) => {
      setTrip((prev) => {
        if (target === null) return { ...prev, checklist: update(prev.checklist ?? []) };
        return {
          ...prev,
          days: prev.days.map((d, idx) =>
            idx !== target ? d : { ...d, checklist: update(d.checklist ?? []) },
          ),
        };
      });
    },
    [setTrip],
  );

  const handleAddChecklistItem = useCallback(
    (target: ChecklistTarget, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      patchChecklist(target, (items) => [...items, { id: newActivityId(), text: trimmed }]);
    },
    [patchChecklist],
  );

  const handleUpdateChecklistItem = useCallback(
    (target: ChecklistTarget, itemId: string, { text, bringer }: ChecklistItemEdit) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const edited: ChecklistItem = { id: itemId, text: trimmed };
      if (bringer?.trim()) edited.bringer = bringer.trim();
      patchChecklist(target, (items) => items.map((item) => (item.id === itemId ? edited : item)));
    },
    [patchChecklist],
  );

  const handleDeleteChecklistItem = useCallback(
    (target: ChecklistTarget, itemId: string) => {
      const checklist = target === null ? trip.checklist : trip.days[target]?.checklist;
      const items = checklist ?? [];
      const position = items.findIndex((item) => item.id === itemId);
      const deleted = items[position];
      if (!deleted) return;
      const insert = (list: ChecklistItem[] = []) => insertAt(list, position, deleted);
      setUndo({
        kind: "checklistItemDeleted",
        name: deleted.text,
        restore: (current) =>
          target === null
            ? { ...current, checklist: insert(current.checklist) }
            : {
                ...current,
                days: current.days.map((d, idx) =>
                  idx !== target ? d : { ...d, checklist: insert(d.checklist) },
                ),
              },
      });
      patchChecklist(target, (items) => items.filter((item) => item.id !== itemId));
    },
    [trip, patchChecklist],
  );

  const handleUpdateMoney = useCallback(
    (update: (money: TripMoney) => TripMoney) =>
      setTrip((prev) => ({ ...prev, money: update(prev.money ?? EMPTY_MONEY) })),
    [setTrip],
  );

  const handleDeleteExpense = useCallback(
    (expenseId: string) => {
      const expenses = trip.money?.expenses ?? [];
      const position = expenses.findIndex((expense) => expense.id === expenseId);
      const deleted = expenses[position];
      if (!deleted) return;
      const withExpenses = (change: (current: Expense[]) => Expense[]) => (current: TripData) => {
        const money = current.money ?? EMPTY_MONEY;
        return { ...current, money: { ...money, expenses: change(money.expenses) } };
      };
      setUndo({
        kind: "expenseDeleted",
        name: deleted.title || translate(EXPENSE_CATEGORY_LABEL_KEYS[deleted.category]),
        restore: withExpenses((current) => insertAt(current, position, deleted)),
      });
      setTrip(withExpenses((current) => current.filter((expense) => expense.id !== expenseId)));
    },
    [trip, setTrip],
  );

  return {
    handleUpdateMoney,
    handleDeleteExpense,
    handleUpdateActivity,
    handleAddActivity,
    handleDeleteActivity,
    handleMoveActivity,
    handleUpdateTrip,
    handleAddDay,
    handleDeleteDay,
    handleMoveDay,
    handleAddChecklistItem,
    handleUpdateChecklistItem,
    handleDeleteChecklistItem,
    undo,
    handleUndo,
    dismissUndo,
  };
}
