import { MapPin, Navigation, Route } from "lucide-react";
import type { Activity } from "../api";
import { useI18n } from "../i18n/useI18n";
import {
  canNavigate,
  googleMapsLegUrl,
  googleMapsNavigateUrl,
  googleMapsPlaceUrl,
  hasMapLink,
  wazeUrl,
} from "../services/mapLinks";
import {
  TRAVEL_MODE_ICONS,
  TRAVEL_MODE_LABEL_KEYS,
  isDrivingMode,
  legTravelMode,
} from "../services/travelMode";

const PILL =
  "flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors";
const QUIET_PILL = `${PILL} bg-surface-container hover:bg-surface-container-high`;

/** Links out to Google Maps and Waze for one stop: go there now, see it, or get there from `prevAct`. */
export default function NavigationLinks({
  act,
  prevAct,
}: {
  act: Activity;
  /** The stop before this one that day; omitted for the first. */
  prevAct?: Activity;
}) {
  const { t } = useI18n();
  if (!hasMapLink(act)) return null;

  const travelMode = legTravelMode(prevAct, act);
  const ModeIcon = travelMode ? TRAVEL_MODE_ICONS[travelMode] : Route;
  const isReachable = canNavigate(act);
  const linkProps = { target: "_blank", rel: "noopener noreferrer" };

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {isReachable && (
        <a
          {...linkProps}
          href={googleMapsNavigateUrl(act, travelMode)}
          aria-label={t("navigation.goAria", { title: act.title })}
          className={`${PILL} bg-primary hover:bg-primary-dark !text-white`}
        >
          <Navigation size={13} />
          {t("navigation.go")}
        </a>
      )}
      {/* Waze only knows driving, so it's left out when the leg is a walk, hike,
          ride or bus. A first stop has no leg: you may well be driving to it. */}
      {isReachable && (travelMode === null || isDrivingMode(travelMode)) && (
        <a
          {...linkProps}
          href={wazeUrl(act)}
          aria-label={t("itinerary.wazeAria", { title: act.title })}
          className={`${PILL} bg-[#05c8f7]/10 hover:bg-[#05c8f7]/20 !text-[#036c85]`}
        >
          <Navigation size={13} />
          {t("itinerary.waze")}
        </a>
      )}
      <a
        {...linkProps}
        href={googleMapsPlaceUrl(act)}
        aria-label={t("itinerary.openInMapsAria")}
        className={`${QUIET_PILL} !text-primary`}
      >
        <MapPin size={13} />
        Google Maps
      </a>
      {isReachable && travelMode && prevAct && canNavigate(prevAct) && (
        <a
          {...linkProps}
          href={googleMapsLegUrl(prevAct, act, travelMode)}
          aria-label={t("itinerary.directionsAria", {
            mode: t(TRAVEL_MODE_LABEL_KEYS[travelMode]),
          })}
          className={`${QUIET_PILL} !text-ink-muted`}
        >
          <ModeIcon size={13} />
          {t("navigation.fromPrevious", { mode: t(TRAVEL_MODE_LABEL_KEYS[travelMode]) })}
        </a>
      )}
    </div>
  );
}
