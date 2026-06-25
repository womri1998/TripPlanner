import { AlternativeAgent } from "../agents/alternativeAgent";
import { ConstraintCriticAgent } from "../agents/constraintCriticAgent";
import { LogisticsAgent } from "../agents/logisticsAgent";
import { PlannerAgent } from "../agents/plannerAgent";
import { PlaceResearchAgent } from "../agents/placeResearchAgent";
import {
  chatMessageSchema,
  ConsultationResult,
  DayWeather,
  ItineraryDay,
  MealSlot,
  PlanMember,
  PlannerDayDraft,
  TripCurrency,
  tripPlanSchema,
  tripRequestSchema,
  TripPlan,
  TripRequest,
  TripTodo
} from "@tripplanner/core/schemas";
import { getLLMProvider } from "../llm/factory";
import { getTravelDataProvider, getWeatherProvider } from "../tools/providers/factory";
import { inferActivityType } from "@tripplanner/core/activityTypes";
import { SUITABILITY_BANDS } from "@tripplanner/core/weather";
import { currencyForDestination, estimateLocalCost } from "@tripplanner/core/currencies";
import { MealCandidate, PriceTier, recommendMeals } from "@tripplanner/core/meals";

const tierFromCostLevel = (level?: string): PriceTier =>
  level === "high" ? "high" : level === "low" || level === "free" ? "low" : "medium";

const issueCodes = new Set(["NO_PLACE_FOUND", "AMBIGUOUS_PLACE_RESULT", "ROUTE_UNAVAILABLE", "API_FAILURE", "WEATHER_REPLAN_NEEDED"]);

/** Days within this horizon should have a real forecast; weather providers agree. */
const WEATHER_FORECAST_HORIZON_DAYS = 16;

/** Mean of a day's known stop coordinates — the point we ask the weather for. */
const dayCentroid = (day: ItineraryDay): { lat: number; lng: number } | undefined => {
  const coords = day.stops.map((stop) => stop.coordinates).filter((c): c is { lat: number; lng: number } => Boolean(c));
  if (!coords.length) return undefined;
  return {
    lat: coords.reduce((sum, c) => sum + c.lat, 0) / coords.length,
    lng: coords.reduce((sum, c) => sum + c.lng, 0) / coords.length
  };
};

