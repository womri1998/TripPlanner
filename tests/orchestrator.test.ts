import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { tripOrchestrator } from "../src/orchestrator/tripOrchestrator";

describe("TripOrchestrator offline acceptance flow", () => {
  const originalLLM = process.env.LLM_PROVIDER;
  const originalTravel = process.env.TRAVEL_DATA_PROVIDER;

  beforeEach(() => {
    process.env.LLM_PROVIDER = "mock";
    process.env.TRAVEL_DATA_PROVIDER = "mock";
  });

  afterEach(() => {
    process.env.LLM_PROVIDER = originalLLM;
    process.env.TRAVEL_DATA_PROVIDER = originalTravel;
  });

  it("creates a customized two-day plan with rich places and route polylines", async () => {
    const request = {
      destination: "Paris",
      numberOfDays: 2,
      travelers: 2,
      pace: "balanced",
      transportation: "mixed",
      interests: ["food", "architecture"],
      travelStyle: ["local"]
    };
    const plan = await tripOrchestrator.generate(request);
    expect(plan.days).toHaveLength(2);
    expect(plan.days[0].title).toContain("food");
    expect(plan.days[0].stops.every((stop) => Boolean(stop.placeId && stop.rating && stop.googleMapsUri))).toBe(true);
    expect(plan.days[0].routeSegments.every((segment) => Boolean(segment.encodedPolyline))).toBe(true);
    expect(new Set(plan.days[0].routeSegments.map((segment) => segment.mode)).size).toBeGreaterThan(1);
  });

  it("enriches generated trips with activity types, real money, currency and a checklist", async () => {
    const request = {
      destination: "Paris",
      numberOfDays: 2,
      travelers: 2,
      transportation: "mixed",
      interests: ["food", "architecture"]
    };
    const plan = await tripOrchestrator.generate(request);

    // Currency derived from the destination, with a home-currency rate available.
    expect(plan.currency?.local).toBe("EUR");
    expect(plan.currency?.rates[plan.currency.home]).toBe(1);

    // Every stop gets colour-coding and a concrete price in the local currency.
    const stops = plan.days.flatMap((day) => day.stops);
    expect(stops.every((stop) => Boolean(stop.activityType))).toBe(true);
    expect(stops.every((stop) => stop.estimatedCost?.currency === "EUR")).toBe(true);

    // A baseline pre-trip checklist is always present.
    expect(plan.todos.length).toBeGreaterThan(0);
    expect(plan.todos.some((todo) => todo.category === "insurance")).toBe(true);
    expect(plan.todos.some((todo) => todo.category === "transport")).toBe(true);
  });

  it("refines only affected days", async () => {
    const request = { destination: "Paris", numberOfDays: 2, interests: ["food"] };
    const plan = await tripOrchestrator.generate(request);
    const dayTwoBefore = plan.days[1];
    const result = await tripOrchestrator.refine(request, plan, "Make day one quieter");
    expect(result.plan.days[0].title).toContain("refined");
    expect(result.plan.days[1]).toEqual(dayTwoBefore);
  });

  it("attaches a near-term forecast to dated days", async () => {
    const startDate = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const plan = await tripOrchestrator.generate({ destination: "Paris", numberOfDays: 2, startDate, interests: ["food"] });
    expect(plan.days.every((day) => Boolean(day.weather))).toBe(true);
    expect(plan.days[0].weather?.source).toBe("forecast");
  });

  it("falls back to climate normals for far-future trips", async () => {
    const startDate = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);
    const plan = await tripOrchestrator.generate({ destination: "Paris", numberOfDays: 1, startDate, interests: ["food"] });
    expect(plan.days[0].weather?.source).toBe("climate_normal");
  });

  it("omits weather when the trip has no dates", async () => {
    const plan = await tripOrchestrator.generate({ destination: "Paris", numberOfDays: 1, interests: ["food"] });
    expect(plan.days[0].weather).toBeUndefined();
  });

  it("recheck surfaces a weather replan warning for a stormy outdoor anchor", async () => {
    const startDate = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
    const plan = await tripOrchestrator.generate({ destination: "Reykjavik", numberOfDays: 1, startDate, interests: ["nature"] });
    const day = plan.days[0];
    const stormyPlan = {
      ...plan,
      days: [
        {
          ...day,
          stops: [{ ...day.stops[0], id: "hike", name: "Glacier Hike", category: "Mountain hiking trail", estimatedDurationMinutes: 300, coordinates: { lat: 64.1, lng: -21.9 } }],
          weather: { source: "forecast", highC: 6, lowC: 1, precipProbability: 0.95, windKt: 25, condition: "storm" }
        }
      ]
    };
    const rechecked = await tripOrchestrator.recheck(stormyPlan);
    expect(rechecked.days[0].warnings.some((w) => w.code === "WEATHER_REPLAN_NEEDED")).toBe(true);
    expect(rechecked.days[0].weatherSuitability?.[0].score).toBeLessThan(0.25);
  });

  it("rainProofDay reworks a day whose outdoor stop has poor weather odds", async () => {
    const plan = await tripOrchestrator.generate({ destination: "Paris", numberOfDays: 2, interests: ["food"] });
    const day = plan.days[0];
    const poorWeatherPlan = {
      ...plan,
      days: plan.days.map((candidate, index) =>
        index === 0
          ? {
              ...day,
              weatherSuitability: [
                { stopId: day.stops[0].id, stopName: day.stops[0].name, activity: "hike", score: 0.12, basis: "forecast", message: "Storms likely." }
              ]
            }
          : candidate
      )
    };
    const reworked = await tripOrchestrator.rainProofDay(poorWeatherPlan, 1);
    // The mock LLM marks a refined day's title; day two is untouched.
    expect(reworked.days[0].title).toContain("refined");
    expect(reworked.days[1].title).not.toContain("refined");
  });

  it("rainProofDay is a no-op (no LLM call) when nothing is weather-doomed", async () => {
    const plan = await tripOrchestrator.generate({ destination: "Paris", numberOfDays: 2, interests: ["food"] });
    const reworked = await tripOrchestrator.rainProofDay(plan, 1);
    expect(reworked.days[0].title).toBe(plan.days[0].title);
    expect(reworked.days[0].title).not.toContain("refined");
  });

  it("refreshWeather upgrades a climate-normal day that has entered the forecast window", async () => {
    const startDate = new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10);
    const plan = await tripOrchestrator.generate({ destination: "Paris", numberOfDays: 1, startDate, interests: ["food"] });
    // Simulate a plan whose stored weather is a stale seasonal estimate plus an
    // old weather warning, as if it had been planned months ahead.
    const stalePlan = {
      ...plan,
      days: plan.days.map((day) => ({
        ...day,
        weather: { source: "climate_normal" as const, highC: 20, lowC: 12, precipProbability: 0.3, windKt: 10, condition: "clouds" as const },
        warnings: [...day.warnings, { severity: "warning" as const, code: "WEATHER_UNSUITABLE", message: "stale seasonal estimate" }]
      }))
    };
    const result = await tripOrchestrator.refreshWeather(stalePlan);
    expect(result.changedDays).toEqual([1]);
    expect(result.plan.days[0].weather?.source).toBe("forecast");
    // The stale weather warning is replaced by the fresh evaluation, not stacked.
    expect(result.plan.days[0].warnings.some((w) => w.message === "stale seasonal estimate")).toBe(false);
    expect(Array.isArray(result.newlyAtRiskDays)).toBe(true);
  });

  it("refreshWeather is a no-op for far-future days still outside the forecast window", async () => {
    const startDate = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
    const plan = await tripOrchestrator.generate({ destination: "Paris", numberOfDays: 1, startDate, interests: ["food"] });
    const result = await tripOrchestrator.refreshWeather(plan);
    expect(result.changedDays).toEqual([]);
    expect(result.plan.days[0].weather?.source).toBe("climate_normal");
  });
});
