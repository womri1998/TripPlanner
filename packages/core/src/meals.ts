import { MealHistoryEntry, MealOption, MealType, Money } from "./schemas";

/**
 * Meal recommender. Given a pool of candidate restaurants and the traveller's
 * context, it ranks options on a cross of: what they like (food preferences +
 * cross-trip taste history), the variety they want, their budget, the place's
 * rating, and the expected wait at that time of day (busy hours cost more).
 *
 * Pure and SDK-free so it runs at build time (fixtures), in the orchestrator
 * (generated trips), or client-side for live re-ranking.
 */

export type PriceTier = "low" | "medium" | "high";

export type MealCandidate = {
  name: string;
  cuisine: string;
  /** Display price per person. */
  price?: Money;
  priceTier?: PriceTier;
  rating?: number;
  /** 0..1 popularity; higher means busier/longer queues at peak. */
  popularity?: number;
  websiteUri?: string;
};

export type MealContext = {
  mealType: MealType;
  /** "HH:MM" the slot is expected to happen. */
  time?: string;
  foodPreferences: string[];
  budgetLevel?: "low" | "medium" | "high";
  mealHistory: MealHistoryEntry[];
  /** 0 = favourites, 1 = maximise variety. */
  variety: number;
  /** Cuisines already chosen earlier in this trip, for in-trip variance. */
  recentCuisines: string[];
};

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const TIER_INDEX: Record<PriceTier, number> = { low: 0, medium: 1, high: 2 };
const tierIndex = (tier?: PriceTier): number => (tier ? TIER_INDEX[tier] : 1);

const toMinutes = (time?: string): number | null => {
  if (!time) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

export const isBusyTime = (mealType: MealType, time?: string): boolean => {
  const minutes = toMinutes(time);
  if (minutes === null) return mealType === "lunch" || mealType === "dinner";
  if (mealType === "lunch") return minutes >= 720 && minutes <= 810; // 12:00–13:30
  if (mealType === "dinner") return minutes >= 1140 && minutes <= 1230; // 19:00–20:30
  if (mealType === "breakfast") return minutes >= 450 && minutes <= 540; // 07:30–09:00
  return false;
};

const firstWord = (value: string): string => value.toLowerCase().split(/[\s/&,]+/)[0] ?? "";

const sameCuisine = (a: string, b: string): boolean => {
  const x = firstWord(a);
  const y = firstWord(b);
  return Boolean(x) && (x === y || a.toLowerCase().includes(y) || b.toLowerCase().includes(x));
};

const matchesPreferences = (cuisine: string, prefs: string[]): boolean =>
  prefs.some((pref) => sameCuisine(cuisine, pref));

export const estimateWaitMinutes = (candidate: MealCandidate, context: MealContext): number => {
  const busy = isBusyTime(context.mealType, context.time);
  const popularity = clamp01(candidate.popularity ?? (candidate.rating ? (candidate.rating - 3) / 2 : 0.4));
  const base = busy ? 32 : 8;
  const cheapBump = candidate.priceTier === "low" ? 6 : 0;
  return Math.max(0, Math.round(base * popularity + cheapBump));
};

export const recommendMeals = (
  candidates: MealCandidate[],
  context: MealContext,
  limit = 3
): MealOption[] => {
  const scored = candidates.map((candidate) => {
    const reasons: string[] = [];
    let score = 50;

    if (matchesPreferences(candidate.cuisine, context.foodPreferences)) {
      score += 26;
      reasons.push(`matches your ${firstWord(candidate.cuisine)} pick`);
    }

    const liked = context.mealHistory.find((entry) => sameCuisine(candidate.cuisine, entry.cuisine));
    if (liked) score += (liked.likedness - 0.5) * 24;

    const repeated = context.recentCuisines.some((cuisine) => sameCuisine(cuisine, candidate.cuisine));
    if (repeated) {
      score -= 12 + 22 * context.variety;
    } else if (context.variety > 0.5 && !liked) {
      score += 10 * context.variety;
      reasons.push("something new");
    }

    if (context.budgetLevel) {
      const distance = Math.abs(tierIndex(candidate.priceTier) - tierIndex(context.budgetLevel));
      score -= distance * 13;
      if (distance === 0) reasons.push("on budget");
    }

    score += ((candidate.rating ?? 3.9) - 3.5) * 10;
    if ((candidate.rating ?? 0) >= 4.4) reasons.push(`top-rated ${candidate.rating?.toFixed(1)}`);

    const wait = estimateWaitMinutes(candidate, context);
    score -= wait * 0.7;
    if (wait >= 20) reasons.push(`~${wait} min wait at peak`);
    else if (wait <= 8 && isBusyTime(context.mealType, context.time)) reasons.push("little wait");

    return { candidate, score, wait, reasons };
  });

  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map(({ candidate, wait, reasons }, index) => {
    const reason = reasons.length ? reasons.join(" · ").replace(/^./, (c) => c.toUpperCase()) : "Solid local pick";
    const option: MealOption = {
      name: candidate.name,
      cuisine: candidate.cuisine,
      estimatedCost: candidate.price,
      rating: candidate.rating,
      estimatedWaitMinutes: wait,
      reason,
      websiteUri: candidate.websiteUri,
      recommended: index === 0
    };
    return option;
  });
};
