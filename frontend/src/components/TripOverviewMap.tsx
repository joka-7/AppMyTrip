import { useState, type ReactNode } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMapEvents,
} from "react-leaflet";
import type { Activity, TripDay } from "../api";
import { useI18n } from "../i18n/useI18n";
import { MAP_TILE_URLS, type MapTileStyle } from "../services/appDesign";
import { dayColor } from "../services/dayColors";
import { labelsThatFit } from "../services/mapLabels";
import FitBounds from "./FitBounds";
import NavigationLinks from "./NavigationLinks";

interface Stop {
  act: Activity;
  prevAct: Activity | undefined;
  dayNum: number;
  coords: { lat: number; lng: number };
}

const dayIconCache = new Map<number, L.DivIcon>();

function dayIcon(dayNum: number): L.DivIcon {
  const cached = dayIconCache.get(dayNum);
  if (cached) return cached;
  const icon = L.divIcon({
    html: `<div style="width:26px;height:26px;border-radius:9999px;background:${dayColor(dayNum)};color:#fff;border:2px solid #fff;box-sizing:border-box;font-size:12px;font-weight:700;line-height:22px;text-align:center;box-shadow:0 2px 6px rgba(0,0,0,.35)">${dayNum}</div>`,
    className: "",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
  dayIconCache.set(dayNum, icon);
  return icon;
}

/** Every stop, named wherever the name fits at the current zoom. */
function StopMarkers({ stops }: { stops: readonly Stop[] }) {
  const { t } = useI18n();
  const map = useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const [zoom, setZoom] = useState(() => map.getZoom());
  const named = labelsThatFit(
    stops.map(({ act, coords }) => ({ ...map.project(coords, zoom), text: act.title })),
  );

  return (
    <>
      {stops.map(({ act, prevAct, dayNum, coords }, index) => {
        const isNamed = named.has(index);
        return (
          <Marker key={`${dayNum}-${act.id || index}`} position={coords} icon={dayIcon(dayNum)}>
            {/* Leaflet reads `permanent` only when the tooltip is created. */}
            <Tooltip
              key={isNamed ? "named" : "on-hover"}
              permanent={isNamed}
              direction="bottom"
              offset={[0, 12]}
            >
              <span dir="auto" className="block max-w-[8.5rem] truncate font-semibold">
                {act.title}
              </span>
            </Tooltip>
            <Popup minWidth={240}>
              <div className="flex flex-col gap-2 text-start">
                <span className="font-semibold">
                  {t("appFrame.day", { num: dayNum })} · {act.title}
                </span>
                <NavigationLinks act={act} prevAct={prevAct} />
              </div>
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}

/** The whole trip on one map, each day in its own colour. Read-only: pins move on the day's map. */
export default function TripOverviewMap({
  days,
  mapTileStyle,
  showRoutes,
  onOpenDay,
  children,
}: {
  days: readonly TripDay[];
  mapTileStyle: MapTileStyle;
  showRoutes: boolean;
  onOpenDay: (dayIndex: number) => void;
  /** Extra map layers. */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const tiles = MAP_TILE_URLS[mapTileStyle];
  const stops: Stop[] = days.flatMap(({ dayNum, activities }) =>
    activities.flatMap((act, i) =>
      act.map_coordinates
        ? [{ act, prevAct: activities[i - 1], dayNum, coords: act.map_coordinates }]
        : [],
    ),
  );
  const first = stops[0];

  if (!first) {
    return (
      <div className="flex-1 flex items-center justify-center text-center text-ink-muted text-sm rounded-xl border border-outline/40 bg-surface-container-low">
        {t("map.noTripCoords")}
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2">
      <div className="flex gap-1.5 overflow-x-auto hide-scrollbar shrink-0">
        {days.map(({ dayNum }, index) => (
          <button
            key={dayNum}
            type="button"
            onClick={() => onOpenDay(index)}
            aria-label={t("map.openDayAria", { num: dayNum })}
            className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-white"
            style={{ backgroundColor: dayColor(dayNum) }}
          >
            {t("appFrame.day", { num: dayNum })}
          </button>
        ))}
      </div>
      {/* See MapView: `isolate` keeps Leaflet's z-indexes inside the map. */}
      <div className="flex-1 min-h-0 rounded-xl overflow-hidden border border-outline/40 shadow-inner isolate">
        <MapContainer
          center={first.coords}
          zoom={13}
          scrollWheelZoom
          style={{ height: "100%", width: "100%" }}
        >
          <TileLayer attribution={tiles.attribution} url={tiles.url} />
          <FitBounds activities={stops.map(({ act }) => act)} />
          {showRoutes &&
            days.map(({ dayNum }) => (
              <Polyline
                key={dayNum}
                positions={stops.filter((s) => s.dayNum === dayNum).map((s) => s.coords)}
                pathOptions={{
                  color: dayColor(dayNum),
                  weight: 3,
                  opacity: 0.6,
                  dashArray: "6 8",
                }}
              />
            ))}
          <StopMarkers stops={stops} />
          {children}
        </MapContainer>
      </div>
      <p className="text-[11px] text-ink-muted">{t("map.overviewNote")}</p>
    </div>
  );
}
