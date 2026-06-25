"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RouteSegment, TravelMode, TripPlan } from "@tripplanner/core/schemas";
import { strokePatternForMode, transportStyle, orderedModes } from "@tripplanner/core/transport";
import { loadGoogleMaps } from "./maps/loadGoogleMaps";

export type MapViewMode = "trip" | "day" | "segment";

type Props = {
  plan: TripPlan | null;
  viewMode: MapViewMode;
  selectedDayNumber: number;
  selectedSegmentId: string | null;
  /** Stop highlighted elsewhere (e.g. the itinerary list) — emphasised on the map. */
  selectedStopId?: string | null;
  /** Optional alternative plan drawn as a contrasting overlay for comparison. */
  comparePlan?: TripPlan | null;
  compareLabel?: string;
  onViewModeChange: (mode: MapViewMode) => void;
  onSelectDay: (dayNumber: number) => void;
  onSelectStop: (dayNumber: number, stopId: string) => void;
  onSelectSegment: (segment: RouteSegment) => void;
};

const colors = ["#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed", "#0891b2", "#dc2626"];
const colorForDay = (dayNumber: number): string => colors[(dayNumber - 1) % colors.length];

/** Single contrasting accent for everything belonging to the comparison plan. */
const COMPARE_COLOR = "#e11d48";

export const getVisibleDayNumbers = (plan: TripPlan, viewMode: MapViewMode, selectedDayNumber: number): number[] =>
  viewMode === "trip" ? plan.days.map((day) => day.dayNumber) : [selectedDayNumber];

export const getSegmentVisualStyle = (
  viewMode: MapViewMode,
  isSelected: boolean
): { strokeOpacity: number; strokeWeight: number } => ({
  strokeOpacity: viewMode === "trip" ? 0.45 : viewMode === "segment" && !isSelected ? 0.16 : 0.9,
  strokeWeight: viewMode === "trip" ? 3 : isSelected ? 8 : 5
});

/** Every distinct, drawable transport mode in a plan — drives the legend. */
export const collectModes = (plan: TripPlan): TravelMode[] => {
  const modes = plan.days.flatMap((day) =>
    day.routeSegments.filter((segment) => segment.encodedPolyline).map((segment) => segment.mode)
  );
  return orderedModes(modes);
};

