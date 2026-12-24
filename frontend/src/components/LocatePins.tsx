import { useEffect, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import type { Activity, TripData } from "../api";
import { useI18n } from "../i18n/useI18n";
import { getAllCredentials } from "../services/apiKey";
import { type Pin, findPin, needsLocating, pinOf } from "../services/placePins";
import { enhanceActivities } from "../services/tripEnhance";

export type TripMeta = Pick<TripData, "title" | "dates" | "language">;

type LocateState =
  | { status: "idle" }
  | { status: "searching"; done: number; total: number }
  | {
      status: "done";
      found: number;
      notFound: string[];
      isInterrupted: boolean;
      previousPins: Map<string, Pin>;
    };

/**
 * Offers to replace a day's AI-guessed pins with the places' real locations.
 * Runs only when pressed: the place search is a shared public service.
 */
export default function LocatePins({
  activities,
  tripMeta,
  onUpdateActivity,
}: {
  activities: Activity[];
  tripMeta: TripMeta;
  onUpdateActivity: (activityId: string, patch: Partial<Activity>) => void;
}) {
  const { t, lang } = useI18n();
  const [state, setState] = useState<LocateState>({ status: "idle" });
  const runRef = useRef<AbortController | null>(null);
  useEffect(() => () => runRef.current?.abort(), []);

  const pending = activities.filter(needsLocating);

  const locate = async () => {
    const run = new AbortController();
    runRef.current = run;
    setState({ status: "searching", done: 0, total: pending.length });

    const unnamed = pending.filter((act) => !act.place_name);
    const named =
      unnamed.length > 0 && getAllCredentials().length > 0
        ? await enhanceActivities(unnamed, tripMeta, { place_names: true }, run.signal)
        : new Map<string, Activity>();

    const anchor = activities.find((a) => a.map_coordinates)?.map_coordinates ?? null;
    const previousPins = new Map<string, Pin>();
    const notFound: string[] = [];
    let isInterrupted = false;
    for (const [index, act] of pending.entries()) {
      if (run.signal.aborted) return;
      setState({ status: "searching", done: index, total: pending.length });
      const place_name = act.place_name || named.get(act.id)?.place_name;
      try {
        const near = act.map_coordinates ?? anchor;
        const pin = await findPin({ ...act, place_name }, near, lang);
        if (run.signal.aborted) return;
        if (!pin) notFound.push(act.title);
        // A name alone already makes the map links open the right place.
        if (pin || place_name) onUpdateActivity(act.id, pin ?? { place_name });
        if (pin) previousPins.set(act.id, pinOf(act));
      } catch (err) {
        if (run.signal.aborted) return;
        console.error(err);
        isInterrupted = true;
        break;
      }
    }
    setState({
      status: "done",
      found: previousPins.size,
      notFound,
      isInterrupted,
      previousPins,
    });
  };

  const undo = (previousPins: Map<string, Pin>) => {
    previousPins.forEach((pin, id) => onUpdateActivity(id, pin));
    setState({ status: "idle" });
  };

  if (state.status === "idle" && pending.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-low border border-outline/40 px-3 py-2 text-xs text-ink-muted">
      <div role="status" className="min-w-0 flex-1">
        {state.status === "idle" && t("locate.pending", { count: pending.length })}
        {state.status === "searching" &&
          t("locate.searching", { done: state.done + 1, total: state.total })}
        {state.status === "done" && (
          <>
            {t("locate.found", { count: state.found })}
            {state.notFound.length > 0 &&
              ` ${t("locate.notFound", { names: state.notFound.join(", ") })}`}
            {state.isInterrupted && ` ${t("locate.interrupted")}`}
          </>
        )}
      </div>
      {state.status === "idle" && (
        <button
          type="button"
          onClick={locate}
          className="shrink-0 flex items-center gap-1.5 rounded-lg bg-primary hover:bg-primary-dark text-white font-medium px-3 py-2"
        >
          <LocateFixed size={14} />
          {t("locate.start")}
        </button>
      )}
      {state.status === "done" && (
        <div className="shrink-0 flex gap-3">
          {state.found > 0 && (
            <button
              type="button"
              onClick={() => undo(state.previousPins)}
              className="text-primary hover:text-primary-dark font-medium py-1"
            >
              {t("locate.undo")}
            </button>
          )}
          <button
            type="button"
            onClick={() => setState({ status: "idle" })}
            className="text-ink-muted hover:text-ink font-medium py-1"
          >
            {t("locate.close")}
          </button>
        </div>
      )}
    </div>
  );
}
