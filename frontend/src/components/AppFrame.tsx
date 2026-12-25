import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  DollarSign,
  ImageIcon,
  ListChecks,
  ListPlus,
  Map,
  MessageCircle,
  Pencil,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { Activity, TripData } from "../api";
import type { TripUndo } from "../hooks/useTripEditing";
import { useI18n, type Lang, type TranslationKey } from "../i18n/useI18n";
import { usePodcastPlayer } from "../hooks/usePodcastPlayer";
import {
  type AppDesign,
  type AppTab,
  BACKGROUND_TEMPLATE_CLASSES,
  DENSITY_CLASSES,
  effectiveCurrency,
  FONT_CLASSES,
  formatTripDates,
  headerBackgroundStyle,
  resolveAccentDark,
  resolveDefaultTab,
  themeClassForDesign,
} from "../services/appDesign";
import { hebrewWeekdayLetter, tripStartWeekdayIndex } from "../services/hebrewDate";
import { currentTripDayNum } from "../services/icsExport";
import { safeUrl } from "../services/safeUrl";
import {
  applyViewPreferences,
  loadViewPreferences,
  preferencesFrom,
  saveViewPreferences,
  type ViewPreferences,
} from "../services/viewPreferences";
import type { AgentMessage } from "./ChatPanel";
import ChatPanel from "./ChatPanel";
import ChecklistPanel, { type ChecklistItemEdit, type ChecklistTarget } from "./ChecklistPanel";
import ItineraryList from "./ItineraryList";
import PodcastPlayer from "./PodcastPlayer";
import MoneyPanel, { type MoneyActions } from "./MoneyPanel";
import PriceSummary from "./PriceSummary";
import ViewPreferencesPanel from "./ViewPreferencesPanel";

// Leaflet + react-leaflet are large and only needed on the map tab — keep them
// out of the initial AppFrame chunk.
const MapTab = lazy(() => import("./MapTab"));

const SCROLL_ARROW_THRESHOLD = 4;

// Builder and shared-viewer are the same origin (see App.tsx's `?shared=`
// handling) — linking here just takes a trip participant to the AppMyTrip
// homepage to build their own trip.
const APP_HOME_URL = typeof window !== "undefined" ? window.location.origin : "/";

const NAV_TABS: {
  id: AppTab;
  icon: typeof Calendar;
  labelKey: TranslationKey;
}[] = [
  { id: "itinerary", icon: Calendar, labelKey: "appFrame.tab.itinerary" },
  { id: "checklist", icon: ListChecks, labelKey: "appFrame.tab.checklist" },
  { id: "map", icon: Map, labelKey: "appFrame.tab.map" },
  { id: "price", icon: DollarSign, labelKey: "appFrame.tab.price" },
  { id: "chat", icon: MessageCircle, labelKey: "appFrame.tab.chat" },
];

function weekdayLabel(index: number, lang: Lang): string {
  if (lang === "he") return `${hebrewWeekdayLetter(index)}'`;
  const date = new Date(2024, 0, 7 + (((index % 7) + 7) % 7));
  return new Intl.DateTimeFormat(lang, { weekday: "short" }).format(date);
}

const UNDO_LABEL_KEYS: Record<TripUndo["kind"], TranslationKey> = {
  activityDeleted: "undo.activityDeleted",
  activityMoved: "undo.activityMoved",
  dayDeleted: "undo.dayDeleted",
  checklistItemDeleted: "undo.checklistItemDeleted",
  expenseDeleted: "undo.expenseDeleted",
};

/** While the trip is under way, today's day wins over the configured start day. */
function startDayIndex(trip: TripData, startDay: number): number {
  const days = trip.days ?? [];
  if (!days.length) return 0;
  const openOn = currentTripDayNum(trip, new Date()) ?? startDay;
  const idx = days.findIndex((d) => d.dayNum === openOn);
  return idx >= 0 ? idx : 0;
}

