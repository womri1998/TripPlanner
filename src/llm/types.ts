import { z } from "zod";
import {
  ChatMessage,
  ConsultationResult,
  PlannerDayDraft,
  PlannerDraft,
  PlannerRepair,
  TripPlan,
  TripRequest
} from "@tripplanner/core/schemas";

export interface ILLMProvider {
  readonly providerName: "openai" | "gemini" | "mock";
  consult(messages: ChatMessage[], request: TripRequest): Promise<ConsultationResult>;
  createPlan(request: TripRequest): Promise<PlannerDraft>;
  repairPlan(request: TripRequest, days: PlannerDayDraft[], issues: string[]): Promise<PlannerRepair>;
  refinePlan(request: TripRequest, plan: TripPlan, instruction: string): Promise<PlannerRepair>;
  /**
   * Generic structured extraction (used to parse booking-confirmation emails).
   * Returns null when no real model is available (e.g. the mock/offline provider),
   * so callers fall back to deterministic templates.
   */
  extractJson<T>(schema: z.ZodType<T>, name: string, prompt: string): Promise<T | null>;
}
