import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { TripDetail } from "@tripplanner/core/api";
import type { ItineraryDay, Stop } from "@tripplanner/core/schemas";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

const timeLabel = (stop: Stop): string => (stop.startTime ? stop.startTime + (stop.endTime ? `–${stop.endTime}` : "") : "");

const StopRow: React.FC<{ stop: Stop; index: number }> = ({ stop, index }) => (
  <View style={styles.stop}>
    <View style={styles.stopIndex}>
      <Text style={styles.stopIndexText}>{index + 1}</Text>
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.stopName}>{stop.name}</Text>
      {stop.category ? <Text style={styles.stopMeta}>{stop.category}</Text> : null}
      {stop.description ? <Text style={styles.stopDesc}>{stop.description}</Text> : null}
      <View style={styles.stopFooter}>
        {timeLabel(stop) ? <Text style={styles.stopTime}>{timeLabel(stop)}</Text> : null}
        {typeof stop.rating === "number" ? <Text style={styles.stopRating}>★ {stop.rating.toFixed(1)}</Text> : null}
      </View>
    </View>
  </View>
);

const DayCard: React.FC<{ day: ItineraryDay }> = ({ day }) => (
  <View style={styles.dayCard}>
    <Text style={styles.dayTitle}>
      Day {day.dayNumber}
      {day.title ? ` · ${day.title}` : ""}
    </Text>
    {day.summary ? <Text style={styles.daySummary}>{day.summary}</Text> : null}
    {day.stops.map((stop, index) => (
      <StopRow key={stop.id} stop={stop} index={index} />
    ))}
  </View>
);

export const TripDetailScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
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
        if (active) setError(err instanceof Error ? err.message : "Failed to load trip.");
      }
    })();
    return () => {
      active = false;
    };
  }, [tripId]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trips</Text>
        </TouchableOpacity>
      </View>

      {!trip && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : trip ? (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <Text style={styles.title}>{trip.title}</Text>
          <Text style={styles.destination}>{trip.destination}</Text>
          {trip.plan?.summary ? <Text style={styles.summary}>{trip.plan.summary}</Text> : null}

          {trip.plan ? (
            trip.plan.days.map((day) => <DayCard key={day.dayNumber} day={day} />)
          ) : (
            <Text style={styles.empty}>This trip is still a draft — no itinerary generated yet.</Text>
          )}
        </ScrollView>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  title: { color: theme.text, fontSize: 26, fontWeight: "700" },
  destination: { color: theme.muted, fontSize: 15, marginTop: 2 },
  summary: { color: theme.muted, fontSize: 14, marginTop: 12, lineHeight: 20 },
  empty: { color: theme.muted, marginTop: 24, textAlign: "center" },
  error: { color: theme.danger, textAlign: "center", marginTop: 40, paddingHorizontal: 20 },
  dayCard: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginTop: 16 },
  dayTitle: { color: theme.text, fontSize: 17, fontWeight: "700" },
  daySummary: { color: theme.muted, fontSize: 13, marginTop: 4, marginBottom: 6, lineHeight: 18 },
  stop: { flexDirection: "row", gap: 12, paddingVertical: 10, borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
  stopIndex: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#1d2742", alignItems: "center", justifyContent: "center", marginTop: 2 },
  stopIndexText: { color: theme.accent, fontWeight: "700", fontSize: 13 },
  stopName: { color: theme.text, fontSize: 16, fontWeight: "600" },
  stopMeta: { color: theme.accent, fontSize: 12, marginTop: 1 },
  stopDesc: { color: theme.muted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  stopFooter: { flexDirection: "row", gap: 12, marginTop: 6 },
  stopTime: { color: theme.muted, fontSize: 12 },
  stopRating: { color: "#ffd166", fontSize: 12 }
});
