import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bed,
  Landmark,
  Link as LinkIcon,
  MapPin,
  Navigation,
  Pause,
  Pencil,
  Plane,
  Play,
  Plus,
  Trash2,
  Utensils,
  Volume2,
} from "lucide-react";
import type { Activity, TravelMode } from "../api";
import { useI18n } from "../i18n/useI18n";
import { type CardLayout, type CornerStyle, CORNER_CARD_CLASSES } from "../services/appDesign";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABEL_KEYS } from "../services/activityTypes";
import { newActivityId } from "../services/id";
import {
  googleMapsLegUrl,
  googleMapsPlaceUrl,
  hasMapLink,
  hasUnverifiedPin,
  parseMapUrlCoords,
  wazeUrl,
} from "../services/mapLinks";
import { safeUrl } from "../services/safeUrl";
import {
  isDrivingMode,
  legTravelMode,
  TRAVEL_MODES,
  TRAVEL_MODE_ICONS,
  TRAVEL_MODE_LABEL_KEYS,
} from "../services/travelMode";
import LocationPicker from "./LocationPicker";

const ACTIVITY_ICONS: Record<Activity["type"], typeof Utensils> = {
  food: Utensils,
  lodging: Bed,
  transport: Plane,
  attraction: Landmark,
};

// Per-category accent used for the card's leading border and the price chip,
// matching the Stitch design system's "status border" pattern.
const ACTIVITY_ACCENT: Record<Activity["type"], { border: string; chip: string }> = {
  attraction: { border: "border-s-emerald-500", chip: "bg-emerald-100 text-emerald-700" },
  food: { border: "border-s-secondary", chip: "bg-secondary/10 text-secondary-dark" },
  lodging: { border: "border-s-indigo-500", chip: "bg-indigo-100 text-indigo-700" },
  transport: { border: "border-s-sky-500", chip: "bg-sky-100 text-sky-700" },
};

