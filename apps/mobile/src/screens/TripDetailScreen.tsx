import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { ApiError, type TripDetail } from "@tripplanner/core/api";
import { type DayWeather, type ItineraryDay, type Stop, type WeatherSuitability, tripRequestSchema } from "@tripplanner/core/schemas";
import { typicalBusyness, type BusynessLevel } from "@tripplanner/core/busyness";
import { inferActivityType } from "@tripplanner/core/activityTypes";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

const timeLabel = (stop: Stop): string => (stop.startTime ? stop.startTime + (stop.endTime ? `–${stop.endTime}` : "") : "");

const BUSY_COLOR: Record<BusynessLevel, string> = { quiet: "#5bd6a0", steady: theme.muted, busy: "#ffb454", packed: theme.danger };

const CONDITION_EMOJI: Record<DayWeather["condition"], string> = {
  clear: "☀️", clouds: "☁️", rain: "🌧️", snow: "🌨️", storm: "⛈️", extreme_heat: "🥵", extreme_cold: "🥶"
};
const dayWeatherLine = (w: DayWeather): string =>
  `${CONDITION_EMOJI[w.condition]} ${Math.round(w.highC)}°/${Math.round(w.lowC)}°C · ${Math.round(w.precipProbability * 100)}% rain${w.source === "climate_normal" ? " · typical" : ""}`;
const suitabilityColor = (score: number): string => (score >= 0.7 ? "#5bd6a0" : score >= 0.4 ? "#ffb454" : theme.danger);
const isRainy = (w?: DayWeather): boolean => !!w && (w.precipProbability >= 0.4 || w.condition === "rain" || w.condition === "storm" || w.condition === "snow");

const StopRow: React.FC<{ stop: Stop; index: number; suitability?: WeatherSuitability }> = ({ stop, index, suitability }) => {
  // Typical-busyness is a pure core model (no Google live data) — computed on-device.
  const busy = typicalBusyness(stop.activityType ?? inferActivityType(stop.category, stop.name), stop.startTime);
  return (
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
          {busy ? <Text style={[styles.busy, { color: BUSY_COLOR[busy.level] }]}>{busy.label}</Text> : null}
          {suitability ? (
            <Text style={[styles.busy, { color: suitabilityColor(suitability.score) }]}>🌦 {Math.round(suitability.score * 100)}%</Text>
          ) : null}
        </View>
        {suitability && suitability.score < 0.4 ? <Text style={styles.weatherWarn}>{suitability.message}</Text> : null}
      </View>
    </View>
  );
};