const dedupeWarnings = <T extends { code: string; message: string }>(warnings: T[]): T[] => {
  const seen = new Set<string>();
  return warnings.filter((warning) => {
    const key = `${warning.code}:${warning.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Seed plan-level members from any group preferences captured in the request. */
const membersFromRequest = (request: TripRequest): PlanMember[] =>
  request.groupPreferences.map((member, index) => ({
    id: member.userId || `member-${index + 1}`,
    name: member.name,
    role: index === 0 ? "owner" : "editor"
  }));

/** A baseline pre-trip checklist every generated trip starts with. */
const defaultTripTodos = (request: TripRequest): TripTodo[] => {
  const todos: TripTodo[] = [
    { id: "todo-documents", category: "documents", title: "Check passports & entry requirements", status: "todo", detail: `Confirm visa/entry rules for ${request.destination}.`, recommendedLeadDays: 45, subtasks: [] },
    { id: "todo-insurance", category: "insurance", title: "Buy travel insurance", status: "todo", recommendedLeadDays: 14, subtasks: [] },
    { id: "todo-money", category: "documents", title: "Sort cash & cards", status: "todo", recommendedLeadDays: 5, subtasks: [] }
  ];
  if (request.transportation === "car" || request.transportation === "mixed") {
    todos.push({ id: "todo-driving", category: "transport", title: "Arrange car rental & driving permit", status: "todo", recommendedLeadDays: 21, subtasks: [] });
  }
  todos.push({ id: "todo-reservations", category: "reservation", title: "Book key restaurants & timed activities ahead", status: "todo", reservationOptional: true, bookingOpensDaysBeforeTrip: 30, subtasks: [] });
  // Optional, discretionary spend the traveler can opt into and price themselves.
  todos.push({ id: "todo-souvenirs", category: "other", title: "Souvenirs & gifts", status: "optional", detail: "Set aside time and budget for souvenirs and gifts to bring home.", reservationOptional: true, subtasks: [] });
  todos.push({ id: "todo-spending", category: "other", title: "Daily spending money", status: "optional", detail: "Cash buffer for markets, snacks, tips, and small extras.", reservationOptional: true, subtasks: [] });
  return todos;
};

export class TripOrchestrator {
  private critic = new ConstraintCriticAgent();
  private alternatives = new AlternativeAgent();

  public async consult(messagesInput: unknown, requestInput: unknown): Promise<ConsultationResult> {
    const messages = chatMessageSchema.array().parse(messagesInput);
    const request = tripRequestSchema.parse(requestInput);
    return new PlannerAgent(getLLMProvider()).consult(messages, request);
  }

  private async resolveDays(request: TripRequest, drafts: PlannerDayDraft[]): Promise<ItineraryDay[]> {
    const provider = getTravelDataProvider();
    const researcher = new PlaceResearchAgent(provider.placeProvider);
    const logistics = new LogisticsAgent(provider.routesProvider);
    const enriched = await researcher.enrichDays(request.destination, drafts);
    return logistics.apply(enriched, request.transportation ?? "mixed", request.pace ?? "balanced");
  }

  // Resolve weather for the dated days, keyed by day number. A forecast when the
  // date is near, climate normals when it's far out. Weather is advisory: days
  // without a date or coordinates are skipped, and any provider failure is
  // swallowed so a flaky forecast never blocks a plan.
  private async resolveWeather(days: ItineraryDay[]): Promise<Map<number, DayWeather>> {
    const provider = getWeatherProvider();
    const byDay = new Map<number, DayWeather>();
    await Promise.all(
      days.map(async (day) => {
        const center = day.date ? dayCentroid(day) : undefined;
        if (!day.date || !center) return;
        try {
          const result = await provider.forecast(center, day.date);
          if (result.ok) byDay.set(day.dayNumber, result.data);
        } catch {
          // Advisory only — leave this day without weather.
        }
      })
    );
    return byDay;
  }

  /** Weather already on a plan, reused so unchanged days aren't re-fetched. */
  private weatherFromPlan(plan: TripPlan): Map<number, DayWeather> {
    const byDay = new Map<number, DayWeather>();
    for (const day of plan.days) if (day.weather) byDay.set(day.dayNumber, day.weather);
    return byDay;
  }

  // Fill in colour-coding (activityType) and a concrete price (estimatedCost)
  // for every stop that doesn't already carry one, so generated trips show the
  // same activity colours and real-money totals as the curated sample.
  private enrichStops(days: ItineraryDay[], currency?: TripCurrency): ItineraryDay[] {
    return days.map((day) => ({
      ...day,
      stops: day.stops.map((stop) => ({
        ...stop,
        activityType: stop.activityType ?? inferActivityType(stop.category, stop.name),
        estimatedCost: stop.estimatedCost ?? (currency ? estimateLocalCost(stop.costLevel, currency) : undefined)
      }))
    }));
  }

  // Suggest a lunch and dinner per day, ranked from the day's own food-type
  // stops by the traveller's tastes/budget/variety and the wait at that hour.
  // Days with no restaurant stops get no slots (rather than fabricated ones).
  private mealSlotsForDay(day: ItineraryDay, request: TripRequest, recent: string[]): MealSlot[] {
    const foodStops = day.stops.filter((stop) => stop.activityType === "food" || stop.activityType === "nightlife");
    if (!foodStops.length || day.stops.length === 0) return [];
    const candidates: MealCandidate[] = foodStops.map((stop) => ({
      name: stop.name,
      cuisine: stop.category,
      price: stop.estimatedCost,
      priceTier: tierFromCostLevel(stop.costLevel),
      rating: stop.rating,
      popularity: stop.rating ? Math.max(0, Math.min(1, (stop.rating - 3) / 2)) : 0.5,
      websiteUri: stop.websiteUri
    }));
    const make = (mealType: "lunch" | "dinner", time: string, afterStopId: string): MealSlot => {
      const options = recommendMeals(candidates, {
        mealType,
        time,
        foodPreferences: request.foodPreferences,
        budgetLevel: request.budgetLevel,
        mealHistory: request.mealHistory,
        variety: request.mealVariety ?? 0.5,
        recentCuisines: [...recent]
      }, 3);
      if (options[0]?.cuisine) recent.push(options[0].cuisine);
      return { id: `${day.dayNumber}-${mealType}`, mealType, suggestedTime: time, afterStopId, options };
    };
    return [
      make("lunch", "12:30", day.stops[0].id),
      make("dinner", "19:30", day.stops[day.stops.length - 1].id)
    ];
  }

  private withMealSlots(days: ItineraryDay[], request: TripRequest, only?: (dayNumber: number) => boolean): ItineraryDay[] {
    const recent: string[] = [];
    return days.map((day) =>
      !only || only(day.dayNumber) ? { ...day, mealSlots: this.mealSlotsForDay(day, request, recent) } : day
    );
  }

  private review(
    days: ItineraryDay[],
    pace: "relaxed" | "balanced" | "intense",
    weatherByDay?: Map<number, DayWeather>
  ): { days: ItineraryDay[]; globalWarnings: TripPlan["globalWarnings"] } {
    const reviewed = this.critic.reviewDays(days, pace, weatherByDay);
    return {
      days: reviewed.days.map((day) => ({
        ...day,
        warnings: dedupeWarnings(day.warnings)
      })),
      globalWarnings: dedupeWarnings(reviewed.globalWarnings)
    };
  }

  public async generate(input: unknown): Promise<TripPlan> {
    const request = tripRequestSchema.parse(input);
    const llm = getLLMProvider();
    const travel = getTravelDataProvider();
    const planner = new PlannerAgent(llm);
    let draft = await planner.createDraft(request);
    let routed = await this.resolveDays(request, draft.days);
    const weatherByDay = await this.resolveWeather(routed);
    let reviewed = this.review(routed, request.pace ?? "balanced", weatherByDay);

    const repairIssues = reviewed.days.flatMap((day) =>
      day.warnings
        .filter((warning) => issueCodes.has(warning.code) || warning.severity === "critical")
        .map((warning) => `Day ${day.dayNumber}: ${warning.code} — ${warning.message}${warning.suggestedFix ? ` (Fix: ${warning.suggestedFix})` : ""}`)
    );
    const configurationFailure = reviewed.days.some((day) => day.warnings.some((warning) => warning.code === "MISSING_API_KEY"));

    if (repairIssues.length && !configurationFailure) {
      try {
        const affectedNumbers = new Set(
          reviewed.days
            .filter((day) => day.warnings.some((warning) => issueCodes.has(warning.code) || warning.severity === "critical"))
            .map((day) => day.dayNumber)
        );
        const affectedDrafts = draft.days.filter((day) => affectedNumbers.has(day.dayNumber));
        const repair = await planner.repair(request, affectedDrafts, repairIssues);
        const repairedByNumber = new Map(repair.days.map((day) => [day.dayNumber, day]));
        draft = {
          ...draft,
          days: draft.days.map((day) => repairedByNumber.get(day.dayNumber) ?? day)
        };
        routed = await this.resolveDays(request, draft.days);
        // Re-fetch weather only for the days the repair actually re-routed.
        const refreshed = await this.resolveWeather(routed.filter((day) => affectedNumbers.has(day.dayNumber)));
        for (const [dayNumber, weather] of refreshed) weatherByDay.set(dayNumber, weather);
        reviewed = this.review(routed, request.pace ?? "balanced", weatherByDay);
      } catch (error) {
        reviewed.globalWarnings.push({
          severity: "warning",
          code: "LLM_REPAIR_FAILED",
          message: `The initial plan was kept because the automated repair pass failed: ${error instanceof Error ? error.message : String(error)}`
        });
      }
    }

    const timestamp = new Date().toISOString();
    const currency = currencyForDestination(request.destination);
    const enrichedDays = this.withMealSlots(this.enrichStops(reviewed.days, currency), request);
    return tripPlanSchema.parse({
      id: crypto.randomUUID(),
      title: draft.title,
      destination: request.destination,
      summary: draft.summary,
      assumptions: draft.assumptions,
      days: enrichedDays,
      globalWarnings: dedupeWarnings(reviewed.globalWarnings),
      alternatives: this.alternatives.propose(enrichedDays),
      currency,
      members: membersFromRequest(request),
      todos: defaultTripTodos(request),
      aiProvider: llm.providerName,
      travelDataProvider: travel.providerName,
      createdAt: timestamp,
      updatedAt: timestamp
    });
  }

  public async refine(requestInput: unknown, planInput: unknown, instruction: unknown): Promise<{ plan: TripPlan; assistantMessage: string }> {
    const request = tripRequestSchema.parse(requestInput);
    const plan = tripPlanSchema.parse(planInput);
    if (typeof instruction !== "string" || !instruction.trim()) throw new Error("A refinement instruction is required.");

    const planner = new PlannerAgent(getLLMProvider());
    const refinement = await planner.refine(request, plan, instruction.trim());
    const changedDays = await this.resolveDays(request, refinement.days);
    const changedByNumber = new Map(changedDays.map((day) => [day.dayNumber, day]));
    const merged = plan.days.map((day) => changedByNumber.get(day.dayNumber) ?? day);
    // Reuse weather already on the plan; only re-fetch the days we re-routed.
    const weatherByDay = this.weatherFromPlan(plan);
    for (const [dayNumber, weather] of await this.resolveWeather(changedDays)) weatherByDay.set(dayNumber, weather);
    const reviewed = this.review(merged, request.pace ?? "balanced", weatherByDay);

    const enrichedDays = this.withMealSlots(
      this.enrichStops(reviewed.days, plan.currency),
      request,
      (dayNumber) => changedByNumber.has(dayNumber)
    );
    return {
      assistantMessage: refinement.assistantMessage,
      plan: tripPlanSchema.parse({
        ...plan,
        days: enrichedDays,
        globalWarnings: reviewed.globalWarnings,
        alternatives: this.alternatives.propose(enrichedDays),
        updatedAt: new Date().toISOString()
      })
    };
  }

  public async recheck(input: unknown): Promise<TripPlan> {
    const plan = tripPlanSchema.parse(input);
    // Re-evaluate against the weather already on the plan (no re-fetch) so weather
    // warnings stay consistent with the rest of the constraint review.
    const reviewed = this.review(plan.days, "balanced", this.weatherFromPlan(plan));
    return tripPlanSchema.parse({ ...plan, ...reviewed, updatedAt: new Date().toISOString() });
  }

  public async lighterDay(planInput: unknown, dayNumber: number): Promise<TripPlan> {
    const plan = tripPlanSchema.parse(planInput);
    const request = tripRequestSchema.parse({
      destination: plan.destination,
      numberOfDays: plan.days.length,
      pace: "balanced",
      transportation: "mixed"
    });
    const lighterDays = this.alternatives.lightenDay(plan.days, dayNumber);
    const selected = lighterDays.find((day) => day.dayNumber === dayNumber);
    if (!selected) return plan;

    const draft: PlannerDayDraft = {
      dayNumber: selected.dayNumber,
      date: selected.date,
      title: selected.title,
      summary: selected.summary,
      meals: selected.meals,
      stops: selected.stops.map((stop) => ({
        searchQuery: stop.searchQuery ?? stop.name,
        suggestedName: stop.name,
        category: stop.category,
        description: stop.description,
        reason: stop.reason ?? "Retained from the existing plan.",
        estimatedDurationMinutes: stop.estimatedDurationMinutes,
        costLevel: stop.costLevel ?? "unknown",
        activityType: stop.activityType,
        startTime: stop.startTime,
        endTime: stop.endTime,
        travelModeFromPrevious: stop.travelModeFromPrevious
      }))
    };
    const [rerouted] = await this.resolveDays(request, [draft]);
    const merged = plan.days.map((day) => day.dayNumber === dayNumber ? rerouted : day);
    const weatherByDay = this.weatherFromPlan(plan);
    for (const [num, weather] of await this.resolveWeather([rerouted])) weatherByDay.set(num, weather);
    const reviewed = this.review(merged, "balanced", weatherByDay);
    const enrichedDays = this.withMealSlots(
      this.enrichStops(reviewed.days, plan.currency),
      request,
      (changed) => changed === dayNumber
    );
    return tripPlanSchema.parse({
      ...plan,
      days: enrichedDays,
      globalWarnings: reviewed.globalWarnings,
      alternatives: this.alternatives.propose(enrichedDays),
      updatedAt: new Date().toISOString()
    });
  }

  // Rework a bad-weather day so its weather-exposed stops become indoor/covered
  // alternatives, leaving the rest intact. The *targeting* is deterministic (the
  // poorly-scored weather-sensitive stops on this day); the swap itself reuses the
  // LLM refine pipeline, which already sources real nearby places. This is the
  // right place to spend a model call — the traveller explicitly asked for it.
  public async rainProofDay(planInput: unknown, dayNumber: number): Promise<TripPlan> {
    const plan = tripPlanSchema.parse(planInput);
    const day = plan.days.find((candidate) => candidate.dayNumber === dayNumber);
    if (!day) return plan;
    const poor = (day.weatherSuitability ?? []).filter((entry) => entry.score < SUITABILITY_BANDS.fair);
    if (!poor.length) return plan; // nothing weather-doomed to swap — no LLM call

    const request = tripRequestSchema.parse({
      destination: plan.destination,
      numberOfDays: plan.days.length,
      pace: "balanced",
      transportation: "mixed"
    });
    const exposed = poor.map((entry) => entry.stopName ?? entry.activity).join(", ");
    const reasons = poor.map((entry) => entry.message).join(" ");
    const instruction =
      `Day ${dayNumber} has poor weather for its outdoor plans: ${reasons} ` +
      `Replace the weather-exposed stops (${exposed}) with strong indoor or covered alternatives near the same areas. ` +
      `Keep the indoor stops and the day's overall shape, and prefer options that hold up in bad weather.`;
    const { plan: refined } = await this.refine(request, plan, instruction);
    return refined;
  }

  // Re-fetch weather for days that have crossed into the forecast window but still
  // carry a climate-normal estimate (or none), then re-evaluate. A forecast can
  // differ sharply from the seasonal average, so this is how a far-out plan's odds
  // sharpen as the trip nears — and how a day can newly turn into a replan case.
  // Weather-only (no LLM): it surfaces the risk; the traveller chooses to act.
  public async refreshWeather(planInput: unknown): Promise<{ plan: TripPlan; changedDays: number[]; newlyAtRiskDays: number[] }> {
    const plan = tripPlanSchema.parse(planInput);
    const now = Date.now();
    // Days a real forecast should now cover but that still hold an estimate.
    const stale = plan.days.filter((day) => {
      if (!day.date) return false;
      const daysOut = (Date.parse(day.date) - now) / 86_400_000;
      if (!(daysOut >= 0 && daysOut <= WEATHER_FORECAST_HORIZON_DAYS)) return false;
      return !day.weather || day.weather.source === "climate_normal";
    });
    if (!stale.length) return { plan, changedDays: [], newlyAtRiskDays: [] };

    const fresh = await this.resolveWeather(stale);
    // Only a genuine normal→forecast upgrade counts as a change; if the provider
    // still returns a normal (date just outside its horizon), leave the day be so
    // re-opening the trip can't loop on it.
    const upgraded = new Map([...fresh].filter(([, weather]) => weather.source === "forecast"));
    const changedDays = [...upgraded.keys()].sort((a, b) => a - b);
    if (!changedDays.length) return { plan, changedDays: [], newlyAtRiskDays: [] };

    const beforeAtRisk = new Set(
      plan.days.filter((day) => day.warnings.some((w) => w.code === "WEATHER_REPLAN_NEEDED")).map((day) => day.dayNumber)
    );
    const weatherByDay = this.weatherFromPlan(plan);
    for (const [dayNumber, weather] of upgraded) weatherByDay.set(dayNumber, weather);
    // Drop prior weather warnings/odds so the re-review reflects the new forecast
    // rather than stacking on the stale estimate's messages.
    const cleaned = plan.days.map((day) => ({
      ...day,
      warnings: day.warnings.filter((w) => !w.code.startsWith("WEATHER_")),
      weatherSuitability: undefined
    }));
    const reviewed = this.review(cleaned, "balanced", weatherByDay);
    const updatedPlan = tripPlanSchema.parse({
      ...plan,
      days: reviewed.days,
      globalWarnings: reviewed.globalWarnings,
      updatedAt: new Date().toISOString()
    });
    const newlyAtRiskDays = updatedPlan.days
      .filter((day) => day.warnings.some((w) => w.code === "WEATHER_REPLAN_NEEDED") && !beforeAtRisk.has(day.dayNumber))
      .map((day) => day.dayNumber);
    return { plan: updatedPlan, changedDays, newlyAtRiskDays };
  }
}

export const tripOrchestrator = new TripOrchestrator();
