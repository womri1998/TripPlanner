import { z, ZodTypeAny } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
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

type GeminiResponse = {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
  error?: { message?: string };
};

export class GeminiProvider implements ILLMProvider {
  public readonly providerName = "gemini" as const;

  public constructor(
    private readonly apiKey: string | undefined,
    private readonly model = "gemini-3.5-flash"
  ) {}

  private async parse<TSchema extends ZodTypeAny>(schema: TSchema, name: string, prompt: string): Promise<z.output<TSchema>> {
    if (!this.apiKey) {
      throw new ExternalServiceError("MISSING_API_KEY", "GEMINI_API_KEY is not configured.", 503);
    }

    const jsonSchema = zodToJsonSchema(schema, { $refStrategy: "none" }) as Record<string, unknown>;
    delete jsonSchema.$schema;
    jsonSchema.title = name;

    const startedAt = Date.now();
    let recorded = false;
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseJsonSchema: jsonSchema
            }
          })
        }
      );
      const data = await response.json() as GeminiResponse;
      if (!response.ok || data.error) {
        throw new ExternalServiceError(
          "LLM_FAILURE",
          data.error?.message ?? "Gemini planning request failed.",
          response.status || 502
        );
      }
      recordLlmUsage({
        provider: this.providerName,
        model: this.model,
        operation: name,
        promptTokens: data.usageMetadata?.promptTokenCount ?? 0,
        completionTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
        totalTokens: data.usageMetadata?.totalTokenCount,
        durationMs: Date.now() - startedAt,
        success: true
      });
      recorded = true;
      const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("");
      if (!text) {
        throw new ExternalServiceError("STRUCTURED_OUTPUT_INVALID", "Gemini returned no structured output.");
      }
      return schema.parse(JSON.parse(text)) as z.output<TSchema>;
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
      throw new ExternalServiceError("LLM_FAILURE", "Gemini planning request failed.", 502, String(error));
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
