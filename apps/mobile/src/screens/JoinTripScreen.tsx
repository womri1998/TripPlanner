import React, { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { ApiError } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

export const JoinTripScreen: React.FC = () => {
  const { back, reset } = useApp();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = async () => {
    const value = code.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      const trip = await api.joinTrip(value);
      reset([{ name: "trips" }, { name: "tripDetail", tripId: trip.id }]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't join that trip. Check the code and try again.");
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trips</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Join a trip</Text>
      </View>

      <View style={styles.body}>
        <Text style={styles.hint}>Enter the invite code a trip owner shared with you.</Text>
        <TextInput
          style={styles.input}
          value={code}
          onChangeText={setCode}
          placeholder="ABCD1234"
          placeholderTextColor={theme.muted}
          autoCapitalize="characters"
          autoCorrect={false}
          onSubmitEditing={join}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <TouchableOpacity style={[styles.button, (busy || !code.trim()) && styles.buttonDisabled]} onPress={join} disabled={busy || !code.trim()}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Join trip</Text>}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  title: { color: theme.text, fontSize: 20, fontWeight: "700" },
  body: { padding: 16 },
  hint: { color: theme.muted, fontSize: 14, marginBottom: 14 },
  input: {
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    color: theme.text,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 18,
    letterSpacing: 2,
    textAlign: "center"
  },
  error: { color: theme.danger, fontSize: 13, marginTop: 12 },
  button: { backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 16 },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" }
});
