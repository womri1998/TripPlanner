import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { ApiError, type MemberRole, type Poll, type TripDetail } from "@tripplanner/core";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

const splitCsv = (value: string): string[] => value.split(",").map((part) => part.trim()).filter(Boolean);
const ASSIGNABLE_ROLES: MemberRole[] = ["editor", "voter", "viewer"];

export const TripCollaborationScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
  const { back, user, navigate } = useApp();
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rebuilding, setRebuilding] = useState(false);

  const [question, setQuestion] = useState("");
  const [optionsText, setOptionsText] = useState("");
  const [multiple, setMultiple] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const detail = await api.getTrip(tripId);
        if (active) setTrip(detail);
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "Failed to load this trip.");
      }
    })();
    return () => {
      active = false;
    };
  }, [tripId]);

  const myRole = useMemo(() => trip?.members.find((member) => member.userId === user?.id)?.role, [trip, user]);
  const isOwner = myRole === "owner";
  const canManage = myRole === "owner" || myRole === "editor";
  const canVote = canManage || myRole === "voter";

  const upsertPoll = (poll: Poll) =>
    setTrip((current) =>
      current
        ? { ...current, polls: current.polls.some((p) => p.id === poll.id) ? current.polls.map((p) => (p.id === poll.id ? poll : p)) : [...current.polls, poll] }
        : current
    );

  const guard = async (run: () => Promise<void>) => {
    setError(null);
    try {
      await run();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    }
  };

  const vote = (poll: Poll, optionId: string) => {
    if (!canVote || poll.status !== "open") return;
    const mine = poll.votes.find((v) => v.userId === user?.id)?.optionIds ?? [];
    const next = poll.multipleChoice
      ? (mine.includes(optionId) ? mine.filter((id) => id !== optionId) : [...mine, optionId])
      : [optionId];
    void guard(async () => upsertPoll(await api.votePoll(tripId, poll.id, next)));
  };

  const close = (poll: Poll) => void guard(async () => upsertPoll(await api.closePoll(tripId, poll.id)));

  const createPoll = () =>
    void guard(async () => {
      setCreating(true);
      try {
        const poll = await api.createPoll(tripId, { question: question.trim(), options: splitCsv(optionsText), multipleChoice: multiple });
        upsertPoll(poll);
        setQuestion("");
        setOptionsText("");
        setMultiple(false);
      } finally {
        setCreating(false);
      }
    });

  const changeRole = (userId: string, name: string) => {
    Alert.alert(`Role for ${name}`, "Choose a role", [
      ...ASSIGNABLE_ROLES.map((role) => ({
        text: role,
        onPress: () => void guard(async () => setTrip(await api.changeMemberRole(tripId, userId, role)))
      })),
      { text: "Cancel", style: "cancel" as const }
    ]);
  };

  const rebuildForGroup = () => {
    Alert.alert(
      "Rebuild for the group?",
      "This replaces the itinerary with a fresh one built from every member's merged preferences.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Rebuild",
          style: "destructive",
          onPress: () =>
            void guard(async () => {
              setRebuilding(true);
              try {
                setTrip(await api.regenerateGroup(tripId));
              } finally {
                setRebuilding(false);
              }
            })
        }
      ]
    );
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Group</Text>
      </View>

      {!trip && !loadError ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : loadError ? (
        <Text style={styles.error}>{loadError}</Text>
      ) : trip ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.card}>
            <Text style={styles.cardLabel}>Invite code</Text>
            <Text style={styles.code}>{trip.inviteCode}</Text>
            <Text style={styles.hint}>Share this code so others can join the trip.</Text>
          </View>

          {canManage && trip.plan ? (
            <TouchableOpacity style={styles.groupRebuild} onPress={rebuildForGroup} disabled={rebuilding}>
              <Text style={styles.groupRebuildText}>↻ Rebuild for the group</Text>
              <Text style={styles.groupRebuildHint}>Merges everyone's preferences into a new itinerary</Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.links}>
            <TouchableOpacity style={styles.linkRow} onPress={() => navigate({ name: "memberPreferences", tripId })}>
              <Text style={styles.linkText}>My preferences for this trip</Text>
              <Text style={styles.linkChevron}>›</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.linkRow} onPress={() => navigate({ name: "proposals", tripId })}>
              <Text style={styles.linkText}>Change proposals</Text>
              <Text style={styles.linkChevron}>›</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.linkRow, styles.linkRowLast]} onPress={() => navigate({ name: "versions", tripId })}>
              <Text style={styles.linkText}>Version history</Text>
              <Text style={styles.linkChevron}>›</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionTitle}>Members ({trip.members.length})</Text>
          {trip.members.map((member) => {
            const name = member.user?.name ?? "Member";
            const editable = isOwner && member.userId !== trip.ownerId;
            return (
              <TouchableOpacity
                key={member.userId}
                style={styles.memberRow}
                disabled={!editable}
                onPress={() => changeRole(member.userId, name)}
              >
                <Text style={styles.memberName}>
                  {name}
                  {member.userId === user?.id ? " (you)" : ""}
                </Text>
                <Text style={styles.roleBadge}>{member.role}{editable ? " ›" : ""}</Text>
              </TouchableOpacity>
            );
          })}

          <Text style={styles.sectionTitle}>Polls</Text>
          {trip.polls.length === 0 ? <Text style={styles.hint}>No polls yet.</Text> : null}
          {trip.polls.map((poll) => {
            const mine = poll.votes.find((v) => v.userId === user?.id)?.optionIds ?? [];
            return (
              <View key={poll.id} style={styles.poll}>
                <View style={styles.pollHead}>
                  <Text style={styles.pollQuestion}>{poll.question}</Text>
                  <Text style={[styles.pollStatus, poll.status === "closed" && styles.pollClosed]}>{poll.status}</Text>
                </View>
                {poll.options.map((option) => {
                  const count = poll.votes.filter((v) => v.optionIds.includes(option.id)).length;
                  const chosen = mine.includes(option.id);
                  return (
                    <TouchableOpacity
                      key={option.id}
                      style={[styles.option, chosen && styles.optionChosen]}
                      onPress={() => vote(poll, option.id)}
                      disabled={!canVote || poll.status !== "open"}
                    >
                      <Text style={[styles.optionLabel, chosen && styles.optionLabelChosen]}>
                        {chosen ? "✓ " : ""}{option.label}
                      </Text>
                      <Text style={styles.optionCount}>{count}</Text>
                    </TouchableOpacity>
                  );
                })}
                {canManage && poll.status === "open" ? (
                  <TouchableOpacity onPress={() => close(poll)} hitSlop={8}>
                    <Text style={styles.closePoll}>Close poll</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}

          {canManage ? (
            <View style={styles.newPoll}>
              <Text style={styles.cardLabel}>New poll</Text>
              <TextInput
                style={styles.input}
                value={question}
                onChangeText={setQuestion}
                placeholder="Question, e.g. Which day for the museum?"
                placeholderTextColor={theme.muted}
              />
              <TextInput
                style={styles.input}
                value={optionsText}
                onChangeText={setOptionsText}
                placeholder="Options, comma-separated (2+)"
                placeholderTextColor={theme.muted}
              />
              <TouchableOpacity style={styles.checkRow} onPress={() => setMultiple((m) => !m)}>
                <Text style={styles.checkBox}>{multiple ? "☑" : "☐"}</Text>
                <Text style={styles.checkLabel}>Allow multiple answers</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.createButton, (creating || !question.trim() || splitCsv(optionsText).length < 2) && styles.createDisabled]}
                onPress={createPoll}
                disabled={creating || !question.trim() || splitCsv(optionsText).length < 2}
              >
                {creating ? <ActivityIndicator color="#fff" /> : <Text style={styles.createText}>Create poll</Text>}
              </TouchableOpacity>
            </View>
          ) : null}
        </ScrollView>
      ) : null}

      {rebuilding ? (
        <View style={styles.overlay}>
          <ActivityIndicator color={theme.accent} size="large" />
          <Text style={styles.overlayText}>Rebuilding from the group's preferences…</Text>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  title: { color: theme.text, fontSize: 20, fontWeight: "700" },
  error: { color: theme.danger, fontSize: 13, marginBottom: 12 },
  card: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16 },
  cardLabel: { color: theme.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5 },
  code: { color: theme.text, fontSize: 26, fontWeight: "800", letterSpacing: 3, marginTop: 6 },
  hint: { color: theme.muted, fontSize: 13, marginTop: 6 },
  groupRebuild: { backgroundColor: "#1d2742", borderColor: theme.accent, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginTop: 14 },
  groupRebuildText: { color: theme.accent, fontSize: 16, fontWeight: "700" },
  groupRebuildHint: { color: theme.muted, fontSize: 13, marginTop: 4 },
  links: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, marginTop: 14 },
  linkRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 14, borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth },
  linkRowLast: { borderBottomWidth: 0 },
  linkText: { color: theme.text, fontSize: 15 },
  linkChevron: { color: theme.muted, fontSize: 18 },
  sectionTitle: { color: theme.text, fontSize: 17, fontWeight: "700", marginTop: 22, marginBottom: 8 },
  memberRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8 },
  memberName: { color: theme.text, fontSize: 15, fontWeight: "600" },
  roleBadge: { color: theme.accent, fontSize: 13, fontWeight: "600" },
  poll: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 14, marginBottom: 12 },
  pollHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  pollQuestion: { color: theme.text, fontSize: 15, fontWeight: "700", flex: 1, paddingRight: 8 },
  pollStatus: { color: "#5bd6a0", fontSize: 12, fontWeight: "600", textTransform: "uppercase" },
  pollClosed: { color: theme.muted },
  option: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderColor: theme.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginTop: 6 },
  optionChosen: { borderColor: theme.accent, backgroundColor: "#1d2742" },
  optionLabel: { color: theme.text, fontSize: 14, flex: 1 },
  optionLabelChosen: { color: theme.accent, fontWeight: "600" },
  optionCount: { color: theme.muted, fontSize: 13, fontWeight: "600" },
  closePoll: { color: theme.danger, fontSize: 13, fontWeight: "600", marginTop: 10 },
  newPoll: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginTop: 6 },
  input: { backgroundColor: theme.bg, borderColor: theme.border, borderWidth: 1, borderRadius: 10, color: theme.text, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, marginTop: 10 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  checkBox: { color: theme.accent, fontSize: 18 },
  checkLabel: { color: theme.text, fontSize: 14 },
  createButton: { backgroundColor: theme.accent, borderRadius: 10, paddingVertical: 13, alignItems: "center", marginTop: 14 },
  createDisabled: { opacity: 0.5 },
  createText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(11,16,32,0.86)", alignItems: "center", justifyContent: "center", gap: 14, padding: 24 },
  overlayText: { color: theme.text, fontSize: 16, fontWeight: "600", textAlign: "center" }
});
