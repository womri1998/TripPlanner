import { z } from "zod";

export const travelModeSchema = z.enum(["walking", "public_transport", "car", "bicycling", "unknown"]);

export const warningSchema = z.object({
  severity: z.enum(["info", "warning", "critical"]),
  code: z.string(),
  message: z.string(),
  suggestedFix: z.string().optional()
});

export const weatherConditionSchema = z.enum([
  "clear",
  "clouds",
  "rain",
  "snow",
  "storm",
  "extreme_heat",
  "extreme_cold"
]);

/**
 * Weather for one day at one place. `source` distinguishes a real forecast (only
 * available ~16 days out) from a climate normal (monthly averages) used when the
 * trip is planned further ahead; downstream rules treat the two differently —
 * normals inform and suggest, forecasts can drive automatic changes.
 */
export const dayWeatherSchema = z.object({
  source: z.enum(["forecast", "climate_normal"]),
  highC: z.number(),
  lowC: z.number(),
  /** Chance of measurable precipitation, 0..1. */
  precipProbability: z.number().min(0).max(1),
  precipMm: z.number().nonnegative().optional(),
  /** Mean wind, knots. */
  windKt: z.number().nonnegative().optional(),
  windGustKt: z.number().nonnegative().optional(),
  snowLikely: z.boolean().optional(),
  condition: weatherConditionSchema,
  summary: z.string().optional()
});

/** Why a weather-sensitive activity might or might not work on its planned day. */
export const weatherSuitabilitySchema = z.object({
  stopId: z.string(),
  stopName: z.string().optional(),
  /** The activity profile that was scored (e.g. "hike", "kitesurf"). */
  activity: z.string(),
  /** 0..1 probability conditions are good enough to do/enjoy the activity. */
  score: z.number().min(0).max(1),
  basis: z.enum(["forecast", "climate_normal"]),
  limitingFactor: z
    .enum(["ice", "cold", "heat", "rain", "wind_low", "wind_high", "snow", "storm", "closed"])
    .optional(),
  message: z.string()
});

export const sourceRefSchema = z.object({
  label: z.string(),
  url: z.string().url().optional(),
  type: z.enum(["mock", "places_api", "llm", "manual"]).default("manual")
});

export const photoAttributionSchema = z.object({
  displayName: z.string().optional(),
  uri: z.string().optional(),
  photoUri: z.string().optional()
});

export const placePhotoSchema = z.object({
  name: z.string(),
  widthPx: z.number().int().positive().optional(),
  heightPx: z.number().int().positive().optional(),
  authorAttributions: z.array(photoAttributionSchema).default([])
});

export const placeReviewSchema = z.object({
  authorName: z.string().optional(),
  authorUri: z.string().optional(),
  rating: z.number().min(1).max(5).optional(),
  text: z.string().optional(),
  relativePublishTimeDescription: z.string().optional(),
  googleMapsUri: z.string().optional()
});

export const openingHoursSchema = z.object({
  openNow: z.boolean().optional(),
  weekdayDescriptions: z.array(z.string()).default([])
});

export const mealSuggestionSchema = z.object({
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  note: z.string()
});

export const mealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);

/** A concrete money amount in a specific currency (ISO 4217 code, e.g. "JPY"). */
export const moneySchema = z.object({
  amount: z.number().nonnegative(),
  currency: z.string().length(3),
  /** When true the amount is per traveller; otherwise it is for the whole group. */
  perPerson: z.boolean().default(true)
});

/** A single restaurant suggestion within a meal slot. */
export const mealOptionSchema = z.object({
  name: z.string(),
  cuisine: z.string().optional(),
  estimatedCost: moneySchema.optional(),
  rating: z.number().min(0).max(5).optional(),
  /** Expected wait at this slot's time, accounting for busy hours. */
  estimatedWaitMinutes: z.number().int().nonnegative().optional(),
  /** Why this option was surfaced (pref match, variety, budget, wait …). */
  reason: z.string().optional(),
  websiteUri: z.string().optional(),
  recommended: z.boolean().optional()
});

