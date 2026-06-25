import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z, ZodTypeAny } from "zod";
import {
  ChatMessage,
  ConsultationResult,
  PlannerDraft,
  PlannerRepair,
  PlannerDayDraft,
  TripPlan,
  TripRequest
} from "@tripplanner/core/schemas";
import { ExternalServiceError } from "../tools/errors";
import { recordLlmUsage } from "../telemetry/recorders";
import { consultationPrompt, createPlanPrompt, refinePlanPrompt, repairPlanPrompt } from "./prompts";
import {
  llmConsultationSchema,
  llmPlannerDraftSchema,
  llmPlannerRepairSchema,
  normalizeConsultation,
  normalizePlannerDraft,
  normalizePlannerRepair
} from "./structuredSchemas";
import { ILLMProvider } from "./types";

export class OpenAIProvider implements ILLMProvider {
  public readonly providerName = "openai" as const;
  private readonly client?: OpenAI;

  public constructor(
    apiKey: string | undefined,
    private readonly model = "gpt-5.5",
    client?: OpenAI
  ) {
    this.client = client ?? (apiKey ? new OpenAI({ apiKey }) : undefined);
  }

  private async parse<TSchema extends ZodTypeAny>(schema: TSchema, name: string, prompt: string): Promise<z.output<TSchema>> {
    if (!this.client) {
      throw new ExternalServiceError("MISSING_API_KEY", "OPENAI_API_KEY is not configured.", 503);
    }
    const startedAt = Date.now();
    let recorded = false;
    try {
      const response = await this.client.responses.parse({
        model: this.model,
        input: [
          { role: "system", content: "Return only the requested validated structure." },
          { role: "user", content: prompt }
        ],
        text: { format: zodTextFormat(schema as z.ZodType, name) }
      });
      // The call billed tokens whether or not the structure parsed; record now.
      recordLlmUsage({
        provider: this.providerName,
        model: this.model,
        operation: name,
        promptTokens: response.usage?.input_tokens ?? 0,
        completionTokens: response.usage?.output_tokens ?? 0,
        totalTokens: response.usage?.total_tokens,
        durationMs: Date.now() - startedAt,
        success: true
      });
      recorded = true;
      if (!response.output_parsed) {
        throw new ExternalServiceError("STRUCTURED_OUTPUT_INVALID", "OpenAI returned no structured output.");
      }
      return schema.parse(response.output_parsed) as z.output<TSchema>;
    } catch (error) {
      if (!recorded) {
        recordLlmUsage({
          provider: this.providerName,
          model: this.model,
          operation: name,
          promptTokens: 0,
          completionTokens: 0,
          durationMs: Date.now() - startedAt,
          success: false,
          errorCode: error instanceof ExternalServiceError ? error.code : "LLM_FAILURE"
        });
      }
      if (error instanceof ExternalServiceError) throw error;
      throw new ExternalServiceError("LLM_FAILURE", "OpenAI planning request failed.", 502, String(error));
    }
  }

  public extractJson<T>(schema: z.ZodType<T>, name: string, prompt: string): Promise<T | null> {
    return this.parse(schema, name, prompt);
  }

  public consult(messages: ChatMessage[], request: TripRequest): Promise<ConsultationResult> {
    return this.parse(llmConsultationSchema, "trip_consultation", consultationPrompt(messages, request)).then(normalizeConsultation);
  }

  public createPlan(request: TripRequest): Promise<PlannerDraft> {
    return this.parse(llmPlannerDraftSchema, "trip_plan_draft", createPlanPrompt(request)).then(normalizePlannerDraft);
  }

  public repairPlan(request: TripRequest, days: PlannerDayDraft[], issues: string[]): Promise<PlannerRepair> {
    return this.parse(llmPlannerRepairSchema, "trip_plan_repair", repairPlanPrompt(request, days, issues)).then(normalizePlannerRepair);
  }

  public refinePlan(request: TripRequest, plan: TripPlan, instruction: string): Promise<PlannerRepair> {
    return this.parse(llmPlannerRepairSchema, "trip_plan_refinement", refinePlanPrompt(request, plan, instruction)).then(normalizePlannerRepair);
  }
}
