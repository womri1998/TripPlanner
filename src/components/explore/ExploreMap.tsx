"use client";

import { useEffect, useRef, useState } from "react";
import { ExploreItem } from "@tripplanner/core/explore";
import { activityStyle, inferActivityType } from "@tripplanner/core/activityTypes";
import { googleMapsBrowserKey, loadGoogleMaps } from "../maps/loadGoogleMaps";
import { GeoPosition } from "./useGeolocation";

type Props = {
  position: GeoPosition | null;
  items: ExploreItem[];
  visitedStopIds: string[];
  selectedId: string | null;
  onSelect: (item: ExploreItem) => void;
};

const itemKey = (item: ExploreItem): string => item.stopId ?? item.place.placeId ?? item.place.name;

export function ExploreMap({ position, items, visitedStopIds, selectedId, onSelect }: Props): React.ReactElement {
  const mapElement = useRef<HTMLDivElement | null>(null);
  const map = useRef<google.maps.Map | null>(null);
  const overlays = useRef<google.maps.Marker[]>([]);
  const youAreHere = useRef<{ dot: google.maps.Marker; halo: google.maps.Circle } | null>(null);
  const centeredOnce = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const apiKey = googleMapsBrowserKey();

  // Boot the map once.
  useEffect(() => {
    if (!apiKey || !mapElement.current) return;
    let active = true;
    loadGoogleMaps(apiKey)
      .then(() => {
        if (!active || !mapElement.current || map.current) return;
        map.current = new google.maps.Map(mapElement.current, {
          center: position ?? { lat: 20, lng: 0 },
          zoom: position ? 15 : 2,
          mapId: process.env.NEXT_PUBLIC_GOOGLE_MAP_ID || undefined,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          gestureHandling: "greedy"
        });
      })
      .catch((error) => setLoadError(error instanceof Error ? error.message : String(error)));
    return () => { active = false; };
  }, [apiKey, position]);

  // Draw / refresh the "you are here" pointer.
  useEffect(() => {
    if (!map.current || !position || !window.google?.maps) return;
    const center = { lat: position.lat, lng: position.lng };
    if (!youAreHere.current) {
      const dot = new google.maps.Marker({
        map: map.current,
        position: center,
        zIndex: 999,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: "#2563eb",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 3
        },
        title: "You are here"
      });
      const halo = new google.maps.Circle({
        map: map.current,
        center,
        radius: position.accuracy ?? 30,
        fillColor: "#2563eb",
        fillOpacity: 0.12,
        strokeColor: "#2563eb",
        strokeOpacity: 0.3,
        strokeWeight: 1
      });
      youAreHere.current = { dot, halo };
    } else {
      youAreHere.current.dot.setPosition(center);
      youAreHere.current.halo.setCenter(center);
      youAreHere.current.halo.setRadius(position.accuracy ?? 30);
    }
    if (!centeredOnce.current) {
      map.current.setCenter(center);
      map.current.setZoom(15);
      centeredOnce.current = true;
    }
  }, [position]);

  // Draw place markers.
  useEffect(() => {
    if (!map.current || !window.google?.maps) return;
    overlays.current.forEach((marker) => marker.setMap(null));
    overlays.current = [];

    items.forEach((item) => {
      const key = itemKey(item);
      const type = item.place.activityType ?? inferActivityType(item.place.category, item.place.name);
      const visited = item.stopId ? visitedStopIds.includes(item.stopId) : false;
      const planned = item.source === "planned";
      const color = visited ? "#94a3b8" : planned ? "#2563eb" : activityStyle(type).color;
      const marker = new google.maps.Marker({
        map: map.current,
        position: item.place.coordinates,
        title: item.place.name,
        zIndex: selectedId === key ? 500 : planned ? 100 : 50,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: selectedId === key ? 11 : planned ? 9 : 7,
          fillColor: color,
          fillOpacity: visited ? 0.6 : 0.95,
          strokeColor: "#ffffff",
          strokeWeight: planned ? 3 : 2
        }
      });
      marker.addListener("click", () => onSelect(item));
      overlays.current.push(marker);
    });
  }, [items, visitedStopIds, selectedId, onSelect]);

  const recenter = (): void => {
    if (map.current && position) {
      map.current.panTo({ lat: position.lat, lng: position.lng });
      map.current.setZoom(15);
    }
  };

  if (!apiKey) {
    return (
      <section className="map-shell explore-map">
        <div className="map-empty">
          <strong>Google map configuration required</strong>
          <p>Add <code>NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_API_KEY</code> to show the live map. Nearby places and progress still work beside it.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="map-shell explore-map" aria-label="Explore map">
      {loadError ? (
        <div className="map-empty error-box">{loadError}</div>
      ) : (
        <div className="map-stage">
          <div ref={mapElement} className="map-canvas" />
          {position && (
            <button type="button" className="map-recenter" onClick={recenter} title="Recenter on me">
              ◎ Recenter
            </button>
          )}
        </div>
      )}
    </section>
  );
}