/** A place in the day's flow to eat, sitting between two specific stops. */
export const mealSlotSchema = z.object({
  id: z.string(),
  mealType: mealTypeSchema,
  suggestedTime: z.string().optional(),
  /** The stop this meal follows, and the one it precedes (for placement in the timeline). */
  afterStopId: z.string().optional(),
  beforeStopId: z.string().optional(),
  note: z.string().optional(),
  options: z.array(mealOptionSchema).default([])
});

/** One entry in a traveller's cross-trip taste model. */
export const mealHistoryEntrySchema = z.object({
  cuisine: z.string(),
  /** 0 (disliked) … 1 (loved). */
  likedness: z.number().min(0).max(1).default(0.6),
  /** How recently the traveller had this, to drive variety. */
  lastHadDaysAgo: z.number().int().nonnegative().optional()
});

/**
 * Coarse activity classification used for colour-coding stops in the UI.
 * It is intentionally small and presentation-oriented; the free-text `category`
 * still carries the precise Google/LLM label.
 */
export const activityTypeSchema = z.enum([
  "sightseeing",
  "food",
  "nature",
  "culture",
  "shopping",
  "nightlife",
  "experience",
  "relaxation",
  "sports",
  "transport",
  "lodging",
  "other"
]);

export const stopSchema = z.object({
  id: z.string(),
  placeId: z.string().optional(),
  searchQuery: z.string().optional(),
  name: z.string(),
  category: z.string(),
  description: z.string(),
  reason: z.string().optional(),
  coordinates: z.object({ lat: z.number(), lng: z.number() }).optional(),
  formattedAddress: z.string().optional(),
  rating: z.number().min(0).max(5).optional(),
  userRatingCount: z.number().int().nonnegative().optional(),
  priceLevel: z.string().optional(),
  websiteUri: z.string().optional(),
  googleMapsUri: z.string().optional(),
  currentOpeningHours: openingHoursSchema.optional(),
  regularOpeningHours: openingHoursSchema.optional(),
  editorialSummary: z.string().optional(),
  generativeSummary: z.string().optional(),
  reviews: z.array(placeReviewSchema).default([]),
  photos: z.array(placePhotoSchema).max(3).default([]),
  estimatedDurationMinutes: z.number().int().positive(),
  costLevel: z.enum(["free", "low", "medium", "high", "unknown"]).optional(),
  /** Concrete estimated price for this stop, when known (preferred over costLevel). */
  estimatedCost: moneySchema.optional(),
  activityType: activityTypeSchema.optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  travelModeFromPrevious: travelModeSchema.optional(),
  sourceRefs: z.array(sourceRefSchema).default([]),
  warnings: z.array(warningSchema).default([])
});

export const routeSegmentSchema = z.object({
  id: z.string(),
  dayNumber: z.number().int().positive(),
  originStopId: z.string(),
  destinationStopId: z.string(),
  mode: travelModeSchema,
  durationMinutes: z.number().int().nonnegative(),
  distanceKm: z.number().nonnegative().optional(),
  encodedPolyline: z.string().optional(),
  googleMapsUrl: z.string().optional(),
  /** Estimated fare/fuel for this leg, when known (e.g. a train ticket). */
  cost: moneySchema.optional(),
  status: z.enum(["available", "fallback", "unavailable"]),
  warning: warningSchema.optional()
});

export const itineraryDaySchema = z.object({
  dayNumber: z.number().int().positive(),
  date: z.string().optional(),
  title: z.string(),
  summary: z.string(),
  stops: z.array(stopSchema),
  routeSegments: z.array(routeSegmentSchema).default([]),
  meals: z.array(mealSuggestionSchema).default([]),
  mealSlots: z.array(mealSlotSchema).default([]),
  totalActivityMinutes: z.number().int().nonnegative(),
  totalTransitMinutes: z.number().int().nonnegative(),
  warnings: z.array(warningSchema),
  /** Forecast or climate-normal weather for this day, when resolved. */
  weather: dayWeatherSchema.optional(),
  /** Per-activity feasibility odds for weather-sensitive stops on this day. */
  weatherSuitability: z.array(weatherSuitabilitySchema).optional()
});

