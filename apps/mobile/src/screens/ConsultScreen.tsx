import React, { useMemo, useRef, useState } from "react";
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
import {
  ApiError,
  type ChatMessage,
  type ConsultationResult,
  type TripRequest,
  type TripRequestPatch
} from "@tripplanner/core";
import { tripRequestSchema } from "@tripplanner/core/schemas";
import { api } from "../api";
import { useApp } from "../state/AppState";
import { theme } from "../ui/theme";

const GREETING =
  "Tell me what would make this trip yours — pace, who's coming, what you love, and where (or leave the destination open and I'll suggest options).";

const initialRequest = (seed?: { destination?: string; startDate?: string }): TripRequest =>
  tripRequestSchema.parse({
    destination: seed?.destination ?? "",
    startDate: seed?.startDate,
    numberOfDays: 3,
    travelers: 2,
    pace: "balanced",
    transportation: "mixed",
    budgetLevel: "medium",
    travelStyle: ["curious", "local"],
    interests: ["food", "culture"],
    dailyStartTime: "09:00",
    dailyEndTime: "21:00"
  });

const FIELD_LABELS: Partial<Record<keyof TripRequest, string>> = {
  destination: "Destination",
  startDate: "Start date",
  endDate: "End date",
  numberOfDays: "Days",
  travelers: "Travelers",
  travelStyle: "Travel style",
  interests: "Interests",
  budgetLevel: "Budget",
  pace: "Pace",
  transportation: "Transportation",
  lodging: "Lodging",
  accessibilityNeeds: "Accessibility",
  foodPreferences: "Food preferences",
  mealVariety: "Meal variety",
  mustSee: "Must-see places",
  exclusions: "Exclusions",
  constraints: "Constraints",
  dailyStartTime: "Day start",
  dailyEndTime: "Day end"
};

const hasValue = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim().length > 0;
  return value !== undefined && value !== null;
};

const summarizePatch = (patch: TripRequestPatch): string[] =>
  (Object.keys(patch) as (keyof TripRequest)[])
    .filter((key) => FIELD_LABELS[key] && hasValue(patch[key]))
    .map((key) => FIELD_LABELS[key] as string);

