"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChatMessage, ConsultationResult, TripPlan, TripRequest, TripRequestPatch, tripRequestSchema } from "@tripplanner/core/schemas";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useToast } from "@/src/components/feedback/ToastProvider";
import { StagedProgress } from "@/src/components/feedback/StagedProgress";
import { TagInput } from "@/src/components/plan/TagInput";
import { writeDraft } from "@/src/components/workspace/draftStore";

// Curated starter vocabularies for the tag inputs — they teach the options
// while still accepting any free-typed value.
const INTEREST_SUGGESTIONS = ["food", "culture", "history", "art", "architecture", "nature", "hiking", "nightlife", "shopping", "museums", "local markets", "coffee", "music", "photography", "beaches", "wine"];
const STYLE_SUGGESTIONS = ["local", "curious", "relaxed", "adventurous", "luxury", "budget", "foodie", "off the beaten path", "family-friendly", "romantic", "slow travel", "spontaneous"];
const FOOD_SUGGESTIONS = ["vegetarian", "vegan", "halal", "kosher", "gluten-free", "seafood", "street food", "fine dining", "spicy", "local cuisine", "no pork", "dairy-free"];
const ACCESS_SUGGESTIONS = ["step-free access", "wheelchair accessible", "limited walking", "elevator access", "frequent rest breaks", "low-sensory"];

