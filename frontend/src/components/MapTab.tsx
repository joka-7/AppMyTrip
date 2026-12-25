import { useRef, useState, type ComponentProps } from "react";
import { Crosshair, Navigation, X } from "lucide-react";
import type { TripData } from "../api";
import { useMyLocation } from "../hooks/useMyLocation";
import { useI18n, type Lang, type TranslationKey } from "../i18n/useI18n";
import type { MapTileStyle } from "../services/appDesign";
import { googleMapsNavigateUrl } from "../services/mapLinks";
import { nearestStops } from "../services/nearby";
import MapView from "./MapView";
import MyLocationLayer from "./MyLocationLayer";
import TripOverviewMap from "./TripOverviewMap";

const NEARBY_SHOWN = 5;

type MapScope = "day" | "trip";

const SCOPE_LABEL_KEYS = {
  day: "map.scopeDay",
  trip: "map.scopeTrip",
} as const satisfies Record<MapScope, TranslationKey>;

function formatDistance(meters: number, lang: Lang): string {
  const isFar = meters >= 1000;
  return new Intl.NumberFormat(lang, {
    style: "unit",
    unit: isFar ? "kilometer" : "meter",
    maximumFractionDigits: isFar && meters < 10_000 ? 1 : 0,
  }).format(isFar ? meters / 1000 : Math.round(meters / 10) * 10);
}

/** The map tab: one day or the whole trip, and where the traveller is among the stops. */
export default function MapTab({
  tripData,
  dayIndex,
  onSelectDay,
  mapTileStyle,
  showRoutes,
  focusActivityId,
  ...dayMapProps
}: {
  tripData: TripData;
  dayIndex: number;
  onSelectDay: (dayIndex: number) => void;
  mapTileStyle: MapTileStyle;
  showRoutes: boolean;
} & Pick<
  ComponentProps<typeof MapView>,
  "focusActivityId" | "onClearFocus" | "onUpdateActivity" | "onAddActivity" | "routeColor"
>) {
  const { t, lang } = useI18n();
  const [scope, setScope] = useState<MapScope>("day");
  const { location, start, stop } = useMyLocation();
  const [centerRequest, setCenterRequest] = useState(0);
  const handledRequestRef = useRef(0);

  const day = tripData.days[dayIndex];
  const isTripScope = scope === "trip" && !focusActivityId;
  const nearby =
    location.status === "on" ? nearestStops(tripData.days, location.position, NEARBY_SHOWN) : [];

  const showMyLocation = () => {
    setCenterRequest((n) => n + 1);
    start();
  };

  const locationLayer = location.status === "on" && (
    <MyLocationLayer
      position={location.position}
      accuracyMeters={location.accuracyMeters}
      centerRequest={centerRequest}
      handledRequestRef={handledRequestRef}
    />
  );

  return (
    <div className="h-full w-full flex flex-col gap-2">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        {!focusActivityId && tripData.days.length > 1 && (
          <div className="flex rounded-lg bg-surface-container p-0.5">
            {(["day", "trip"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={scope === option}
                onClick={() => setScope(option)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  scope === option ? "bg-white text-primary shadow-sm" : "text-ink-muted"
                }`}
              >
                {t(SCOPE_LABEL_KEYS[option])}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1 ms-auto">
          <button
            type="button"
            onClick={showMyLocation}
            disabled={location.status === "locating"}
            className="flex items-center gap-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 disabled:opacity-60 text-primary text-xs font-semibold px-3 py-2"
          >
            <Crosshair size={14} />
            {location.status === "locating" ? t("map.locating") : t("map.whereAmI")}
          </button>
          {location.status === "on" && (
            <button
              type="button"
              onClick={stop}
              aria-label={t("map.stopLocation")}
              className="p-2 text-ink-muted hover:text-ink"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {(location.status === "denied" || location.status === "unavailable") && (
        <p role="status" className="shrink-0 rounded-lg bg-amber-50 text-amber-800 text-xs p-2">
          {t(location.status === "denied" ? "map.locationDenied" : "map.locationUnavailable")}
        </p>
      )}

      {nearby.length > 0 && (
        <ul
          aria-label={t("map.nearby")}
          className="shrink-0 flex gap-2 overflow-x-auto hide-scrollbar"
        >
          {nearby.map(({ act, dayNum, meters }) => (
            <li key={`${dayNum}-${act.id}`} className="shrink-0">
              <a
                href={googleMapsNavigateUrl(act, null)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("navigation.goAria", { title: act.title })}
                className="flex items-center gap-1.5 rounded-lg border border-outline/40 bg-white px-3 py-2 text-xs text-ink"
              >
                <Navigation size={13} className="text-primary" />
                <span className="max-w-[9rem] truncate font-semibold">{act.title}</span>
                <span className="text-ink-muted">{formatDistance(meters, lang)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      <div className="flex-1 min-h-0 flex flex-col">
        {isTripScope ? (
          <TripOverviewMap
            days={tripData.days}
            mapTileStyle={mapTileStyle}
            showRoutes={showRoutes}
            onOpenDay={(index) => {
              onSelectDay(index);
              setScope("day");
            }}
          >
            {locationLayer}
          </TripOverviewMap>
        ) : (
          <MapView
            key={day?.dayNum}
            {...dayMapProps}
            tripMeta={tripData}
            activities={day?.activities ?? []}
            focusActivityId={focusActivityId}
            mapTileStyle={mapTileStyle}
            showRoutes={showRoutes}
          >
            {locationLayer}
          </MapView>
        )}
      </div>
    </div>
  );
}
