import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { ApiError, type CalendarStatus, type TripDetail } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

export const CalendarScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
  const { back, user } = useApp();
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [status, setStatus] = useState<CalendarStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState<"user" | "trip" | null>(null);

  const role = trip?.members.find((member) => member.userId === user?.id)?.role;
  const canSyncTrip = role === "owner" || role === "editor";

  const refreshStatus = useCallback(async () => setStatus(await api.calendarStatus()), []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [detail, cal] = await Promise.all([api.getTrip(tripId), api.calendarStatus()]);
        if (!active) return;
        setTrip(detail);
        setStatus(cal);
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "Failed to load.");
      }
    })();
    return () => {
      active = false;
    };
  }, [tripId]);

  const guard = async (run: () => Promise<void>) => {
    setError(null);
    try {
      await run();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    }
  };

  const connect = () =>
    void guard(async () => {
      setConnecting(true);
      try {
        const { authorizationUrl } = await api.calendarAuthUrl();
        await WebBrowser.openAuthSessionAsync(authorizationUrl, "tripplanner://calendar");
        await refreshStatus();
      } finally {
        setConnecting(false);
      }
    });

  const sync = (scope: "user" | "trip") => {
    if (!trip?.plan) return;
    void guard(async () => {
      setSyncing(scope);
      setMessage(null);
      try {
        const result = await api.syncCalendar(trip.plan!, scope);
        if (result.scope === "user") {
          const s = result.summary;
          setMessage(`Synced your calendar: ${s.created} added, ${s.updated} updated, ${s.deleted} removed (${s.total} events).`);
        } else {
          const entries = Object.values(result.results);
          const ok = entries.filter((entry) => !("error" in entry)).length;
          const failed = entries.length - ok;
          setMessage(`Synced ${ok} member calendar${ok === 1 ? "" : "s"}${failed ? ` · ${failed} failed` : ""}.`);
        }
      } finally {
        setSyncing(null);
      }
    });
  };

  const disconnect = () =>
    void guard(async () => {
      await api.calendarDisconnect();
      setMessage(null);
      await refreshStatus();
    });

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trip</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Calendar sync</Text>
      </View>

      {!trip && !loadError ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : loadError ? (
        <Text style={styles.error}>{loadError}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {message ? <Text style={styles.success}>{message}</Text> : null}

          <Text style={styles.hint}>
            Pushes every stop and meal to your Google Calendar. It's idempotent — re-run it after any change and only the differences are updated.
          </Text>

          {!status?.connected ? (
            <TouchableOpacity style={styles.primary} onPress={connect} disabled={connecting}>
              {connecting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Connect Google Calendar</Text>}
            </TouchableOpacity>
          ) : (
            <>
              <View style={styles.connected}>
                <Text style={styles.connectedText}>Connected{status.googleEmail ? ` · ${status.googleEmail}` : ""}</Text>
                <TouchableOpacity onPress={disconnect} hitSlop={8}>
                  <Text style={styles.disconnect}>Disconnect</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity style={[styles.primary, syncing && styles.disabled]} onPress={() => sync("user")} disabled={Boolean(syncing)}>
                {syncing === "user" ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Sync to my calendar</Text>}
              </TouchableOpacity>

              {canSyncTrip ? (
                <TouchableOpacity style={[styles.secondary, syncing && styles.disabled]} onPress={() => sync("trip")} disabled={Boolean(syncing)}>
                  {syncing === "trip" ? <ActivityIndicator color={theme.accent} /> : <Text style={styles.secondaryText}>Sync for everyone</Text>}
                </TouchableOpacity>
              ) : null}
              <Text style={styles.note}>“Sync for everyone” updates each tripmate who has connected their own calendar.</Text>
            </>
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
  error: { color: theme.danger, fontSize: 13, marginBottom: 12 },
  success: { color: "#5bd6a0", fontSize: 14, marginBottom: 12, lineHeight: 20 },
  hint: { color: theme.muted, fontSize: 13, lineHeight: 19, marginBottom: 18 },
  primary: { backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 6 },
  primaryText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  secondary: { backgroundColor: theme.card, borderColor: theme.accent, borderWidth: 1, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 10 },
  secondaryText: { color: theme.accent, fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.5 },
  connected: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 14 },
  connectedText: { color: theme.text, fontSize: 14, fontWeight: "600", flex: 1 },
  disconnect: { color: theme.danger, fontSize: 14, fontWeight: "600" },
  note: { color: theme.muted, fontSize: 12, marginTop: 10, lineHeight: 17 }
});
