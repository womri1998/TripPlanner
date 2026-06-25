import { z } from "zod";
import {
  activityTypeSchema,
  consultationResultSchema,
  ConsultationResult,
  plannerDraftSchema,
  PlannerDraft,
  plannerRepairSchema,
  PlannerRepair,
  travelModeSchema
} from "@tripplanner/core/schemas";

const nullableString = z.string().nullable();
const nullableStringArray = z.array(z.string()).nullable();

export const llmConsultationSchema = z.object({
  assistantMessage: z.string(),
  requestPatch: z.object({
    destination: nullableString,
    startDate: nullableString,
    endDate: nullableString,
    numberOfDays: z.number().int().positive().nullable(),
    travelers: z.number().int().positive().nullable(),
    travelStyle: nullableStringArray,
    interests: nullableStringArray,
    budgetLevel: z.enum(["low", "medium", "high"]).nullable(),
    pace: z.enum(["relaxed", "balanced", "intense"]).nullable(),
    transportation: z.enum(["walking", "public_transport", "car", "mixed", "unknown"]).nullable(),
    lodging: nullableString,
    accessibilityNeeds: nullableStringArray,
    foodPreferences: nullableStringArray,
    mustSee: nullableStringArray,
    exclusions: nullableStringArray,
    constraints: nullableStringArray,
    dailyStartTime: nullableString,
    dailyEndTime: nullableString
  }),
  readiness: z.enum(["needs_more_information", "ready"]),
  missingFields: z.array(z.string())
});

const llmMealSchema = z.object({
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  note: z.string()
});

const llmStopDraftSchema = z.object({
  searchQuery: z.string(),
  suggestedName: z.string(),
  category: z.string(),
  description: z.string(),
  reason: z.string(),
  estimatedDurationMinutes: z.number().int(),
  costLevel: z.enum(["free", "low", "medium", "high", "unknown"]),
  activityType: activityTypeSchema.nullable(),
  startTime: nullableString,
  endTime: nullableString,
  travelModeFromPrevious: travelModeSchema.nullable()
});

const llmDayDraftSchema = z.object({
  dayNumber: z.number().int().positive(),
  date: nullableString,
  title: z.string(),
  summary: z.string(),
  stops: z.array(llmStopDraftSchema),
  meals: z.array(llmMealSchema)
});

export const llmPlannerDraftSchema = z.object({
  title: z.string(),
  summary: z.string(),
  assumptions: z.array(z.string()),
  days: z.array(llmDayDraftSchema),
  assistantMessage: z.string()
});

export const llmPlannerRepairSchema = z.object({
  assistantMessage: z.string(),
  affectedDayNumbers: z.array(z.number().int().positive()),
  days: z.array(llmDayDraftSchema)
});

const compactObject = <T extends Record<string, unknown>>(input: T): Record<string, unknown> =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== null));

export const normalizeConsultation = (wire: z.infer<typeof llmConsultationSchema>): ConsultationResult =>
  consultationResultSchema.parse({
    ...wire,
    requestPatch: compactObject(wire.requestPatch)
  });

const normalizeDay = (day: z.infer<typeof llmDayDraftSchema>) => ({
  ...day,
  date: day.date ?? undefined,
  stops: day.stops.map((stop) => ({
    ...stop,
    activityType: stop.activityType ?? undefined,
    startTime: stop.startTime ?? undefined,
    endTime: stop.endTime ?? undefined,
    travelModeFromPrevious: stop.travelModeFromPrevious ?? undefined
  }))
});

export const normalizePlannerDraft = (wire: z.infer<typeof llmPlannerDraftSchema>): PlannerDraft =>
  plannerDraftSchema.parse({
    ...wire,
    assistantMessage: wire.assistantMessage || undefined,
    days: wire.days.map(normalizeDay)
  });

export const normalizePlannerRepair = (wire: z.infer<typeof llmPlannerRepairSchema>): PlannerRepair =>
  plannerRepairSchema.parse({
    ...wire,
    days: wire.days.map(normalizeDay)
  });