export const alternativeSchema = z.object({
  title: z.string(),
  description: z.string(),
  affectedDayNumber: z.number().int().positive().optional(),
  tradeoffs: z.array(z.string())
});

export const tripRequestSchema = z.object({
  // Optional so the consultation can run "from scratch" with no destination yet;
  // resolves to "" when absent so downstream code can rely on a string. The UI
  // keeps "Build trip" disabled until a destination is chosen.
  destination: z.string().default(""),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  numberOfDays: z.number().int().positive().max(21).optional(),
  travelers: z.number().int().positive().max(20).optional(),
  travelStyle: z.array(z.string()).default([]),
  interests: z.array(z.string()).default([]),
  budgetLevel: z.enum(["low", "medium", "high"]).optional(),
  pace: z.enum(["relaxed", "balanced", "intense"]).optional(),
  transportation: z.enum(["walking", "public_transport", "car", "mixed", "unknown"]).optional(),
  lodging: z.string().optional(),
  accessibilityNeeds: z.array(z.string()).default([]),
  foodPreferences: z.array(z.string()).default([]),
  mealHistory: z.array(mealHistoryEntrySchema).default([]),
  /** 0 = stick to favourites, 1 = maximise variety/new cuisines. */
  mealVariety: z.number().min(0).max(1).optional(),
  mustSee: z.array(z.string()).default([]),
  exclusions: z.array(z.string()).default([]),
  constraints: z.array(z.string()).default([]),
  dailyStartTime: z.string().optional(),
  dailyEndTime: z.string().optional(),
  groupPreferences: z.array(z.object({
    userId: z.string(),
    name: z.string(),
    budgetLevel: z.enum(["low", "medium", "high"]).optional(),
    pace: z.enum(["relaxed", "balanced", "intense"]).optional(),
    interests: z.array(z.string()).default([]),
    foodPreferences: z.array(z.string()).default([]),
    accessibilityNeeds: z.array(z.string()).default([]),
    mustSee: z.array(z.string()).default([]),
    exclusions: z.array(z.string()).default([]),
    notes: z.string().optional()
  })).default([])
});

export const tripRequestPatchSchema = tripRequestSchema.partial();

/**
 * Currency context for a trip. Amounts on stops/segments/todos are stored in
 * their own (usually local) currency; `rates` lets the UI show a home-currency
 * estimate. Each rate is "units of `home` per 1 unit of the keyed currency", and
 * `rates[home]` is 1.
 */
export const tripCurrencySchema = z.object({
  home: z.string().length(3),
  local: z.string().length(3).optional(),
  rates: z.record(z.string(), z.number().positive())
});

export const memberRoleSchema = z.enum(["owner", "editor", "voter", "viewer"]);

/** A lightweight trip participant carried on the plan itself for display. */
export const planMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: memberRoleSchema,
  email: z.string().optional(),
  /** Stable accent colour for the avatar/initial chip. */
  color: z.string().optional()
});

export const todoStatusSchema = z.enum(["todo", "in_progress", "booked", "not_required", "optional"]);

export const todoCategorySchema = z.enum([
  "insurance",
  "transport",
  "lodging",
  "reservation",
  "documents",
  "packing",
  "activity",
  "other"
]);

export const todoSubtaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  optional: z.boolean().default(false),
  done: z.boolean().default(false)
});

export const tripTodoSchema = z.object({
  id: z.string(),
  category: todoCategorySchema,
  title: z.string(),
  detail: z.string().optional(),
  status: todoStatusSchema.default("todo"),
  dueDate: z.string().optional(),
  relatedDayNumber: z.number().int().positive().optional(),
  cost: moneySchema.optional(),
  /** Booking is situational (e.g. a restaurant that may or may not need a table). */
  reservationOptional: z.boolean().optional(),
  /** Ideal number of days before the trip starts to have this done. */
  recommendedLeadDays: z.number().int().nonnegative().optional(),
  /** Earliest you can act, expressed as days before the trip (e.g. a table that opens 14 days out). */
  bookingOpensDaysBeforeTrip: z.number().int().nonnegative().optional(),
  /** Optional nested checklist (e.g. a packing list). */
  subtasks: z.array(todoSubtaskSchema).default([])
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
  currency: tripCurrencySchema.optional(),
  members: z.array(planMemberSchema).default([]),
  todos: z.array(tripTodoSchema).default([]),
  aiProvider: z.string().optional(),
  travelDataProvider: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1)
});

