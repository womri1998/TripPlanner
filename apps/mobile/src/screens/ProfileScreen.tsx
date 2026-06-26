import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { ApiError, type ProfilePatch, type UserProfile } from "@tripplanner/core/api";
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
          <TouchableOpacity
            key={option.value}
            style={[styles.segment, active && styles.segmentActive]}
            onPress={() => onChange(option.value)}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const Field: React.FC<{ label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; autoCapitalize?: "none" | "words" }> = ({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  autoCapitalize
}) => (
  <View style={styles.field}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <TextInput
      style={[styles.input, multiline && styles.inputMultiline]}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={theme.muted}
      autoCapitalize={autoCapitalize}
      multiline={multiline}
    />
  </View>
);

export const ProfileScreen: React.FC = () => {
  const { user, back } = useApp();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Editable fields. List fields are kept as raw comma-separated text and split on save.
  const [displayName, setDisplayName] = useState("");
  const [homeCity, setHomeCity] = useState("");
  const [bio, setBio] = useState("");
  const [budgetLevel, setBudgetLevel] = useState<Budget | undefined>();
  const [pace, setPace] = useState<Pace | undefined>();
  const [interests, setInterests] = useState("");
  const [food, setFood] = useState("");
  const [accessibility, setAccessibility] = useState("");
  const [mustSee, setMustSee] = useState("");
  const [exclusions, setExclusions] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const loaded = await api.getProfile();
        if (!active) return;
        setProfile(loaded);
        setDisplayName(loaded.displayName);
        setHomeCity(loaded.homeCity);
        setBio(loaded.bio);
        const prefs = loaded.defaultPreferences;
        setBudgetLevel(prefs.budgetLevel);
        setPace(prefs.pace);
        setInterests(prefs.interests.join(", "));
        setFood(prefs.foodPreferences.join(", "));
        setAccessibility(prefs.accessibilityNeeds.join(", "));
        setMustSee(prefs.mustSee.join(", "));
        setExclusions(prefs.exclusions.join(", "));
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "Failed to load your profile.");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const dirtied = () => setSaved(false);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const patch: ProfilePatch = {
        homeCity: homeCity.trim(),
        bio: bio.trim(),
        defaultPreferences: {
          budgetLevel,
          pace,
          interests: splitCsv(interests),
          foodPreferences: splitCsv(food),
          accessibilityNeeds: splitCsv(accessibility),
          mustSee: splitCsv(mustSee),
          exclusions: splitCsv(exclusions)
        }
      };
      // Don't blank out the name — only send it when non-empty (the server keeps the old one otherwise).
      if (displayName.trim()) patch.displayName = displayName.trim();
      const updated = await api.updateProfile(patch);
      setProfile(updated);
      setSaved(true);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : "Couldn't save your profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trips</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Profile</Text>
      </View>

      {!profile && !loadError ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : loadError ? (
        <Text style={styles.error}>{loadError}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          <View style={styles.account}>
            <Text style={styles.email}>{user?.email}</Text>
            <View style={styles.badges}>
              {user?.googleLinked ? <Text style={styles.badge}>Google linked</Text> : null}
              {user?.localPasswordEnabled ? <Text style={styles.badge}>Password set</Text> : null}
            </View>
          </View>

          <Field label="Display name" value={displayName} onChange={(v) => { setDisplayName(v); dirtied(); }} autoCapitalize="words" />
          <Field label="Home city" value={homeCity} onChange={(v) => { setHomeCity(v); dirtied(); }} placeholder="Berlin" autoCapitalize="words" />
          <Field label="Bio" value={bio} onChange={(v) => { setBio(v); dirtied(); }} placeholder="A little about you" multiline />

          <Text style={styles.sectionTitle}>Default preferences</Text>
          <Text style={styles.sectionHint}>These pre-fill every new trip you plan.</Text>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Budget</Text>
            <Segmented<Budget>
              options={[{ label: "Low", value: "low" }, { label: "Medium", value: "medium" }, { label: "High", value: "high" }]}
              value={budgetLevel}
              onChange={(v) => { setBudgetLevel(v); dirtied(); }}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Pace</Text>
            <Segmented<Pace>
              options={[{ label: "Relaxed", value: "relaxed" }, { label: "Balanced", value: "balanced" }, { label: "Intense", value: "intense" }]}
              value={pace}
              onChange={(v) => { setPace(v); dirtied(); }}
            />
          </View>

          <Field label="Interests" value={interests} onChange={(v) => { setInterests(v); dirtied(); }} placeholder="food, art, hiking" autoCapitalize="none" />
          <Field label="Food preferences" value={food} onChange={(v) => { setFood(v); dirtied(); }} placeholder="vegetarian, street food" autoCapitalize="none" />
          <Field label="Accessibility needs" value={accessibility} onChange={(v) => { setAccessibility(v); dirtied(); }} placeholder="step-free access" autoCapitalize="none" />
          <Field label="Must-see" value={mustSee} onChange={(v) => { setMustSee(v); dirtied(); }} placeholder="Fushimi Inari" autoCapitalize="none" />
          <Field label="Exclude" value={exclusions} onChange={(v) => { setExclusions(v); dirtied(); }} placeholder="crowds, early mornings" autoCapitalize="none" />
          <Text style={styles.csvHint}>Separate list items with commas.</Text>

          {saveError ? <Text style={styles.error}>{saveError}</Text> : null}

          <TouchableOpacity style={[styles.save, saving && styles.saveDisabled]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{saved ? "Saved ✓" : "Save changes"}</Text>}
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
  error: { color: theme.danger, textAlign: "center", marginTop: 24, paddingHorizontal: 20 },
  account: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginBottom: 18 },
  email: { color: theme.text, fontSize: 16, fontWeight: "600" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  badge: { color: theme.accent, backgroundColor: "#1d2742", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, overflow: "hidden" },
  field: { marginBottom: 14 },
  fieldLabel: { color: theme.muted, fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 10,
    color: theme.text,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15
  },
  inputMultiline: { minHeight: 72, textAlignVertical: "top" },
  sectionTitle: { color: theme.text, fontSize: 17, fontWeight: "700", marginTop: 10, marginBottom: 2 },
  sectionHint: { color: theme.muted, fontSize: 13, marginBottom: 14 },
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
