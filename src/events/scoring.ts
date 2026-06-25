import { EventCategory, EventItem } from "./types";

/**
 * Ranking model. Each event gets a 0..1 score that balances two axes the user
 * asked to weigh against each other:
 *   - popularity: how big a draw the event is in general (provider metric/estimate)
 *   - fit:        how well it matches the traveler's interests
 * Default weights are even (0.5/0.5). The result carries `reasons` so the UI can
 * explain why something surfaced.
 */

export type ScoredEvent = EventItem & {
  fit: number;
  score: number;
  matchedInterests: string[];
  reasons: string[];
};

export type ScoreOptions = {
  popularityWeight?: number;
  fitWeight?: number;
  startDate?: string;
  endDate?: string;
};

/** Interests each category broadly satisfies, used alongside the event's own keywords. */
const CATEGORY_INTERESTS: Record<EventCategory, string[]> = {
  concert: ["music", "concerts", "nightlife", "live music"],
  festival: ["festivals", "music", "culture", "food"],
  performing_arts: ["theatre", "theater", "arts", "culture", "dance", "ballet", "opera"],
  sports: ["sports", "outdoors", "football", "soccer", "basketball"],
  holiday: ["culture", "local", "festivals", "tradition"],
  expo: ["art", "design", "shopping", "technology", "culture"],
  community: ["local", "food", "markets", "culture"],
  other: []
};

const normalize = (values: string[]): string[] =>
  [...new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean))];

const overlaps = (a: string, b: string): boolean => a === b || a.includes(b) || b.includes(a);

export const scoreEventForUser = (event: EventItem, interestsInput: string[], options: ScoreOptions = {}): ScoredEvent => {
  const popularityWeight = options.popularityWeight ?? 0.5;
  const fitWeight = options.fitWeight ?? 0.5;
  const interests = normalize(interestsInput);
  const eventTerms = normalize([...CATEGORY_INTERESTS[event.category], ...event.keywords]);

  const matchedInterests = interests.filter((interest) => eventTerms.some((term) => overlaps(interest, term)));

  // With stated interests, a match lifts fit; no interests → neutral so popularity leads.
  const fit = interests.length === 0
    ? 0.4
    : matchedInterests.length > 0
      ? Math.min(1, 0.4 + 0.2 * matchedInterests.length)
      : 0.15;

  const score = popularityWeight * event.popularity + fitWeight * fit;

  const reasons: string[] = [];
  if (event.popularity >= 0.75) reasons.push("Major draw");
  else if (event.popularity >= 0.5) reasons.push("Popular");
  for (const interest of matchedInterests.slice(0, 2)) reasons.push(`Matches your interest in ${interest}`);
  if (options.startDate && options.endDate && event.start >= options.startDate && event.start <= options.endDate) {
    reasons.push("During your travel dates");
  }
  if (reasons.length === 0) reasons.push("Worth a look");

  return {
    ...event,
    fit: Math.round(fit * 100) / 100,
    score: Math.round(score * 1000) / 1000,
    matchedInterests,
    reasons
  };
};

/** Score, de-duplicate, and rank a flat list of events for a user. */
export const rankEvents = (events: EventItem[], interests: string[], options: ScoreOptions = {}): ScoredEvent[] => {
  const seen = new Set<string>();
  const unique = events.filter((event) => {
    const key = event.id || `${event.title}-${event.start}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.map((event) => scoreEventForUser(event, interests, options)).sort((a, b) => b.score - a.score);
};

/** Most common country code among events, to seed a holidays lookup. */
export const inferCountryCode = (events: EventItem[]): string | undefined => {
  const counts = new Map<string, number>();
  for (const event of events) {
    if (event.countryCode) counts.set(event.countryCode, (counts.get(event.countryCode) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
};
