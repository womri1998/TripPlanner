import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { FeedResponse } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { FeedTripCard } from "../ui/FeedTripCard";
import { theme } from "../ui/theme";

export const FeedScreen: React.FC = () => {
  const { back, navigate } = useApp();
  const [feed, setFeed] = useState<FeedResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setFeed(await api.getFeed());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load the feed.");
    }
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
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trips</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Discover</Text>
      </View>

      {feed === null && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity style={styles.retry} onPress={load}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
        >
          <TouchableOpacity style={styles.eventsButton} onPress={() => navigate({ name: "events" })}>
            <Text style={styles.eventsButtonText}>🎟  Find events to plan a trip around</Text>
          </TouchableOpacity>

          {feed && feed.following.length > 0 ? (
            <>
              <Text style={styles.section}>From people you follow</Text>
              {feed.following.map((trip) => (
                <FeedTripCard
                  key={trip.id}
                  trip={trip}
                  onPress={() => navigate({ name: "publicTrip", tripId: trip.id })}
                  onAuthorPress={() => navigate({ name: "userProfile", userId: trip.author.id })}
                />
              ))}
            </>
          ) : null}

          <Text style={styles.section}>Popular trips</Text>
          {feed && feed.discover.length === 0 ? (
            <Text style={styles.empty}>No public trips to discover yet.</Text>
          ) : (
            feed?.discover.map((trip) => (
              <FeedTripCard
                key={trip.id}
                trip={trip}
                onPress={() => navigate({ name: "publicTrip", tripId: trip.id })}
                onAuthorPress={() => navigate({ name: "userProfile", userId: trip.author.id })}
              />
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  title: { color: theme.text, fontSize: 20, fontWeight: "700" },
  eventsButton: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, paddingVertical: 13, alignItems: "center", marginBottom: 18 },
  eventsButtonText: { color: theme.accent, fontSize: 14, fontWeight: "600" },
  section: { color: theme.text, fontSize: 16, fontWeight: "700", marginBottom: 10, marginTop: 6 },
  empty: { color: theme.muted, fontSize: 14, textAlign: "center", marginVertical: 20 },
  center: { alignItems: "center", marginTop: 40, padding: 20 },
  error: { color: theme.danger, textAlign: "center", marginBottom: 12 },
  retry: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 },
  retryText: { color: theme.text, fontWeight: "600" }
});
