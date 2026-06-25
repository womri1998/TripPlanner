import { ActivityType, DayWeather, ItineraryDay, Stop, Warning, WeatherCondition, WeatherSuitability } from "./schemas";
import { inferActivityType } from "./activityTypes";

/**
 * Deterministic weather feasibility. Given a day's weather (a real forecast, or
 * monthly climate normals when the trip is still weeks/months out) this scores
 * each weather-sensitive stop into a 0..1 "chance it's actually doable" and
 * decides — by fixed rules, no AI — whether that warrants a badge, a warning, or
 * an automatic re-plan. Pure and SDK-free so it unit-tests like constraintEngine.
 */

/** The conditions an outdoor activity needs. Absent fields are "don't care". */
export type WeatherProfile = {
  /** Short verb/noun used in messages, e.g. "hike", "kitesurf". */
  label: string;
  /** Comfortable/safe temperature band, °C. min guards cold/ice, max guards heat. */
  tempC?: { min?: number; max?: number };
  /** Workable wind band, knots. min = needs at least this, max = unsafe above. */
  windKt?: { min?: number; max?: number };
  /** Tolerated chance of precipitation before the day degrades, 0..1. */
  maxPrecipProb?: number;
  /** Needs lying snow (skiing, snowshoeing). */
  requiresSnow?: boolean;
  /** Conditions that rule the activity out outright. */
  disqualify?: WeatherCondition[];
  /** Months (1–12) the venue is typically closed (e.g. iced-over alpine trails). */
  seasonalClosures?: number[];
};

/** What weather implies we should do about a stop, cheapest action first. */
export type WeatherAction = "badge" | "info" | "soft_warning" | "hard_replan";

/** Suitability score bands. Exported so the policy stays tunable and testable. */
export const SUITABILITY_BANDS = { good: 0.7, fair: 0.4, hardReplan: 0.25 } as const;

/**
 * Specific-activity profiles, matched against a stop's category + name (most
 * specific first, like inferActivityType). These carry the real domain knowledge:
 * a kite needs wind, an alpine trail ices over, a balloon needs calm air.
 */
const SPECIFIC_PROFILES: Array<{ match: RegExp; profile: WeatherProfile }> = [
  { match: /kite ?surf|kite ?board|windsurf/, profile: { label: "kitesurf", windKt: { min: 12, max: 28 }, maxPrecipProb: 0.5, disqualify: ["storm"] } },
  { match: /paraglid|hang ?glid|hot ?air balloon|\bballoon ride\b/, profile: { label: "fly", windKt: { max: 10 }, maxPrecipProb: 0.2, disqualify: ["storm", "rain"] } },
  { match: /\bski\b|skiing|snowboard|snowshoe|sledding|toboggan/, profile: { label: "ski", tempC: { max: 3 }, requiresSnow: true, disqualify: ["storm"] } },
  { match: /alpine|summit|glacier|\bvia ferrata\b|high-altitude|mountaineer/, profile: { label: "the alpine route", tempC: { min: 0 }, maxPrecipProb: 0.4, disqualify: ["snow", "storm"], seasonalClosures: [12, 1, 2, 3] } },
  { match: /hiking|\bhike\b|\btrek\b|trail|trekking/, profile: { label: "hike", tempC: { min: -2, max: 34 }, maxPrecipProb: 0.5, disqualify: ["storm"] } },
  { match: /beach|swim|snorkel|sunbath|\blido\b/, profile: { label: "beach time", tempC: { min: 22 }, windKt: { max: 18 }, maxPrecipProb: 0.3, disqualify: ["storm"] } },
  { match: /\bsurf\b|surfing/, profile: { label: "surf", windKt: { max: 22 }, maxPrecipProb: 0.7, disqualify: ["storm"] } },
  { match: /\bdive\b|diving|scuba/, profile: { label: "dive", windKt: { max: 18 }, maxPrecipProb: 0.6, disqualify: ["storm"] } },
  { match: /kayak|canoe|\braft|paddle|\bsup\b|stand ?up paddle/, profile: { label: "paddle", windKt: { max: 20 }, maxPrecipProb: 0.5, disqualify: ["storm"] } },
  { match: /sail|\byacht\b|catamaran/, profile: { label: "sail", windKt: { min: 6, max: 25 }, maxPrecipProb: 0.5, disqualify: ["storm"] } },
  { match: /cycl|\bbike ride\b|\bbiking\b|mountain bik/, profile: { label: "cycle", tempC: { min: 2, max: 35 }, maxPrecipProb: 0.4, disqualify: ["storm"] } },
  { match: /theme park|amusement|water ?park|zipline|safari|outdoor adventure/, profile: { label: "the day out", maxPrecipProb: 0.45, disqualify: ["storm"] } }
];

