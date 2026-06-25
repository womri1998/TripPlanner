import {
  ChatMessage,
  ConsultationResult,
  PlannerDayDraft,
  PlannerDraft,
  PlannerRepair,
  TripPlan,
  TripRequest
} from "@tripplanner/core/schemas";
import { recordLlmUsage } from "../telemetry/recorders";
import { ILLMProvider } from "./types";

/** ~4 characters per token is a fine approximation for offline telemetry. */
const estimateTokens = (value: unknown): number => Math.ceil(JSON.stringify(value ?? "").length / 4);

const placeLabels = ["historic landmark", "local museum", "neighborhood market", "regional restaurant"];

const makeDays = (request: TripRequest): PlannerDayDraft[] => {
  const count = request.numberOfDays ?? 3;
  const interests = request.interests.length ? request.interests : ["local culture", "food"];
  return Array.from({ length: count }, (_, index) => ({
    dayNumber: index + 1,
    date: request.startDate,
    title: `Day ${index + 1}: ${interests[index % interests.length]} in ${request.destination}`,
    summary: `A ${request.pace ?? "balanced"} day centered on ${interests.join(" and ")}.`,
    meals: [{ mealType: "lunch" as const, note: `Find a ${request.foodPreferences[0] ?? "local"} lunch nearby.` }],
    stops: placeLabels.map((label, stopIndex) => ({
      searchQuery: `${request.destination} ${interests[(index + stopIndex) % interests.length]} ${label}`,
      suggestedName: `${request.destination} ${label}`,
      category: label,
      description: `A customized ${label} candidate for ${interests[(index + stopIndex) % interests.length]}.`,
      reason: `Matches the user's interest in ${interests[(index + stopIndex) % interests.length]}.`,
      estimatedDurationMinutes: label.includes("restaurant") ? 75 : 90,
      costLevel: label.includes("market") ? "low" as const : "medium" as const,
      travelModeFromPrevious: stopIndex === 0 ? "unknown" as const : stopIndex === 2 ? "public_transport" as const : "walking" as const
    }))
  }));
};

export class MockLLMProvider implements ILLMProvider {
  public readonly providerName = "mock" as const;

  /** Record a synthetic, zero-cost usage event so telemetry is populated offline. */
  private record(operation: string, input: unknown, output: unknown, startedAt: number): void {
    recordLlmUsage({
      provider: this.providerName,
      model: "mock",
      operation,
      promptTokens: estimateTokens(input),
      completionTokens: estimateTokens(output),
      durationMs: Date.now() - startedAt,
      success: true,
      costUsd: 0
    });
  }

  // Offline: no model to parse free-form emails — callers fall back to templates.
  public async extractJson<T>(): Promise<T | null> {
    return null;
  }

  public async consult(messages: ChatMessage[], request: TripRequest): Promise<ConsultationResult> {
    const startedAt = Date.now();
    const last = messages.at(-1)?.content ?? "";
    const result: ConsultationResult = {
      assistantMessage: `I captured “${last}”. The request is ready for an offline demonstration plan.`,
      requestPatch: {},
      readiness: "ready",
      missingFields: request.destination ? [] : ["destination"]
    };
    this.record("trip_consultation", { messages, request }, result, startedAt);
    return result;
  }

  public async createPlan(request: TripRequest): Promise<PlannerDraft> {
    const startedAt = Date.now();
    const result: PlannerDraft = {
      title: `${request.destination} personalized trip`,
      summary: `An offline demonstration plan personalized around ${request.interests.join(", ") || "local highlights"}.`,
      assumptions: ["Mock LLM mode is enabled explicitly for offline development."],
      days: makeDays(request)
    };
    this.record("trip_plan_draft", request, result, startedAt);
    return result;
  }

  public async repairPlan(_request: TripRequest, days: PlannerDayDraft[], issues: string[]): Promise<PlannerRepair> {
    void _request;
    void issues;
    const startedAt = Date.now();
    const result: PlannerRepair = {
      assistantMessage: "I simplified the affected days.",
      affectedDayNumbers: days.map((day) => day.dayNumber),
      days: days.map((day) => ({ ...day, stops: day.stops.slice(0, Math.max(1, day.stops.length - 1)) }))
    };
    this.record("trip_plan_repair", { days, issues }, result, startedAt);
    return result;
  }

  public async refinePlan(request: TripRequest, plan: TripPlan, instruction: string): Promise<PlannerRepair> {
    const startedAt = Date.now();
    const firstDay = makeDays(request)[0];
    const result: PlannerRepair = {
      assistantMessage: `Applied the offline refinement: ${instruction}`,
      affectedDayNumbers: [1],
      days: [{ ...firstDay, title: `${plan.days[0]?.title ?? firstDay.title} — refined` }]
    };
    this.record("trip_plan_refinement", { request, instruction }, result, startedAt);
    return result;
  }
}