export const ConsultScreen: React.FC<{ seed?: { destination?: string; startDate?: string } }> = ({ seed }) => {
  const { back, reset } = useApp();
  const scrollRef = useRef<ScrollView>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([{ role: "assistant", content: GREETING }]);
  const [request, setRequest] = useState<TripRequest>(() => initialRequest(seed));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<"consult" | "generate" | null>(null);
  const [readiness, setReadiness] = useState<ConsultationResult["readiness"] | null>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [lastChanged, setLastChanged] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const hasDestination = useMemo(() => Boolean(request.destination.trim()), [request.destination]);

  const scrollToEnd = () => requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));

  const sendChat = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || busy) return;
    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    if (!override) setInput("");
    setBusy("consult");
    setError(null);
    scrollToEnd();
    try {
      const result = await api.consult(nextMessages, request);
      setRequest((current) => ({ ...current, ...result.requestPatch }));
      setReadiness(result.readiness);
      setMissingFields(result.missingFields);
      setLastChanged(summarizePatch(result.requestPatch));
      setMessages((current) => [...current, { role: "assistant", content: result.assistantMessage }]);
      scrollToEnd();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Couldn't reach the planner. Check the backend connection.");
    } finally {
      setBusy(null);
    }
  };

  const generate = async () => {
    if (!hasDestination || busy) return;
    setBusy("generate");
    setError(null);
    try {
      const plan = await api.generatePlan(request);
      // Persist the request alongside the plan so later refines keep the traveler's preferences.
      const trip = await api.createTrip({ plan, request });
      reset([{ name: "trips" }, { name: "tripDetail", tripId: trip.id }]);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Couldn't build the itinerary. Try again.");
      setBusy(null);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12}>
          <Text style={styles.back}>‹ Trips</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Plan a trip</Text>
      </View>

      <View style={styles.summary}>
        <Text style={styles.summaryItem}>{hasDestination ? request.destination : "Destination: open"}</Text>
        <Text style={styles.summaryDot}>·</Text>
        <Text style={styles.summaryItem}>{request.numberOfDays ?? 3} days</Text>
        <Text style={styles.summaryDot}>·</Text>
        <Text style={styles.summaryItem}>{request.travelers ?? 1} traveler(s)</Text>
        <Text style={styles.summaryDot}>·</Text>
        <Text style={styles.summaryItem}>{request.pace ?? "balanced"}</Text>
      </View>

      <ScrollView ref={scrollRef} style={styles.log} contentContainerStyle={{ padding: 16, gap: 10 }} onContentSizeChange={scrollToEnd}>
        {messages.map((message, index) => (
          <View key={`${message.role}-${index}`} style={[styles.bubble, message.role === "user" ? styles.user : styles.assistant]}>
            <Text style={message.role === "user" ? styles.userText : styles.assistantText}>{message.content}</Text>
          </View>
        ))}

        {lastChanged.length > 0 && (
          <View style={styles.patchNote}>
            <Text style={styles.patchLabel}>Planner updated</Text>
            <View style={styles.patchChips}>
              {lastChanged.map((label) => (
                <Text key={label} style={styles.patchChip}>{label}</Text>
              ))}
            </View>
          </View>
        )}

        {busy === "consult" && <ActivityIndicator color={theme.accent} style={{ alignSelf: "flex-start", marginLeft: 4 }} />}
        {readiness === "ready" && busy !== "generate" && <Text style={styles.ready}>✓ Looks ready to build.</Text>}
        {readiness === "needs_more_information" && missingFields.length > 0 && busy !== "generate" && (
          <Text style={styles.hint}>The planner can refine further with: {missingFields.join(", ")}. Build now or keep chatting.</Text>
        )}
      </ScrollView>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {busy === "generate" ? (
        <View style={styles.building}>
          <ActivityIndicator color="#fff" />
          <Text style={styles.buildingText}>Building your verified itinerary…</Text>
        </View>
      ) : (
        <>
          {hasDestination ? (
            <TouchableOpacity style={styles.buildButton} onPress={generate}>
              <Text style={styles.buildText}>Build {request.destination.trim()} trip</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.ideasButton}
              onPress={() => sendChat("I'm open on the destination — suggest a few that fit what I've described, then pick the best and set it.")}
              disabled={busy === "consult"}
            >
              <Text style={styles.ideasText}>Get destination ideas</Text>
            </TouchableOpacity>
          )}

          <View style={styles.composer}>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              placeholder="We love design, avoid tourist traps, want vegetarian food…"
              placeholderTextColor={theme.muted}
              multiline
              onSubmitEditing={() => sendChat()}
            />
            <TouchableOpacity style={[styles.send, (!input.trim() || !!busy) && styles.sendDisabled]} onPress={() => sendChat()} disabled={!input.trim() || !!busy}>
              <Text style={styles.sendText}>Send</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  back: { color: theme.accent, fontSize: 16, fontWeight: "600" },
  title: { color: theme.text, fontSize: 20, fontWeight: "700" },
  summary: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingBottom: 8, flexWrap: "wrap" },
  summaryItem: { color: theme.muted, fontSize: 13 },
  summaryDot: { color: theme.border },
  log: { flex: 1 },
  bubble: { maxWidth: "85%", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  assistant: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, alignSelf: "flex-start" },
  user: { backgroundColor: theme.accent, alignSelf: "flex-end" },
  assistantText: { color: theme.text, fontSize: 15, lineHeight: 21 },
  userText: { color: "#fff", fontSize: 15, lineHeight: 21 },
  patchNote: { alignSelf: "flex-start", marginTop: 2 },
  patchLabel: { color: theme.muted, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 },
  patchChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  patchChip: { color: theme.accent, backgroundColor: "#1d2742", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, overflow: "hidden" },
  ready: { color: "#5bd6a0", fontSize: 13, marginLeft: 4 },
  hint: { color: theme.muted, fontSize: 12, marginLeft: 4 },
  error: { color: theme.danger, fontSize: 13, paddingHorizontal: 16, paddingBottom: 6 },
  building: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: theme.accent, margin: 16, borderRadius: 12, paddingVertical: 16 },
  buildingText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  buildButton: { backgroundColor: theme.accent, marginHorizontal: 16, marginBottom: 8, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  buildText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  ideasButton: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, marginHorizontal: 16, marginBottom: 8, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  ideasText: { color: theme.text, fontSize: 15, fontWeight: "600" },
  composer: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingBottom: 16, alignItems: "flex-end" },
  input: {
    flex: 1,
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    color: theme.text,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 120
  },
  send: { backgroundColor: theme.accent, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12, alignItems: "center" },
  sendDisabled: { opacity: 0.5 },
  sendText: { color: "#fff", fontWeight: "700" }
});