/** Coarse fall-backs by activity type when no specific profile matches. */
const DEFAULT_PROFILES: Partial<Record<ActivityType, WeatherProfile>> = {
  nature: { label: "the outdoor visit", tempC: { min: -5, max: 37 }, maxPrecipProb: 0.5, disqualify: ["storm"] },
  sports: { label: "the activity", tempC: { min: -2, max: 36 }, maxPrecipProb: 0.4, disqualify: ["storm"] },
  sightseeing: { label: "sightseeing", tempC: { max: 38 }, maxPrecipProb: 0.6, disqualify: ["storm"] }
};

/** Activity types that happen indoors / under cover — never weather-gated. */
const INDOOR_TYPES = new Set<ActivityType>(["food", "culture", "shopping", "nightlife", "lodging", "transport", "other", "relaxation", "experience"]);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Abramowitz & Stegun 7.1.26 error function, good to ~1e-7. */
const erf = (x: number): number => {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
};

/** P(value <= x) for a normal with the given mean/std. */
const normalCdf = (x: number, mean: number, std: number): number => 0.5 * (1 + erf((x - mean) / (std * Math.SQRT2)));

/**
 * Assumed daily spread around the central estimate. A forecast is nearly a point
 * value (small spread); a climate normal is a monthly average, so any given day
 * can stray a lot (wide spread) — which is exactly why a normal yields a
 * probability ("70% of days have workable wind") rather than a yes/no.
 */
const SPREAD = {
  forecast: { tempC: 2, windKt: 3 },
  climate_normal: { tempC: 4.5, windKt: 6 }
} as const;

/** The weather profile for a stop, or null if it's indoor / weather-insensitive. */
export const profileForStop = (stop: Stop): WeatherProfile | null => {
  const text = `${stop.category} ${stop.name}`.toLowerCase();
  for (const { match, profile } of SPECIFIC_PROFILES) {
    if (match.test(text)) return profile;
  }
  const type = stop.activityType ?? inferActivityType(stop.category, stop.name);
  if (INDOOR_TYPES.has(type)) return null;
  return DEFAULT_PROFILES[type] ?? null;
};

export const isWeatherSensitive = (stop: Stop): boolean => profileForStop(stop) !== null;

const monthOf = (date?: string): number | undefined => {
  if (!date) return undefined;
  const month = Number(date.slice(5, 7));
  return month >= 1 && month <= 12 ? month : undefined;
};

const factorForCondition = (condition: WeatherCondition): NonNullable<WeatherSuitability["limitingFactor"]> =>
  condition === "extreme_heat" ? "heat" : condition === "extreme_cold" ? "cold" : condition === "snow" ? "snow" : condition === "rain" ? "rain" : "storm";

/**
 * Score one stop against the day's weather. Each relevant condition contributes a
 * probability in 0..1; the overall score is their product, and the lowest
 * contributor is reported as the limiting factor for a human-readable message.
 */
export const scoreSuitability = (stop: Stop, profile: WeatherProfile, weather: DayWeather, month?: number): WeatherSuitability => {
  const std = SPREAD[weather.source];
  let score = 1;
  let limiting: WeatherSuitability["limitingFactor"] | undefined;
  let limScore = 1.01;
  const consider = (componentScore: number, factor: NonNullable<WeatherSuitability["limitingFactor"]>): void => {
    score *= componentScore;
    if (componentScore < limScore) {
      limScore = componentScore;
      limiting = factor;
    }
  };

  const closed = Boolean(month && profile.seasonalClosures?.includes(month));
  if (closed) consider(0.05, "closed");
  if (profile.tempC?.min !== undefined) consider(1 - normalCdf(profile.tempC.min, weather.lowC, std.tempC), weather.lowC < 0 ? "ice" : "cold");
  if (profile.tempC?.max !== undefined) consider(normalCdf(profile.tempC.max, weather.highC, std.tempC), "heat");
  if (profile.windKt && weather.windKt !== undefined) {
    const below = profile.windKt.min !== undefined ? normalCdf(profile.windKt.min, weather.windKt, std.windKt) : 0;
    const above = profile.windKt.max !== undefined ? 1 - normalCdf(profile.windKt.max, weather.windKt, std.windKt) : 0;
    consider(clamp01(1 - below - above), below >= above ? "wind_low" : "wind_high");
  }
  if (profile.maxPrecipProb !== undefined) {
    const tol = profile.maxPrecipProb;
    const precipScore = weather.precipProbability <= tol ? 1 : clamp01((1 - weather.precipProbability) / (1 - tol));
    consider(precipScore, "rain");
  }
  if (profile.requiresSnow) consider(weather.snowLikely ? 0.9 : 0.15, "snow");
  if (profile.disqualify?.includes(weather.condition)) consider(0.1, factorForCondition(weather.condition));

  // A seasonal closure is the actionable headline even if a temperature factor
  // scored marginally lower — the venue being shut that month is what matters.
  if (closed) limiting = "closed";
  score = clamp01(score);
  // A forecast is never a certainty — it can still shift before the day arrives —
  // so cap it short of 100% to keep the displayed odds honest.
  if (weather.source === "forecast") score = Math.min(score, 0.95);
  score = round2(score);
  const pct = Math.round(score * 100);
  const basisWord = weather.source === "forecast" ? "forecast" : month ? `typical for ${MONTHS[month - 1]}` : "seasonal average";
  const label = profile.label;
  const message = score >= SUITABILITY_BANDS.good
    ? `About ${pct}% chance of good conditions for ${label} (${basisWord}).`
    : messageFor(limiting, pct, label, basisWord, month);

  return { stopId: stop.id, stopName: stop.name, activity: label, score, basis: weather.source, limitingFactor: score >= SUITABILITY_BANDS.good ? undefined : limiting, message };
};

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const messageFor = (
  limiting: WeatherSuitability["limitingFactor"],
  pct: number,
  label: string,
  basisWord: string,
  month?: number
): string => {
  switch (limiting) {
    case "closed":
      return `${cap(label)} is usually closed${month ? ` in ${MONTHS[month - 1]}` : ""} (seasonal).`;
    case "ice":
      return `Likely cold enough to ice over — about ${pct}% chance ${label} is clear (${basisWord}).`;
    case "cold":
      return `Often too cold for ${label} — about ${pct}% chance it's comfortable (${basisWord}).`;
    case "heat":
      return `Likely very hot — about ${pct}% chance ${label} is comfortable (${basisWord}).`;
    case "wind_low":
      return `Often too little wind for ${label} — about ${pct}% chance of workable conditions (${basisWord}).`;
    case "wind_high":
      return `Frequently too windy for ${label} — about ${pct}% chance it's safe (${basisWord}).`;
    case "snow":
      return `${cap(label)} needs snow that's unlikely now — about ${pct}% chance (${basisWord}).`;
    case "storm":
      return `Storms likely — about ${pct}% chance ${label} is safe (${basisWord}).`;
    case "rain":
    default:
      return `About ${pct}% chance it's dry enough for ${label} (${basisWord}).`;
  }
};

