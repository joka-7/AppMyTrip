import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { TripData } from "../api";
import type { AppDesign } from "../services/appDesign";
import { onAuthChange, saveTrip, TripConflictError, type TripStage } from "../services/tripsStore";

/** Quiet time after the last edit before it is saved to Drive. */
export const AUTOSAVE_DELAY_MS = 3000;

export type SaveStatus =
  /** Never saved to Drive; only the draft on this device has it. */
  "local" | "pending" | "saving" | "saved" | "signedOut" | "failed" | "conflict";

export interface SaveTripOptions {
  title?: string;
  stage?: TripStage;
  /** Save as a new trip and continue editing that one. */
  asCopy?: boolean;
}

export type SaveTrip = (options?: SaveTripOptions) => Promise<string>;

const snapshot = (trip: TripData, appDesign: AppDesign) => JSON.stringify([trip, appDesign]);

/**
 * Owns which saved trip is being edited and whether the screen matches it.
 * A trip that was saved once is saved again on its own after every edit;
 * a trip that never was is left to the user's Save button.
 */
export function useTripSaving(
  tripData: TripData,
  setTripData: Dispatch<SetStateAction<TripData>>,
  appDesign: AppDesign,
) {
  const [tripId, setTripId] = useState<string | null>(null);
  // Content that would not be lost if the screen were cleared now.
  const [safeContent, setSafeContent] = useState<string | null>(null);
  // Remembered by content, so the next edit tries again by itself.
  const [failedContent, setFailedContent] = useState<string | null>(null);
  const [conflict, setConflict] = useState<TripConflictError | null>(null);
  const [savesRunning, setSavesRunning] = useState(0);
  const [isSignedIn, setIsSignedIn] = useState(false);
  // Bumped when another trip takes over the screen, so a save that was already
  // on its way cannot mark the new trip with the old one's id.
  const editingRef = useRef(0);

  const content = snapshot(tripData, appDesign);
  const hasTrip = tripData.days.length > 0;
  const hasUnsavedChanges = hasTrip && content !== safeContent;
  const isSaving = savesRunning > 0;

  /** Call whenever a different trip replaces the one on screen. */
  const startEditing = useCallback(
    (next: { trip: TripData; appDesign: AppDesign; tripId: string | null; isSafe: boolean }) => {
      editingRef.current += 1;
      setTripId(next.tripId);
      setSafeContent(next.isSafe ? snapshot(next.trip, next.appDesign) : null);
      setFailedContent(null);
      setConflict(null);
    },
    [],
  );

  /** The saved trip is gone or out of reach (deleted, signed out); what is on screen stays. */
  const detach = useCallback(() => {
    editingRef.current += 1;
    setTripId(null);
    setSafeContent(null);
    setFailedContent(null);
    setConflict(null);
  }, []);

  const save: SaveTrip = async ({ title, stage, asCopy } = {}) => {
    const editing = editingRef.current;
    const trip = title === undefined ? tripData : { ...tripData, title };
    setSavesRunning((n) => n + 1);
    try {
      const savedId = await saveTrip(trip, {
        appDesign,
        tripId: asCopy ? undefined : (tripId ?? undefined),
        stage,
      });
      if (editing === editingRef.current) {
        setTripId(savedId);
        setSafeContent(snapshot(trip, appDesign));
        setFailedContent(null);
        setConflict(null);
        if (title !== undefined) setTripData((prev) => ({ ...prev, title }));
      }
      return savedId;
    } catch (err) {
      if (editing === editingRef.current) {
        if (err instanceof TripConflictError) setConflict(err);
        else setFailedContent(content);
      }
      throw err;
    } finally {
      setSavesRunning((n) => n - 1);
    }
  };

  const shouldAutosave =
    tripId !== null &&
    isSignedIn &&
    hasUnsavedChanges &&
    !isSaving &&
    conflict === null &&
    failedContent !== content;

  const autosaveRef = useRef<() => void>(() => {});
  autosaveRef.current = () => {
    if (shouldAutosave) save().catch((err: unknown) => console.error(err));
  };

  useEffect(() => {
    if (!shouldAutosave) return;
    const timer = window.setTimeout(() => autosaveRef.current(), AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [shouldAutosave, content]);

  // A phone may never come back to a tab it left, so do not wait out the delay.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") autosaveRef.current();
    };
    const retry = () => setFailedContent(null);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", retry);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", retry);
    };
  }, []);

  useEffect(
    () =>
      onAuthChange((user) => {
        setIsSignedIn(user !== null);
        setFailedContent(null);
      }),
    [],
  );

  const status = ((): SaveStatus | null => {
    if (!hasTrip) return null;
    if (conflict) return "conflict";
    if (isSaving) return "saving";
    if (tripId === null) return "local";
    if (!hasUnsavedChanges) return "saved";
    if (!isSignedIn) return "signedOut";
    return failedContent === content ? "failed" : "pending";
  })();

  return {
    tripId,
    status,
    conflict,
    hasUnsavedChanges,
    safeContent,
    canSaveNow: tripId !== null && isSignedIn && conflict === null,
    startEditing,
    detach,
    save,
  };
}
