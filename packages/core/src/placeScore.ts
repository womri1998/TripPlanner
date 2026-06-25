import { z } from "zod";
import { ActivityType } from "./schemas";
import { inferActivityType } from "./activityTypes";
import { ScoredMetric, metricLevel } from "./metrics";

/**
 * Per-place scoring for the Explore page.
 *
 * Unlike the day/trip difficulty model in metrics.ts (where every dimension means
 * "more = harder" and feeds route comparisons), a place carries a **fun** score
 * where more = better. To avoid corrupting the difficulty diff model, fun lives
 * only here on PlaceScore and is never added to the MetricDimension union.
 *
 * physical and cost reuse the same 0-100 / level language so the UI can draw
 * identical bars next to the difficulty ones. All functions are pure.
 */

export const scoredMetricSchema = z.object({
  score: z.number().int().min(0).max(100),
  level: z.enum(["low", "moderate", "high", "intense"])
});

export const placeScoreSchema = z.object({
  /** 0-100, higher = more rewarding/enjoyable. */
  fun: scoredMetricSchema,
  /** 0-100, higher = more physically demanding. */
  physical: scoredMetricSchema,
  /** 0-100, higher = more expensive. */
  cost: scoredMetricSchema,
  /** Rough per-person money estimate in generic (USD-ish) units. */
  costEstimate: z.number().nonnegative()
});

export type PlaceScore = z.infer<typeof placeScoreSchema>;

export type ScorablePlace = {
  activityType?: ActivityType;
  category?: string;
  name?: string;
  rating?: number;
  userRatingCount?: number;
  costLevel?: "free" | "low" | "medium" | "high" | "unknown";
  priceLevel?: string;
  estimatedDurationMinutes?: number;
};

const clamp100 = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));
const toScored = (raw: number): ScoredMetric => {
  const score = clamp100(raw);
  return { score, level: metricLevel(score) };
};

/** How enjoyable a *kind* of place tends to be, before rating/popularity. */
const FUN_AFFINITY: Record<ActivityType, number> = {
  experience: 1,
  nightlife: 0.95,
  nature: 0.92,
  sports: 0.88,
  food: 0.85,
  sightseeing: 0.85,
  culture: 0.8,
  relaxation: 0.78,
  shopping: 0.7,
  other: 0.6,
  transport: 0.25,
  lodging: 0.25
};

/** Baseline bodily effort by kind of place. */
const PHYSICAL_BASE: Record<ActivityType, number> = {
  sports: 80,
  nature: 65,
  sightseeing: 55,
  experience: 50,
  culture: 40,
  shopping: 38,
  nightlife: 32,
  food: 20,
  relaxation: 15,
  other: 30,
  transport: 10,
  lodging: 5
};

/** Mirror of the cost ladder used elsewhere (estimates.ts), in USD-ish units. */
const COST_LEVEL_USD: Record<string, number> = { free: 0, low: 7, medium: 16, high: 40, unknown: 12 };
const COST_SATURATION_USD = 40;

/** Normalise Google's PRICE_LEVEL_* (or a plain bucket) to our cost level. */
export const normalizeCostLevel = (
  priceLevel?: string,
  costLevel?: ScorablePlace["costLevel"]
): ScorablePlace["costLevel"] => {
  if (costLevel && costLevel !== "unknown") return costLevel;
  switch ((priceLevel ?? "").toUpperCase()) {
    case "PRICE_LEVEL_FREE":
    case "FREE":
      return "free";
    case "PRICE_LEVEL_INEXPENSIVE":
    case "INEXPENSIVE":
      return "low";
    case "PRICE_LEVEL_MODERATE":
    case "MODERATE":
      return "medium";
    case "PRICE_LEVEL_EXPENSIVE":
    case "PRICE_LEVEL_VERY_EXPENSIVE":
    case "EXPENSIVE":
    case "VERY_EXPENSIVE":
      return "high";
    default:
      return costLevel ?? "unknown";
  }
};

/** True when any of the traveller's interests matches this place's type/name. */
const matchesInterest = (place: ScorablePlace, type: ActivityType, interests: string[]): boolean => {
  if (interests.length === 0) return false;
  const haystack = `${type} ${place.category ?? ""} ${place.name ?? ""}`.toLowerCase();
  return interests.some((interest) => {
    const needle = interest.trim().toLowerCase();
    return needle.length >= 3 && haystack.includes(needle);
  });
};

export const scorePlace = (place: ScorablePlace, opts: { interests?: string[] } = {}): PlaceScore => {
  const type = place.activityType ?? inferActivityType(place.category ?? "", place.name ?? "");
  const interests = opts.interests ?? [];

  // --- Fun: rating × popularity × kind, nudged by interest match. ----------
  const ratingScore = typeof place.rating === "number" ? (place.rating / 5) * 100 : 60;
  const reviews = place.userRatingCount ?? 0;
  const popularityNorm = Math.min(1, Math.log10(reviews + 1) / Math.log10(5000));
  const popularityMult = 0.55 + 0.45 * popularityNorm; // few reviews shouldn't zero a gem
  const interestBoost = matchesInterest(place, type, interests) ? 12 : 0;
  const fun = toScored(ratingScore * popularityMult * FUN_AFFINITY[type] + interestBoost);

  // --- Physical: kind baseline + time on foot/standing. --------------------
  const durationComp = Math.min(20, (place.estimatedDurationMinutes ?? 60) / 12);
  const physical = toScored(PHYSICAL_BASE[type] + durationComp);

  // --- Cost: from the (normalised) price bucket. ---------------------------
  const level = normalizeCostLevel(place.priceLevel, place.costLevel);
  const costEstimate = COST_LEVEL_USD[level ?? "unknown"] ?? COST_LEVEL_USD.unknown;
  const cost = toScored((costEstimate / COST_SATURATION_USD) * 100);

  return { fun, physical, cost, costEstimate };
};
