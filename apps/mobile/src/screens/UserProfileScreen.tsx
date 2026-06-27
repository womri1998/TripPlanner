import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { ApiError, type FollowStats, type PublicProfile } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { FeedTripCard } from "../ui/FeedTripCard";
import { theme } from "../ui/theme";

export const UserProfileScreen: React.FC<{ userId: string }> = ({ userId }) => {
  const { back, navigate } = useApp();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [stats, setStats] = useState<FollowStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await api.getPublicProfile(userId);
        if (!active) return;
        setProfile(result);
        setStats(result.stats);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load this profile.");
      }
    })();
    return () => {
      active = false;
    };
  }, [userId]);

  const toggleFollow = async () => {
    if (!stats || followBusy) return;
    setFollowBusy(true);
    try {
      setStats(stats.isFollowing ? await api.unfollowUser(userId) : await api.followUser(userId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't update follow.");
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
        <Text style={styles.headerTitle}>Profile</Text>
      </View>

      {!profile && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : profile ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
          <Text style={styles.name}>{profile.user.displayName}</Text>
          {profile.user.homeCity ? <Text style={styles.homeCity}>{profile.user.homeCity}</Text> : null}
          {profile.user.bio ? <Text style={styles.bio}>{profile.user.bio}</Text> : null}

          <View style={styles.statsRow}>
            <Text style={styles.stat}><Text style={styles.statNum}>{stats?.followers ?? 0}</Text> followers</Text>
            <Text style={styles.stat}><Text style={styles.statNum}>{stats?.following ?? 0}</Text> following</Text>
            {stats && !stats.isMe ? (
              <TouchableOpacity style={[styles.followBtn, stats.isFollowing && styles.followingBtn]} onPress={toggleFollow} disabled={followBusy}>
                <Text style={[styles.followText, stats.isFollowing && styles.followingText]}>{stats.isFollowing ? "Following" : "Follow"}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <Text style={styles.section}>Public trips</Text>
          {profile.trips.length === 0 ? (
            <Text style={styles.empty}>No public trips yet.</Text>
          ) : (
            profile.trips.map((trip) => (
              <FeedTripCard key={trip.id} trip={trip} onPress={() => navigate({ name: "publicTrip", tripId: trip.id })} />
            ))
          )}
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
  name: { color: theme.text, fontSize: 24, fontWeight: "700" },
  homeCity: { color: theme.muted, fontSize: 15, marginTop: 2 },
  bio: { color: theme.text, fontSize: 14, marginTop: 10, lineHeight: 20 },
  statsRow: { flexDirection: "row", alignItems: "center", gap: 18, marginTop: 16 },
  stat: { color: theme.muted, fontSize: 14 },
  statNum: { color: theme.text, fontWeight: "700" },
  followBtn: { backgroundColor: theme.accent, borderRadius: 8, paddingHorizontal: 18, paddingVertical: 8, marginLeft: "auto" },
  followingBtn: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1 },
  followText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  followingText: { color: theme.muted },
  section: { color: theme.text, fontSize: 16, fontWeight: "700", marginTop: 26, marginBottom: 10 },
  empty: { color: theme.muted, fontSize: 14, textAlign: "center", marginVertical: 16 },
  error: { color: theme.danger, fontSize: 13, marginTop: 12, textAlign: "center", paddingHorizontal: 20 }
});