/**
 * The policy gate. Auto re-plan (an LLM call) is reserved for the case that
 * actually matters to the traveller: a forecast-grade (not months-out average)
 * read that the day's anchor outdoor activity is very likely a write-off.
 * Everything milder is a badge or a warning the user stays in control of.
 */
export const classifyWeatherAction = (suitability: WeatherSuitability, opts: { isAnchor: boolean }): WeatherAction => {
  if (suitability.score >= SUITABILITY_BANDS.good) return "badge";
  if (suitability.score >= SUITABILITY_BANDS.fair) return "info";
  if (suitability.basis === "forecast" && opts.isAnchor && suitability.score < SUITABILITY_BANDS.hardReplan) return "hard_replan";
  return "soft_warning";
};

export type DayWeatherAssessment = {
  suitabilities: WeatherSuitability[];
  warnings: Warning[];
  /** Stops the policy says should be auto-replanned (drives the LLM repair pass). */
  hardReplanStopIds: string[];
};

/**
 * Score every weather-sensitive stop on a day and turn the policy decisions into
 * the warnings/suitabilities the rest of the app already knows how to render. The
 * "anchor" — the longest outdoor stop — is the only one eligible for an automatic
 * re-plan, so a quick optional walk isn't treated like a marquee hike.
 */
export const assessDayWeather = (day: ItineraryDay, weather: DayWeather): DayWeatherAssessment => {
  const month = monthOf(day.date);
  const sensitive = day.stops
    .map((stop) => ({ stop, profile: profileForStop(stop) }))
    .filter((entry): entry is { stop: Stop; profile: WeatherProfile } => entry.profile !== null);

  const anchorId = sensitive
    .slice()
    .sort((a, b) => b.stop.estimatedDurationMinutes - a.stop.estimatedDurationMinutes)[0]?.stop.id;

  const suitabilities: WeatherSuitability[] = [];
  const warnings: Warning[] = [];
  const hardReplanStopIds: string[] = [];

  for (const { stop, profile } of sensitive) {
    const suitability = scoreSuitability(stop, profile, weather, month);
    suitabilities.push(suitability);
    const action = classifyWeatherAction(suitability, { isAnchor: stop.id === anchorId });
    if (action === "info") {
      warnings.push({ severity: "info", code: "WEATHER_VARIABLE", message: suitability.message, suggestedFix: "Keep an indoor backup in mind." });
    } else if (action === "soft_warning") {
      warnings.push({ severity: "warning", code: "WEATHER_UNSUITABLE", message: suitability.message, suggestedFix: "Consider an indoor alternative or a different day." });
    } else if (action === "hard_replan") {
      warnings.push({ severity: "critical", code: "WEATHER_REPLAN_NEEDED", message: suitability.message, suggestedFix: "Swap for an indoor plan or move it to a clearer day." });
      hardReplanStopIds.push(stop.id);
    }
  }

  return { suitabilities, warnings, hardReplanStopIds };
};
