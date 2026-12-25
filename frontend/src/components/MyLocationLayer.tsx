import { useEffect, type MutableRefObject } from "react";
import { Circle, CircleMarker, useMap } from "react-leaflet";
import type { LatLng } from "../services/nearby";

const CLOSE_UP_ZOOM = 15;

/** The blue "you are here" dot, with a circle as wide as the location is uncertain. */
export default function MyLocationLayer({
  position,
  accuracyMeters,
  centerRequest,
  handledRequestRef,
}: {
  position: LatLng;
  accuracyMeters: number;
  /** Goes up each time the user asks to see where they are. */
  centerRequest: number;
  /** The last request already shown; outlives this layer, which remounts with every map. */
  handledRequestRef: MutableRefObject<number>;
}) {
  const map = useMap();
  useEffect(() => {
    if (handledRequestRef.current === centerRequest) return;
    handledRequestRef.current = centerRequest;
    map.setView(position, Math.max(map.getZoom(), CLOSE_UP_ZOOM));
  }, [map, position, centerRequest, handledRequestRef]);

  return (
    <>
      <Circle
        center={position}
        radius={accuracyMeters}
        interactive={false}
        pathOptions={{ color: "#2563eb", weight: 1, fillOpacity: 0.12 }}
      />
      <CircleMarker
        center={position}
        radius={8}
        interactive={false}
        pathOptions={{ color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }}
      />
    </>
  );
}
