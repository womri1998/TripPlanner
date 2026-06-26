import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { ApiError, type BookingProposal, type GmailScanResult, type GmailStatus, type TripDetail } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

export const GmailScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
  const { back } = useApp();
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [status, setStatus] = useState<GmailStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [connecting, setConnecting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [scan, setScan] = useState<GmailScanResult | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const refreshStatus = useCallback(async () => setStatus(await api.gmailStatus()), []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [detail, gmail] = await Promise.all([api.getTrip(tripId), api.gmailStatus()]);
        if (!active) return;
        setTrip(detail);
        setStatus(gmail);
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
        const { authorizationUrl } = await api.gmailAuthUrl();
        await WebBrowser.openAuthSessionAsync(authorizationUrl, "tripplanner://gmail");
        // The consent page sets the connection server-side; re-check once the browser closes.
        await refreshStatus();
      } finally {
        setConnecting(false);
      }
    });

  const runScan = () => {
    if (!trip?.plan) return;
    void guard(async () => {
      setScanning(true);
      setMessage(null);
      try {
        const result = await api.scanGmail(trip.plan!);
        setScan(result);
        setSelected(Object.fromEntries(result.proposals.map((p) => [p.id, true])));
      } finally {
        setScanning(false);
      }
    });
  };

  const apply = () => {
    if (!trip?.plan || !scan) return;
    const chosen = scan.proposals.filter((p) => selected[p.id]);
    if (chosen.length === 0) return;
    void guard(async () => {
      setApplying(true);
      try {
        const { plan } = await api.applyGmail(trip.plan!, chosen);
        const updated = await api.updateTrip(tripId, { plan });
        setTrip(updated);
        setScan(null);
        setMessage(`Applied ${chosen.length} change${chosen.length === 1 ? "" : "s"} to your itinerary.`);
      } finally {
        setApplying(false);
      }
    });
  };

  const disconnect = () =>
    void guard(async () => {
      await api.gmailDisconnect();
      setScan(null);
      await refreshStatus();
    });

  const selectedCount = scan ? scan.proposals.filter((p) => selected[p.id]).length : 0;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trip</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Gmail auto-fill</Text>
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
            Read-only: scans your booking confirmations to fill in real prices, check-in and flight times. You review every change before it's applied.
          </Text>

          {!status?.connected ? (
            <TouchableOpacity style={styles.primary} onPress={connect} disabled={connecting}>
              {connecting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Connect Gmail (read-only)</Text>}
            </TouchableOpacity>
          ) : (
            <>
              <View style={styles.connected}>
                <Text style={styles.connectedText}>Connected{status.googleEmail ? ` · ${status.googleEmail}` : ""}</Text>
                <TouchableOpacity onPress={disconnect} hitSlop={8}>
                  <Text style={styles.disconnect}>Disconnect</Text>
                </TouchableOpacity>
              </View>

              {!scan ? (
                <TouchableOpacity style={styles.primary} onPress={runScan} disabled={scanning}>
                  {scanning ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Scan my inbox</Text>}
                </TouchableOpacity>
              ) : (
                <>
                  <Text style={styles.scanMeta}>
                    Scanned {scan.scanned} emails · {scan.proposals.length} match{scan.proposals.length === 1 ? "" : "es"}
                    {scan.unmatched.length ? ` · ${scan.unmatched.length} unmatched` : ""}
                  </Text>

                  {scan.proposals.length === 0 ? (
                    <Text style={styles.empty}>No matching bookings found for this trip.</Text>
                  ) : (
                    scan.proposals.map((proposal: BookingProposal) => {
                      const on = Boolean(selected[proposal.id]);
                      return (
                        <TouchableOpacity
                          key={proposal.id}
                          style={[styles.proposal, on && styles.proposalOn]}
                          onPress={() => setSelected((current) => ({ ...current, [proposal.id]: !on }))}
                        >
                          <Text style={styles.check}>{on ? "☑" : "☐"}</Text>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.proposalTitle}>{proposal.bookingTitle}</Text>
                            <Text style={styles.proposalTarget}>→ {proposal.targetLabel}</Text>
                            <Text style={styles.proposalChanges}>{proposal.changes.join(" · ")}</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })
                  )}

                  {scan.proposals.length > 0 ? (
                    <TouchableOpacity style={[styles.primary, (applying || selectedCount === 0) && styles.disabled]} onPress={apply} disabled={applying || selectedCount === 0}>
                      {applying ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Apply {selectedCount} change{selectedCount === 1 ? "" : "s"}</Text>}
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity onPress={() => setScan(null)} hitSlop={8} style={{ alignItems: "center", marginTop: 12 }}>
                    <Text style={styles.linkText}>Done</Text>
                  </TouchableOpacity>
                </>
              )}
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
  success: { color: "#5bd6a0", fontSize: 14, marginBottom: 12 },
  hint: { color: theme.muted, fontSize: 13, lineHeight: 19, marginBottom: 18 },
  primary: { backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 6 },
  primaryText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  disabled: { opacity: 0.5 },
  connected: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 14 },
  connectedText: { color: theme.text, fontSize: 14, fontWeight: "600", flex: 1 },
  disconnect: { color: theme.danger, fontSize: 14, fontWeight: "600" },
  scanMeta: { color: theme.muted, fontSize: 13, marginBottom: 12 },
  empty: { color: theme.muted, fontSize: 14, textAlign: "center", marginVertical: 20 },
  proposal: { flexDirection: "row", gap: 12, backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 10 },
  proposalOn: { borderColor: theme.accent },
  check: { color: theme.accent, fontSize: 20, marginTop: 1 },
  proposalTitle: { color: theme.text, fontSize: 15, fontWeight: "600" },
  proposalTarget: { color: theme.accent, fontSize: 13, marginTop: 2 },
  proposalChanges: { color: theme.muted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  linkText: { color: theme.accent, fontSize: 15, fontWeight: "600" }
});
