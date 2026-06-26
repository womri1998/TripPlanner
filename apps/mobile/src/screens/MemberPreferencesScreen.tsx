import React, { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { ApiError, type PreferenceSet } from "@tripplanner/core/api";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

const splitCsv = (value: string): string[] => value.split(",").map((part) => part.trim()).filter(Boolean);
type Budget = "low" | "medium" | "high";
type Pace = "relaxed" | "balanced" | "intense";

function Segmented<T extends string>({ options, value, onChange }: { options: { label: string; value: T }[]; value?: T; onChange: (value: T) => void }) {
  return (
    <View style={styles.segmented}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <TouchableOpacity key={option.value} style={[styles.segment, active && styles.segmentActive]} onPress={() => onChange(option.value)}>
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const Field: React.FC<{ label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean }> = ({ label, value, onChange, placeholder, multiline }) => (
  <View style={styles.field}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <TextInput style={[styles.input, multiline && styles.inputMultiline]} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={theme.muted} autoCapitalize="none" multiline={multiline} />
  </View>
);

export const MemberPreferencesScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
  const { back, user } = useApp();
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [budgetLevel, setBudgetLevel] = useState<Budget | undefined>();
  const [pace, setPace] = useState<Pace | undefined>();
  const [interests, setInterests] = useState("");
  const [food, setFood] = useState("");
  const [accessibility, setAccessibility] = useState("");
  const [mustSee, setMustSee] = useState("");
  const [exclusions, setExclusions] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const trip = await api.getTrip(tripId);
        if (!active) return;
        const prefs = trip.members.find((member) => member.userId === user?.id)?.preferences;
        if (prefs) {
          setBudgetLevel(prefs.budgetLevel);
          setPace(prefs.pace);
          setInterests(prefs.interests.join(", "));
          setFood(prefs.foodPreferences.join(", "));
          setAccessibility(prefs.accessibilityNeeds.join(", "));
          setMustSee(prefs.mustSee.join(", "));
          setExclusions(prefs.exclusions.join(", "));
          setNotes(prefs.notes ?? "");
        }
        setReady(true);
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "Failed to load your preferences.");
      }
    })();
    return () => {
      active = false;
    };
  }, [tripId, user]);

  const dirtied = () => setSaved(false);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const patch: Partial<PreferenceSet> = {
        budgetLevel,
        pace,
        interests: splitCsv(interests),
        foodPreferences: splitCsv(food),
        accessibilityNeeds: splitCsv(accessibility),
        mustSee: splitCsv(mustSee),
        exclusions: splitCsv(exclusions),
        notes: notes.trim()
      };
      await api.updateMemberPreferences(tripId, patch);
      setSaved(true);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : "Couldn't save your preferences.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Group</Text>
        </TouchableOpacity>
        <Text style={styles.title}>My preferences</Text>
      </View>

      {!ready && !loadError ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : loadError ? (
        <Text style={styles.error}>{loadError}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.hint}>These are your preferences for this trip — they feed the group rebuild.</Text>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Budget</Text>
            <Segmented<Budget> options={[{ label: "Low", value: "low" }, { label: "Medium", value: "medium" }, { label: "High", value: "high" }]} value={budgetLevel} onChange={(v) => { setBudgetLevel(v); dirtied(); }} />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Pace</Text>
            <Segmented<Pace> options={[{ label: "Relaxed", value: "relaxed" }, { label: "Balanced", value: "balanced" }, { label: "Intense", value: "intense" }]} value={pace} onChange={(v) => { setPace(v); dirtied(); }} />
          </View>

          <Field label="Interests" value={interests} onChange={(v) => { setInterests(v); dirtied(); }} placeholder="food, art, hiking" />
          <Field label="Food preferences" value={food} onChange={(v) => { setFood(v); dirtied(); }} placeholder="vegetarian, street food" />
          <Field label="Accessibility needs" value={accessibility} onChange={(v) => { setAccessibility(v); dirtied(); }} placeholder="step-free access" />
          <Field label="Must-see" value={mustSee} onChange={(v) => { setMustSee(v); dirtied(); }} placeholder="Fushimi Inari" />
          <Field label="Exclude" value={exclusions} onChange={(v) => { setExclusions(v); dirtied(); }} placeholder="crowds, early mornings" />
          <Field label="Notes for the group" value={notes} onChange={(v) => { setNotes(v); dirtied(); }} placeholder="Traveling with a baby…" multiline />
          <Text style={styles.csvHint}>Separate list items with commas.</Text>

          {saveError ? <Text style={styles.error}>{saveError}</Text> : null}
          <TouchableOpacity style={[styles.save, saving && styles.saveDisabled]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{saved ? "Saved ✓" : "Save preferences"}</Text>}
          </TouchableOpacity>
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  title: { color: theme.text, fontSize: 20, fontWeight: "700" },
  hint: { color: theme.muted, fontSize: 13, marginBottom: 16 },
  error: { color: theme.danger, fontSize: 13, marginTop: 12, paddingHorizontal: 4 },
  field: { marginBottom: 14 },
  fieldLabel: { color: theme.muted, fontSize: 13, marginBottom: 6 },
  input: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 10, color: theme.text, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15 },
  inputMultiline: { minHeight: 64, textAlignVertical: "top" },
  segmented: { flexDirection: "row", gap: 8 },
  segment: { flex: 1, backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  segmentActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  segmentText: { color: theme.muted, fontSize: 14, fontWeight: "600" },
  segmentTextActive: { color: "#fff" },
  csvHint: { color: theme.muted, fontSize: 12, marginTop: -4, marginBottom: 8 },
  save: { backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 8 },
  saveDisabled: { opacity: 0.6 },
  saveText: { color: "#fff", fontSize: 16, fontWeight: "700" }
});
