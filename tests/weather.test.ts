import { describe, expect, it } from "vitest";
import {
  assessDayWeather,
  classifyWeatherAction,
  isWeatherSensitive,
  profileForStop,
  scoreSuitability
} from "@tripplanner/core/weather";
import { DayWeather, ItineraryDay, Stop, WeatherSuitability } from "@tripplanner/core/schemas";
import { MockWeatherProvider } from "../src/tools/providers/mockWeatherProvider";

const mkStop = (overrides: Partial<Stop> = {}): Stop => ({
  id: "stop",
  name: "Stop",
  category: "sight",
  description: "",
  estimatedDurationMinutes: 120,
  reviews: [],
  photos: [],
  sourceRefs: [],
  warnings: [],
  ...overrides
});

const mkWeather = (overrides: Partial<DayWeather> = {}): DayWeather => ({
  source: "forecast",
  highC: 22,
  lowC: 14,
  precipProbability: 0.1,
  windKt: 10,
  condition: "clear",
  ...overrides
});

const mkDay = (stops: Stop[], overrides: Partial<ItineraryDay> = {}): ItineraryDay => ({
  dayNumber: 1,
  title: "Day 1",
  summary: "",
  stops,
  routeSegments: [],
  meals: [],
  mealSlots: [],
  totalActivityMinutes: 0,
  totalTransitMinutes: 0,
  warnings: [],
  weatherSuitability: [],
  ...overrides
});

describe("profileForStop", () => {
  it("treats indoor activities as weather-insensitive", () => {
    expect(profileForStop(mkStop({ category: "Museum", name: "City Museum" }))).toBeNull();
    expect(isWeatherSensitive(mkStop({ category: "Ramen restaurant" }))).toBe(false);
  });

  it("matches specific outdoor activities", () => {
    expect(profileForStop(mkStop({ category: "Kitesurfing lesson" }))?.label).toBe("kitesurf");
    expect(profileForStop(mkStop({ category: "Alpine summit trail" }))?.seasonalClosures).toContain(1);
    expect(isWeatherSensitive(mkStop({ category: "Coastal hike" }))).toBe(true);
  });
});

describe("scoreSuitability", () => {
  it("scores a clear-weather hike as highly doable", () => {
    const profile = profileForStop(mkStop({ category: "Coastal hike" }))!;
    const result = scoreSuitability(mkStop({ category: "Coastal hike" }), profile, mkWeather(), 6);
    expect(result.score).toBeGreaterThan(0.7);
    expect(result.limitingFactor).toBeUndefined();
  });

  it("flags an iced-over alpine trail in winter via seasonal closure", () => {
    const stop = mkStop({ category: "Alpine summit trail" });
    const result = scoreSuitability(stop, profileForStop(stop)!, mkWeather({ source: "climate_normal", highC: -2, lowC: -9, condition: "snow", snowLikely: true }), 1);
    expect(result.score).toBeLessThan(0.25);
    expect(result.limitingFactor).toBe("closed");
    expect(result.basis).toBe("climate_normal");
  });

  it("kitesurf needs wind: low wind tanks the score and reports wind_low", () => {
    const stop = mkStop({ category: "Kitesurfing session" });
    const calm = scoreSuitability(stop, profileForStop(stop)!, mkWeather({ windKt: 3 }), 7);
    expect(calm.score).toBeLessThan(0.4);
    expect(calm.limitingFactor).toBe("wind_low");

    const good = scoreSuitability(stop, profileForStop(stop)!, mkWeather({ windKt: 18 }), 7);
    expect(good.score).toBeGreaterThan(calm.score);
  });

  it("rainy forecast lowers an outdoor score and blames rain", () => {
    const stop = mkStop({ category: "Nature reserve walk", activityType: "nature" });
    const result = scoreSuitability(stop, profileForStop(stop)!, mkWeather({ precipProbability: 0.9, condition: "rain" }), 6);
    expect(result.score).toBeLessThan(0.5);
    expect(result.limitingFactor).toBe("rain");
  });
});

describe("classifyWeatherAction", () => {
  const mk = (score: number, basis: DayWeather["source"]): WeatherSuitability => ({ stopId: "1", activity: "hike", score, basis, message: "" });

  it("good odds → badge only, no warning", () => {
    expect(classifyWeatherAction(mk(0.85, "forecast"), { isAnchor: true })).toBe("badge");
  });

  it("middling odds → info", () => {
    expect(classifyWeatherAction(mk(0.55, "climate_normal"), { isAnchor: true })).toBe("info");
  });

  it("poor odds on climate normals never auto-replan (only soft warning)", () => {
    expect(classifyWeatherAction(mk(0.1, "climate_normal"), { isAnchor: true })).toBe("soft_warning");
  });

  it("poor odds on a forecast for the anchor activity → hard replan", () => {
    expect(classifyWeatherAction(mk(0.1, "forecast"), { isAnchor: true })).toBe("hard_replan");
  });

  it("poor forecast but not the anchor → soft warning, no LLM", () => {
    expect(classifyWeatherAction(mk(0.1, "forecast"), { isAnchor: false })).toBe("soft_warning");
  });
});

describe("assessDayWeather", () => {
  it("only the longest outdoor stop is eligible for a hard replan", () => {
    const day = mkDay(
      [
        mkStop({ id: "anchor", category: "Mountain hike", estimatedDurationMinutes: 300 }),
        mkStop({ id: "short", category: "Garden stroll", activityType: "nature", estimatedDurationMinutes: 30 }),
        mkStop({ id: "indoor", category: "Museum", estimatedDurationMinutes: 90 })
      ],
      { date: "2026-07-04" }
    );
    const { suitabilities, hardReplanStopIds, warnings } = assessDayWeather(day, mkWeather({ precipProbability: 0.95, condition: "storm" }));
    expect(suitabilities.map((s) => s.stopId).sort()).toEqual(["anchor", "short"]);
    expect(hardReplanStopIds).toEqual(["anchor"]);
    expect(warnings.some((w) => w.code === "WEATHER_REPLAN_NEEDED")).toBe(true);
  });

  it("indoor-only days produce no weather warnings", () => {
    const day = mkDay([mkStop({ id: "1", category: "Art gallery" }), mkStop({ id: "2", category: "Sushi bar" })], { date: "2026-02-01" });
    const result = assessDayWeather(day, mkWeather({ condition: "rain", precipProbability: 0.9 }));
    expect(result.suitabilities).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });
});

describe("MockWeatherProvider", () => {
  it("returns deterministic, schema-valid weather", async () => {
    const provider = new MockWeatherProvider();
    const a = await provider.forecast({ lat: 35.6, lng: 139.7 }, "2026-08-01");
    const b = await provider.forecast({ lat: 35.6, lng: 139.7 }, "2026-08-01");
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.data).toEqual(b.data);
  });

  it("uses climate normals for far-future dates and forecasts for near ones", async () => {
    const provider = new MockWeatherProvider();
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const far = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);
    const near = await provider.forecast({ lat: 46.8, lng: 8.2 }, soon);
    const distant = await provider.forecast({ lat: 46.8, lng: 8.2 }, far);
    expect(near.ok && near.data.source).toBe("forecast");
    expect(distant.ok && distant.data.source).toBe("climate_normal");
  });
});