export default function ItineraryList({
  activities,
  themeClass,
  playingPodcast,
  onPlayPodcast,
  onUpdateActivity,
  onAddActivity,
  onDeleteActivity,
  arrange,
  onShowOnMap,
  isLocalOnly,
  currency = "₪",
  cardPad = "p-4",
  cardLayout = "list",
  cornerStyle = "rounded",
  showPodcasts = true,
  accentColor,
}: {
  activities: Activity[];
  themeClass: string;
  accentColor?: string;
  playingPodcast: Activity | null;
  onPlayPodcast: (act: Activity) => void;
  onUpdateActivity: (activityId: string, patch: Partial<Activity>) => void;
  onAddActivity?: (activity: Activity) => void;
  onDeleteActivity?: (activityId: string) => void;
  /** Omit to hide reordering (e.g. on days that aren't the open one). */
  arrange?: {
    dayNums: number[];
    dayIndex: number;
    onMove: (activityId: string, toDay: number, toIndex?: number) => void;
  };
  onShowOnMap?: (activityId: string) => void;
  isLocalOnly?: boolean;
  currency?: string;
  cardPad?: string;
  cardLayout?: CardLayout;
  cornerStyle?: CornerStyle;
  showPodcasts?: boolean;
}) {
  const { t } = useI18n();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Activity>>({});
  const [arrangingId, setArrangingId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  // Feedback for a pasted Google Maps link: whether the pin moved with it.
  const [mapUrlNotice, setMapUrlNotice] = useState<"updated" | "noCoords" | null>(null);

  // Centers the location picker's mini map near the day's other stops instead of
  // defaulting to a fixed spot halfway across the world.
  const anchorCenter = activities.find((a) => a.map_coordinates)?.map_coordinates ?? undefined;

  const startEdit = (act: Activity) => {
    setEditingId(act.id);
    setMapUrlNotice(null);
    setDraft({
      time: act.time,
      title: act.title,
      desc: act.desc,
      type: act.type,
      price: act.price,
      url: act.url,
      map_coordinates: act.map_coordinates,
      map_url: act.map_url,
      travel_mode: act.travel_mode,
    });
  };

  /**
   * Pasting a Maps link is how a user corrects a pin the AI put in the wrong
   * place, so pull the coordinates out of it as well as storing the link — that
   * repairs the in-app map and the day-route link too, neither of which can be
   * built from an arbitrary URL. Short links (maps.app.goo.gl) carry no
   * coordinates and can't be followed cross-origin, so those say so instead of
   * silently doing nothing.
   */
  const changeMapUrl = (value: string) => {
    const coords = parseMapUrlCoords(value);
    setDraft((d) => ({ ...d, map_url: value, ...(coords ? { map_coordinates: coords } : {}) }));
    if (!value.trim()) {
      setMapUrlNotice(null);
      return;
    }
    setMapUrlNotice(coords ? "updated" : "noCoords");
  };

  const saveEdit = (activityId: string) => {
    onUpdateActivity(activityId, draft);
    setEditingId(null);
    setDraft({});
    setMapUrlNotice(null);
  };

  const startAdd = () => {
    setIsAdding(true);
    setMapUrlNotice(null);
    setDraft({ time: "", title: "", desc: "", type: "attraction" });
  };

  const saveAdd = () => {
    if (!draft.title?.trim()) return;
    // If the user left price/link/location blank, the AI always looks up a
    // real location (and any other enabled extras) for activities missing them
    // (see enhanceNewActivities in App.tsx), so leaving map_coordinates null here
    // is safe — it gets filled in instead of reusing another activity's spot.
    onAddActivity?.({
      id: newActivityId(),
      time: draft.time ?? "",
      title: draft.title.trim(),
      desc: draft.desc ?? "",
      type: draft.type ?? "attraction",
      price: draft.price ?? null,
      url: draft.url ?? null,
      map_coordinates: draft.map_coordinates ?? null,
      map_url: draft.map_url?.trim() || null,
      travel_mode: draft.travel_mode ?? null,
    });
    setIsAdding(false);
    setDraft({});
  };

  const cornerClass = CORNER_CARD_CLASSES[cornerStyle];
  const listClass =
    cardLayout === "timeline" ? "relative border-s-2 border-outline/30 ps-4 ms-2" : "";

  // Shared by the edit and add forms — both drive the same `draft`, and these
  // two fields belong together: the Maps link is the escape hatch for a wrong
  // pin, and the travel mode decides which navigation links the card offers.
  const mapLinkAndModeFields = (
    <>
      <label className="flex flex-col gap-1 text-[11px] text-ink-muted min-w-0">
        {t("itinerary.mapUrlLabel")}
        <input
          type="url"
          dir="ltr"
          inputMode="url"
          placeholder={t("itinerary.mapUrlHint")}
          value={draft.map_url ?? ""}
          onChange={(e) => changeMapUrl(e.target.value)}
          className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm"
        />
        {mapUrlNotice && (
          <span className={mapUrlNotice === "updated" ? "text-emerald-600" : "text-amber-600"}>
            {mapUrlNotice === "updated"
              ? t("itinerary.mapUrlPinUpdated")
              : t("itinerary.mapUrlNoCoords")}
          </span>
        )}
      </label>
      <label className="flex flex-col gap-1 text-[11px] text-ink-muted min-w-0">
        {t("travelMode.label")}
        <select
          value={draft.travel_mode ?? ""}
          onChange={(e) =>
            setDraft((d) => ({
              ...d,
              travel_mode: e.target.value ? (e.target.value as TravelMode) : null,
            }))
          }
          className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm"
        >
          {/* Empty value = leave it to the distance/keyword heuristic. */}
          <option value="">{t("travelMode.auto")}</option>
          {TRAVEL_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {t(TRAVEL_MODE_LABEL_KEYS[mode])}
            </option>
          ))}
        </select>
      </label>
    </>
  );

  return (
    <div className={`space-y-4 ${listClass}`}>
      {activities.map((act, idx) => {
        const Icon = ACTIVITY_ICONS[act.type] ?? Landmark;
        const accent = ACTIVITY_ACCENT[act.type] ?? ACTIVITY_ACCENT.attraction;
        const isEditing = editingId === act.id;
        const playingThis = playingPodcast?.id === act.id;
        // How you reach this stop from the one before it. Null for the first
        // stop of a day — there's no leg into it, so it gets no mode chip and no
        // Waze rather than a guess about a journey the itinerary never describes.
        const prevAct = activities[idx - 1];
        const travelMode = legTravelMode(prevAct, act);
        const ModeIcon = travelMode ? TRAVEL_MODE_ICONS[travelMode] : null;
        // A pin the user has told us is wrong (see hasUnverifiedPin) can't be
        // used for directions or Waze — only the link they pasted is trustworthy.
        const pinUnverified = hasUnverifiedPin(act);
        const canRouteFromPrev = Boolean(
          travelMode && prevAct?.map_coordinates && act.map_coordinates && !pinUnverified,
        );
        return (
          <div key={act.id} className={cardLayout === "timeline" ? "relative" : undefined}>
            {cardLayout === "timeline" && (
              <span className="absolute -start-[1.35rem] top-5 w-3 h-3 rounded-full bg-primary border-2 border-white shadow-sm" />
            )}
            <div
              className={`bg-white ${cardPad} ${cornerClass} shadow-card border border-outline/20 border-s-4 ${accent.border} animate-fade-in`}
            >
              <div className="flex-1 min-w-0">
                {isEditing ? (
                  <div className="flex flex-col gap-2 min-w-0">
                    <input
                      type="time"
                      value={draft.time ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))}
                      className="border border-outline/40 rounded-lg p-1.5 text-xs w-32"
                    />
                    <input
                      type="text"
                      value={draft.title ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                      className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm font-bold"
                    />
                    <textarea
                      value={draft.desc ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, desc: e.target.value }))}
                      className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm"
                      rows={2}
                    />
                    <select
                      value={draft.type ?? act.type}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, type: e.target.value as Activity["type"] }))
                      }
                      className="border border-outline/40 rounded-lg p-1.5 text-sm w-32"
                    >
                      {ACTIVITY_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {t(ACTIVITY_TYPE_LABEL_KEYS[type])}
                        </option>
                      ))}
                    </select>
                    <div className="flex gap-2 min-w-0">
                      <label className="flex-1 min-w-0 flex flex-col gap-1 text-[11px] text-ink-muted">
                        {t("itinerary.priceLabel")}
                        <input
                          type="number"
                          inputMode="decimal"
                          value={draft.price ?? ""}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              price: e.target.value === "" ? null : Number(e.target.value),
                            }))
                          }
                          className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm"
                        />
                      </label>
                      <label className="flex-1 min-w-0 flex flex-col gap-1 text-[11px] text-ink-muted">
                        {t("itinerary.urlLabel")}
                        <input
                          type="url"
                          value={draft.url ?? ""}
                          onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
                          className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm"
                        />
                      </label>
                    </div>
                    <LocationPicker
                      value={draft.map_coordinates ?? null}
                      onChange={(coords) => setDraft((d) => ({ ...d, map_coordinates: coords }))}
                      defaultCenter={anchorCenter}
                      defaultQuery={draft.title}
                    />
                    {mapLinkAndModeFields}
                    <div className="flex gap-2 items-center">
                      <button
                        onClick={() => saveEdit(act.id)}
                        className="bg-primary hover:bg-primary-dark text-white text-xs px-3 py-1.5 rounded-lg"
                      >
                        {t("common.save")}
                      </button>
                      <button
                        onClick={() => {
                          setEditingId(null);
                          setDraft({});
                        }}
                        className="bg-surface-container hover:bg-surface-container-high text-ink-muted text-xs px-3 py-1.5 rounded-lg"
                      >
                        {t("common.cancel")}
                      </button>
                      {onDeleteActivity && (
                        <button
                          onClick={() => {
                            onDeleteActivity(act.id);
                            setEditingId(null);
                            setDraft({});
                          }}
                          className="bg-red-50 hover:bg-red-100 text-red-600 text-xs px-3 py-1.5 rounded-lg flex items-center gap-1"
                        >
                          <Trash2 size={12} />
                          {t("common.delete")}
                        </button>
                      )}
                      {isLocalOnly && (
                        <span className="text-[10px] text-amber-600">
                          {t("itinerary.notSaved")}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-secondary-dark font-bold text-xs">
                        <Icon size={14} />
                        <span>{act.time}</span>
                      </div>
                      <div className="flex items-center -my-2.5 -me-2.5">
                        {safeUrl(act.url) && (
                          <a
                            href={safeUrl(act.url)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t("itinerary.urlAria")}
                            className="text-sky-500 hover:text-sky-700 p-2.5"
                          >
                            <LinkIcon size={14} />
                          </a>
                        )}
                        {onShowOnMap && act.map_coordinates && (
                          <button
                            onClick={() => onShowOnMap(act.id)}
                            aria-label={t("itinerary.showOnMapAria")}
                            className="text-emerald-500 hover:text-emerald-700 p-2.5"
                          >
                            <MapPin size={14} />
                          </button>
                        )}
                        {arrange && (
                          <button
                            onClick={() =>
                              setArrangingId((prev) => (prev === act.id ? null : act.id))
                            }
                            aria-label={t("itinerary.arrangeAria")}
                            aria-expanded={arrangingId === act.id}
                            className="text-ink-muted hover:text-primary p-2.5"
                          >
                            <ArrowUpDown size={14} />
                          </button>
                        )}
                        <button
                          onClick={() => startEdit(act)}
                          aria-label={t("itinerary.editAria")}
                          className="text-amber-500 hover:text-amber-700 p-2.5"
                        >
                          <Pencil size={14} />
                        </button>
                        {onDeleteActivity && (
                          <button
                            onClick={() => onDeleteActivity(act.id)}
                            aria-label={t("itinerary.deleteAria")}
                            className="text-red-500 hover:text-red-700 p-2.5"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    {arrange && arrangingId === act.id && (
                      <div className="no-print flex flex-wrap items-center gap-2 mt-3 p-2 rounded-lg bg-surface-container">
                        <button
                          onClick={() => arrange.onMove(act.id, arrange.dayIndex, idx - 1)}
                          disabled={idx === 0}
                          aria-label={t("itinerary.moveUpAria")}
                          className="p-2.5 rounded-lg bg-white text-primary disabled:opacity-40"
                        >
                          <ArrowUp size={16} />
                        </button>
                        <button
                          onClick={() => arrange.onMove(act.id, arrange.dayIndex, idx + 1)}
                          disabled={idx === activities.length - 1}
                          aria-label={t("itinerary.moveDownAria")}
                          className="p-2.5 rounded-lg bg-white text-primary disabled:opacity-40"
                        >
                          <ArrowDown size={16} />
                        </button>
                        {arrange.dayNums.length > 1 && (
                          <select
                            value=""
                            onChange={(e) => arrange.onMove(act.id, Number(e.target.value))}
                            aria-label={t("itinerary.moveToDay")}
                            className="flex-1 min-w-0 border border-outline/40 rounded-lg p-2 text-sm bg-white"
                          >
                            <option value="" disabled>
                              {t("itinerary.moveToDay")}
                            </option>
                            {arrange.dayNums.map(
                              (dayNum, dayIndex) =>
                                dayIndex !== arrange.dayIndex && (
                                  <option key={dayNum} value={dayIndex}>
                                    {t("appFrame.day", { num: dayNum })}
                                  </option>
                                ),
                            )}
                          </select>
                        )}
                      </div>
                    )}
                    <h4 className="font-bold text-ink mt-1">{act.title}</h4>
                    <p className="text-sm text-ink-muted mt-1">{act.desc}</p>

                    <div className="flex items-center gap-2 mt-3 flex-wrap">
                      <button
                        onClick={() => startEdit(act)}
                        aria-label={t("itinerary.editPriceAria")}
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${accent.chip}`}
                      >
                        {act.price != null ? `${currency}${act.price}` : t("itinerary.addPrice")}
                      </button>

                      {showPodcasts && act.hasPodcast && (
                        <button
                          onClick={() => onPlayPodcast(act)}
                          className={`flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                            playingThis
                              ? `${themeClass || ""} text-white`
                              : "bg-surface-container text-primary hover:bg-surface-container-high"
                          }`}
                          style={
                            playingThis && accentColor
                              ? { backgroundColor: accentColor }
                              : undefined
                          }
                        >
                          {playingThis ? (
                            <Pause size={13} fill="currentColor" />
                          ) : (
                            <Play size={13} fill="currentColor" />
                          )}
                          {playingThis
                            ? t("itinerary.playingNow")
                            : t("itinerary.historicalPodcast")}
                          {playingThis && <Volume2 size={13} className="animate-pulse" />}
                        </button>
                      )}
                    </div>

                    {/* Navigation lives on the activity itself, not just the map
                        tab: this is where you actually are when you need to set
                        off, and a stop whose pin was corrected by a pasted link
                        alone never appears on the map at all. */}
                    {hasMapLink(act) && (
                      <div className="flex items-center gap-2 mt-2 flex-wrap">
                        <a
                          href={googleMapsPlaceUrl(act)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t("itinerary.openInMapsAria")}
                          className="flex items-center gap-1 rounded-full bg-surface-container hover:bg-surface-container-high text-primary px-2.5 py-1 text-xs font-semibold transition-colors"
                        >
                          <MapPin size={13} />
                          Google Maps
                        </a>
                        {canRouteFromPrev && travelMode && ModeIcon && (
                          <a
                            href={googleMapsLegUrl(prevAct, act, travelMode)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t("itinerary.directionsAria", {
                              mode: t(TRAVEL_MODE_LABEL_KEYS[travelMode]),
                            })}
                            className="flex items-center gap-1 rounded-full bg-surface-container hover:bg-surface-container-high text-ink-muted px-2.5 py-1 text-xs font-semibold transition-colors"
                          >
                            <ModeIcon size={13} />
                            {t(TRAVEL_MODE_LABEL_KEYS[travelMode])}
                          </a>
                        )}
                        {/* Waze only navigates by car, so it's offered only for
                            a genuine driving leg — never on a walk, hike or bus
                            leg, and never on a day's first stop, which has no
                            leg into it at all. */}
                        {isDrivingMode(travelMode) && act.map_coordinates && !pinUnverified && (
                          <a
                            href={wazeUrl(act)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t("itinerary.wazeAria", { title: act.title })}
                            className="flex items-center gap-1 rounded-full bg-[#05c8f7]/10 hover:bg-[#05c8f7]/20 text-[#0499bd] px-2.5 py-1 text-xs font-semibold transition-colors"
                          >
                            <Navigation size={13} />
                            {t("itinerary.waze")}
                          </a>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {onAddActivity && (
        <div
          className={`p-4 rounded-xl animate-fade-in ${
            isAdding
              ? "bg-white shadow-card border border-outline/20"
              : "border-2 border-dashed border-outline bg-transparent"
          }`}
        >
          {isAdding ? (
            <div className="flex flex-col gap-2">
              <input
                type="time"
                value={draft.time ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))}
                className="border border-outline/40 rounded-lg p-1.5 text-xs w-32"
              />
              <input
                type="text"
                value={draft.title ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder={t("itinerary.activityNamePlaceholder")}
                className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm font-bold"
              />
              <textarea
                value={draft.desc ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, desc: e.target.value }))}
                placeholder={t("itinerary.activityDescPlaceholder")}
                className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm"
                rows={2}
              />
              <select
                value={draft.type ?? "attraction"}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, type: e.target.value as Activity["type"] }))
                }
                className="border border-outline/40 rounded-lg p-1.5 text-sm w-32"
              >
                {ACTIVITY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(ACTIVITY_TYPE_LABEL_KEYS[type])}
                  </option>
                ))}
              </select>
              <div className="flex gap-2 min-w-0">
                <label className="flex-1 min-w-0 flex flex-col gap-1 text-[11px] text-ink-muted">
                  {t("itinerary.priceLabel")}
                  <input
                    type="number"
                    inputMode="decimal"
                    value={draft.price ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        price: e.target.value === "" ? null : Number(e.target.value),
                      }))
                    }
                    className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm"
                  />
                </label>
                <label className="flex-1 min-w-0 flex flex-col gap-1 text-[11px] text-ink-muted">
                  {t("itinerary.urlLabel")}
                  <input
                    type="url"
                    value={draft.url ?? ""}
                    onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
                    className="w-full min-w-0 border border-outline/40 rounded-lg p-1.5 text-sm"
                  />
                </label>
              </div>
              <LocationPicker
                value={draft.map_coordinates ?? null}
                onChange={(coords) => setDraft((d) => ({ ...d, map_coordinates: coords }))}
                defaultCenter={anchorCenter}
                defaultQuery={draft.title}
              />
              {mapLinkAndModeFields}
              <div className="flex gap-2 items-center">
                <button
                  onClick={saveAdd}
                  disabled={!draft.title?.trim()}
                  className="bg-primary hover:bg-primary-dark disabled:opacity-50 text-white text-xs px-3 py-1.5 rounded-lg"
                >
                  {t("common.add")}
                </button>
                <button
                  onClick={() => {
                    setIsAdding(false);
                    setDraft({});
                  }}
                  className="bg-surface-container hover:bg-surface-container-high text-ink-muted text-xs px-3 py-1.5 rounded-lg"
                >
                  {t("common.cancel")}
                </button>
                {isLocalOnly && (
                  <span className="text-[10px] text-amber-600">{t("itinerary.notSaved")}</span>
                )}
              </div>
            </div>
          ) : (
            <button
              onClick={startAdd}
              className="w-full flex items-center justify-center gap-2 text-sm font-semibold text-primary hover:text-primary-dark py-1"
            >
              <Plus size={16} />
              {t("itinerary.addActivity")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
