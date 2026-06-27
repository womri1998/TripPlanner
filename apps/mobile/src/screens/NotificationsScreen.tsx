import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { Notification } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

const ago = (iso: string): string => {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d < 7 ? `${d}d ago` : new Date(iso).toLocaleDateString();
};

export const NotificationsScreen: React.FC = () => {
  const { back, navigate } = useApp();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await api.getNotifications());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load notifications.");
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

  const unread = (items ?? []).filter((item) => !item.readAt).length;

  const open = (item: Notification) => {
    if (!item.readAt) {
      const now = new Date().toISOString();
      setItems((list) => (list ? list.map((n) => (n.id === item.id ? { ...n, readAt: now } : n)) : list));
      void api.markNotificationsRead([item.id]).catch(() => undefined);
    }
    if (item.tripId) navigate({ name: "tripDetail", tripId: item.tripId });
  };

  const markAll = async () => {
    const now = new Date().toISOString();
    setItems((list) => (list ? list.map((n) => ({ ...n, readAt: n.readAt ?? now })) : list));
    try {
      await api.markNotificationsRead();
    } catch {
      void load();
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trips</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Notifications</Text>
        {unread > 0 ? (
          <TouchableOpacity onPress={markAll} hitSlop={10} style={{ marginLeft: "auto" }}>
            <Text style={styles.markAll}>Mark all read</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {items === null && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
        >
          {items && items.length === 0 ? <Text style={styles.empty}>You're all caught up.</Text> : null}
          {items?.map((item) => (
            <TouchableOpacity key={item.id} style={[styles.card, !item.readAt && styles.unreadCard]} onPress={() => open(item)}>
              <View style={styles.row}>
                {!item.readAt ? <View style={styles.dot} /> : null}
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  {item.body ? <Text style={styles.cardBody}>{item.body}</Text> : null}
                  <Text style={styles.time}>{ago(item.createdAt)}{item.tripId ? " · tap to open trip" : ""}</Text>
                </View>
              </View>
            </TouchableOpacity>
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
  markAll: { color: theme.accent, fontSize: 14, fontWeight: "600" },
  error: { color: theme.danger, fontSize: 13, textAlign: "center", marginTop: 30, paddingHorizontal: 20 },
  empty: { color: theme.muted, fontSize: 14, textAlign: "center", marginTop: 40 },
  card: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 14, marginBottom: 10 },
  unreadCard: { borderColor: theme.accent },
  row: { flexDirection: "row", gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent, marginTop: 6 },
  cardTitle: { color: theme.text, fontSize: 15, fontWeight: "600" },
  cardBody: { color: theme.muted, fontSize: 14, marginTop: 3, lineHeight: 19 },
  time: { color: theme.muted, fontSize: 12, marginTop: 6 }
});
