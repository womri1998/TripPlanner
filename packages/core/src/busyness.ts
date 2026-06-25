import { ActivityType } from "./schemas";

/**
 * Typical-busyness model.
 *
 * Google computes "Popular times" and live busyness, but does NOT expose them
 * through the Places API — only the Maps UI shows them. So this is an honest,
 * transparent estimate of how busy a *kind* of place tends to be at a given hour
 * (a smooth curve of peaks per activity type), explicitly labeled "typical" so
 * it is never mistaken for live data. A real foot-traffic provider (e.g.
 * BestTime.app, key-gated) can later return `source: "live"` numbers through the
 * same shape.
 */

export type BusynessLevel = "quiet" | "steady" | "busy" | "packed";

export type Busyness = {
  /** 0..100 estimated crowding. */
  score: number;
  level: BusynessLevel;
  label: string;
  source: "typical" | "live";
};

type Peak = { center: number; weight: number };

const PROFILES: Record<ActivityType, { base: number; peaks: Peak[] }> = {
  food: { base: 10, peaks: [{ center: 13, weight: 60 }, { center: 20, weight: 72 }] },
  sightseeing: { base: 15, peaks: [{ center: 11, weight: 52 }, { center: 15, weight: 56 }] },
  culture: { base: 15, peaks: [{ center: 11, weight: 48 }, { center: 14, weight: 52 }] },
  nature: { base: 10, peaks: [{ center: 11, weight: 34 }, { center: 15, weight: 36 }] },
  shopping: { base: 15, peaks: [{ center: 13, weight: 42 }, { center: 17, weight: 56 }] },
  nightlife: { base: 6, peaks: [{ center: 22.5, weight: 78 }] },
  experience: { base: 15, peaks: [{ center: 11, weight: 46 }, { center: 15, weight: 46 }] },
  relaxation: { base: 10, peaks: [{ center: 12, weight: 24 }, { center: 16, weight: 26 }] },
  sports: { base: 12, peaks: [{ center: 10, weight: 40 }, { center: 16, weight: 46 }] },
  transport: { base: 20, peaks: [{ center: 8, weight: 48 }, { center: 18, weight: 52 }] },
  lodging: { base: 10, peaks: [{ center: 15, weight: 30 }] },
  other: { base: 15, peaks: [{ center: 12, weight: 36 }] }
};

const SIGMA = 1.8;

export const busynessLevel = (score: number): BusynessLevel =>
  score < 30 ? "quiet" : score < 58 ? "steady" : score < 82 ? "busy" : "packed";

const LEVEL_LABEL: Record<BusynessLevel, string> = {
  quiet: "Usually quiet",
  steady: "Steady",
  busy: "Usually busy",
  packed: "Usually packed"
};

/** Parse "HH:MM" into a fractional hour (0..24), or null. */
export const parseHour = (hhmm?: string): number | null => {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hour = Number(match[1]) + Number(match[2]) / 60;
  return hour >= 0 && hour < 24 ? hour : null;
};

/**
 * Estimated typical busyness for an activity type at a time of day. Returns null
 * when no time is known (we don't guess a crowd level without an hour).
 */
export const typicalBusyness = (activityType: ActivityType | undefined, hhmm?: string): Busyness | null => {
  const hour = parseHour(hhmm);
  if (hour === null) return null;
  const profile = PROFILES[activityType ?? "other"];
  const raw = profile.peaks.reduce((sum, peak) => {
    // Distance on a 24h clock so late-night peaks wrap correctly.
    const distance = Math.min(Math.abs(hour - peak.center), 24 - Math.abs(hour - peak.center));
    return sum + peak.weight * Math.exp(-(distance * distance) / (2 * SIGMA * SIGMA));
  }, profile.base);
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  const level = busynessLevel(score);
  return { score, level, label: LEVEL_LABEL[level], source: "typical" };
};
