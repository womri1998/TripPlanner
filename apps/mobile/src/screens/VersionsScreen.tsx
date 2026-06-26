import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { ApiError, type TripVersion } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

const when = (iso: string): string => new Date(iso).toLocaleString();

export const VersionsScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
  const { back, user } = useApp();
  const [versions, setVersions] = useState<TripVersion[] | null>(null);
  const [canRestore, setCanRestore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [trip, list] = await Promise.all([api.getTrip(tripId), api.listVersions(tripId)]);
      const role = trip.members.find((member) => member.userId === user?.id)?.role;
      setCanRestore(role === "owner" || role === "editor");
      setVersions(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load version history.");
    }
  }, [tripId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const restore = (version: TripVersion) => {
    Alert.alert("Restore this version?", `Make "${version.label}" the current itinerary. The current plan is snapshotted first, so this is reversible.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Restore",
        onPress: async () => {
          setRestoringId(version.id);
          setError(null);
          try {
            await api.restoreVersion(tripId, version.id);
            await load();
          } catch (err) {
            setError(err instanceof ApiError ? err.message : "Couldn't restore that version.");
          } finally {
            setRestoringId(null);
          }
        }
      }
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Group</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Version history</Text>
      </View>

      {versions === null && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error && !versions ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {versions && versions.length === 0 ? <Text style={styles.hint}>No saved versions yet.</Text> : null}
          {versions?.map((version) => (
            <View key={version.id} style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.label}>{version.label}</Text>
                {version.isCurrent ? <Text style={styles.current}>current</Text> : null}
              </View>
              <Text style={styles.meta}>
                {when(version.createdAt)}{version.author ? ` · ${version.author.name}` : ""}
              </Text>
              <Text style={styles.meta}>{version.dayCount} days · {version.stopCount} stops</Text>
              {version.diff?.highlights.length ? (
                <View style={styles.highlights}>
                  {version.diff.highlights.slice(0, 4).map((line, index) => (
                    <Text key={index} style={styles.highlight}>• {line}</Text>
                  ))}
                </View>
              ) : null}
              {!version.isCurrent && canRestore ? (
                <TouchableOpacity style={styles.restore} onPress={() => restore(version)} disabled={restoringId === version.id}>
                  {restoringId === version.id ? <ActivityIndicator color={theme.accent} /> : <Text style={styles.restoreText}>Restore this version</Text>}
                </TouchableOpacity>
              ) : null}
            </View>
          ))}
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
  error: { color: theme.danger, fontSize: 13, marginBottom: 12 },
  hint: { color: theme.muted, fontSize: 14, textAlign: "center", marginTop: 30 },
  card: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginBottom: 12 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { color: theme.text, fontSize: 16, fontWeight: "700", flex: 1, paddingRight: 8 },
  current: { color: "#5bd6a0", fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  meta: { color: theme.muted, fontSize: 13, marginTop: 4 },
  highlights: { marginTop: 8, gap: 2 },
  highlight: { color: theme.text, fontSize: 13, lineHeight: 18 },
  restore: { marginTop: 12, borderColor: theme.accent, borderWidth: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  restoreText: { color: theme.accent, fontSize: 14, fontWeight: "600" }
});
