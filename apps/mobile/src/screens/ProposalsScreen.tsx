import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { ApiError, type Proposal, type TripDetail } from "@tripplanner/core/api";
import { tripRequestSchema } from "@tripplanner/core/schemas";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

export const ProposalsScreen: React.FC<{ tripId: string }> = ({ tripId }) => {
  const { back, user } = useApp();
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [instruction, setInstruction] = useState("");
  const [proposing, setProposing] = useState(false);

  const role = trip?.members.find((member) => member.userId === user?.id)?.role;
  const canManage = role === "owner" || role === "editor";

  const load = useCallback(async () => {
    setError(null);
    try {
      const [detail, list] = await Promise.all([api.getTrip(tripId), api.listProposals(tripId)]);
      setTrip(detail);
      setProposals(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load proposals.");
    }
  }, [tripId]);

  useEffect(() => {
    void load();
  }, [load]);

  const replace = (proposal: Proposal) => setProposals((list) => (list ? list.map((p) => (p.id === proposal.id ? proposal : p)) : list));

  const guard = async (run: () => Promise<void>) => {
    setError(null);
    try {
      await run();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    }
  };

  const decide = (proposal: Proposal, decision: "approve" | "reject") =>
    void guard(async () => replace(await api.decideProposal(tripId, proposal.id, decision)));

  const sendComment = (proposal: Proposal) => {
    const text = (comments[proposal.id] ?? "").trim();
    if (!text) return;
    void guard(async () => {
      replace(await api.commentOnProposal(tripId, proposal.id, text));
      setComments((current) => ({ ...current, [proposal.id]: "" }));
    });
  };

  const propose = () => {
    const text = instruction.trim();
    if (!text || !trip?.plan || proposing) return;
    setProposing(true);
    void guard(async () => {
      try {
        const request = trip.request ?? tripRequestSchema.parse({ destination: trip.plan!.destination });
        const refined = await api.refine({ request, plan: trip.plan!, instruction: text });
        const proposal = await api.createProposal(tripId, { title: text, message: text, plan: refined.plan });
        setProposals((list) => [proposal, ...(list ?? [])]);
        setInstruction("");
      } finally {
        setProposing(false);
      }
    });
  };

  const statusStyle = (status: Proposal["status"]) =>
    status === "approved" ? styles.approved : status === "rejected" ? styles.rejected : styles.open;

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Group</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Proposals</Text>
      </View>

      {proposals === null && !error ? (
        <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
      ) : error && !proposals ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          {error ? <Text style={styles.error}>{error}</Text> : null}

          {trip?.plan ? (
            <View style={styles.compose}>
              <Text style={styles.cardLabel}>Propose a change</Text>
              <Text style={styles.hint}>Describe a change; we build a proposed itinerary for the group to approve.</Text>
              <TextInput
                style={styles.input}
                value={instruction}
                onChangeText={setInstruction}
                placeholder="Add a museum on day 2, swap dinner for ramen…"
                placeholderTextColor={theme.muted}
                multiline
              />
              <TouchableOpacity style={[styles.proposeBtn, (proposing || !instruction.trim()) && styles.disabled]} onPress={propose} disabled={proposing || !instruction.trim()}>
                {proposing ? <ActivityIndicator color="#fff" /> : <Text style={styles.proposeText}>Propose change</Text>}
              </TouchableOpacity>
            </View>
          ) : null}

          {proposals && proposals.length === 0 ? <Text style={styles.empty}>No proposals yet.</Text> : null}

          {proposals?.map((proposal) => (
            <View key={proposal.id} style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.proposalTitle}>{proposal.title}</Text>
                <Text style={[styles.status, statusStyle(proposal.status)]}>{proposal.status}</Text>
              </View>
              <Text style={styles.meta}>{proposal.author ? proposal.author.name : "A member"} · {proposal.dayCount} days · {proposal.stopCount} stops</Text>
              {proposal.message ? <Text style={styles.message}>{proposal.message}</Text> : null}
              {proposal.diff?.highlights.length ? (
                <View style={styles.highlights}>
                  {proposal.diff.highlights.slice(0, 4).map((line, index) => (
                    <Text key={index} style={styles.highlight}>• {line}</Text>
                  ))}
                </View>
              ) : null}

              {proposal.comments.map((comment) => (
                <View key={comment.id} style={styles.comment}>
                  <Text style={styles.commentAuthor}>{comment.user?.name ?? "Member"}</Text>
                  <Text style={styles.commentText}>{comment.text}</Text>
                </View>
              ))}

              <View style={styles.commentRow}>
                <TextInput
                  style={styles.commentInput}
                  value={comments[proposal.id] ?? ""}
                  onChangeText={(text) => setComments((current) => ({ ...current, [proposal.id]: text }))}
                  placeholder="Add a comment"
                  placeholderTextColor={theme.muted}
                />
                <TouchableOpacity onPress={() => sendComment(proposal)} hitSlop={8}>
                  <Text style={styles.commentSend}>Send</Text>
                </TouchableOpacity>
              </View>

              {proposal.status === "open" && canManage ? (
                <View style={styles.decisions}>
                  <TouchableOpacity style={styles.approve} onPress={() => decide(proposal, "approve")}>
                    <Text style={styles.approveText}>Approve</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.reject} onPress={() => decide(proposal, "reject")}>
                    <Text style={styles.rejectText}>Reject</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>
      )}

      {proposing ? (
        <View style={styles.overlay}>
          <ActivityIndicator color={theme.accent} size="large" />
          <Text style={styles.overlayText}>Building your proposed change…</Text>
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
  empty: { color: theme.muted, fontSize: 14, textAlign: "center", marginTop: 20 },
  hint: { color: theme.muted, fontSize: 13, marginTop: 4, marginBottom: 10 },
  cardLabel: { color: theme.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5 },
  compose: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginBottom: 18 },
  input: { backgroundColor: theme.bg, borderColor: theme.border, borderWidth: 1, borderRadius: 10, color: theme.text, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, maxHeight: 120 },
  proposeBtn: { backgroundColor: theme.accent, borderRadius: 10, paddingVertical: 12, alignItems: "center", marginTop: 12 },
  disabled: { opacity: 0.5 },
  proposeText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  card: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginBottom: 12 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  proposalTitle: { color: theme.text, fontSize: 16, fontWeight: "700", flex: 1, paddingRight: 8 },
  status: { fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  open: { color: theme.accent },
  approved: { color: "#5bd6a0" },
  rejected: { color: theme.muted },
  meta: { color: theme.muted, fontSize: 13, marginTop: 4 },
  message: { color: theme.text, fontSize: 14, marginTop: 8, lineHeight: 19 },
  highlights: { marginTop: 8, gap: 2 },
  highlight: { color: theme.text, fontSize: 13, lineHeight: 18 },
  comment: { marginTop: 10, paddingLeft: 10, borderLeftColor: theme.border, borderLeftWidth: 2 },
  commentAuthor: { color: theme.muted, fontSize: 12, fontWeight: "600" },
  commentText: { color: theme.text, fontSize: 14, marginTop: 1 },
  commentRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  commentInput: { flex: 1, backgroundColor: theme.bg, borderColor: theme.border, borderWidth: 1, borderRadius: 10, color: theme.text, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  commentSend: { color: theme.accent, fontSize: 14, fontWeight: "700" },
  decisions: { flexDirection: "row", gap: 10, marginTop: 14 },
  approve: { flex: 1, backgroundColor: theme.accent, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  approveText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  reject: { flex: 1, backgroundColor: theme.card, borderColor: theme.danger, borderWidth: 1, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  rejectText: { color: theme.danger, fontSize: 14, fontWeight: "700" },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(11,16,32,0.86)", alignItems: "center", justifyContent: "center", gap: 14, padding: 24 },
  overlayText: { color: theme.text, fontSize: 16, fontWeight: "600", textAlign: "center" }
});
