import React, { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { ApiError, type EventItem, type EventsResponse } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

const formatDate = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
};

export const EventsScreen: React.FC = () => {
  const { back, navigate } = useApp();
  const [near, setNear] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EventsResponse | null>(null);

  const search = async () => {
    const place = near.trim();
    if (!place || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await api.getEvents({ near: place, limit: 20 }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't load events. Check the events provider configuration.");
    } finally {
      setBusy(false);
    }
  };

  const planAround = (event: EventItem) =>
    navigate({ name: "consult", seed: { destination: event.city || near.trim(), startDate: event.start.slice(0, 10) } });

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Events</Text>
      </View>

      <View style={styles.searchRow}>
        <TextInput
          style={styles.input}
          value={near}
          onChangeText={setNear}
          placeholder="Where? e.g. Tokyo, Paris…"
          placeholderTextColor={theme.muted}
          autoCapitalize="words"
          onSubmitEditing={search}
        />
        <TouchableOpacity style={[styles.searchBtn, (busy || !near.trim()) && styles.disabled]} onPress={search} disabled={busy || !near.trim()}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.searchText}>Find</Text>}
        </TouchableOpacity>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        {result && result.events.length === 0 ? <Text style={styles.empty}>No events found for that place.</Text> : null}
        {result ? (
          <Text style={styles.providerNote}>via {result.providerName}</Text>
        ) : (
          <Text style={styles.hint}>Find concerts, festivals, sports and holidays to plan a trip around.</Text>
        )}

        {result?.events.map((event) => (
          <View key={event.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.eventTitle}>{event.title}</Text>
              <Text style={styles.category}>{event.category.replace("_", " ")}</Text>
            </View>
            <Text style={styles.meta}>{formatDate(event.start)}</Text>
            {event.venueName || event.city ? (
              <Text style={styles.meta}>{[event.venueName, event.city].filter(Boolean).join(" · ")}</Text>
            ) : null}

            <View style={styles.actions}>
              <TouchableOpacity style={styles.planBtn} onPress={() => planAround(event)}>
                <Text style={styles.planText}>Plan a trip around this</Text>
              </TouchableOpacity>
              {event.url ? (
                <TouchableOpacity onPress={() => Linking.openURL(event.url!)} hitSlop={8}>
                  <Text style={styles.view}>View ↗</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  title: { color: theme.text, fontSize: 20, fontWeight: "700" },
  searchRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 8 },
  input: { flex: 1, backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 12, color: theme.text, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15 },
  searchBtn: { backgroundColor: theme.accent, borderRadius: 12, paddingHorizontal: 20, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.5 },
  searchText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  error: { color: theme.danger, fontSize: 13, paddingHorizontal: 16, paddingBottom: 6 },
  hint: { color: theme.muted, fontSize: 14, textAlign: "center", marginTop: 24 },
  empty: { color: theme.muted, fontSize: 14, textAlign: "center", marginTop: 20 },
  providerNote: { color: theme.muted, fontSize: 12, marginBottom: 12 },
  card: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginBottom: 12 },
  cardHead: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  eventTitle: { color: theme.text, fontSize: 16, fontWeight: "700", flex: 1 },
  category: { color: theme.accent, fontSize: 11, fontWeight: "700", textTransform: "uppercase", marginTop: 2 },
  meta: { color: theme.muted, fontSize: 13, marginTop: 4 },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  planBtn: { backgroundColor: "#1d2742", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  planText: { color: theme.accent, fontSize: 13, fontWeight: "700" },
  view: { color: theme.accent, fontSize: 13, fontWeight: "600" }
});
