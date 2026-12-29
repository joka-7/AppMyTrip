import React, {
  lazy,
  Suspense,
  useState,
  useEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import { ChevronLeft, Globe, Smartphone, Wand2 } from "lucide-react";
import { parseTrip, agentInteract, enhanceTrip, AiCancelledError, ApiError } from "./api";
import type { EnhanceOptions, TripData } from "./api";
import ApiNotice from "./components/ApiNotice";
import BuilderStep1 from "./components/BuilderStep1";
import type { AgentMessage } from "./components/BuilderStep3";
import ChoiceDialog from "./components/ChoiceDialog";
import CloudMenu from "./components/CloudMenu";
import InstallAppButton from "./components/InstallAppButton";
import MyTripsButton from "./components/MyTripsButton";
import ProgressBar from "./components/ProgressBar";
import SaveStatusBadge from "./components/SaveStatusBadge";
import ShareUpdateNotice from "./components/ShareUpdateNotice";
import SettingsMenu from "./components/SettingsMenu";
import { isOverlayEntry, useBackToClose } from "./hooks/useBackToClose";
import { useCancellableCalls } from "./hooks/useCancellableCalls";
import { useChecklistSuggest } from "./hooks/useChecklistSuggest";
import { useTripEditing } from "./hooks/useTripEditing";
import { useTripLink } from "./hooks/useTripLink";
import { useTripSaving } from "./hooks/useTripSaving";
import { DEFAULT_APP_DESIGN, type AppDesign } from "./services/appDesign";
import { getAllCredentials } from "./services/apiKey";
import { getAiMode } from "./services/externalChat";
import type { ExternalAgentTurn } from "./services/externalTripReply";
import { appendErrorDetail } from "./services/errorMessage";
import {
  clearDraft,
  isRecoverableDraft,
  loadDraft,
  saveDraft,
  type BuilderDraft,
} from "./services/draftStore";
import { normalizeTripForLoad } from "./services/normalizeTrip";
import { keepPins } from "./services/placePins";
import { restoreAfterAi } from "./services/privateTripData";
import {
  ALL_ENHANCE_OPTIONS,
  effectiveEnhanceOptions,
  enhanceActivities,
  findNewActivities,
  mergeEnhancedActivities,
} from "./services/tripEnhance";
import {
  claimDeviceData,
  getCurrentSession,
  knownVersion,
  loadSharedTrip,
  loadTrip,
  onAuthChange,
  resumeFromVersion,
  saveSharedEdit,
  saveTrip,
  shareTrip,
  signInWithGoogle,
  SharedTripUnavailableError,
  TripConflictError,
} from "./services/tripsStore";
import { setLangIfUnset, translate } from "./i18n/store";
import { useI18n } from "./i18n/useI18n";

// Step 1 stays eager (it's the first paint of the builder). Later steps, the
// live phone preview (and thus AppFrame), and the shared-app shell are lazy
// so their code stays out of the main chunk until needed.
const AppFrame = lazy(() => import("./components/AppFrame"));
const BuilderStep2 = lazy(() => import("./components/BuilderStep2"));
const BuilderStep3 = lazy(() => import("./components/BuilderStep3"));
const BuilderStep4 = lazy(() => import("./components/BuilderStep4"));
const PhonePreview = lazy(() => import("./components/PhonePreview"));
const SharedAppPage = lazy(() => import("./components/SharedAppPage"));

function StepFallback() {
  return <div className="min-h-[12rem] animate-pulse rounded-xl bg-surface-container" />;
}

// Present only on "?shared=<tripId>" links — those open straight into the
// standalone generated app (no builder chrome), so people the trip is
// shared with see something that looks like the real app, not the editor.
const SHARED_TRIP_ID = new URLSearchParams(window.location.search).get("shared");
// The decryption key rides in the #fragment, which browsers never send to a server.
const SHARED_TRIP_KEY = new URLSearchParams(window.location.hash.slice(1)).get("k");
// Present only on an edit link; lets this visitor save changes back to the link.
const SHARED_EDIT_TOKEN = new URLSearchParams(window.location.hash.slice(1)).get("e");

// Empty starting point — the preview shows an empty state until a trip is parsed.
const EMPTY_TRIP: TripData = { title: "", dates: "", days: [] };

// tripAi.ts reports a 429 status when the LLM provider is rate-limiting
// every saved API key — worth telling the user apart from a generic
// "server unreachable" failure, since it's transient and not a config issue.
const isRateLimited = (err: unknown): boolean => err instanceof ApiError && err.status === 429;

// Turns a failed API call into a specific, honest Hebrew explanation instead of a
// generic "something went wrong" — but doesn't show most `detail` text
// verbatim, since that's often a developer-facing string that isn't fit for a
// chat bubble. Instead, classify by
// HTTP status into a short, clean explanation a non-technical user can act on.
//
// 502 (the provider/every-key-failed case) is the one exception: its `detail`
// is our own short summary of which provider failed and why (see classify in
// services/tripAi.ts), not a raw dump, and it's exactly the case people otherwise
// have to dig through the browser console to diagnose. Appending it here means the actual cause is visible right in the app.
const describeApiError = (err: unknown, fallback: string): string => {
  if (isRateLimited(err)) {
    return translate("apiError.rateLimited");
  }
  if (err instanceof ApiError) {
    switch (err.status) {
      case 401:
        return translate("apiError.noKey");
      case 413:
        return translate("apiError.tooLarge");
      case 422:
        return translate("apiError.invalidResponse");
      // 409: our own truncation guard rejected an otherwise-successful response
      // (it dropped most of the itinerary) — distinct from an actual provider
      // failure, so it gets its own, more specific message.
      case 409:
        return translate("apiError.truncated");
      case 502:
        return appendErrorDetail(translate("apiError.providerDown"), err.detail);
      default:
        return fallback;
    }
  }
  return fallback;
};

// Generic sample trip used as an offline demo / fallback when the AI call
// fails (e.g. no saved key). Intentionally not tied to a specific
// real destination; coordinates are clustered so the auto-fit map looks sensible.
// Built lazily so the activity titles/descriptions render in the current UI
// language.
const buildDemoTrip = (): TripData => ({
  title: translate("demo.title"),
  dates: translate("demo.dates"),
  days: [
    {
      dayNum: 1,
      activities: [
        {
          id: "d1-1",
          time: "09:00",
          title: translate("demo.d1a1.title"),
          desc: translate("demo.d1a1.desc"),
          type: "lodging",
          hasPodcast: false,
          map_coordinates: { lat: 40.416, lng: -3.703 },
        },
        {
          id: "d1-2",
          time: "11:00",
          title: translate("demo.d1a2.title"),
          desc: translate("demo.d1a2.desc"),
          type: "attraction",
          hasPodcast: true,
          map_coordinates: { lat: 40.419, lng: -3.707 },
        },
        {
          id: "d1-3",
          time: "13:30",
          title: translate("demo.d1a3.title"),
          desc: translate("demo.d1a3.desc"),
          type: "food",
          hasPodcast: false,
          map_coordinates: { lat: 40.414, lng: -3.7 },
        },
      ],
    },
    {
      dayNum: 2,
      activities: [
        {
          id: "d2-1",
          time: "10:00",
          title: translate("demo.d2a1.title"),
          desc: translate("demo.d2a1.desc"),
          type: "attraction",
          hasPodcast: true,
          map_coordinates: { lat: 40.412, lng: -3.692 },
        },
        {
          id: "d2-2",
          time: "16:00",
          title: translate("demo.d2a2.title"),
          desc: translate("demo.d2a2.desc"),
          type: "attraction",
          hasPodcast: false,
          map_coordinates: { lat: 40.421, lng: -3.698 },
        },
      ],
    },
  ],
});

// Uses the square, full-bleed app icon rather than logo.png: logo.png is 193x180
// with wide margins, so squeezing it into a square box both distorted it and
// made the artwork look small. Falls back to the wand icon if it can't load.
function AppLogo() {
  const [failed, setFailed] = useState(false);
  if (failed) return <Wand2 size={56} className="text-primary" />;
  return (
    <img
      src="/icon-192.png"
      alt="AppMyTrip"
      className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl shrink-0"
      onError={() => setFailed(true)}
    />
  );
}

// Small always-visible credit row — the same links live in AiSettingsPanel
// (reached via SettingsMenu), but surfaced here too since a menu tucked
// inside settings is easy to never open. The site link lives on its own
// icon, not on the credit text, so the text stays plain and readable.
function AppCreditFooter() {
  const { t } = useI18n();
  return (
    <footer className="no-print py-6 flex items-center justify-center gap-1.5 text-center text-xs text-ink-muted">
      <span>{t("apiKey.credit")}</span>
      <a
        href="https://jk-dev-7.vercel.app"
        target="_blank"
        rel="noreferrer"
        aria-label="jk.dev portfolio"
        title="jk.dev portfolio"
        className="tap-fx text-ink-muted hover:text-ink"
      >
        <Globe size={14} aria-hidden />
      </a>
    </footer>
  );
}

// --- Main App Builder Component ---

function TripBuilder() {
  const { t, dir, lang } = useI18n();
  const [step, setStep] = useState(1);
  // Leaving a step cancels the AI calls it started, so their results can't land later.
  const nextSignal = useCancellableCalls(step);
  // Furthest step reached this session — lets ProgressBar's numbered circles
  // link back to a step the user already visited (its content still exists,
  // since going back doesn't clear later steps' state) without also letting
  // them skip ahead into a step they haven't unlocked yet.
  const [maxStepReached, setMaxStepReached] = useState(1);
  useEffect(() => {
    setMaxStepReached((prev) => Math.max(prev, step));
  }, [step]);
  const [rawText, setRawText] = useState(() => translate("step1.exampleRawText"));
  // The example text is a placeholder, not real user input — if the user
  // hasn't touched it yet, keep it in sync when they switch UI language
  // instead of leaving it stuck in whatever language the app opened in.
  const rawTextTouchedRef = useRef(false);
  const handleChangeRawText = (text: string) => {
    rawTextTouchedRef.current = true;
    setRawText(text);
  };
  useEffect(() => {
    if (!rawTextTouchedRef.current) setRawText(translate("step1.exampleRawText"));
  }, [lang]);
  const [appDesign, setAppDesign] = useState<AppDesign>(DEFAULT_APP_DESIGN);
  const [preferences, setPreferences] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [chatInput, setChatInput] = useState("");
  // Set when an AI call fails and we fall back to local mock behaviour.
  const [apiNotice, setApiNotice] = useState<string | null>(null);
  // Chat-turn failures stay in the chat panel (with a Retry button) rather than
  // competing with the top ApiNotice used for parse/enhance/media.
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [failedChatText, setFailedChatText] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const pdfTargetRef = useRef<HTMLDivElement>(null);

  // Starts empty; populated by parseTrip (or DEMO_TRIP on fallback).
  const [tripData, setTripData] = useState<TripData>(EMPTY_TRIP);
  // `tripId` is null until the trip is first saved. Shared between CloudMenu
  // and BuilderStep4 so both stay in sync about which trip is "current".
  const {
    tripId,
    status: saveStatus,
    conflict,
    hasUnsavedChanges,
    safeContent,
    canSaveNow,
    startEditing,
    detach,
    save,
  } = useTripSaving(tripData, setTripData, appDesign);
  const [isConflictPostponed, setIsConflictPostponed] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  // Every save that hits the conflict reports a new error, so asks again.
  useEffect(() => {
    setIsConflictPostponed(false);
    setConflictError(null);
  }, [conflict]);
  const [isResolvingConflict, setIsResolvingConflict] = useState(false);
  // Holds the answer callback while the "replace this trip?" question is open.
  const [answerReplace, setAnswerReplace] = useState<((ok: boolean) => void) | null>(null);
  const isConflictOpen = conflict !== null && !isConflictPostponed;
  useBackToClose(isConflictOpen, () => setIsConflictPostponed(true));
  useBackToClose(answerReplace !== null, () => answerReplace?.(false));
  // Shows the trip full-screen, exactly as AppFrame renders it on a "?shared="
  // link — the actual "final app" look, as opposed to the builder chrome
  // around it. Opened automatically after loading a saved trip from
  // CloudMenu, or manually via the nav bar's preview button.
  const [previewOpen, setPreviewOpen] = useState(false);
  useBackToClose(previewOpen, () => setPreviewOpen(false));

  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  // Offer to restore a mid-build draft after a refresh — only set once on mount.
  const [pendingDraft, setPendingDraft] = useState<BuilderDraft | null>(() => {
    const draft = loadDraft();
    return isRecoverableDraft(draft) ? draft : null;
  });
  // Skip the first autosave tick so mounting with an empty builder does not
  // overwrite a recoverable draft before the user chooses Restore / Discard.
  const draftReadyRef = useRef(!pendingDraft);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [agentMessages]);

  // Pressing the device/browser back button has no router to act on by default,
  // so it exits the app outright instead of stepping back within the wizard.
  // Push a history entry per step and consume popstate ourselves so back/forward
  // move between steps in-app; only once the user is back at step 1 does a
  // further back press fall through to actually leaving the page.
  useEffect(() => {
    window.history.replaceState({ appStep: 1 }, "");
    const onPopState = (e: PopStateEvent) => {
      if (isOverlayEntry(e.state)) return;
      const state = e.state as { appStep?: number } | null;
      setStep(state?.appStep ?? 1);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const goToStep = (next: number) => {
    setStep(next);
    window.history.pushState({ appStep: next }, "");
  };

  // A message another app sent here in a link. It fills the text box, or waits
  // for a yes when that would replace something the user wrote.
  const [linkedText, setLinkedText] = useState<string | null>(null);
  const applyLinkedText = (text: string) => {
    setLinkedText(null);
    handleChangeRawText(text);
    if (step !== 1) goToStep(1);
  };
  useTripLink((text) => {
    if (rawTextTouchedRef.current && rawText.trim()) setLinkedText(text);
    else applyLinkedText(text);
  });

  /** Puts another trip on screen. `isSafe`: nothing is lost if it is replaced before a save. */
  const openTrip = (
    trip: TripData,
    options: { tripId?: string | null; appDesign?: AppDesign; isSafe: boolean },
  ) => {
    const design = options.appDesign ?? appDesign;
    dismissUndo();
    setTripData(trip);
    setAppDesign(design);
    startEditing({
      trip,
      appDesign: design,
      tripId: options.tripId ?? null,
      isSafe: options.isSafe,
    });
  };

  /** Resolves false when the trip on screen has unsaved work the user wants to keep. */
  const confirmReplace = async (): Promise<boolean> => {
    if (!hasUnsavedChanges) return true;
    if (canSaveNow) {
      try {
        await save();
        return true;
      } catch (err) {
        console.error(err);
        // The conflict dialog is already asking about this trip.
        if (err instanceof TripConflictError) return false;
      }
    }
    return new Promise((resolve) => {
      setAnswerReplace(() => (ok: boolean) => {
        setAnswerReplace(null);
        resolve(ok);
      });
    });
  };

  const resolveConflict = async (resolve: () => Promise<unknown>) => {
    setConflictError(null);
    setIsResolvingConflict(true);
    try {
      await resolve();
    } catch (err) {
      console.error(err);
      setConflictError(t("conflict.failed"));
    } finally {
      setIsResolvingConflict(false);
    }
  };

  const loadSavedVersion = async () => {
    if (!tripId) return;
    const saved = await loadTrip(tripId);
    openTrip(saved.trip, { tripId, appDesign: saved.appDesign, isSafe: true });
  };

  const handleProcessText = async () => {
    if (!rawText.trim() || !(await confirmReplace())) return;
    setIsProcessing(true);
    setApiNotice(null);
    setFailedEnhanceOptions(null);
    try {
      const res = await parseTrip(rawText, preferences || null, getAllCredentials(), nextSignal());
      openTrip(normalizeTripForLoad(res.trip_data), { isSafe: false });
      setAgentMessages(
        res.initial_agent_message
          ? [{ role: "agent", text: res.initial_agent_message }]
          : [{ role: "agent", text: t("agent.initial") }],
      );
      goToStep(2);
    } catch (err) {
      if (err instanceof AiCancelledError) return;
      console.error(err);
      setFailedEnhanceOptions(null);
      if (tripData.days.length > 0) {
        setApiNotice(describeApiError(err, t("notice.updateFailed")));
        return;
      }
      const noKey = err instanceof ApiError && err.status === 401;
      setApiNotice(
        isRateLimited(err)
          ? t("notice.rateLimitedDemo")
          : t(noKey ? "notice.noKeyDemo" : "notice.unreachableDemo"),
      );
      openTrip(normalizeTripForLoad(buildDemoTrip()), { isSafe: true });
      setAgentMessages([{ role: "agent", text: t("agent.demo") }]);
      goToStep(2);
    } finally {
      setIsProcessing(false);
    }
  };

  /** Continues exactly as handleProcessText's success path would, but from a
   * trip parsed out of a pasted external-AI reply instead of a keyed AI call —
   * see BuilderStep1's no-key escape hatch. */
  const handleExternalReplyParsed = async (tripData: TripData) => {
    if (!(await confirmReplace())) return;
    setApiNotice(null);
    setFailedEnhanceOptions(null);
    openTrip(normalizeTripForLoad(tripData), { isSafe: false });
    setAgentMessages([{ role: "agent", text: t("agent.initial") }]);
    goToStep(2);
  };

  const handleCreateManualTrip = async (trip: TripData) => {
    if (!(await confirmReplace())) return;
    setApiNotice(null);
    openTrip(trip, { isSafe: true });
    setAgentMessages([{ role: "agent", text: t("agent.manual") }]);
    goToStep(3);
    // Below `lg` the side-by-side preview is hidden, and that is where
    // activities are added, so go straight to it.
    if (!window.matchMedia?.("(min-width: 1024px)").matches) setPreviewOpen(true);
  };

  // Remembered so activities added later via chat can get the same Step 2 extras.
  const [enhanceOptions, setEnhanceOptions] = useState<EnhanceOptions>({});
  // Set only when handleEnhance fails, so ApiNotice can offer a one-click
  // retry with the same options — the wizard still moves on to step 3 either
  // way (a failed "nice to have" pass shouldn't block editing), but losing
  // the chosen extras with no easy way back was worse than necessary.
  const [failedEnhanceOptions, setFailedEnhanceOptions] = useState<EnhanceOptions | null>(null);

  const {
    handleUpdateActivity,
    handleAddActivity,
    handleDeleteActivity,
    handleMoveActivity,
    handleUpdateTrip,
    handleUpdateMoney,
    handleDeleteExpense,
    handleAddDay,
    handleDeleteDay,
    handleMoveDay,
    handleAddChecklistItem,
    handleUpdateChecklistItem,
    handleDeleteChecklistItem,
    undo,
    handleUndo,
    dismissUndo,
  } = useTripEditing(tripData, setTripData, effectiveEnhanceOptions(enhanceOptions));

  const applyDraft = (draft: BuilderDraft) => {
    rawTextTouchedRef.current = draft.rawTextTouched;
    setRawText(draft.rawText);
    setPreferences(draft.preferences);
    if (draft.tripId && draft.tripVersion) resumeFromVersion(draft.tripId, draft.tripVersion);
    openTrip(draft.tripData, draft);
    setAgentMessages(draft.agentMessages);
    setEnhanceOptions(draft.enhanceOptions);
    setStep(draft.step);
    window.history.replaceState({ appStep: draft.step }, "");
    draftReadyRef.current = true;
    setPendingDraft(null);
  };

  const discardDraft = () => {
    clearDraft();
    draftReadyRef.current = true;
    setPendingDraft(null);
  };

  // A different Google account connecting on this device must not inherit the
  // previous account's trip: its next save would land in the new account's
  // Drive. claimDeviceData clears the stored draft; this clears the screen.
  useEffect(
    () =>
      onAuthChange((user) => {
        if (!user || !claimDeviceData(user.uid)) return;
        rawTextTouchedRef.current = false;
        setRawText(translate("step1.exampleRawText"));
        setPreferences("");
        dismissUndo();
        setTripData(EMPTY_TRIP);
        setAppDesign(DEFAULT_APP_DESIGN);
        detach();
        setAgentMessages([]);
        setEnhanceOptions({});
        setStep(1);
        setPendingDraft(null);
        draftReadyRef.current = true;
      }),
    [dismissUndo, detach],
  );

  // Debounced local draft so a refresh mid-build can offer recovery.
  useEffect(() => {
    if (!draftReadyRef.current) return;
    const timer = window.setTimeout(() => {
      saveDraft({
        step,
        rawText,
        rawTextTouched: rawTextTouchedRef.current,
        preferences,
        tripData,
        appDesign,
        tripId,
        tripVersion: tripId ? knownVersion(tripId) : null,
        isSafe: !hasUnsavedChanges,
        agentMessages,
        enhanceOptions,
      });
    }, 500);
    return () => window.clearTimeout(timer);
    // `safeContent` changes with every save, which also moves the known version.
  }, [
    step,
    rawText,
    preferences,
    tripData,
    appDesign,
    tripId,
    hasUnsavedChanges,
    safeContent,
    agentMessages,
    enhanceOptions,
  ]);

  const handleEnhance = async (options: EnhanceOptions) => {
    setEnhanceOptions(options);
    setIsEnhancing(true);
    let cancelled = false;
    try {
      const res = await enhanceTrip(tripData, options, getAllCredentials(), nextSignal());
      setTripData((prev) => normalizeTripForLoad(restoreAfterAi(prev, res.trip_data)));
      setFailedEnhanceOptions(null);
      setApiNotice(null);
    } catch (err) {
      cancelled = err instanceof AiCancelledError;
      if (!cancelled) {
        console.error(err);
        setApiNotice(t("notice.enhanceFailed"));
        setFailedEnhanceOptions(options);
      }
    } finally {
      setIsEnhancing(false);
      // A cancelled call means the user already moved to another step.
      if (!cancelled) goToStep(3);
    }
  };

  /** Continues exactly as handleEnhance's success path would, but from a trip
   * parsed out of a pasted external-AI reply instead of a keyed AI call — see
   * BuilderStep2's no-key escape hatch. */
  const handleExternalEnhanceApplied = (trip: TripData) => {
    setTripData((prev) => normalizeTripForLoad(restoreAfterAi(prev, keepPins(prev, trip))));
    setFailedEnhanceOptions(null);
    setApiNotice(null);
    goToStep(3);
  };

  const sendChatMessage = async (userText: string) => {
    if (!userText.trim()) return;

    const priorTrip = tripData;
    setAgentMessages((prev) => [...prev, { role: "user", text: userText }]);
    setChatInput("");
    setChatNotice(null);
    setIsSendingMessage(true);

    try {
      const res = await agentInteract(
        priorTrip,
        userText,
        preferences || null,
        getAllCredentials(),
        nextSignal(),
      );
      // Applied right away — the agent's edit is the authoritative new state,
      // not something to hold back while the (slower) enhancement pass below
      // runs. That second pass only ever *patches* newly-added activities by
      // id into whatever the trip looks like by the time it resolves, so it
      // can never clobber an edit made while it was in flight.
      setTripData((prev) => normalizeTripForLoad(restoreAfterAi(prev, res.trip_data)));
      setAgentMessages((prev) => [...prev, { role: "agent", text: res.agent_reply }]);
      setFailedChatText(null);

      const newActivities = findNewActivities(priorTrip, res.trip_data);
      if (newActivities.length > 0) {
        const enhancedById = await enhanceActivities(
          newActivities,
          res.trip_data,
          effectiveEnhanceOptions(enhanceOptions),
          nextSignal(),
        );
        if (enhancedById.size > 0) {
          setTripData((prev) => normalizeTripForLoad(mergeEnhancedActivities(prev, enhancedById)));
        }
      }
    } catch (err) {
      if (err instanceof AiCancelledError) {
        // The user left the step mid-answer; when they come back, their
        // unanswered message gets a Retry instead of hanging there.
        setChatNotice(t("notice.chatCancelled"));
        setFailedChatText(userText);
        return;
      }
      console.error(err);
      const message = describeApiError(err, t("notice.updateFailed"));
      setChatNotice(message);
      setFailedChatText(userText);
      setFailedEnhanceOptions(null);
      setAgentMessages((prev) => [...prev, { role: "agent", text: message }]);
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendChatMessage(chatInput);
  };

  const handleRetryChat = async () => {
    if (!failedChatText) return;
    await sendChatMessage(failedChatText);
  };

  /** Applies one chat turn parsed from a pasted external-AI reply — see
   * BuilderStep3's no-key escape hatch. Skips the keyed follow-up
   * enhance pass sendChatMessage runs for newly added activities (see
   * findNewActivities below); nothing left to fall back to without a key. */
  const handleExternalAgentTurnApplied = (userMessage: string, turn: ExternalAgentTurn) => {
    setAgentMessages((prev) => [
      ...prev,
      { role: "user", text: userMessage },
      { role: "agent", text: turn.agentReply },
    ]);
    setTripData((prev) =>
      normalizeTripForLoad(restoreAfterAi(prev, keepPins(prev, turn.updatedTrip))),
    );
    setChatNotice(null);
    setFailedChatText(null);
  };

  const {
    suggest: handleSuggestChecklist,
    isSuggesting: isSuggestingChecklist,
    error: checklistSuggestError,
  } = useChecklistSuggest(tripData, setTripData);

  const moneyActions = { onUpdate: handleUpdateMoney, onDeleteExpense: handleDeleteExpense };

  const saveStatusBadge = (
    <div className="flex flex-wrap items-center justify-end gap-x-3">
      {tripId && saveStatus === "saved" && <ShareUpdateNotice tripId={tripId} />}
      <SaveStatusBadge
        status={saveStatus}
        onRetry={() => void save().catch((err: unknown) => console.error(err))}
        onResolveConflict={() => setIsConflictPostponed(false)}
      />
    </div>
  );

  return (
    <div className="min-h-screen bg-surface font-sans" dir={dir}>
      {/* Top Navbar */}
      <nav className="no-print bg-white shadow-card border-b border-outline/20 px-4 sm:px-6 py-4 flex flex-wrap justify-between items-center gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <AppLogo />
          <h1 className="text-lg sm:text-xl font-bold text-ink truncate">{t("nav.title")}</h1>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 min-w-0">
          <div className="shrink-0">
            <InstallAppButton />
          </div>
          {tripData.days.length > 0 && (
            <button
              onClick={() => setPreviewOpen(true)}
              aria-label={t("nav.preview")}
              title={t("nav.preview")}
              className="shrink-0 flex items-center gap-1.5 text-sm font-medium text-primary bg-primary/10 hover:bg-primary/20 px-3 py-1.5 rounded-full transition-colors"
            >
              <Smartphone size={16} />
              {t("nav.preview")}
            </button>
          )}
          <div className="shrink-0">
            <MyTripsButton
              tripId={tripId}
              onTripIdChange={detach}
              onConfirmReplace={confirmReplace}
              onLoadTrip={(trip, loadedTripId, loadedAppDesign) => {
                openTrip(trip, { tripId: loadedTripId, appDesign: loadedAppDesign, isSafe: true });
                setAgentMessages([{ role: "agent", text: t("agent.loaded") }]);
                // Reaching here means the trip wasn't saved as "Final app" (that
                // case navigates straight to the real "?shared=" link instead,
                // see MyTripsButton's handleLoad) — it's still in progress, so
                // land on the design/publish step rather than the from-scratch
                // chat editor. The nav bar's "Preview app" button is there if
                // the user wants a quick look without leaving the builder.
                goToStep(4);
              }}
            />
          </div>
          <div className="shrink-0">
            <CloudMenu
              tripData={tripData}
              appDesign={appDesign}
              tripId={tripId}
              currentStep={step}
              onTripIdChange={detach}
              onSave={save}
            />
          </div>
          <div className="shrink-0">
            <SettingsMenu
              tripData={tripData}
              appDesign={appDesign}
              printTargetRef={pdfTargetRef}
              onImportTrip={async (trip, importedAppDesign) => {
                if (!(await confirmReplace())) return;
                openTrip(trip, { appDesign: importedAppDesign, isSafe: true });
                setAgentMessages([{ role: "agent", text: t("agent.imported") }]);
                goToStep(3);
              }}
            />
          </div>
        </div>
      </nav>

      {pendingDraft && (
        <ApiNotice
          message={t("draft.recoverPrompt")}
          onDismiss={discardDraft}
          actionLabel={t("draft.restore")}
          onAction={async () => {
            if (await confirmReplace()) applyDraft(pendingDraft);
          }}
        />
      )}

      {linkedText && (
        <ApiNotice
          message={t("tripLink.prompt")}
          onDismiss={() => setLinkedText(null)}
          actionLabel={t("tripLink.replace")}
          onAction={() => applyLinkedText(linkedText)}
        />
      )}

      <ApiNotice
        message={apiNotice}
        onDismiss={() => {
          setApiNotice(null);
          setFailedEnhanceOptions(null);
        }}
        actionLabel={failedEnhanceOptions ? t("notice.retry") : undefined}
        onAction={failedEnhanceOptions ? () => handleEnhance(failedEnhanceOptions) : undefined}
      />

      <div className="max-w-7xl mx-auto p-4 sm:p-6 flex flex-col lg:flex-row gap-8 print:block print:max-w-none print:p-0">
        {/* Left Side: Builder Interface */}
        <div className="no-print flex-1 min-w-0 bg-white rounded-2xl shadow-card border border-outline/20 p-4 sm:p-8 flex flex-col">
          <ProgressBar step={step} maxStepReached={maxStepReached} onStepClick={goToStep} />

          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="text-sm font-medium text-ink-muted bg-surface-container px-3 py-1 rounded-full">
              {t("nav.step", { step })}
            </div>
            {saveStatusBadge}
          </div>

          {/* Dynamic Content based on Step */}
          <div className="flex-1">
            {step === 1 && (
              <BuilderStep1
                rawText={rawText}
                onChangeRawText={handleChangeRawText}
                preferences={preferences}
                onChangePreferences={setPreferences}
                onSubmit={handleProcessText}
                isProcessing={isProcessing}
                hasExistingTrip={tripData.days.length > 0}
                onContinueWithoutReprocessing={() => goToStep(2)}
                aiMode={getAiMode()}
                onExternalReplyParsed={handleExternalReplyParsed}
                onCreateManualTrip={handleCreateManualTrip}
              />
            )}
            <Suspense fallback={<StepFallback />}>
              {step === 2 && (
                <BuilderStep2
                  tripData={tripData}
                  onSubmit={handleEnhance}
                  onSkip={() => goToStep(3)}
                  onBack={() => goToStep(1)}
                  isEnhancing={isEnhancing}
                  aiMode={getAiMode()}
                  onExternalReplyParsed={handleExternalEnhanceApplied}
                />
              )}

              {step === 3 && (
                <BuilderStep3
                  agentMessages={agentMessages}
                  chatEndRef={chatEndRef}
                  chatInput={chatInput}
                  onChangeChatInput={setChatInput}
                  onSendMessage={handleSendMessage}
                  isSendingMessage={isSendingMessage}
                  chatNotice={chatNotice}
                  onRetryChat={failedChatText ? handleRetryChat : undefined}
                  failedChatText={failedChatText}
                  onContinue={() => goToStep(4)}
                  onBack={() => goToStep(2)}
                  tripData={tripData}
                  preferences={preferences}
                  aiMode={getAiMode()}
                  onExternalTurnApplied={handleExternalAgentTurnApplied}
                  tripDates={tripData.dates}
                  onChangeTripDates={(dates) => handleUpdateTrip({ dates })}
                  language={tripData.language}
                />
              )}

              {step === 4 && (
                <BuilderStep4
                  appDesign={appDesign}
                  onChangeAppDesign={(patch) => setAppDesign((prev) => ({ ...prev, ...patch }))}
                  tripData={tripData}
                  onUpdateTrip={(patch) => handleUpdateTrip(patch)}
                  tripId={tripId}
                  onSave={save}
                  onBack={() => goToStep(3)}
                />
              )}
            </Suspense>
          </div>
        </div>

        {/* Right Side: App Live Preview.
            Hidden below `lg`: the bezel is a fixed 350px + 12px borders, so on a
            phone it renders clipped inside a narrower column and just wastes a
            screen of scrolling — the "preview app" button in the navbar opens it
            full-screen instead. `print:!block` is important-flagged so printing
            from a phone still gets the itinerary, which is rendered through this
            subtree. */}
        <div
          ref={pdfTargetRef}
          className="flex-1 hidden lg:flex justify-center items-center bg-surface-container rounded-2xl border border-outline/20 py-10 relative overflow-hidden print:bg-white print:border-0 print:rounded-none print:py-0 print:shadow-none print:!block pdf-root"
        >
          <div className="no-print absolute top-4 right-4 bg-white/90 backdrop-blur-sm px-4 py-1.5 rounded-full text-xs font-bold text-ink-muted uppercase tracking-wider shadow-sm z-10 flex items-center gap-2 border border-outline/20">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
            Live Preview
          </div>
          <Suspense
            fallback={
              <div className="w-[350px] h-[700px] rounded-[2.5rem] animate-pulse bg-surface-container-high" />
            }
          >
            <PhonePreview
              tripData={tripData}
              appDesign={appDesign}
              agentMessages={agentMessages}
              chatInput={chatInput}
              onChangeChatInput={setChatInput}
              onSendMessage={handleSendMessage}
              chatEndRef={chatEndRef}
              isSendingMessage={isSendingMessage}
              chatNotice={chatNotice}
              onRetryChat={failedChatText ? handleRetryChat : undefined}
              failedChatText={failedChatText}
              onUpdateActivity={handleUpdateActivity}
              onAddActivity={handleAddActivity}
              onDeleteActivity={handleDeleteActivity}
              onMoveActivity={handleMoveActivity}
              onUpdateTrip={handleUpdateTrip}
              moneyActions={moneyActions}
              onAddDay={handleAddDay}
              onDeleteDay={handleDeleteDay}
              onMoveDay={handleMoveDay}
              onAddChecklistItem={handleAddChecklistItem}
              onUpdateChecklistItem={handleUpdateChecklistItem}
              onDeleteChecklistItem={handleDeleteChecklistItem}
              onSuggestChecklist={handleSuggestChecklist}
              isSuggestingChecklist={isSuggestingChecklist}
              checklistSuggestError={checklistSuggestError}
              undo={undo}
              onUndo={handleUndo}
              onDismissUndo={dismissUndo}
            />
          </Suspense>
        </div>
      </div>

      <AppCreditFooter />

      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("nav.preview")}
          className="fixed inset-0 z-50 h-dvh overflow-hidden bg-surface-container flex justify-center"
          dir={dir}
        >
          <div className="w-full sm:max-w-md h-dvh bg-surface shadow-2xl flex flex-col overflow-hidden">
            <div className="shrink-0 flex items-center gap-2 p-2 bg-white border-b border-outline/20">
              <button
                onClick={() => setPreviewOpen(false)}
                className="flex items-center gap-1 text-ink-muted hover:text-primary bg-surface-container hover:bg-surface-container-high px-2.5 py-1.5 rounded-lg text-xs"
              >
                <ChevronLeft size={14} />
                {t("common.back")}
              </button>
              <div className="ms-auto">{saveStatusBadge}</div>
            </div>
            <div className="flex-1 min-h-0">
              <Suspense fallback={<StepFallback />}>
                <AppFrame
                  isPersonal
                  tripData={tripData}
                  appDesign={appDesign}
                  agentMessages={agentMessages}
                  chatInput={chatInput}
                  onChangeChatInput={setChatInput}
                  onSendMessage={handleSendMessage}
                  chatEndRef={chatEndRef}
                  isSendingMessage={isSendingMessage}
                  chatNotice={chatNotice}
                  onRetryChat={failedChatText ? handleRetryChat : undefined}
                  failedChatText={failedChatText}
                  onUpdateActivity={handleUpdateActivity}
                  onAddActivity={handleAddActivity}
                  onDeleteActivity={handleDeleteActivity}
                  onMoveActivity={handleMoveActivity}
                  onUpdateTrip={handleUpdateTrip}
                  moneyActions={moneyActions}
                  onAddDay={handleAddDay}
                  onDeleteDay={handleDeleteDay}
                  onMoveDay={handleMoveDay}
                  onAddChecklistItem={handleAddChecklistItem}
                  onUpdateChecklistItem={handleUpdateChecklistItem}
                  onDeleteChecklistItem={handleDeleteChecklistItem}
                  onSuggestChecklist={handleSuggestChecklist}
                  isSuggestingChecklist={isSuggestingChecklist}
                  checklistSuggestError={checklistSuggestError}
                  undo={undo}
                  onUndo={handleUndo}
                  onDismissUndo={dismissUndo}
                />
              </Suspense>
            </div>
          </div>
        </div>
      )}

      {conflict && isConflictOpen && (
        <ChoiceDialog
          title={t(`conflict.${conflict.reason}Title`)}
          message={t(`conflict.${conflict.reason}Message`)}
          error={conflictError}
          isBusy={isResolvingConflict}
          onCancel={() => setIsConflictPostponed(true)}
          choices={[
            ...(conflict.reason === "changed"
              ? [
                  {
                    label: t("conflict.saveCopy"),
                    onChoose: () =>
                      resolveConflict(() =>
                        save({
                          asCopy: true,
                          title: t("conflict.copyTitle", { title: tripData.title }),
                        }),
                      ),
                    isPrimary: true,
                  },
                  {
                    label: t("conflict.load"),
                    onChoose: () => resolveConflict(loadSavedVersion),
                  },
                ]
              : [
                  {
                    label: t("conflict.saveAgain"),
                    onChoose: () => resolveConflict(() => save({ asCopy: true })),
                    isPrimary: true,
                  },
                ]),
            { label: t("conflict.later"), onChoose: () => setIsConflictPostponed(true) },
          ]}
        />
      )}

      {answerReplace && (
        <ChoiceDialog
          title={t("replace.title")}
          message={t("replace.message")}
          onCancel={() => answerReplace(false)}
          choices={[
            { label: t("replace.keep"), onChoose: () => answerReplace(false), isPrimary: true },
            { label: t("replace.confirm"), onChoose: () => answerReplace(true) },
          ]}
        />
      )}
    </div>
  );
}

// Loads a "?shared=<tripId>" link's trip and renders only the generated
// app — no builder chrome, no AI chat — so it looks like the real
// mobile/web app trip participants would actually use.
function SharedTripViewer({
  tripId,
  shareKey,
  editToken,
}: {
  tripId: string;
  shareKey: string | null;
  editToken: string | null;
}) {
  const { t, dir } = useI18n();
  const nextSignal = useCancellableCalls();
  const [trip, setTrip] = useState<TripData | null>(null);
  const [appDesign, setAppDesign] = useState<AppDesign>(DEFAULT_APP_DESIGN);
  const [error, setError] = useState<string | null>(null);

  // Edits below (chat or manual) only ever call setTrip — local-only state.
  // Share links are read-only; only the owner re-publishes, from their account.
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [failedChatText, setFailedChatText] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shareKey) {
      setError(translate("shared.loadFailed"));
      return;
    }
    loadSharedTrip(tripId, shareKey)
      .then((result) => {
        // A visitor opening a shared link for the first time has no language
        // preference of their own yet — default the UI (including the
        // "Made with AppMyTrip" footer) to the trip's own language rather
        // than the hardcoded Hebrew fallback. Never overrides an explicit
        // choice (the builder's own, or a returning visitor's).
        setLangIfUnset(result.trip.language);
        setTrip(result.trip);
        setAppDesign(result.appDesign);
        setAgentMessages([{ role: "agent", text: translate("agent.sharedIntro") }]);
      })
      .catch((err) => {
        console.error(err);
        setError(
          err instanceof SharedTripUnavailableError
            ? translate("shared.expired")
            : translate("shared.loadFailed"),
        );
      });
  }, [tripId, shareKey]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [agentMessages]);

  const handleSaveChanges = async () => {
    if (!trip || !shareKey || !editToken) throw new Error("Not an edit link.");
    await saveSharedEdit(tripId, shareKey, editToken, trip, appDesign);
  };

  const handleCreateNewLink = async (): Promise<string> => {
    if (!trip) throw new Error("Trip not loaded yet.");
    await (getCurrentSession() ?? signInWithGoogle());
    const newTripId = await saveTrip(trip, { appDesign, stage: "final" });
    return shareTrip(newTripId, trip, appDesign);
  };

  const sendChatMessage = async (userText: string) => {
    if (!userText.trim() || !trip) return;

    const priorTrip = trip;
    setAgentMessages((prev) => [...prev, { role: "user", text: userText }]);
    setChatInput("");
    setIsSendingMessage(true);
    setChatNotice(null);

    try {
      const res = await agentInteract(priorTrip, userText, null, getAllCredentials(), nextSignal());
      // See TripBuilder's own handleSendMessage for why this is normalized and
      // applied immediately, with new activities enhanced (and merged in) as a
      // separate, non-blocking step below.
      setTrip((prev) => normalizeTripForLoad(restoreAfterAi(prev ?? priorTrip, res.trip_data)));
      setAgentMessages((prev) => [...prev, { role: "agent", text: res.agent_reply }]);
      setFailedChatText(null);

      const newActivities = findNewActivities(priorTrip, res.trip_data);
      if (newActivities.length > 0) {
        // No Step 2 of its own to remember a subset of extras from — always
        // fetch every extra, same as TripBuilder's own no-Step-2-selection
        // fallback.
        const enhancedById = await enhanceActivities(
          newActivities,
          res.trip_data,
          ALL_ENHANCE_OPTIONS,
          nextSignal(),
        );
        if (enhancedById.size > 0) {
          setTrip((prev) =>
            prev ? normalizeTripForLoad(mergeEnhancedActivities(prev, enhancedById)) : prev,
          );
        }
      }
    } catch (err) {
      if (err instanceof AiCancelledError) return;
      console.error(err);
      setChatNotice(describeApiError(err, t("notice.updateFailed")));
      setFailedChatText(userText);
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendChatMessage(chatInput);
  };

  const handleRetryChat = async () => {
    if (!failedChatText) return;
    await sendChatMessage(failedChatText);
  };

  const setLoadedTrip: Dispatch<SetStateAction<TripData>> = (action) => {
    setTrip((prev) => {
      if (!prev) return prev;
      return typeof action === "function" ? action(prev) : action;
    });
  };
  const {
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
  } = useTripEditing(trip ?? EMPTY_TRIP, setLoadedTrip, ALL_ENHANCE_OPTIONS);

  const {
    suggest: handleSuggestChecklist,
    isSuggesting: isSuggestingChecklist,
    error: checklistSuggestError,
  } = useChecklistSuggest(trip ?? EMPTY_TRIP, setLoadedTrip);

  if (error) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-center text-ink-muted p-6"
        dir={dir}
      >
        {error}
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="min-h-screen flex items-center justify-center text-ink-muted" dir={dir}>
        {t("shared.loading")}
      </div>
    );
  }

  return (
    <Suspense fallback={<StepFallback />}>
      <SharedAppPage
        tripData={trip}
        appDesign={appDesign}
        tripId={tripId}
        agentMessages={agentMessages}
        chatInput={chatInput}
        onChangeChatInput={setChatInput}
        onSendMessage={handleSendMessage}
        chatEndRef={chatEndRef}
        isSendingMessage={isSendingMessage}
        chatNotice={chatNotice}
        onRetryChat={failedChatText ? handleRetryChat : undefined}
        failedChatText={failedChatText}
        onUpdateActivity={handleUpdateActivity}
        onAddActivity={handleAddActivity}
        onDeleteActivity={handleDeleteActivity}
        onMoveActivity={handleMoveActivity}
        onUpdateTrip={handleUpdateTrip}
        onAddDay={handleAddDay}
        onDeleteDay={handleDeleteDay}
        onMoveDay={handleMoveDay}
        onAddChecklistItem={handleAddChecklistItem}
        onUpdateChecklistItem={handleUpdateChecklistItem}
        onDeleteChecklistItem={handleDeleteChecklistItem}
        onSuggestChecklist={handleSuggestChecklist}
        isSuggestingChecklist={isSuggestingChecklist}
        checklistSuggestError={checklistSuggestError}
        undo={undo}
        onUndo={handleUndo}
        onDismissUndo={dismissUndo}
        onImportTrip={(importedTrip, importedAppDesign) => {
          dismissUndo();
          setTrip(importedTrip);
          setAppDesign(importedAppDesign);
        }}
        onCreateNewLink={handleCreateNewLink}
        onSaveChanges={editToken ? handleSaveChanges : undefined}
      />
    </Suspense>
  );
}

export default function App() {
  return (
    <>
      {SHARED_TRIP_ID ? (
        <SharedTripViewer
          tripId={SHARED_TRIP_ID}
          shareKey={SHARED_TRIP_KEY}
          editToken={SHARED_EDIT_TOKEN}
        />
      ) : (
        <TripBuilder />
      )}
    </>
  );
}
