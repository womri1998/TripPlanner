import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { TripSummary } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

export const TripsScreen: React.FC = () => {
  const { user, navigate, logout } = useApp();
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    setError(null);
    try {
      setTrips(await api.listTrips());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load trips.");
    }
    // Notifications badge — best effort, never blocks the trips list.
    void api.getNotifications().then((list) => setUnread(list.filter((n) => !n.readAt).length)).catch(() => undefined);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Your trips</Text>
          {user ? <Text style={styles.subtitle}>{user.name}</Text> : null}
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={() => navigate({ name: "notifications" })}>
            <Text style={styles.logout}>🔔{unread > 0 ? ` ${unread > 9 ? "9+" : unread}` : ""}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigate({ name: "feed" })}>
            <Text style={styles.logout}>Feed</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigate({ name: "profile" })}>
            <Text style={styles.logout}>Profile</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={logout}>
            <Text style={styles.logout}>Sign out</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <TouchableOpacity style={styles.planButton} onPress={() => navigate({ name: "consult" })}>
          <Text style={styles.planButtonText}>+ Plan a new trip</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.joinButton} onPress={() => navigate({ name: "joinTrip" })}>
          <Text style={styles.joinButtonText}>Join</Text>
        </TouchableOpacity>
      </View>

      {trips === null && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity style={styles.retry} onPress={load}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={trips ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
          ListEmptyComponent={<Text style={styles.empty}>No trips yet. Create one on the web app and pull to refresh.</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card} onPress={() => navigate({ name: "tripDetail", tripId: item.id })}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardMeta}>{item.destination || "No destination yet"}</Text>
              <View style={styles.badges}>
                <Text style={styles.badge}>{item.role}</Text>
                {item.hasPlan ? <Text style={styles.badge}>itinerary</Text> : <Text style={styles.badgeMuted}>draft</Text>}
                {item.memberCount > 1 ? <Text style={styles.badge}>{item.memberCount} members</Text> : null}
                {item.openPollCount > 0 ? <Text style={styles.badge}>{item.openPollCount} polls</Text> : null}
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  title: { color: theme.text, fontSize: 26, fontWeight: "700" },
  subtitle: { color: theme.muted, fontSize: 14 },
  headerActions: { flexDirection: "row", gap: 16 },
  logout: { color: theme.accent, fontSize: 15, fontWeight: "600" },
  actionsRow: { flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 },
  planButton: { flex: 1, backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  planButtonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  joinButton: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 12, paddingVertical: 13, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  joinButtonText: { color: theme.text, fontSize: 15, fontWeight: "600" },
  center: { alignItems: "center", marginTop: 40, padding: 20 },
  error: { color: theme.danger, textAlign: "center", marginBottom: 12 },
  retry: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 },
  retryText: { color: theme.text, fontWeight: "600" },
  empty: { color: theme.muted, textAlign: "center", marginTop: 40 },
  card: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginBottom: 12 },
  cardTitle: { color: theme.text, fontSize: 18, fontWeight: "600" },
  cardMeta: { color: theme.muted, fontSize: 14, marginTop: 2 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  badge: { color: theme.accent, backgroundColor: "#1d2742", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, overflow: "hidden" },
  badgeMuted: { color: theme.muted, backgroundColor: "#1d2742", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, overflow: "hidden" }
});
