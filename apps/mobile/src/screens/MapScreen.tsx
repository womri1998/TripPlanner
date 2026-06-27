import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import MapView, { Marker, Polyline, PROVIDER_DEFAULT, type Region } from "react-native-maps";
import type { TripDetail } from "@tripplanner/core/api";
import type { TravelMode } from "@tripplanner/core/schemas";
import { decodePolyline, type LatLng } from "@tripplanner/core/geo";
import { transportStyle } from "@tripplanner/core/transport";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

const DAY_COLORS = ["#5b8cff", "#5bd6a0", "#ffb454", "#ff6b9d", "#a78bfa", "#22d3ee"];
const toLatLng = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

const regionFor = (coords: LatLng[]): Region | undefined => {
  if (coords.length === 0) return undefined;
  const lats = coords.map((c) => c.lat);
  const lngs = coords.map((c) => c.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.02, (maxLat - minLat) * 1.5),
    longitudeDelta: Math.max(0.02, (maxLng - minLng) * 1.5)
  };
};

export const MapScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
  const { back } = useApp();
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const detail = await api.getTrip(tripId);
        if (active) setTrip(detail);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load the trip.");
      }
    })();
    return () => {
      active = false;
    };
  }, [tripId]);

  const { region, markers, lines, modes } = useMemo(() => {
    const plan = trip?.plan;
    if (!plan) return { region: undefined, markers: [], lines: [], modes: [] as TravelMode[] };

    const stopCoord = new Map<string, LatLng>();
    const markerList: { id: string; coord: LatLng; name: string; subtitle: string; color: string }[] = [];

    for (const day of plan.days) {
      day.stops.forEach((stop, index) => {
        if (!stop.coordinates) return;
        stopCoord.set(stop.id, stop.coordinates);
        markerList.push({
          id: stop.id,
          coord: stop.coordinates,
          name: stop.name,
          subtitle: `Day ${day.dayNumber} · stop ${index + 1}${stop.startTime ? ` · ${stop.startTime}` : ""}`,
          color: DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length]
        });
      });
    }

    const lineList: { id: string; coords: LatLng[]; color: string; dashed: boolean }[] = [];
    const modeSet = new Set<TravelMode>();
    for (const day of plan.days) {
      for (const segment of day.routeSegments) {
        const mode = segment.mode;
        const coords = segment.encodedPolyline
          ? decodePolyline(segment.encodedPolyline)
          : [stopCoord.get(segment.originStopId), stopCoord.get(segment.destinationStopId)].filter((c): c is LatLng => Boolean(c));
        if (coords.length < 2) continue;
        modeSet.add(mode);
        lineList.push({ id: segment.id, coords, color: transportStyle(mode).accent, dashed: !segment.encodedPolyline });
      }
    }

    return {
      region: regionFor(markerList.map((m) => m.coord)),
      markers: markerList,
      lines: lineList,
      modes: [...modeSet]
    };
  }, [trip]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trip</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Map</Text>
      </View>

      {!trip && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : !region ? (
        <Text style={styles.error}>This trip has no mapped locations yet.</Text>
      ) : (
        <View style={{ flex: 1 }}>
          <MapView provider={PROVIDER_DEFAULT} style={{ flex: 1 }} initialRegion={region}>
            {lines.map((line) => (
              <Polyline
                key={line.id}
                coordinates={line.coords.map(toLatLng)}
                strokeColor={line.color}
                strokeWidth={4}
                lineDashPattern={line.dashed ? [6, 6] : undefined}
              />
            ))}
            {markers.map((marker) => (
              <Marker key={marker.id} coordinate={toLatLng(marker.coord)} title={marker.name} description={marker.subtitle} pinColor={marker.color} />
            ))}
          </MapView>

          {modes.length > 0 ? (
            <View style={styles.legend}>
              {modes.map((mode) => (
                <View key={mode} style={styles.legendItem}>
                  <View style={[styles.swatch, { backgroundColor: transportStyle(mode).accent }]} />
                  <Text style={styles.legendText}>{transportStyle(mode).glyph} {transportStyle(mode).label}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  title: { color: theme.text, fontSize: 20, fontWeight: "700" },
  error: { color: theme.danger, fontSize: 14, textAlign: "center", marginTop: 40, paddingHorizontal: 24 },
  legend: { position: "absolute", left: 12, bottom: 12, backgroundColor: "rgba(11,16,32,0.85)", borderRadius: 10, padding: 10, gap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 16, height: 4, borderRadius: 2 },
  legendText: { color: theme.text, fontSize: 12 }
});
