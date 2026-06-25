import { ActivityType } from "./schemas";

/**
 * Presentation language for activity types. The day colour encodes *when* a stop
 * happens; this colour encodes *what kind* of activity it is, so a glance at the
 * itinerary distinguishes food from sightseeing from a transit leg.
 */
export type ActivityStyle = {
  label: string;
  /** Accent colour for the stop's category chip and card edge. */
  color: string;
  glyph: string;
};

export const ACTIVITY_STYLES: Record<ActivityType, ActivityStyle> = {
  sightseeing: { label: "Sightseeing", color: "#2563eb", glyph: "🏛️" },
  food: { label: "Food & drink", color: "#db2777", glyph: "🍜" },
  nature: { label: "Nature", color: "#059669", glyph: "🌲" },
  culture: { label: "Culture", color: "#7c3aed", glyph: "🎎" },
  shopping: { label: "Shopping", color: "#d97706", glyph: "🛍️" },
  nightlife: { label: "Nightlife", color: "#c026d3", glyph: "🌃" },
  experience: { label: "Experience", color: "#0891b2", glyph: "✨" },
  relaxation: { label: "Relaxation", color: "#0d9488", glyph: "♨️" },
  sports: { label: "Sports & outdoors", color: "#16a34a", glyph: "🚵" },
  transport: { label: "Transport", color: "#64748b", glyph: "✈️" },
  lodging: { label: "Lodging", color: "#475569", glyph: "🛏️" },
  other: { label: "Other", color: "#94a3b8", glyph: "📍" }
};

const ACTIVITY_ORDER: ActivityType[] = [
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
];

export const activityStyle = (type?: ActivityType): ActivityStyle =>
  (type && ACTIVITY_STYLES[type]) || ACTIVITY_STYLES.other;

/**
 * Best-effort classification of a stop from its free-text category (and name),
 * so colour-coding works even when the source data doesn't set activityType.
 * Order matters: more specific patterns are tested first.
 */
export const inferActivityType = (category: string, name = ""): ActivityType => {
  const c = `${category} ${name}`.toLowerCase();
  if (/flight|airport|rental car|rent a car|rent-a-car|train station|\bbus\b|ferry|transfer/.test(c)) return "transport";
  if (/lodging|hotel|hostel|ryokan|guesthouse|accommodation|check ?-?in/.test(c)) return "lodging";
  if (/night ?club|\bclub\b|arcade|live music|cocktail/.test(c)) return "nightlife";
  if (/restaurant|ramen|sushi|izakaya|tonkatsu|tempura|udon|soba|curry|okonomiyaki|yakitori|yakiniku|teppanyaki|unagi|dumpling|kaiseki|\bbar\b|cafe|coffee|bakery|food|noodle|gyoza|steak|bistro|eatery|brunch/.test(c)) return "food";
  if (/hiking|\bhike\b|trek|climb|surf|dive|diving|snorkel|kayak|ski\b|snowboard|cycling|\bbike ride\b|watersport|rafting|paddle|zipline|via ferrata|\bgym\b/.test(c)) return "sports";
  if (/onsen|hot spring|\bspa\b|resort|relax|beach|rest day/.test(c)) return "relaxation";
  if (/nature|national park|parks|mountain|scenic|garden|falls|lake|forest|trail|drive|viewpoint/.test(c)) return "nature";
  if (/shrine|temple|castle|museum|gallery|landmark|historic|heritage|geisha|village|monument|cathedral|church|palace/.test(c)) return "culture";
  if (/theme park|amusement|e-?sports|experience|martial arts|studio tour|workshop|\bclass\b|\btour\b|ninja/.test(c)) return "experience";
  if (/shopping|mall|store|market|district|electronics|hobby|boutique|outlet/.test(c)) return "shopping";
  if (/observation|tower|bridge|sightseeing|city exploration|neighborhood|square|viewing/.test(c)) return "sightseeing";
  return "other";
};

/** Distinct activity types present, in a stable display order, for legends. */
export const collectActivityTypes = (types: Iterable<ActivityType | undefined>): ActivityType[] => {
  const present = new Set(Array.from(types).filter((type): type is ActivityType => Boolean(type)));
  return ACTIVITY_ORDER.filter((type) => present.has(type));
};