export function TripMap({
  plan,
  viewMode,
  selectedDayNumber,
  selectedSegmentId,
  selectedStopId = null,
  comparePlan = null,
  compareLabel = "Comparison",
  onViewModeChange,
  onSelectDay,
  onSelectStop,
  onSelectSegment
}: Props): React.ReactElement {
  const mapElement = useRef<HTMLDivElement | null>(null);
  const map = useRef<google.maps.Map | null>(null);
  const overlays = useRef<Array<google.maps.Marker | google.maps.Polyline>>([]);
  const lastBounds = useRef<google.maps.LatLngBounds | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [legendOpen, setLegendOpen] = useState(true);
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_API_KEY ?? "";

  const selectedDay = useMemo(
    () => plan?.days.find((day) => day.dayNumber === selectedDayNumber) ?? plan?.days[0],
    [plan, selectedDayNumber]
  );

  const legendModes = useMemo(() => (plan ? collectModes(plan) : []), [plan]);
  const legendDays = useMemo(
    () =>
      plan
        ? getVisibleDayNumbers(plan, viewMode, selectedDay?.dayNumber ?? selectedDayNumber).filter((dayNumber) =>
            plan.days.some((day) => day.dayNumber === dayNumber)
          )
        : [],
    [plan, viewMode, selectedDay, selectedDayNumber]
  );

  useEffect(() => {
    if (!apiKey || !mapElement.current) return;
    let active = true;
    loadGoogleMaps(apiKey)
      .then(() => {
        if (!active || !mapElement.current || map.current) return;
        map.current = new google.maps.Map(mapElement.current, {
          center: { lat: 20, lng: 0 },
          zoom: 2,
          mapId: process.env.NEXT_PUBLIC_GOOGLE_MAP_ID || undefined,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: true,
          zoomControl: true,
          gestureHandling: "greedy",
          scrollwheel: true,
          clickableIcons: false
        });
      })
      .catch((error) => setLoadError(error instanceof Error ? error.message : String(error)));
    return () => {
      active = false;
    };
  }, [apiKey]);

  useEffect(() => {
    if (!map.current || !plan || !window.google?.maps) return;
    overlays.current.forEach((overlay) => overlay.setMap(null));
    overlays.current = [];

    const bounds = new google.maps.LatLngBounds();
    const visibleDayNumbers = new Set(getVisibleDayNumbers(plan, viewMode, selectedDay?.dayNumber ?? selectedDayNumber));

    // Build the repeating dash/dot symbols once per mode, lazily.
    const polylineForSegment = (
      segment: RouteSegment,
      strokeColor: string,
      strokeOpacity: number,
      strokeWeight: number,
      zIndex: number
    ): google.maps.Polyline => {
      const path = google.maps.geometry.encoding.decodePath(segment.encodedPolyline as string);
      path.forEach((point) => bounds.extend(point));
      const pattern = strokePatternForMode(segment.mode);
      const options: google.maps.PolylineOptions = {
        map: map.current,
        path,
        strokeColor,
        strokeOpacity: pattern.solidStroke ? strokeOpacity : 0,
        strokeWeight,
        zIndex,
        clickable: true
      };
      if (!pattern.solidStroke) {
        const symbol: google.maps.Symbol =
          pattern.symbolPath === "circle"
            ? {
                path: google.maps.SymbolPath.CIRCLE,
                scale: pattern.symbolScale * (strokeWeight / 4),
                fillColor: strokeColor,
                fillOpacity: strokeOpacity,
                strokeOpacity: 0
              }
            : {
                path: "M 0,-1 0,1",
                scale: pattern.symbolScale * (strokeWeight / 3),
                strokeColor,
                strokeOpacity,
                strokeWeight
              };
        options.icons = [{ icon: symbol, offset: "0", repeat: pattern.repeat }];
      }
      return new google.maps.Polyline(options);
    };

    // --- Comparison plan first, so the active plan layers on top -------------
    if (comparePlan) {
      comparePlan.days
        .filter((day) => visibleDayNumbers.has(day.dayNumber))
        .forEach((day) => {
          day.routeSegments.forEach((segment) => {
            if (!segment.encodedPolyline) return;
            // White casing lifts the comparison route off the base routes.
            const casing = polylineForSegment(segment, "#ffffff", 0.9, 9, 5);
            overlays.current.push(casing);
            const line = polylineForSegment(segment, COMPARE_COLOR, 0.85, 4, 6);
            overlays.current.push(line);
          });
          day.stops.forEach((stop, index) => {
            if (!stop.coordinates) return;
            bounds.extend(stop.coordinates);
            const marker = new google.maps.Marker({
              map: map.current,
              position: stop.coordinates,
              label: { text: String(index + 1), color: COMPARE_COLOR, fontWeight: "700", fontSize: "11px" },
              title: `${compareLabel} · ${stop.name}`,
              zIndex: 5,
              icon: {
                path: google.maps.SymbolPath.CIRCLE,
                fillColor: "#ffffff",
                fillOpacity: 1,
                strokeColor: COMPARE_COLOR,
                strokeWeight: 3,
                scale: 11
              }
            });
            overlays.current.push(marker);
          });
        });
    }

    // --- Active plan --------------------------------------------------------
    const visibleDays = plan.days.filter((day) => visibleDayNumbers.has(day.dayNumber));
    visibleDays.forEach((day) => {
      const dayColor = colorForDay(day.dayNumber);
      day.stops.forEach((stop, index) => {
        if (!stop.coordinates) return;
        bounds.extend(stop.coordinates);
        const isSelectedStop = selectedStopId != null && stop.id === selectedStopId;
        const marker = new google.maps.Marker({
          map: map.current,
          position: stop.coordinates,
          label: { text: String(index + 1), color: "#ffffff", fontWeight: "700" },
          title: `${day.title}: ${stop.name}`,
          zIndex: (isSelectedStop ? 50 : 30) + (comparePlan ? 10 : 0),
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            fillColor: dayColor,
            fillOpacity: viewMode === "trip" ? 0.78 : 1,
            strokeColor: isSelectedStop ? "#0b1020" : "#ffffff",
            strokeWeight: isSelectedStop ? 4 : 2,
            scale: isSelectedStop ? 18 : viewMode === "trip" ? 12 : 15
          }
        });
        marker.addListener("click", () => {
          onSelectDay(day.dayNumber);
          onSelectStop(day.dayNumber, stop.id);
        });
        overlays.current.push(marker);
      });

      day.routeSegments.forEach((segment) => {
        if (!segment.encodedPolyline) return;
        const isSelected = segment.id === selectedSegmentId;
        const visualStyle = getSegmentVisualStyle(viewMode, isSelected);
        const polyline = polylineForSegment(
          segment,
          dayColor,
          visualStyle.strokeOpacity,
          visualStyle.strokeWeight,
          isSelected ? 40 : 20 + day.dayNumber
        );
        polyline.addListener("click", () => onSelectSegment(segment));
        overlays.current.push(polyline);
      });
    });

    if (!bounds.isEmpty()) {
      lastBounds.current = bounds;
      map.current.fitBounds(bounds, 52);
    }
  }, [plan, comparePlan, compareLabel, selectedDay, selectedDayNumber, selectedSegmentId, selectedStopId, viewMode, onSelectDay, onSelectSegment, onSelectStop]);

  const zoomBy = (delta: number): void => {
    if (!map.current) return;
    map.current.setZoom((map.current.getZoom() ?? 2) + delta);
  };

  const fitRoutes = (): void => {
    if (map.current && lastBounds.current && !lastBounds.current.isEmpty()) {
      map.current.fitBounds(lastBounds.current, 52);
    }
  };

  return (
    <section className="map-shell" aria-label="Trip map">
      <div className="map-toolbar">
        <div>
          <span className="eyebrow">Route layers</span>
          <strong>{viewMode === "trip" ? "Whole trip" : viewMode === "day" ? `Day ${selectedDay?.dayNumber ?? 1}` : "Selected segment"}</strong>
        </div>
        <div className="map-toolbar-actions">
          <div className="segmented-control" aria-label="Map route layer">
            {(["trip", "day", "segment"] as MapViewMode[]).map((mode) => (
              <button
                type="button"
                key={mode}
                className={viewMode === mode ? "active" : ""}
                onClick={() => onViewModeChange(mode)}
                disabled={mode === "segment" && !selectedSegmentId}
              >
                {mode}
              </button>
            ))}
          </div>
          {apiKey && !loadError && (
            <div className="map-zoom" aria-label="Zoom controls">
              <button type="button" onClick={() => zoomBy(1)} aria-label="Zoom in">+</button>
              <button type="button" onClick={() => zoomBy(-1)} aria-label="Zoom out">−</button>
              <button type="button" onClick={fitRoutes} title="Fit routes">Fit</button>
            </div>
          )}
        </div>
      </div>
      {!apiKey ? (
        <div className="map-empty">
          <strong>Google map configuration required</strong>
          <p>Add <code>NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_API_KEY</code> to display the live map. Itinerary, metrics, and route data remain visible beside it.</p>
        </div>
      ) : loadError ? (
        <div className="map-empty error-box">{loadError}</div>
      ) : (
        <div className="map-stage">
          <div ref={mapElement} className="map-canvas" />
          {plan && (legendModes.length > 0 || legendDays.length > 0) && (
            <div className={`map-legend ${legendOpen ? "open" : "collapsed"}`}>
              <button type="button" className="map-legend-toggle" onClick={() => setLegendOpen((open) => !open)}>
                <span>Legend</span>
                <span aria-hidden>{legendOpen ? "−" : "+"}</span>
              </button>
              {legendOpen && (
                <div className="map-legend-body">
                  {legendDays.length > 0 && (
                    <div className="legend-group">
                      <span className="legend-title">{viewMode === "trip" ? "Days" : "Day"}</span>
                      {legendDays.map((dayNumber) => (
                        <span className="legend-row" key={`day-${dayNumber}`}>
                          <span className="legend-dot" style={{ background: colorForDay(dayNumber) }} />
                          Day {dayNumber}
                        </span>
                      ))}
                    </div>
                  )}
                  {legendModes.length > 0 && (
                    <div className="legend-group">
                      <span className="legend-title">Transport</span>
                      {legendModes.map((mode) => {
                        const style = transportStyle(mode);
                        return (
                          <span className="legend-row" key={`mode-${mode}`}>
                            <span className={`legend-line ${style.dash}`} />
                            {style.glyph} {style.label}
                          </span>
                        );
                      })}
                    </div>
                  )}
                  {comparePlan && (
                    <div className="legend-group">
                      <span className="legend-title">Overlay</span>
                      <span className="legend-row">
                        <span className="legend-line solid" style={{ background: COMPARE_COLOR }} />
                        {compareLabel}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