const initialRequest: TripRequest = tripRequestSchema.parse({
  destination: "",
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

// Stage labels shown while the multi-agent build runs (a single request we
// can't stream), so the wait reads as progress rather than a hang.
const GENERATE_STAGES = [
  "Drafting your itinerary…",
  "Verifying places on Google…",
  "Checking opening hours & ratings…",
  "Calculating routes between stops…",
  "Pricing and finishing touches…"
];

// Human labels for the request fields the consultation can fill in, so we can
// tell the user exactly what the planner just changed.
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

/** The labels for fields the planner meaningfully set in this patch. */
const summarizePatch = (patch: TripRequestPatch): string[] =>
  (Object.keys(patch) as (keyof TripRequest)[])
    .filter((key) => FIELD_LABELS[key] && hasValue(patch[key]))
    .map((key) => FIELD_LABELS[key] as string);

const errorMessage = (caught: unknown): string => (caught instanceof Error ? caught.message : String(caught));

const requestJson = async <T,>(url: string, body: unknown): Promise<T> => {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "The request failed.");
  return data as T;
};

/**
 * "Plan from scratch": a consultation chat (destination optional — the planner
 * can suggest one) plus a structured request form, with one-click profile
 * loading. The chat fills the form as you talk; generating writes a local draft
 * and opens the workspace.
 */
export function PlanComposer({ seed }: { seed?: { destination?: string; startDate?: string } | null }): React.ReactElement {
  const router = useRouter();
  const { auth } = useAuth();
  const { notify } = useToast();
  const [request, setRequest] = useState<TripRequest>(initialRequest);

  // "Plan around this event" from the events rail seeds the destination + date.
  useEffect(() => {
    if (!seed) return;
    setRequest((current) => ({
      ...current,
      destination: seed.destination?.trim() || current.destination,
      startDate: seed.startDate || current.startDate
    }));
  }, [seed]);
  const [messages, setMessages] = useState<ChatMessage[]>([{
    role: "assistant",
    content: "Tell me what would make this trip feel like yours — pace, who's coming, what you love, and where (or leave the destination open and I'll suggest options)."
  }]);
  const [chatInput, setChatInput] = useState("");
  const [busy, setBusy] = useState<"consult" | "generate" | null>(null);
  const [readiness, setReadiness] = useState<ConsultationResult["readiness"] | null>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [lastChanged, setLastChanged] = useState<string[]>([]);

  const hasDestination = Boolean(request.destination.trim());

  const setList = (key: keyof TripRequest, values: string[]): void => setRequest((current) => ({ ...current, [key]: values }));

  const loadMyPreferences = (): void => {
    const defaults = auth.profile?.defaultPreferences;
    if (!defaults) return;
    setRequest((current) => ({
      ...current,
      budgetLevel: defaults.budgetLevel ?? current.budgetLevel,
      pace: defaults.pace ?? current.pace,
      interests: defaults.interests.length ? defaults.interests : current.interests,
      foodPreferences: defaults.foodPreferences.length ? defaults.foodPreferences : current.foodPreferences,
      mealHistory: defaults.mealHistory.length ? defaults.mealHistory : current.mealHistory,
      mealVariety: defaults.mealVariety ?? current.mealVariety,
      accessibilityNeeds: defaults.accessibilityNeeds.length ? defaults.accessibilityNeeds : current.accessibilityNeeds,
      mustSee: defaults.mustSee.length ? defaults.mustSee : current.mustSee,
      exclusions: defaults.exclusions.length ? defaults.exclusions : current.exclusions
    }));
  };

  const sendChat = async (override?: string): Promise<void> => {
    const text = (override ?? chatInput).trim();
    if (!text || busy) return;
    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    if (!override) setChatInput("");
    setBusy("consult");
    try {
      const result = await requestJson<ConsultationResult>("/api/planner/consult", { messages: nextMessages, request });
      const changed = summarizePatch(result.requestPatch);
      setRequest((current) => ({ ...current, ...result.requestPatch }));
      setReadiness(result.readiness);
      setMissingFields(result.missingFields);
      setLastChanged(changed);
      setMessages((current) => [...current, { role: "assistant", content: result.assistantMessage }]);
      const suggestedDestination = result.requestPatch.destination?.trim();
      if (suggestedDestination) {
        notify({ kind: "success", title: `Destination set to ${suggestedDestination}`, message: "Build whenever you're ready — or keep refining in chat." });
      }
    } catch (caught) {
      notify({ kind: "error", title: "Couldn’t reach the planner", message: errorMessage(caught) });
    } finally {
      setBusy(null);
    }
  };

  const askForDestinations = (): void => {
    void sendChat("I'm open on the destination — suggest a few that fit what I've described, then pick the best one and set it.");
  };

  const generate = async (): Promise<void> => {
    if (!hasDestination) return;
    setBusy("generate");
    try {
      const plan = await requestJson<TripPlan>("/api/trips/plan", request);
      writeDraft(plan, request);
      notify({ kind: "success", title: "Itinerary ready", message: `“${plan.title}” is verified and saved as a draft on this device.` });
      router.push("/trips/draft/overview");
    } catch (caught) {
      notify({ kind: "error", title: "Couldn’t build the itinerary", message: errorMessage(caught) });
      setBusy(null);
    }
  };

  return (
    <div className="plan-composer">
      <section className="card consultation-card">
        <div className="section-heading">
          <div><span className="eyebrow">Consultation</span><h2>Shape the trip</h2></div>
          {auth.profile && <button type="button" className="text-button" onClick={loadMyPreferences}>Load my preferences</button>}
        </div>
        <div className="chat-log">
          {messages.map((message, index) => (
            <div key={`${message.role}-${index}`} className={`chat-bubble ${message.role}`}>{message.content}</div>
          ))}
        </div>
        {lastChanged.length > 0 && (
          <div className="patch-note" role="status">
            <span className="patch-note-label">Planner updated</span>
            <div className="patch-note-chips">
              {lastChanged.map((label) => <span key={label} className="patch-chip">{label}</span>)}
            </div>
          </div>
        )}
        <div className="chat-composer">
          <textarea
            value={chatInput}
            onChange={(event) => setChatInput(event.target.value)}
            placeholder="We love design, avoid tourist traps, need vegetarian food, and aren't sure where to go…"
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendChat();
              }
            }}
          />
          <button type="button" onClick={() => void sendChat()} disabled={Boolean(busy) || !chatInput.trim()}>
            {busy === "consult" ? "Thinking…" : "Ask planner"}
          </button>
        </div>
      </section>

      <section className="card request-card">
        <span className="eyebrow">Structured preferences</span>
        <h2>Trip request</h2>
        <p className="composer-hint">The planner fills in these fields as you chat — and you can edit any of them directly.</p>
        <div className="form-grid">
          <label className="span-2">Destination <small>(optional)</small><input value={request.destination} onChange={(event) => setRequest({ ...request, destination: event.target.value })} placeholder="Anywhere — leave blank for ideas" /></label>
          <label>Start<input type="date" value={request.startDate ?? ""} onChange={(event) => setRequest({ ...request, startDate: event.target.value || undefined })} /></label>
          <label>End<input type="date" value={request.endDate ?? ""} onChange={(event) => setRequest({ ...request, endDate: event.target.value || undefined })} /></label>
          <label>Days<input type="number" min={1} max={21} value={request.numberOfDays ?? 3} onChange={(event) => setRequest({ ...request, numberOfDays: Number(event.target.value) })} /></label>
          <label>Travelers<input type="number" min={1} value={request.travelers ?? 1} onChange={(event) => setRequest({ ...request, travelers: Number(event.target.value) })} /></label>
          <label>Budget<select value={request.budgetLevel ?? "medium"} onChange={(event) => setRequest({ ...request, budgetLevel: event.target.value as TripRequest["budgetLevel"] })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
          <label>Pace<select value={request.pace ?? "balanced"} onChange={(event) => setRequest({ ...request, pace: event.target.value as TripRequest["pace"] })}><option value="relaxed">Relaxed</option><option value="balanced">Balanced</option><option value="intense">Intense</option></select></label>
          <TagInput id="interests" label="Interests" values={request.interests} onChange={(values) => setList("interests", values)} suggestions={INTEREST_SUGGESTIONS} placeholder="food, art, hiking…" />
          <TagInput id="travelStyle" label="Travel style" values={request.travelStyle} onChange={(values) => setList("travelStyle", values)} suggestions={STYLE_SUGGESTIONS} placeholder="local, relaxed…" />
          <TagInput id="foodPreferences" label="Food preferences" values={request.foodPreferences} onChange={(values) => setList("foodPreferences", values)} suggestions={FOOD_SUGGESTIONS} placeholder="vegetarian, street food…" />
        </div>

        <details className="advanced-fields">
          <summary>More preferences</summary>
          <div className="form-grid">
            <label className="span-2">Transportation<select value={request.transportation ?? "mixed"} onChange={(event) => setRequest({ ...request, transportation: event.target.value as TripRequest["transportation"] })}><option value="mixed">Mixed per segment</option><option value="walking">Walking</option><option value="public_transport">Public transport</option><option value="car">Car</option></select></label>
            <label className="span-2">Lodging / neighborhood<input value={request.lodging ?? ""} onChange={(event) => setRequest({ ...request, lodging: event.target.value })} placeholder="Le Marais, Paris" /></label>
            <TagInput id="mustSee" label="Must-see places" values={request.mustSee} onChange={(values) => setList("mustSee", values)} placeholder="Fushimi Inari, a specific café…" />
            <TagInput id="accessibility" label="Accessibility needs" values={request.accessibilityNeeds} onChange={(values) => setList("accessibilityNeeds", values)} suggestions={ACCESS_SUGGESTIONS} placeholder="step-free access…" />
            <TagInput id="exclusions" label="Exclude" values={request.exclusions} onChange={(values) => setList("exclusions", values)} placeholder="crowds, early mornings…" />
            <TagInput id="constraints" label="Other constraints" values={request.constraints} onChange={(values) => setList("constraints", values)} placeholder="traveling with a baby…" />
            <label>Day starts<input type="time" value={request.dailyStartTime ?? ""} onChange={(event) => setRequest({ ...request, dailyStartTime: event.target.value })} /></label>
            <label>Day ends<input type="time" value={request.dailyEndTime ?? ""} onChange={(event) => setRequest({ ...request, dailyEndTime: event.target.value })} /></label>
          </div>
        </details>

        <div className="composer-actions">
          {hasDestination ? (
            <>
              <button className="primary-action" type="button" onClick={() => void generate()} disabled={busy === "generate"}>
                {busy === "generate" ? "Building verified itinerary…" : "Build personalized trip"}
              </button>
              {busy === "generate" && <StagedProgress stages={GENERATE_STAGES} />}
              {busy !== "generate" && readiness === "ready" && <p className="readiness-note ready">✓ Looks ready to build.</p>}
              {busy !== "generate" && readiness === "needs_more_information" && missingFields.length > 0 && (
                <p className="metric-hint">The planner can refine further with: {missingFields.join(", ")}. You can build now or keep chatting.</p>
              )}
            </>
          ) : (
            <>
              <button className="primary-action" type="button" onClick={askForDestinations} disabled={busy === "consult"}>
                {busy === "consult" ? "Asking the planner…" : "Get destination ideas"}
              </button>
              <p className="metric-hint">No destination yet — let the planner suggest one, or type a destination above to build right away.</p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
