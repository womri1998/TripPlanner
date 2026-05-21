import { z } from "zod";

export const warningSchema = z.object({
  severity: z.enum(["info", "warning", "critical"]),
  code: z.string(),
  message: z.string(),
  suggestedFix: z.string().optional()
});

export const sourceRefSchema = z.object({
  label: z.string(),
  url: z.string().optional(),
  type: z.enum(["mock", "places_api", "manual"]).default("mock")
});

export const mealSuggestionSchema = z.object({
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  note: z.string()
});

export const stopSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  description: z.string(),
  coordinates: z.object({ lat: z.number(), lng: z.number() }).optional(),
  estimatedDurationMinutes: z.number().int().positive(),
  costLevel: z.enum(["free", "low", "medium", "high", "unknown"]).optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  sourceRefs: z.array(sourceRefSchema).optional(),
  warnings: z.array(warningSchema).optional()
});

export const itineraryDaySchema = z.object({
  dayNumber: z.number().int().positive(),
  date: z.string().optional(),
  title: z.string(),
  summary: z.string(),
  stops: z.array(stopSchema),
  meals: z.array(mealSuggestionSchema).optional(),
  totalActivityMinutes: z.number().int().nonnegative(),
  totalTransitMinutes: z.number().int().nonnegative(),
  warnings: z.array(warningSchema)
});

export const alternativeSchema = z.object({
  title: z.string(),
  description: z.string(),
  affectedDayNumber: z.number().int().positive().optional(),
  tradeoffs: z.array(z.string())
});

export const tripRequestSchema = z.object({
  destination: z.string().min(1),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  numberOfDays: z.number().int().positive().optional(),
  travelers: z.number().int().positive().optional(),
  travelStyle: z.array(z.string()).optional(),
  interests: z.array(z.string()).optional(),
  budgetLevel: z.enum(["low", "medium", "high"]).optional(),
  pace: z.enum(["relaxed", "balanced", "intense"]).optional(),
  transportation: z.enum(["walking", "public_transport", "car", "mixed", "unknown"]).optional(),
  constraints: z.array(z.string()).optional()
});

export const tripPlanSchema = z.object({
  id: z.string(),
  title: z.string(),
  destination: z.string(),
  summary: z.string(),
  assumptions: z.array(z.string()),
  days: z.array(itineraryDaySchema),
  globalWarnings: z.array(warningSchema),
  alternatives: z.array(alternativeSchema),
  createdAt: z.string(),
  updatedAt: z.string()
});

export type TripRequest = z.infer<typeof tripRequestSchema>;
export type TripPlan = z.infer<typeof tripPlanSchema>;
export type ItineraryDay = z.infer<typeof itineraryDaySchema>;
export type Warning = z.infer<typeof warningSchema>;
export type Alternative = z.infer<typeof alternativeSchema>;