/**
 * The actual generated-app UI: header, day tabs, itinerary/map/chat content,
 * podcast player and bottom nav. Rendered inside a phone bezel by
 * PhonePreview (live builder preview) and full-screen by SharedAppPage
 * (the standalone link people share with trip participants).
 */
export default function AppFrame({
  tripData,
  appDesign: tripDesign,
  isPersonal = false,
  agentMessages,
  chatInput,
  onChangeChatInput,
  onSendMessage,
  chatEndRef,
  isSendingMessage,
  chatNotice,
  onRetryChat,
  failedChatText,
  onUpdateActivity,
  onAddActivity,
  onDeleteActivity,
  onMoveActivity,
  onUpdateTrip,
  moneyActions,
  onAddDay,
  onDeleteDay,
  onMoveDay,
  isLocalOnly,
  localOnlyNoticeText,
  welcomeStorageKey,
  onAddChecklistItem,
  onUpdateChecklistItem,
  onDeleteChecklistItem,
  onSuggestChecklist,
  isSuggestingChecklist,
  checklistSuggestError,
  undo,
  onUndo,
  onDismissUndo,
}: {
  tripData: TripData;
  appDesign: AppDesign;
  /** Applies, and offers to change, how this person likes to see their trips. */
  isPersonal?: boolean;
  agentMessages: AgentMessage[];
  chatInput: string;
  onChangeChatInput: (text: string) => void;
  onSendMessage: (e: React.FormEvent) => void;
  chatEndRef: RefObject<HTMLDivElement>;
  isSendingMessage?: boolean;
  chatNotice?: string | null;
  onRetryChat?: () => void;
  failedChatText?: string | null;
  onUpdateActivity: (dayIndex: number, activityId: string, patch: Partial<Activity>) => void;
  onAddActivity?: (dayIndex: number, activity: Activity) => void;
  onDeleteActivity?: (dayIndex: number, activityId: string) => void;
  onMoveActivity?: (fromDay: number, activityId: string, toDay: number, toIndex?: number) => void;
  onUpdateTrip: (patch: Partial<Pick<TripData, "title" | "dates" | "photo_album_url">>) => void;
  /** Omit to show only the planned prices: a shared trip carries no spending. */
  moneyActions?: MoneyActions;
  /** Appends a new, empty day at the end of the trip. */
  onAddDay?: () => void;
  onDeleteDay?: (dayIndex: number) => void;
  /** Moves the day at `fromIndex` to `toIndex`, shifting the days between them. */
  onMoveDay?: (fromIndex: number, toIndex: number) => void;
  isLocalOnly?: boolean;
  localOnlyNoticeText?: string;
  /** When set, a non-empty welcomeMessage is shown once until dismissed (shared-link flow). */
  welcomeStorageKey?: string;
  /** Checklist edits. `null` targets the trip-wide list, a number targets that day. */
  onAddChecklistItem?: (target: ChecklistTarget, text: string) => void;
  onUpdateChecklistItem?: (
    target: ChecklistTarget,
    itemId: string,
    edit: ChecklistItemEdit,
  ) => void;
  onDeleteChecklistItem?: (target: ChecklistTarget, itemId: string) => void;
  /** Omit to hide the "AI suggestions" button entirely (e.g. a read-only view). */
  onSuggestChecklist?: () => void;
  isSuggestingChecklist?: boolean;
  checklistSuggestError?: string | null;
  /** The last destructive edit, offered for undo until it times out. */
  undo?: TripUndo | null;
  onUndo?: () => void;
  onDismissUndo?: () => void;
}) {
  const { t, lang, dir } = useI18n();
  const isRtl = dir === "rtl";
  const PrevDaysIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextDaysIcon = isRtl ? ChevronLeft : ChevronRight;
  const [preferences, setPreferences] = useState(loadViewPreferences);
  const [isChoosingView, setIsChoosingView] = useState(false);
  // Memoized: effects below depend on its fields' identity.
  const appDesign = useMemo(
    () => (isPersonal && preferences ? applyViewPreferences(tripDesign, preferences) : tripDesign),
    [isPersonal, preferences, tripDesign],
  );
  const changePreferences = (next: ViewPreferences | null) => {
    setPreferences(next);
    saveViewPreferences(next);
  };
  const days = tripData.days ?? [];
  const hasTrip = days.length > 0;
  const [activeDay, setActiveDay] = useState(() => startDayIndex(tripData, appDesign.startDay));
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    resolveDefaultTab(appDesign.defaultTab, appDesign.visibleTabs),
  );
  const [focusActivityId, setFocusActivityId] = useState<string | null>(null);
  const [isEditingHeader, setIsEditingHeader] = useState(false);
  const [isManagingDays, setIsManagingDays] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [datesDraft, setDatesDraft] = useState("");
  const [albumUrlDraft, setAlbumUrlDraft] = useState("");
  const [showWelcome, setShowWelcome] = useState(false);
  const {
    playingPodcast,
    progress,
    error: podcastError,
    togglePlay,
    stop,
  } = usePodcastPlayer(tripData.language);
  const tabsRef = useRef<HTMLDivElement>(null);

  const themeClass = themeClassForDesign(appDesign);
  const accentColor = resolveAccentDark(appDesign);
  const density = DENSITY_CLASSES[appDesign.density];
  const fontClass = FONT_CLASSES[appDesign.font];
  const bgClass = BACKGROUND_TEMPLATE_CLASSES[appDesign.backgroundTemplate];
  const safeDayIdx = Math.min(activeDay, Math.max(0, days.length - 1));
  const tripStartWeekday = tripData.startWeekday ?? tripStartWeekdayIndex(tripData.dates);
  const navById = Object.fromEntries(NAV_TABS.map((tab) => [tab.id, tab]));
  const visibleNavTabs = appDesign.tabOrder
    .filter((id) => appDesign.visibleTabs[id])
    .map((id) => navById[id])
    .filter(Boolean);
  const displayDates = formatTripDates(tripData.dates, appDesign.dateFormat);
  const currency = effectiveCurrency(appDesign);
  const albumUrl = safeUrl(tripData.photo_album_url);

  // Only jump to the configured start day when the trip's day *count* changes
  // (a genuinely different/reloaded trip) — not on every edit, which creates a
  // new `days` array reference (e.g. deleting a single activity) without
  // changing which day the user is looking at. Days added or deleted right
  // here pick their own day to show.
  const isOwnDayEditRef = useRef(false);
  useEffect(() => {
    if (isOwnDayEditRef.current) {
      isOwnDayEditRef.current = false;
      return;
    }
    setActiveDay(startDayIndex(tripData, appDesign.startDay));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appDesign.startDay, days.length]);

  // Scrolls only the tab strip: scrollIntoView would also move the page when
  // this frame is the desktop preview below the fold.
  useEffect(() => {
    const strip = tabsRef.current;
    const tab = strip?.querySelector('[aria-selected="true"]');
    if (!strip || !tab) return;
    const stripRect = strip.getBoundingClientRect();
    const tabRect = tab.getBoundingClientRect();
    strip.scrollLeft += tabRect.left + tabRect.width / 2 - (stripRect.left + stripRect.width / 2);
  }, [activeDay, days.length]);

  // The effect below moves on from it when it is hidden.
  useEffect(() => {
    setActiveTab(appDesign.defaultTab);
  }, [appDesign.defaultTab]);

  useEffect(() => {
    if (!appDesign.visibleTabs[activeTab]) {
      setActiveTab(resolveDefaultTab(appDesign.defaultTab, appDesign.visibleTabs));
    }
  }, [appDesign.visibleTabs, activeTab, appDesign.defaultTab]);

  useEffect(() => {
    if (!welcomeStorageKey || !appDesign.welcomeMessage.trim()) {
      setShowWelcome(false);
      return;
    }
    const dismissed = localStorage.getItem(`welcome-dismissed-${welcomeStorageKey}`);
    setShowWelcome(!dismissed);
  }, [welcomeStorageKey, appDesign.welcomeMessage]);

  const dismissWelcome = () => {
    if (welcomeStorageKey) {
      localStorage.setItem(`welcome-dismissed-${welcomeStorageKey}`, "1");
    }
    setShowWelcome(false);
  };

  const startEditingHeader = () => {
    setTitleDraft(tripData.title);
    setDatesDraft(tripData.dates);
    setAlbumUrlDraft(tripData.photo_album_url ?? "");
    setIsEditingHeader(true);
  };

  const saveHeaderEdit = () => {
    onUpdateTrip({
      title: titleDraft,
      dates: datesDraft,
      photo_album_url: albumUrlDraft.trim() || null,
    });
    setIsEditingHeader(false);
  };

  const scrollTabs = (direction: 1 | -1) => {
    tabsRef.current?.scrollBy({ left: (isRtl ? -direction : direction) * 140, behavior: "smooth" });
  };

  const handleUpdateActivity = (activityId: string, patch: Partial<Activity>) =>
    onUpdateActivity(safeDayIdx, activityId, patch);

  const handleAddActivity = (activity: Activity) => onAddActivity?.(safeDayIdx, activity);

  const handleDeleteActivity = (activityId: string) => {
    onDeleteActivity?.(safeDayIdx, activityId);
    setFocusActivityId((prev) => (prev === activityId ? null : prev));
  };

  const handleMoveActivity = (activityId: string, toDay: number, toIndex?: number) =>
    onMoveActivity?.(safeDayIdx, activityId, toDay, toIndex);

  // Keeps the view on the day being reordered instead of leaving `activeDay`
  // pointing at whatever day the index now belongs to.
  const handleMoveDay = (fromIndex: number, toIndex: number) => {
    onMoveDay?.(fromIndex, toIndex);
    setActiveDay(toIndex);
  };

  const handleAddDay = () => {
    if (!onAddDay) return;
    isOwnDayEditRef.current = true;
    onAddDay();
    setActiveDay(days.length);
  };

  const handleDeleteDay = (dayIndex: number) => {
    if (!onDeleteDay) return;
    isOwnDayEditRef.current = true;
    onDeleteDay(dayIndex);
    if (dayIndex < safeDayIdx) setActiveDay(safeDayIdx - 1);
  };

  const handleUndo = () => {
    isOwnDayEditRef.current = undo?.kind === "dayDeleted";
    onUndo?.();
    if (undo?.kind === "dayDeleted") setActiveDay(Number(undo.name) - 1);
  };

  const handleShowOnMap = (activityId: string) => {
    if (!appDesign.visibleTabs.map) return;
    setFocusActivityId(activityId);
    setActiveTab("map");
  };

  const headerStyle = headerBackgroundStyle(appDesign);
  const useCustomHeader = Boolean(headerStyle);

  return (
    <div className={`w-full h-full flex flex-col ${fontClass} print:h-auto pdf-inner`}>
      <div
        className={`${useCustomHeader ? "" : themeClass} shrink-0 text-white pt-10 pb-4 px-6 shadow-md transition-colors duration-300 relative`}
        style={headerStyle}
      >
        {isEditingHeader ? (
          <div className="flex flex-col gap-2">
            <input
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              className={`${density.headerTitle} font-bold bg-white/10 placeholder-white/60 rounded-lg px-2 py-1 outline-none focus:ring-2 focus:ring-white/40`}
              placeholder={t("appFrame.titlePlaceholder")}
            />
            <input
              value={datesDraft}
              onChange={(e) => setDatesDraft(e.target.value)}
              className={`${density.headerSub} bg-white/10 placeholder-white/60 rounded-lg px-2 py-1 outline-none focus:ring-2 focus:ring-white/40`}
              placeholder={t("appFrame.datesPlaceholder")}
            />
            <input
              type="url"
              value={albumUrlDraft}
              onChange={(e) => setAlbumUrlDraft(e.target.value)}
              className={`${density.headerSub} bg-white/10 placeholder-white/60 rounded-lg px-2 py-1 outline-none focus:ring-2 focus:ring-white/40`}
              placeholder={t("appFrame.albumPlaceholder")}
            />
            <div className="flex gap-2 mt-1">
              <button
                onClick={saveHeaderEdit}
                aria-label={t("appFrame.saveHeaderAria")}
                className="flex items-center gap-1 text-xs bg-white/20 hover:bg-white/30 rounded-lg px-2 py-1"
              >
                <Check size={12} />
                {t("common.save")}
              </button>
              <button
                onClick={() => setIsEditingHeader(false)}
                aria-label={t("appFrame.cancelEditAria")}
                className="flex items-center gap-1 text-xs bg-white/10 hover:bg-white/20 rounded-lg px-2 py-1"
              >
                <X size={12} />
                {t("common.cancel")}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className={`${density.headerTitle} font-bold`}>
                  {tripData.title || t("appFrame.titleFallback")}
                </h2>
                {albumUrl && (
                  <a
                    href={albumUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t("appFrame.albumAria")}
                    className="text-white/70 hover:text-white"
                  >
                    <ImageIcon size={16} />
                  </a>
                )}
              </div>
              <p className={`${density.headerSub} opacity-80`}>
                {displayDates || (!hasTrip && t("appFrame.datesFallback"))}
              </p>
              {appDesign.organizerName && (
                <p className={`${density.headerSub} opacity-90 mt-0.5`}>
                  {appDesign.organizerName}
                </p>
              )}
              {appDesign.tagline && (
                <p className={`${density.headerSub} opacity-70 italic mt-0.5`}>
                  {appDesign.tagline}
                </p>
              )}
            </div>
            {hasTrip && (
              <div className="flex -m-2.5">
                {isPersonal && (
                  <button
                    onClick={() => setIsChoosingView((v) => !v)}
                    aria-label={t("view.heading")}
                    aria-expanded={isChoosingView}
                    className="text-white/70 hover:text-white p-2.5"
                  >
                    <SlidersHorizontal size={16} />
                  </button>
                )}
                <button
                  onClick={startEditingHeader}
                  aria-label={t("appFrame.editHeaderAria")}
                  className="text-white/70 hover:text-white p-2.5"
                >
                  <Pencil size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {isPersonal && isChoosingView && (
        <ViewPreferencesPanel
          design={tripDesign}
          preferences={preferences ?? preferencesFrom(tripDesign)}
          onChange={changePreferences}
          onReset={() => changePreferences(null)}
        />
      )}

      {showWelcome && (
        <div className="shrink-0 bg-primary/10 border-b border-primary/20 px-4 py-3 flex items-start gap-3 animate-fade-in">
          <p className="flex-1 text-sm text-ink">{appDesign.welcomeMessage}</p>
          <button
            onClick={dismissWelcome}
            className="shrink-0 text-xs font-medium text-primary hover:text-primary-dark px-2 py-1 rounded-lg bg-white/80"
          >
            {t("step4.welcomeDismiss")}
          </button>
        </div>
      )}

      {isLocalOnly && hasTrip && (
        <p className="no-print shrink-0 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs text-center py-1.5 px-3">
          {localOnlyNoticeText ?? t("appFrame.localOnlyNotice")}
        </p>
      )}

      {hasTrip && (
        <div className="no-print shrink-0 flex items-center gap-2 bg-white border-b border-outline/40 px-3 py-2.5">
          {days.length > SCROLL_ARROW_THRESHOLD && (
            <button
              onClick={() => scrollTabs(-1)}
              aria-label={t("appFrame.scrollPrevAria")}
              className="flex-shrink-0 p-1 text-ink-muted hover:text-primary"
            >
              <PrevDaysIcon size={18} />
            </button>
          )}
          <div ref={tabsRef} role="tablist" className="flex gap-2 overflow-x-auto hide-scrollbar">
            {days.map((d, idx) => (
              <button
                key={idx}
                role="tab"
                aria-selected={safeDayIdx === idx}
                aria-label={t("appFrame.day", { num: d.dayNum })}
                onClick={() => {
                  setActiveDay(idx);
                  setFocusActivityId(null);
                }}
                className={`px-4 py-1.5 rounded-full font-semibold text-sm whitespace-nowrap transition-colors ${
                  safeDayIdx === idx
                    ? "text-white"
                    : "bg-surface-container text-ink-muted hover:bg-surface-container-high"
                }`}
                style={safeDayIdx === idx ? { backgroundColor: accentColor } : undefined}
              >
                {t("appFrame.day", { num: d.dayNum })}
                {tripStartWeekday !== null && (
                  <span className="text-[10px] opacity-70">
                    {" "}
                    ({weekdayLabel(tripStartWeekday + d.dayNum - 1, lang)})
                  </span>
                )}
              </button>
            ))}
          </div>
          {days.length > SCROLL_ARROW_THRESHOLD && (
            <button
              onClick={() => scrollTabs(1)}
              aria-label={t("appFrame.scrollNextAria")}
              className="flex-shrink-0 p-1 text-ink-muted hover:text-primary"
            >
              <NextDaysIcon size={18} />
            </button>
          )}
          {(onAddDay || onDeleteDay || onMoveDay) && (
            <button
              onClick={() => setIsManagingDays((v) => !v)}
              aria-label={t("appFrame.manageDaysAria")}
              aria-pressed={isManagingDays}
              className={`flex-shrink-0 p-1.5 rounded-full transition-colors ${
                isManagingDays ? "bg-primary/10 text-primary" : "text-ink-muted hover:text-primary"
              }`}
            >
              <ListPlus size={16} />
            </button>
          )}
        </div>
      )}

      {hasTrip && isManagingDays && (
        <div className="no-print shrink-0 bg-surface-container border-b border-outline/40 px-3 py-3 space-y-2 max-h-64 overflow-y-auto">
          <p className="text-xs font-medium text-ink-muted">{t("appFrame.manageDaysHeading")}</p>
          {days.map((d, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-2 bg-white rounded-lg px-3 py-2 shadow-sm"
            >
              <span className="text-sm font-medium text-ink">
                {t("appFrame.day", { num: d.dayNum })}
                {tripStartWeekday !== null && (
                  <span className="text-[10px] text-ink-muted opacity-70">
                    {" "}
                    ({weekdayLabel(tripStartWeekday + d.dayNum - 1, lang)})
                  </span>
                )}
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  onClick={() => handleMoveDay(idx, 0)}
                  disabled={!onMoveDay || idx === 0}
                  aria-label={t("appFrame.moveDayToStartAria")}
                  className="p-1 text-ink-muted hover:text-primary disabled:opacity-30 disabled:hover:text-ink-muted"
                >
                  <ChevronsLeft size={14} />
                </button>
                <button
                  onClick={() => handleMoveDay(idx, idx - 1)}
                  disabled={!onMoveDay || idx === 0}
                  aria-label={t("appFrame.moveDayEarlierAria")}
                  className="p-1 text-ink-muted hover:text-primary disabled:opacity-30 disabled:hover:text-ink-muted"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  onClick={() => handleMoveDay(idx, idx + 1)}
                  disabled={!onMoveDay || idx === days.length - 1}
                  aria-label={t("appFrame.moveDayLaterAria")}
                  className="p-1 text-ink-muted hover:text-primary disabled:opacity-30 disabled:hover:text-ink-muted"
                >
                  <ChevronRight size={14} />
                </button>
                <button
                  onClick={() => handleMoveDay(idx, days.length - 1)}
                  disabled={!onMoveDay || idx === days.length - 1}
                  aria-label={t("appFrame.moveDayToEndAria")}
                  className="p-1 text-ink-muted hover:text-primary disabled:opacity-30 disabled:hover:text-ink-muted"
                >
                  <ChevronsRight size={14} />
                </button>
                {onDeleteDay && (
                  <button
                    onClick={() => handleDeleteDay(idx)}
                    aria-label={t("appFrame.deleteDayAria")}
                    className="p-1 text-red-500 hover:text-red-700"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
          {onAddDay && (
            <button
              onClick={handleAddDay}
              className="w-full flex items-center justify-center gap-2 text-sm font-semibold text-primary hover:text-primary-dark py-2 border-2 border-dashed border-outline rounded-lg"
            >
              <Plus size={16} />
              {t("appFrame.addDay")}
            </button>
          )}
        </div>
      )}

      <div
        className={`flex-1 overflow-y-auto ${density.contentPad} ${bgClass} ${activeTab === "map" && !playingPodcast ? "pb-3" : "pb-24"} print:overflow-visible print:pb-0 print:bg-white pdf-scroll`}
      >
        {!hasTrip && (
          <div className="h-full flex flex-col items-center justify-center text-center text-ink-muted gap-3 px-6">
            <Smartphone size={40} className="opacity-40" />
            <p className="text-sm">{t("appFrame.emptyState")}</p>
          </div>
        )}

        {/* One list per day: inactive days stay display:none on screen (so
            Testing Library / a11y tree only see the active day) and are forced
            visible again by the print stylesheet so the full itinerary prints. */}
        {hasTrip && appDesign.visibleTabs.itinerary && (
          <div
            className={activeTab === "itinerary" ? "space-y-8" : "space-y-8 print-only-block"}
            style={activeTab === "itinerary" ? undefined : { display: "none" }}
          >
            {days.map((d, idx) => (
              <section
                key={d.dayNum}
                className="break-inside-avoid print-day"
                style={idx === safeDayIdx ? undefined : { display: "none" }}
              >
                <h2
                  className="text-lg font-bold mb-3"
                  style={idx === safeDayIdx ? { display: "none" } : undefined}
                >
                  {t("appFrame.day", { num: d.dayNum })}
                </h2>
                <ItineraryList
                  activities={d.activities}
                  themeClass={themeClass}
                  accentColor={accentColor}
                  playingPodcast={idx === safeDayIdx ? playingPodcast : null}
                  onPlayPodcast={togglePlay}
                  onUpdateActivity={idx === safeDayIdx ? handleUpdateActivity : () => {}}
                  onAddActivity={
                    idx === safeDayIdx && onAddActivity ? handleAddActivity : undefined
                  }
                  onDeleteActivity={
                    idx === safeDayIdx && onDeleteActivity ? handleDeleteActivity : undefined
                  }
                  arrange={
                    idx === safeDayIdx && onMoveActivity
                      ? {
                          dayNums: days.map((other) => other.dayNum),
                          dayIndex: idx,
                          onMove: handleMoveActivity,
                        }
                      : undefined
                  }
                  onShowOnMap={
                    idx === safeDayIdx && appDesign.visibleTabs.map ? handleShowOnMap : undefined
                  }
                  isLocalOnly={isLocalOnly}
                  currency={currency}
                  cardPad={density.cardPad}
                  cardLayout={appDesign.cardLayout}
                  cornerStyle={appDesign.cornerStyle}
                  showPodcasts={appDesign.showPodcasts}
                />
              </section>
            ))}
          </div>
        )}

        {/* Printed alongside the itinerary rather than hidden like map/price/
            chat: the point of a packing list is to have it with you, and a
            printed trip that omits it is missing half the job. */}
        {hasTrip && appDesign.visibleTabs.checklist && (
          <div
            className={activeTab === "checklist" ? undefined : "print-only-block"}
            style={activeTab === "checklist" ? undefined : { display: "none" }}
          >
            <ChecklistPanel
              tripData={tripData}
              activeDayIndex={safeDayIdx}
              ticksScope={welcomeStorageKey}
              onAddItem={onAddChecklistItem}
              onUpdateItem={onUpdateChecklistItem}
              onDeleteItem={onDeleteChecklistItem}
              onSuggest={onSuggestChecklist}
              isSuggesting={isSuggestingChecklist}
              suggestError={checklistSuggestError}
            />
          </div>
        )}

        {hasTrip && activeTab === "map" && appDesign.visibleTabs.map && (
          <div className="h-full w-full animate-fade-in print:hidden pdf-hide">
            <Suspense
              fallback={
                <div className="h-full flex items-center justify-center text-ink-muted text-sm">
                  …
                </div>
              }
            >
              <MapTab
                tripData={tripData}
                dayIndex={safeDayIdx}
                onSelectDay={setActiveDay}
                onUpdateActivity={handleUpdateActivity}
                onAddActivity={onAddActivity ? handleAddActivity : undefined}
                focusActivityId={focusActivityId}
                onClearFocus={() => setFocusActivityId(null)}
                mapTileStyle={appDesign.mapTileStyle}
                showRoutes={appDesign.showMapRoutes}
                routeColor={accentColor}
              />
            </Suspense>
          </div>
        )}

        {hasTrip && activeTab === "price" && appDesign.visibleTabs.price && (
          <div
            className={`${moneyActions ? "space-y-4" : "h-full"} animate-fade-in print:hidden pdf-hide`}
          >
            {moneyActions && (
              <>
                <MoneyPanel tripData={tripData} currency={currency} actions={moneyActions} />
                <h3 className="font-bold text-ink pt-2">{t("money.plannedPrices")}</h3>
              </>
            )}
            <PriceSummary tripData={tripData} currency={currency} />
          </div>
        )}

        {hasTrip && activeTab === "chat" && appDesign.visibleTabs.chat && (
          <div className="h-full animate-fade-in print:hidden pdf-hide">
            <ChatPanel
              agentMessages={agentMessages}
              chatEndRef={chatEndRef}
              chatInput={chatInput}
              onChangeChatInput={onChangeChatInput}
              onSendMessage={onSendMessage}
              isSending={isSendingMessage}
              notice={chatNotice}
              onRetry={onRetryChat}
              failedText={failedChatText}
              language={tripData.language}
            />
          </div>
        )}
      </div>

      {playingPodcast && (
        <div className="no-print">
          <PodcastPlayer
            activity={playingPodcast}
            progress={progress}
            error={podcastError}
            onClose={stop}
          />
        </div>
      )}

      {undo && onUndo && (
        <div
          role="status"
          className="no-print shrink-0 flex items-center gap-2 bg-ink text-white text-sm ps-4 pe-2 py-1.5"
        >
          <span className="flex-1 min-w-0 truncate">
            {t(UNDO_LABEL_KEYS[undo.kind], { name: undo.name })}
          </span>
          <button
            onClick={handleUndo}
            className="shrink-0 flex items-center gap-1.5 font-semibold px-3 py-2 rounded-lg hover:bg-white/10"
          >
            <Undo2 size={16} />
            {t("undo.action")}
          </button>
          <button
            onClick={onDismissUndo}
            aria-label={t("undo.dismissAria")}
            className="shrink-0 p-2.5 rounded-lg hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {visibleNavTabs.length > 0 && (
        <div className="no-print shrink-0 bg-white border-t border-outline/40 flex justify-around p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 relative shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
          {visibleNavTabs.map(({ id, icon: Icon, labelKey }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? "page" : undefined}
              aria-label={t(labelKey)}
              className={`flex flex-col items-center gap-1 ${activeTab === id ? "text-secondary-dark" : "text-ink-muted"}`}
            >
              <Icon size={20} aria-hidden />
              <span className={density.navLabel}>{t(labelKey)}</span>
            </button>
          ))}
        </div>
      )}

      {hasTrip && (
        <a
          href={APP_HOME_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="no-print shrink-0 block text-center bg-surface-container/70 hover:bg-surface-container text-[10px] text-ink-muted hover:text-primary py-1 px-3"
        >
          {t("appFrame.madeWith")}
        </a>
      )}
    </div>
  );
}
