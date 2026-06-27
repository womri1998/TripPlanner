import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { ApiError, type FollowStats, type PublicTripResponse } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

export const PublicTripScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
  const { back, reset, navigate } = useApp();
  const [data, setData] = useState<PublicTripResponse | null>(null);
  const [stats, setStats] = useState<FollowStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cloning, setCloning] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await api.getPublicTrip(tripId);
        if (!active) return;
        setData(result);
        setStats(result.stats);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load this trip.");
      }
    })();
    return () => {
      active = false;
    };
  }, [tripId]);

  const clone = async () => {
    if (!data || cloning) return;
    setCloning(true);
    setActionError(null);
    try {
      const trip = await api.createTrip({ plan: data.trip.plan, title: data.trip.title, destination: data.trip.destination });
      reset([{ name: "trips" }, { name: "tripDetail", tripId: trip.id }]);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Couldn't clone this trip.");
      setCloning(false);
    }
  };

  const toggleFollow = async () => {
    if (!data?.author || !stats || followBusy) return;
    setFollowBusy(true);
    setActionError(null);
    try {
      setStats(stats.isFollowing ? await api.unfollowUser(data.author.id) : await api.followUser(data.author.id));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Couldn't update follow.");
    } finally {
      setFollowBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Public trip</Text>
      </View>

      {!data && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : data ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
          <Text style={styles.title}>{data.trip.title}</Text>
          <Text style={styles.destination}>{data.trip.destination}</Text>

          {data.author ? (
            <View style={styles.authorRow}>
              <TouchableOpacity onPress={() => navigate({ name: "userProfile", userId: data.author!.id })}>
                <Text style={styles.author}>by {data.author.displayName}</Text>
              </TouchableOpacity>
              {stats && !stats.isMe ? (
                <TouchableOpacity style={[styles.followBtn, stats.isFollowing && styles.followingBtn]} onPress={toggleFollow} disabled={followBusy}>
                  <Text style={[styles.followText, stats.isFollowing && styles.followingText]}>{stats.isFollowing ? "Following" : "Follow"}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {data.trip.plan.summary ? <Text style={styles.summary}>{data.trip.plan.summary}</Text> : null}

          <TouchableOpacity style={[styles.clone, cloning && styles.disabled]} onPress={clone} disabled={cloning}>
            {cloning ? <ActivityIndicator color="#fff" /> : <Text style={styles.cloneText}>Clone to my trips</Text>}
          </TouchableOpacity>
          {actionError ? <Text style={styles.error}>{actionError}</Text> : null}

          {data.trip.plan.days.map((day) => (
            <View key={day.dayNumber} style={styles.dayCard}>
              <Text style={styles.dayTitle}>Day {day.dayNumber}{day.title ? ` · ${day.title}` : ""}</Text>
              {day.stops.map((stop) => (
                <View key={stop.id} style={styles.stopRow}>
                  <Text style={styles.stopName}>{stop.name}</Text>
                  {stop.startTime ? <Text style={styles.stopTime}>{stop.startTime}</Text> : null}
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  headerTitle: { color: theme.text, fontSize: 20, fontWeight: "700" },
  title: { color: theme.text, fontSize: 26, fontWeight: "700" },
  destination: { color: theme.muted, fontSize: 15, marginTop: 2 },
  authorRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  author: { color: theme.accent, fontSize: 14, fontWeight: "600" },
  followBtn: { backgroundColor: theme.accent, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 7 },
  followingBtn: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1 },
  followText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  followingText: { color: theme.muted },
  summary: { color: theme.muted, fontSize: 14, marginTop: 12, lineHeight: 20 },
  clone: { backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 16 },
  disabled: { opacity: 0.6 },
  cloneText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  error: { color: theme.danger, fontSize: 13, marginTop: 12, textAlign: "center" },
  dayCard: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 14, marginTop: 14 },
  dayTitle: { color: theme.text, fontSize: 16, fontWeight: "700", marginBottom: 6 },
  stopRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
  stopName: { color: theme.text, fontSize: 14, flex: 1, paddingRight: 8 },
  stopTime: { color: theme.muted, fontSize: 13 }
});