const DayCard: React.FC<{ day: ItineraryDay; onRainProof?: () => void; rainProofing?: boolean }> = ({ day, onRainProof, rainProofing }) => {
  const suitabilityByStop = new Map((day.weatherSuitability ?? []).map((entry) => [entry.stopId, entry]));
  return (
    <View style={styles.dayCard}>
      <Text style={styles.dayTitle}>
        Day {day.dayNumber}
        {day.title ? ` · ${day.title}` : ""}
      </Text>
      {day.weather ? <Text style={styles.weatherLine}>{dayWeatherLine(day.weather)}</Text> : null}
      {day.summary ? <Text style={styles.daySummary}>{day.summary}</Text> : null}
      {day.stops.map((stop, index) => (
        <StopRow key={stop.id} stop={stop} index={index} suitability={suitabilityByStop.get(stop.id)} />
      ))}
      {isRainy(day.weather) && onRainProof ? (
        <TouchableOpacity style={styles.rainProof} onPress={onRainProof} disabled={rainProofing}>
          {rainProofing ? <ActivityIndicator color={theme.accent} /> : <Text style={styles.rainProofText}>🌂 Rain-proof this day</Text>}
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

export const TripDetailScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
  const { back, navigate } = useApp();
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [instruction, setInstruction] = useState("");
  const [refining, setRefining] = useState(false);
  const [refineNote, setRefineNote] = useState<string | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [weatherNote, setWeatherNote] = useState<string | null>(null);
  const [rainProofingDay, setRainProofingDay] = useState<number | null>(null);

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

  const refine = async () => {
    const text = instruction.trim();
    if (!text || !trip?.plan || refining) return;
    setRefining(true);
    setRefineError(null);
    try {
      // Prefer the request the trip was generated from (preference-faithful); fall back to a
      // minimal one derived from the plan for older trips saved before requests were persisted.
      const request = trip.request ?? tripRequestSchema.parse({ destination: trip.plan.destination });
      const result = await api.refine({ request, plan: trip.plan, instruction: text });
      const updated = await api.updateTrip(tripId, { plan: result.plan });
      setTrip(updated);
      setRefineNote(result.assistantMessage);
      setInstruction("");
    } catch (err) {
      setRefineError(err instanceof ApiError ? err.message : "Couldn't apply that change. Try rephrasing.");
    } finally {
      setRefining(false);
    }
  };

  const doRegenerate = async () => {
    if (!trip?.request) return;
    setRegenerating(true);
    setRefineError(null);
    try {
      // Rebuild the whole itinerary from the saved request (vs refine's targeted edit).
      const plan = await api.generatePlan(trip.request);
      const updated = await api.updateTrip(tripId, { plan });
      setTrip(updated);
      setRefineNote(null);
    } catch (err) {
      setRefineError(err instanceof ApiError ? err.message : "Couldn't rebuild the trip. Try again.");
    } finally {
      setRegenerating(false);
    }
  };

  const confirmRegenerate = () => {
    if (!trip?.request || regenerating || refining) return;
    Alert.alert(
      "Rebuild this trip?",
      "This replaces the current itinerary with a fresh one built from your saved preferences. Your refinements to it will be lost.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Rebuild", style: "destructive", onPress: () => void doRegenerate() }
      ]
    );
  };

  const refreshWeather = async () => {
    if (!trip?.plan || weatherBusy) return;
    setWeatherBusy(true);
    setRefineError(null);
    setWeatherNote(null);
    try {
      const result = await api.refreshWeather(tripId);
      if (result.changed) {
        // refreshWeather persists server-side and returns a summary; re-fetch to get the new plan.
        setTrip(await api.getTrip(tripId));
        setWeatherNote(`Weather updated for day${result.changedDays.length > 1 ? "s" : ""} ${result.changedDays.join(", ")}.`);
      } else {
        setWeatherNote("Weather is already current.");
      }
    } catch (err) {
      setRefineError(err instanceof ApiError ? err.message : "Couldn't refresh the weather.");
    } finally {
      setWeatherBusy(false);
    }
  };

  const rainProof = async (dayNumber: number) => {
    if (!trip?.plan || rainProofingDay !== null) return;
    setRainProofingDay(dayNumber);
    setRefineError(null);
    try {
      const newPlan = await api.rainProofDay(trip.plan, dayNumber);
      const updated = await api.updateTrip(tripId, { plan: newPlan });
      setTrip(updated);
    } catch (err) {
      setRefineError(err instanceof ApiError ? err.message : "Couldn't rain-proof that day.");
    } finally {
      setRainProofingDay(null);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trips</Text>
        </TouchableOpacity>
        <View style={styles.headerActions}>
          {trip?.plan ? (
            <TouchableOpacity onPress={() => navigate({ name: "map", tripId })} hitSlop={12}>
              <Text style={styles.rebuild}>Map</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => navigate({ name: "collaboration", tripId })} hitSlop={12}>
            <Text style={styles.rebuild}>Group</Text>
          </TouchableOpacity>
          {trip?.plan && trip.request ? (
            <TouchableOpacity onPress={confirmRegenerate} hitSlop={12} disabled={regenerating || refining}>
              <Text style={[styles.rebuild, (regenerating || refining) && styles.rebuildDisabled]}>↻ Rebuild</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {!trip && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : trip ? (
        <>
          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>{trip.title}</Text>
            <Text style={styles.destination}>{trip.destination}</Text>
            {trip.plan?.summary ? <Text style={styles.summary}>{trip.plan.summary}</Text> : null}

            {refineNote ? (
              <View style={styles.note}>
                <Text style={styles.noteLabel}>Planner</Text>
                <Text style={styles.noteText}>{refineNote}</Text>
              </View>
            ) : null}

            {trip.plan ? (
              <TouchableOpacity style={styles.gmailButton} onPress={() => navigate({ name: "gmail", tripId })}>
                <Text style={styles.gmailButtonText}>📧 Auto-fill prices & times from Gmail</Text>
              </TouchableOpacity>
            ) : null}

            {trip.plan ? (
              <TouchableOpacity style={styles.gmailButton} onPress={() => navigate({ name: "calendar", tripId })}>
                <Text style={styles.gmailButtonText}>🗓 Sync to Google Calendar</Text>
              </TouchableOpacity>
            ) : null}

            {trip.plan ? (
              <TouchableOpacity style={styles.gmailButton} onPress={refreshWeather} disabled={weatherBusy}>
                {weatherBusy ? <ActivityIndicator color={theme.accent} /> : <Text style={styles.gmailButtonText}>☁️ Refresh weather</Text>}
              </TouchableOpacity>
            ) : null}
            {weatherNote ? <Text style={styles.weatherNote}>{weatherNote}</Text> : null}

            {trip.plan ? (
              trip.plan.days.map((day) => (
                <DayCard
                  key={day.dayNumber}
                  day={day}
                  onRainProof={() => rainProof(day.dayNumber)}
                  rainProofing={rainProofingDay === day.dayNumber}
                />
              ))
            ) : (
              <Text style={styles.empty}>This trip is still a draft — no itinerary generated yet.</Text>
            )}
          </ScrollView>

          {trip.plan ? (
            <View style={styles.refineBar}>
              {refineError ? <Text style={styles.refineErrorText}>{refineError}</Text> : null}
              {refining ? <Text style={styles.refiningText}>Applying your change…</Text> : null}
              <View style={styles.refineRow}>
                <TextInput
                  style={styles.refineInput}
                  value={instruction}
                  onChangeText={setInstruction}
                  placeholder="Refine: e.g. make day 2 more relaxed, add a museum…"
                  placeholderTextColor={theme.muted}
                  editable={!refining}
                  multiline
                />
                <TouchableOpacity
                  style={[styles.refineButton, (refining || !instruction.trim()) && styles.refineButtonDisabled]}
                  onPress={refine}
                  disabled={refining || !instruction.trim()}
                >
                  {refining ? <ActivityIndicator color="#fff" /> : <Text style={styles.refineButtonText}>Refine</Text>}
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </>
      ) : null}

      {regenerating ? (
        <View style={styles.overlay}>
          <ActivityIndicator color={theme.accent} size="large" />
          <Text style={styles.overlayText}>Rebuilding from your preferences…</Text>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 18 },
  rebuild: { color: theme.accent, fontSize: 15, fontWeight: "600" },
  rebuildDisabled: { opacity: 0.5 },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(11,16,32,0.86)", alignItems: "center", justifyContent: "center", gap: 14, padding: 24 },
  overlayText: { color: theme.text, fontSize: 16, fontWeight: "600", textAlign: "center" },
  title: { color: theme.text, fontSize: 26, fontWeight: "700" },
  destination: { color: theme.muted, fontSize: 15, marginTop: 2 },
  summary: { color: theme.muted, fontSize: 14, marginTop: 12, lineHeight: 20 },
  empty: { color: theme.muted, marginTop: 24, textAlign: "center" },
  error: { color: theme.danger, textAlign: "center", marginTop: 40, paddingHorizontal: 20 },
  gmailButton: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, marginTop: 16, alignItems: "center" },
  gmailButtonText: { color: theme.accent, fontSize: 14, fontWeight: "600" },
  note: { backgroundColor: "#16271f", borderColor: "#2c5d47", borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 14 },
  noteLabel: { color: "#5bd6a0", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 },
  noteText: { color: theme.text, fontSize: 14, lineHeight: 20 },
  dayCard: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginTop: 16 },
  dayTitle: { color: theme.text, fontSize: 17, fontWeight: "700" },
  daySummary: { color: theme.muted, fontSize: 13, marginTop: 4, marginBottom: 6, lineHeight: 18 },
  weatherLine: { color: theme.text, fontSize: 13, marginTop: 5, marginBottom: 2 },
  weatherWarn: { color: theme.danger, fontSize: 12, marginTop: 4, lineHeight: 16 },
  weatherNote: { color: theme.muted, fontSize: 12, marginTop: 6 },
  rainProof: { borderColor: theme.accent, borderWidth: 1, borderRadius: 10, paddingVertical: 9, alignItems: "center", marginTop: 12 },
  rainProofText: { color: theme.accent, fontSize: 13, fontWeight: "600" },
  stop: { flexDirection: "row", gap: 12, paddingVertical: 10, borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
  stopIndex: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#1d2742", alignItems: "center", justifyContent: "center", marginTop: 2 },
  stopIndexText: { color: theme.accent, fontWeight: "700", fontSize: 13 },
  stopName: { color: theme.text, fontSize: 16, fontWeight: "600" },
  stopMeta: { color: theme.accent, fontSize: 12, marginTop: 1 },
  stopDesc: { color: theme.muted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  stopFooter: { flexDirection: "row", gap: 12, marginTop: 6 },
  stopTime: { color: theme.muted, fontSize: 12 },
  stopRating: { color: "#ffd166", fontSize: 12 },
  busy: { fontSize: 12, fontWeight: "600" },
  refineBar: { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth, padding: 12, gap: 6 },
  refineErrorText: { color: theme.danger, fontSize: 13 },
  refiningText: { color: theme.muted, fontSize: 13 },
  refineRow: { flexDirection: "row", gap: 8, alignItems: "flex-end" },
  refineInput: {
    flex: 1,
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    color: theme.text,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 120
  },
  refineButton: { backgroundColor: theme.accent, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12, alignItems: "center", justifyContent: "center", minWidth: 76 },
  refineButtonDisabled: { opacity: 0.5 },
  refineButtonText: { color: "#fff", fontWeight: "700" }
});