export const consultationResultSchema = z.object({
  assistantMessage: z.string(),
  requestPatch: tripRequestPatchSchema,
  readiness: z.enum(["needs_more_information", "ready"]),
  missingFields: z.array(z.string()).default([])
});

export const plannerStopDraftSchema = z.object({
  searchQuery: z.string().min(2),
  suggestedName: z.string().min(1),
  category: z.string().min(1),
  description: z.string().min(1),
  reason: z.string().min(1),
  estimatedDurationMinutes: z.number().int().min(20).max(480),
  costLevel: z.enum(["free", "low", "medium", "high", "unknown"]),
  activityType: activityTypeSchema.optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  travelModeFromPrevious: travelModeSchema.optional()
});

export const plannerDayDraftSchema = z.object({
  dayNumber: z.number().int().positive(),
  date: z.string().optional(),
  title: z.string(),
  summary: z.string(),
  stops: z.array(plannerStopDraftSchema).min(1).max(10),
  meals: z.array(mealSuggestionSchema).default([])
});

export const plannerDraftSchema = z.object({
  title: z.string(),
  summary: z.string(),
  assumptions: z.array(z.string()).default([]),
  days: z.array(plannerDayDraftSchema).min(1),
  assistantMessage: z.string().optional()
});

export const plannerRepairSchema = z.object({
  assistantMessage: z.string(),
  affectedDayNumbers: z.array(z.number().int().positive()),
  days: z.array(plannerDayDraftSchema)
});

export type TripRequest = z.infer<typeof tripRequestSchema>;
export type TripRequestPatch = z.infer<typeof tripRequestPatchSchema>;
export type TripPlan = z.infer<typeof tripPlanSchema>;
export type ItineraryDay = z.infer<typeof itineraryDaySchema>;
export type Stop = z.infer<typeof stopSchema>;
export type RouteSegment = z.infer<typeof routeSegmentSchema>;
export type TravelMode = z.infer<typeof travelModeSchema>;
export type Money = z.infer<typeof moneySchema>;
export type ActivityType = z.infer<typeof activityTypeSchema>;
export type MealType = z.infer<typeof mealTypeSchema>;
export type MealOption = z.infer<typeof mealOptionSchema>;
export type MealSlot = z.infer<typeof mealSlotSchema>;
export type MealHistoryEntry = z.infer<typeof mealHistoryEntrySchema>;
export type TripCurrency = z.infer<typeof tripCurrencySchema>;
export type MemberRole = z.infer<typeof memberRoleSchema>;
export type PlanMember = z.infer<typeof planMemberSchema>;
export type TodoStatus = z.infer<typeof todoStatusSchema>;
export type TodoCategory = z.infer<typeof todoCategorySchema>;
export type TodoSubtask = z.infer<typeof todoSubtaskSchema>;
export type TripTodo = z.infer<typeof tripTodoSchema>;
export type Warning = z.infer<typeof warningSchema>;
export type WeatherCondition = z.infer<typeof weatherConditionSchema>;
export type DayWeather = z.infer<typeof dayWeatherSchema>;
export type WeatherSuitability = z.infer<typeof weatherSuitabilitySchema>;
export type Alternative = z.infer<typeof alternativeSchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type ConsultationResult = z.infer<typeof consultationResultSchema>;
export type PlannerStopDraft = z.infer<typeof plannerStopDraftSchema>;
export type PlannerDayDraft = z.infer<typeof plannerDayDraftSchema>;
export type PlannerDraft = z.infer<typeof plannerDraftSchema>;
export type PlannerRepair = z.infer<typeof plannerRepairSchema>;
