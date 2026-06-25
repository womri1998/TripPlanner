/**
 * Japan trip — canonical test-case fixture.
 *
 * Source: Wanderlog "Trip to Japan" by Itay Cohen
 *   https://wanderlog.com/view/nbhrfkgccu/trip-to-japan/shared
 *
 * This is a reference TripPlan used as a stable test case for feature testing
 * (map rendering, route metrics, constraint review, refinement, collaboration,
 * persistence, etc.). It is built to exercise the full schema surface: timed
 * stops, coordinates, ratings/price levels, meals, route segments, per-day and
 * global warnings, and alternatives.
 *
 * It is intentionally derived from the public Wanderlog itinerary. Days that the
 * source schedules explicitly (Tokyo, Apr 24-26) use the real ordered stops;
 * the remaining legs are anchored to the trip's real flights, hotels and rental
 * cars, with the source's saved restaurant/attraction lists distributed into the
 * matching city days. See `japanTripPlan.assumptions` for the reconstruction notes.
 *
 * The exported plan is produced with `tripPlanSchema.parse(...)`, so importing
 * this module will throw if the fixture ever drifts out of schema.
 */
import {
  ActivityType,
  MealHistoryEntry,
  TripPlan,
  TripRequest,
  tripPlanSchema,
  tripRequestSchema
} from "@tripplanner/core/schemas";
import { inferActivityType } from "@tripplanner/core/activityTypes";
import { MealCandidate, MealContext, PriceTier, recommendMeals } from "@tripplanner/core/meals";

type CostLevel = "free" | "low" | "medium" | "high" | "unknown";
type TravelMode = "walking" | "public_transport" | "car" | "bicycling" | "unknown";

const YEN = "JPY";

// ---- Traveller food profile (drives the meal recommender) ----------------
const TRIP_FOOD_PREFS = ["ramen", "sushi", "okonomiyaki", "yakiniku", "izakaya"];
const TRIP_BUDGET: "low" | "medium" | "high" = "medium";
const TRIP_MEAL_VARIETY = 0.55;
const TRIP_MEAL_HISTORY: MealHistoryEntry[] = [
  { cuisine: "ramen", likedness: 0.9, lastHadDaysAgo: 3 },
  { cuisine: "sushi", likedness: 0.85 },
  { cuisine: "okonomiyaki", likedness: 0.75 },
  { cuisine: "yakiniku", likedness: 0.7 },
  { cuisine: "izakaya", likedness: 0.65 }
];

// ---- Meal candidate pools (per region, on top of a generic base) ---------
const mealYen = (tier: PriceTier) => ({
  amount: tier === "high" ? 9000 : tier === "medium" ? 2800 : 1200,
  currency: YEN,
  perPerson: true
});
const cand = (name: string, cuisine: string, tier: PriceTier, rating: number, popularity: number): MealCandidate => ({
  name,
  cuisine,
  priceTier: tier,
  price: mealYen(tier),
  rating,
  popularity
});

const GENERIC_FOOD: MealCandidate[] = [
  cand("Local ramen counter", "ramen", "low", 4.3, 0.7),
  cand("Neighbourhood sushi-ya", "sushi", "medium", 4.5, 0.8),
  cand("Izakaya on the corner", "izakaya", "low", 4.2, 0.55),
  cand("Handmade soba house", "soba", "low", 4.1, 0.4),
  cand("Tonkatsu specialist", "tonkatsu", "medium", 4.4, 0.55),
  cand("Yakiniku grill", "yakiniku", "high", 4.6, 0.6),
  cand("Teishoku set-meal diner", "teishoku", "low", 4.0, 0.35)
];

const REGION_FOOD: Record<string, MealCandidate[]> = {
  sapporo: [cand("Sapporo miso ramen", "ramen", "low", 4.6, 0.85), cand("Jingisukan lamb grill", "yakiniku", "medium", 4.4, 0.7), cand("Nijo Market kaisen-don", "sushi", "medium", 4.5, 0.75)],
  hakodate: [cand("Morning-market donburi", "sushi", "medium", 4.6, 0.8), cand("Shio (salt) ramen shop", "ramen", "low", 4.3, 0.6)],
  fukuoka: [cand("Hakata tonkotsu ramen", "ramen", "low", 4.6, 0.9), cand("Tenjin yatai stall", "izakaya", "low", 4.3, 0.85)],
  hiroshima: [cand("Hiroshima-yaki okonomiyaki", "okonomiyaki", "low", 4.5, 0.8), cand("Anago-meshi (conger eel)", "sushi", "medium", 4.4, 0.5)],
  kumamoto: [cand("Kumamoto tonkotsu ramen", "ramen", "low", 4.3, 0.6), cand("Basashi izakaya", "izakaya", "medium", 4.2, 0.5)],
  kanazawa: [cand("Omicho Market kaisen-don", "sushi", "high", 4.6, 0.8), cand("Jibu-ni teishoku", "teishoku", "medium", 4.2, 0.4)],
  matsumoto: [cand("Shinshu soba house", "soba", "medium", 4.4, 0.5), cand("Sanzoku-yaki set", "teishoku", "low", 4.1, 0.4)],
  utsunomiya: [cand("Utsunomiya gyoza house", "gyoza", "low", 4.4, 0.75), cand("Gyoza & beer izakaya", "izakaya", "low", 4.2, 0.6)],
  osaka: [cand("Dotonbori okonomiyaki", "okonomiyaki", "low", 4.4, 0.85), cand("Takoyaki stand", "takoyaki", "low", 4.2, 0.8), cand("Kuromon yakiniku", "yakiniku", "high", 4.5, 0.6)]
};

const DAY_REGION: Record<number, string> = {
  4: "sapporo", 5: "sapporo", 6: "hakodate", 7: "hakodate",
  10: "kumamoto", 11: "fukuoka", 12: "hiroshima",
  16: "kanazawa", 17: "matsumoto", 19: "utsunomiya", 14: "osaka", 20: "osaka"
};

const poolForDay = (dayNumber: number): MealCandidate[] => [
  ...(REGION_FOOD[DAY_REGION[dayNumber]] ?? []),
  ...GENERIC_FOOD
];

// Typical per-person spend (¥) implied by a Wanderlog price label.
const priceToYen = (label: string): number | undefined => {
  const l = label.toLowerCase();
  if (l.includes("very expensive")) return 18000;
  if (l.includes("expensive")) return 9000;
  if (l.includes("affordable")) return 2500;
  if (l.includes("cheap")) return 1200;
  return undefined;
};

// Fallback leg duration/distance per mode, used when a stop doesn't carry an
// explicit travel hint, so every day gets plausible route segments.
const DEFAULT_LEG: Record<TravelMode, { minutes: number; km: number }> = {
  walking: { minutes: 9, km: 0.7 },
  public_transport: { minutes: 22, km: 6 },
  car: { minutes: 40, km: 26 },
  bicycling: { minutes: 12, km: 3 },
  unknown: { minutes: 12, km: 2 }
};

const SOURCE_URL = "https://wanderlog.com/view/nbhrfkgccu/trip-to-japan/shared";
const src = (label = "Wanderlog — Trip to Japan") => ({ label, url: SOURCE_URL, type: "manual" as const });

// ---- City reference centers (approximate) -------------------------------
const C = {
  tokyo: { lat: 35.6762, lng: 139.6503 },
  shibuya: { lat: 35.6595, lng: 139.7005 },
  akihabara: { lat: 35.7022, lng: 139.7745 },
  sapporo: { lat: 43.0618, lng: 141.3545 },
  chitose: { lat: 42.7752, lng: 141.6923 },
  hakodate: { lat: 41.7687, lng: 140.729 },
  kumamoto: { lat: 32.8032, lng: 130.7079 },
  beppu: { lat: 33.2846, lng: 131.4914 },
  fukuoka: { lat: 33.5902, lng: 130.4017 },
  yamaguchi: { lat: 34.1785, lng: 131.4737 },
  hiroshima: { lat: 34.3853, lng: 132.4553 },
  osaka: { lat: 34.6937, lng: 135.5023 },
  kyoto: { lat: 35.0116, lng: 135.7681 },
  kanazawa: { lat: 36.5613, lng: 136.6562 },
  shirakawago: { lat: 36.2578, lng: 136.9066 },
  matsumoto: { lat: 36.2381, lng: 137.972 },
  karuizawa: { lat: 36.3486, lng: 138.5966 },
  utsunomiya: { lat: 36.5551, lng: 139.8828 },
  fuji: { lat: 35.1614, lng: 138.6764 },
  hakone: { lat: 35.2329, lng: 139.1069 },
  fujiq: { lat: 35.4878, lng: 138.78 },
  yoshino: { lat: 34.3666, lng: 135.8585 }
} as const;

const near = (center: { lat: number; lng: number }, i: number) => ({
  lat: Number((center.lat + ((i % 5) * 0.004 - 0.008)).toFixed(5)),
  lng: Number((center.lng + (((i * 7) % 9) * 0.004 - 0.016)).toFixed(5))
});

// Map Wanderlog price labels -> schema costLevel + a human price level string.
const priceToCost = (label: string): CostLevel => {
  const l = label.toLowerCase();
  if (l.includes("very expensive")) return "high";
  if (l.includes("expensive")) return "high";
  if (l.includes("affordable")) return "medium";
  if (l.includes("cheap")) return "low";
  return "unknown";
};

// ---- Stop / day builders ------------------------------------------------
type StopSeed = {
  name: string;
  category: string;
  description: string;
  reason?: string;
  estimatedDurationMinutes?: number;
  coordinates?: { lat: number; lng: number };
  formattedAddress?: string;
  rating?: number;
  priceLevel?: string;
  costLevel?: CostLevel;
  /** Concrete price in yen, per person unless costPerGroup is set. */
  costYen?: number;
  costPerGroup?: boolean;
  activityType?: ActivityType;
  startTime?: string;
  endTime?: string;
  travelModeFromPrevious?: TravelMode;
  /** Hints for the arriving leg, used to auto-build route segments. */
  legMinutes?: number;
  legKm?: number;
  fareYen?: number;
  editorialSummary?: string;
};

const stop = (id: string, seed: StopSeed) => ({
  id,
  name: seed.name,
  category: seed.category,
  description: seed.description,
  reason: seed.reason,
  estimatedDurationMinutes: seed.estimatedDurationMinutes ?? 75,
  coordinates: seed.coordinates,
  formattedAddress: seed.formattedAddress,
  rating: seed.rating,
  priceLevel: seed.priceLevel,
  costLevel: seed.costLevel,
  estimatedCost:
    seed.costYen !== undefined ? { amount: seed.costYen, currency: YEN, perPerson: !seed.costPerGroup } : undefined,
  activityType: seed.activityType ?? inferActivityType(seed.category, seed.name),
  startTime: seed.startTime,
  endTime: seed.endTime,
  travelModeFromPrevious: seed.travelModeFromPrevious,
  sourceRefs: [src()],
  // Intermediate-only leg hints; stripped by the final schema parse.
  legMinutes: seed.legMinutes,
  legKm: seed.legKm,
  fareYen: seed.fareYen
});

// Restaurant list -> stops near a city center.
type FoodSeed = [name: string, category: string, price: string, web?: string];
const foodStops = (dayPrefix: string, center: { lat: number; lng: number }, items: FoodSeed[], startIndex = 0) =>
  items.map((it, i) => {
    const [name, category, price, web] = it;
    return stop(`${dayPrefix}-f${i + 1}`, {
      name,
      category,
      description: web ?? `${category} from the Wanderlog food shortlist.`,
      reason: "Saved on the Wanderlog trip's curated food list.",
      estimatedDurationMinutes: 75,
      coordinates: near(center, startIndex + i),
      priceLevel: price || undefined,
      costLevel: price ? priceToCost(price) : "unknown",
      costYen: price ? priceToYen(price) : undefined,
      activityType: /club|bar|arcade/i.test(category) ? "nightlife" : "food",
      editorialSummary: web,
      travelModeFromPrevious: i === 0 ? "unknown" : "walking"
    });
  });

type Meal = { mealType: "breakfast" | "lunch" | "dinner" | "snack"; note: string };

// Build one route segment per consecutive pair of stops, using each stop's
// arriving-leg hints (mode/duration/distance/fare). Days that hand-author their
// own segments (e.g. Day 1) bypass this.
const autoSegments = (dayNumber: number, stops: ReturnType<typeof stop>[]) =>
  stops.slice(1).map((current, index) => {
    const previous = stops[index];
    const mode = (current.travelModeFromPrevious ?? "unknown") as TravelMode;
    const def = DEFAULT_LEG[mode] ?? DEFAULT_LEG.unknown;
    return {
      id: `d${dayNumber}-auto-r${index + 1}`,
      dayNumber,
      originStopId: previous.id,
      destinationStopId: current.id,
      mode,
      durationMinutes: current.legMinutes ?? def.minutes,
      distanceKm: current.legKm ?? def.km,
      cost: current.fareYen !== undefined ? { amount: current.fareYen, currency: YEN, perPerson: true } : undefined,
      status: "available" as const
    };
  });

const buildDay = (meta: {
  dayNumber: number;
  date: string;
  title: string;
  summary: string;
  meals?: Meal[];
  totalTransitMinutes?: number;
  routeSegments?: unknown[];
}, stops: ReturnType<typeof stop>[]) => {
  const auto = meta.routeSegments ? null : autoSegments(meta.dayNumber, stops);
  const segments = meta.routeSegments ?? auto ?? [];
  const totalTransit =
    meta.totalTransitMinutes ?? (auto ? auto.reduce((sum, seg) => sum + seg.durationMinutes, 0) : 0);
  return {
    dayNumber: meta.dayNumber,
    date: meta.date,
    title: meta.title,
    summary: meta.summary,
    stops,
    routeSegments: segments,
    meals: meta.meals ?? [],
    totalActivityMinutes: stops.reduce((s, x) => s + (x.estimatedDurationMinutes ?? 0), 0),
    totalTransitMinutes: totalTransit,
    warnings: []
  };
};

const lunchDinner = (lunch: string, dinner: string): Meal[] => [
  { mealType: "lunch", note: lunch },
  { mealType: "dinner", note: dinner }
];

// =========================================================================
// Raw data captured from the Wanderlog itinerary
// =========================================================================

const tokyoFood: FoodSeed[] = [
  ["Sushisho Masa", "Sushi restaurant / fine dining", "$$$$ very expensive"],
  ["Ebisu Endou", "Sushi", "$$$$ very expensive"],
  ["曽根ビル (tonsho tonkatsu)", "Tonkatsu", ""],
  ["Ramen Kaijin", "Ramen restaurant", "$$$$ affordable"],
  ["Tempura Mikaku", "Tempura restaurant", "$$$$ affordable"],
  ["Miso Ramen Kakitagawa Hibari - Ebisu Branch", "Ramen restaurant", "$$$$ affordable"],
  ["Sanuki Udon Iwai", "Udon noodle restaurant", "$$$$ cheap"],
  ["Kuikiri Ryōri Ushio", "Kaiseki restaurant", ""],
  ["Sukehei | Izakaya Soba", "Soba / izakaya", "$$$$ cheap"],
  ["Kamataya", "Box lunch supplier", "$$$$ cheap"],
  ["Yahatazushi", "Sushi restaurant", "$$$$ affordable"],
  ["Yakitori Toriyoshi Nakameguro", "Yakitori restaurant", "$$$$ affordable"],
  ["Chūka Soba Ginza Hachigou", "Ramen restaurant (Michelin)", "$$$$ affordable"]
];

const kyotoFood: FoodSeed[] = [
  ["Kichi Kichi Omurice", "Japanized western restaurant", "$$$$ expensive", "Quirky chef serving omelette rice & other Western-style dishes."],
  ["Ippudo", "Ramen restaurant", "$$$$ affordable"],
  ["Sobashubo Ichii", "Soba noodle shop", "$$$$ affordable"],
  ["Kyoto Curry Seisakusho Karil", "Japanese curry restaurant", "$$$$ affordable", "Compact lunch & dinner curry venue."],
  ["Mugi no Yoake", "Ramen restaurant", "$$$$ affordable"],
  ["Ikkon Uehara", "Japanese restaurant", ""],
  ["Torisaki", "Yakitori restaurant", ""],
  ["Nonkiya Mune", "Izakaya restaurant", "$$$$ affordable"],
  ["Kobushi Ramen", "Ramen restaurant", "$$$$ affordable", "Counter seats facing the open ramen kitchen."],
  ["Okonomiyaki Katsu", "Okonomiyaki restaurant", "$$$$ cheap", "Griddle tables for cook-your-own savory pancakes."],
  ["Kobe Beef Steak Mouriya Gion", "Teppanyaki / steak house", "$$$$ very expensive"],
  ["Ramen Sen-no-Kaze Kyoto", "Ramen restaurant", "$$$$ affordable", "Pork- or seafood-based broth at a counter noodle bar."],
  ["Bar Liquor Museum Pontocho", "Bar (Japanese whisky / cocktails)", "$$$$ cheap"],
  ["Teppanyaki Manryu", "Teppanyaki restaurant", "$$$$ affordable"],
  ["Musashi Sushi", "Conveyor belt sushi restaurant", "$$$$ cheap", "Conveyor belt nigiri plus maki & California rolls."],
  ["Gyoza Hohei", "Dumpling / Chinese restaurant", "$$$$ affordable"],
  ["KARA-KUSA curry", "Japanese curry restaurant", "$$$$ cheap"],
  ["Kyo Unawa", "Unagi restaurant", "", "Eel-focused traditional restaurant with private rooms."],
  ["Suba", "Soba noodle shop", ""],
  ["Grill Hasegawa", "Japanized western / grill", "$$$$ affordable"]
];

const osakaFood: FoodSeed[] = [
  ["Okonomiyaki Kiji", "Okonomiyaki restaurant", "$$$$ affordable", "Classic okonomiyaki with pork, egg or squid; open kitchen."],
  ["Ressishoyu Menkobo Sanku", "Ramen restaurant", "$$$$ affordable", "Tiny counter shop with rich anchovy-based broth and dipping noodles."],
  ["Chukasoba Uemachi", "Ramen restaurant", "$$$$ affordable"],
  ["Bokkoshi Ramen", "Ramen restaurant (permanently closed)", "$$$$ affordable", "White chicken-based broth; distressed-wood interior."],
  ["Human Beings Everybody Noodles", "Ramen / noodle shop", "$$$$ affordable"],
  ["Moeyo Mensuke", "Ramen restaurant", "$$$$ affordable", "Compact noodle house known for roasted-duck ramen."],
  ["Houzenji Sanpei", "Okonomiyaki / teppanyaki", "$$$$ affordable"],
  ["Osaka-ryori Asai", "Kaiseki restaurant (Michelin)", "$$$$ expensive"],
  ["Okonomiyaki Chitose", "Okonomiyaki restaurant", "$$$$ cheap", "Traditional okonomiyaki with meat, noodles & cabbage."],
  ["Yotaro Honten", "Tempura restaurant (Michelin 2-star)", "$$$$ expensive"],
  ["Yakiniku M Hozenjiyokocho", "Yakiniku restaurant (wagyu)", "$$$$ affordable"],
  ["Hozenji Yokocho", "Izakaya alley / landmark", ""],
  ["Okonomiyaki Mizuno", "Okonomiyaki restaurant", "$$$$ affordable", "Popular Osaka-style okonomiyaki with many toppings."],
  ["Wagyu IDATEN", "Yakiniku / gyudon", ""],
  ["Izakaya Toyo", "Izakaya / stand bar", "$$$$ affordable", "Featured on a Netflix food series; long queues."]
];

const osakaClubs: FoodSeed[] = [
  ["Osaka Club Ammona", "Night club / bar", "$$$$ affordable"],
  ["Club Circus", "Night club", "$$$$ affordable", "Intimate industrial-vibe nightclub with eclectic events."],
  ["Club Piccadilly Umeda Osaka", "Night club / live music", "$$$$ affordable", "Club in a former movie theater with VIP area & London-themed bar."],
  ["PC and Retro Bar Space Station", "Bar / video arcade", "$$$$ affordable", "Retro games, cocktails & beer in a compact space."],
  ["RBCB Rock Bar Cherry Bomb", "Bar", "$$$$ cheap", "Tiny bar with imported draft beers & cocktails until late."],
  ["Janjanyokocho Nanyodori-shotengai", "Izakaya alley / landmark", ""]
];

// =========================================================================
// Itinerary days
// =========================================================================

const days = [
  // --- Day 1: Thu Apr 24 — Tokyo (Shibuya) ---
  buildDay(
    {
      dayNumber: 1,
      date: "2025-04-24",
      title: "Arrival in Tokyo — Shibuya & Roppongi",
      summary: "Check in at Shinjuku City Hotel N.U.T.S Tokyo, then explore Shibuya and finish around Roppongi & Tokyo Tower.",
      meals: lunchDinner("Casual ramen or udon near Shibuya.", "Yakitori or izakaya in Nakameguro/Roppongi."),
      totalTransitMinutes: 52,
      routeSegments: [
        { id: "d1-r1", dayNumber: 1, originStopId: "d1-s1", destinationStopId: "d1-s2", mode: "walking", durationMinutes: 1, distanceKm: 0.06, status: "available" },
        { id: "d1-r2", dayNumber: 1, originStopId: "d1-s2", destinationStopId: "d1-s3", mode: "walking", durationMinutes: 4, distanceKm: 0.31, status: "available" },
        { id: "d1-r3", dayNumber: 1, originStopId: "d1-s3", destinationStopId: "d1-s4", mode: "walking", durationMinutes: 2, distanceKm: 0.19, status: "available" },
        { id: "d1-r4", dayNumber: 1, originStopId: "d1-s4", destinationStopId: "d1-s5", mode: "public_transport", durationMinutes: 30, distanceKm: 4.35, status: "available" },
        { id: "d1-r5", dayNumber: 1, originStopId: "d1-s5", destinationStopId: "d1-s6", mode: "walking", durationMinutes: 15, distanceKm: 1.22, status: "available" }
      ]
    },
    [
      stop("d1-s1", { name: "Shibuya Scramble Square", category: "Shopping mall / observation", description: "Chic mall with Japanese crafts & food, French pastries and a 230-m observation deck.", coordinates: C.shibuya, estimatedDurationMinutes: 60, startTime: "10:00", endTime: "11:00", travelModeFromPrevious: "unknown" }),
      stop("d1-s2", { name: "Shibuya Sky", category: "Observation deck", description: "360° open-air rooftop observation deck atop Shibuya Scramble Square.", costYen: 2500, coordinates: near(C.shibuya, 1), estimatedDurationMinutes: 60, startTime: "11:00", endTime: "12:00", travelModeFromPrevious: "walking" }),
      stop("d1-s3", { name: "Hachikō Memorial Statue", category: "Landmark", description: "Bronze statue honoring Hachiko, the famously loyal Akita dog; popular meeting spot.", coordinates: near(C.shibuya, 2), estimatedDurationMinutes: 20, travelModeFromPrevious: "walking" }),
      stop("d1-s4", { name: "Shibuya 109", category: "Shopping mall", description: "Enduring mall known for boutiques selling trendy Japanese pop fashions.", coordinates: near(C.shibuya, 3), estimatedDurationMinutes: 60, travelModeFromPrevious: "walking" }),
      stop("d1-s5", { name: "Roppongi", category: "Neighborhood", description: "Lively district with bars/nightlife, restaurants, boutiques & fine-art venues.", coordinates: { lat: 35.6628, lng: 139.7314 }, estimatedDurationMinutes: 90, travelModeFromPrevious: "public_transport" }),
      stop("d1-s6", { name: "Tokyo Tower", category: "Observation deck / landmark", description: "Eiffel-Tower-style landmark with observation areas and other attractions.", costYen: 1500, coordinates: { lat: 35.6586, lng: 139.7454 }, estimatedDurationMinutes: 75, travelModeFromPrevious: "walking" })
    ]
  ),

  // --- Day 2: Fri Apr 25 — Tokyo (Akihabara, Tsukiji, concert) ---
  buildDay(
    {
      dayNumber: 2,
      date: "2025-04-25",
      title: "Akihabara, Tsukiji & a Tokyo concert",
      summary: "Otaku culture in Akihabara, seafood at Tsukiji Outer Market, then the group splits for a show at Zepp DiverCity.",
      meals: lunchDinner("Street food & sushi at Tsukiji Outer Market.", "Ramen before the concert."),
      totalTransitMinutes: 46
    },
    [
      stop("d2-s1", { name: "Akihabara", category: "Shopping district", description: "Vibrant district known for electronics, toys & manga, plus maid cafes.", coordinates: C.akihabara, estimatedDurationMinutes: 90, startTime: "10:00", endTime: "11:30", travelModeFromPrevious: "public_transport" }),
      stop("d2-s2", { name: "Animate Akihabara", category: "Comic book / hobby store", description: "Flagship anime & manga store: comics, CDs, DVDs, models & toys.", coordinates: near(C.akihabara, 1), estimatedDurationMinutes: 60, travelModeFromPrevious: "walking" }),
      stop("d2-s3", { name: "Pokémon Center Tokyo DX", category: "Hobby store / cafe", description: "Large Pokémon store with an adjoining cafe.", coordinates: { lat: 35.6796, lng: 139.7716 }, estimatedDurationMinutes: 60, travelModeFromPrevious: "public_transport" }),
      stop("d2-s4", { name: "Tsukiji Outer Market", category: "Wholesale market / landmark", description: "Sprawling seafood market with stalls and viewing areas; great for lunch.", coordinates: { lat: 35.6655, lng: 139.7707 }, estimatedDurationMinutes: 90, travelModeFromPrevious: "public_transport" }),
      stop("d2-s5", { name: "Zepp DiverCity (Tokyo)", category: "Live music venue", description: "Concert hall in Odaiba — the group splits off for an evening show.", coordinates: { lat: 35.6256, lng: 139.7756 }, estimatedDurationMinutes: 150, startTime: "19:00", endTime: "21:30", travelModeFromPrevious: "public_transport" })
    ]
  ),

  // --- Day 3: Sat Apr 26 — Tokyo -> Sapporo (evening flight) ---
  buildDay(
    {
      dayNumber: 3,
      date: "2025-04-26",
      title: "Harry Potter studio tour, then fly to Sapporo",
      summary: "Warner Bros. Studio Tour Tokyo and RED° Tokyo Tower, then the evening flight JL531 HND→CTS to Sapporo.",
      meals: lunchDinner("Quick lunch near the studio tour.", "Dinner in Sapporo after landing."),
      totalTransitMinutes: 145
    },
    [
      stop("d3-s1", { name: "Warner Bros. Studio Tour Tokyo – The Making of Harry Potter", category: "Theme park / attraction", description: "Walk-through studio tour of Harry Potter sets, props and effects.", costYen: 6500, coordinates: { lat: 35.7456, lng: 139.5249 }, estimatedDurationMinutes: 240, startTime: "10:00", endTime: "14:00", travelModeFromPrevious: "unknown" }),
      stop("d3-s2", { name: "RED° TOKYO TOWER", category: "E-sports / amusement", description: "Large digital entertainment & e-sports park inside Tokyo Tower.", costYen: 2800, coordinates: { lat: 35.6586, lng: 139.7454 }, estimatedDurationMinutes: 90, travelModeFromPrevious: "public_transport" }),
      stop("d3-s3", { name: "Flight JL531 — Tokyo Haneda (HND) → Sapporo (CTS)", category: "Flight", description: "Japan Airlines JL531, 20:40–22:15. New Chitose Airport arrival.", fareYen: 13000, coordinates: { lat: 35.5494, lng: 139.7798 }, estimatedDurationMinutes: 95, startTime: "20:40", endTime: "22:15", travelModeFromPrevious: "public_transport" })
    ]
  ),

  // --- Day 4: Sun Apr 27 — Sapporo (rental car) ---
  buildDay(
    {
      dayNumber: 4,
      date: "2025-04-27",
      title: "Sapporo & Hokkaido by car",
      summary: "Pick up the Toyota rental at Sapporo Station (10:00) and explore Sapporo and the surrounding Hokkaido countryside.",
      meals: lunchDinner("Hokkaido miso ramen or a seafood bowl.", "Jingisukan (grilled lamb) in Sapporo."),
      totalTransitMinutes: 90
    },
    [
      stop("d4-s1", { name: "Toyota Rent a Car — Sapporo Station", category: "Rental car pickup", description: "Pick up: Sun Apr 27, 10:00. 1 Chome-2-4 Kita 5 Johigashi, Chuo Ward, Sapporo.", coordinates: C.sapporo, formattedAddress: "1 Chome-2-4 Kita 5 Johigashi, Chuo Ward, Sapporo, Hokkaido 060-0035", estimatedDurationMinutes: 30, startTime: "10:00", endTime: "10:30", travelModeFromPrevious: "walking" }),
      stop("d4-s2", { name: "Sapporo city exploration", category: "Sightseeing", description: "Odori Park, the TV Tower and central Sapporo on foot and by car.", coordinates: near(C.sapporo, 2), estimatedDurationMinutes: 180, travelModeFromPrevious: "car" }),
      stop("d4-s3", { name: "Hokkaido scenic drive", category: "Scenic drive", description: "Drive out from Sapporo for coastal/mountain Hokkaido scenery.", coordinates: near(C.sapporo, 4), estimatedDurationMinutes: 150, travelModeFromPrevious: "car" })
    ]
  ),

  // --- Day 5: Mon Apr 28 — Hokkaido ---
  buildDay(
    {
      dayNumber: 5,
      date: "2025-04-28",
      title: "Hokkaido road day",
      summary: "Full day exploring Hokkaido by car, working south toward the Chitose area before tomorrow's flight.",
      meals: lunchDinner("Roadside Hokkaido dairy/soft-serve stop.", "Seafood dinner."),
      totalTransitMinutes: 120
    },
    [
      stop("d5-s1", { name: "Hokkaido nature & parks", category: "Nature & parks", description: "Lakes, hot springs and open Hokkaido landscapes.", coordinates: near(C.sapporo, 1), estimatedDurationMinutes: 210, travelModeFromPrevious: "car" }),
      stop("d5-s2", { name: "Chitose area", category: "Town", description: "Wind down near Chitose ahead of the rental drop-off and flight.", coordinates: C.chitose, estimatedDurationMinutes: 120, travelModeFromPrevious: "car" })
    ]
  ),

  // --- Day 6: Tue Apr 29 — Sapporo -> Hakodate (flight) ---
  buildDay(
    {
      dayNumber: 6,
      date: "2025-04-29",
      title: "Drop the car, fly to Hakodate",
      summary: "Return the Toyota near Chitose (17:00), then flight JL2757 OKD→HKD into Hakodate; check in at fav HAKODATE.",
      meals: lunchDinner("Lunch on the road in Hokkaido.", "Hakodate evening — squid or a ramen shop."),
      totalTransitMinutes: 130
    },
    [
      stop("d6-s1", { name: "Toyota Rent a Car drop-off (Chitose)", category: "Rental car drop-off", description: "Drop off: Tue Apr 29, 17:00. 758-137 Bibi, Chitose, Hokkaido.", coordinates: C.chitose, formattedAddress: "758番地137 Bibi, Chitose, Hokkaido 066-0012", estimatedDurationMinutes: 30, startTime: "16:30", endTime: "17:00", travelModeFromPrevious: "car" }),
      stop("d6-s2", { name: "Flight JL2757 — Sapporo (OKD) → Hakodate (HKD)", category: "Flight", description: "Japan Airlines JL2757, 19:20–20:00.", fareYen: 9000, coordinates: { lat: 43.1175, lng: 141.3805 }, estimatedDurationMinutes: 40, startTime: "19:20", endTime: "20:00", travelModeFromPrevious: "public_transport" }),
      stop("d6-s3", { name: "fav HAKODATE (hotel)", category: "Lodging", description: "Check in at the fav HAKODATE hotel. Reservation under Itay Ivshitz.", coordinates: C.hakodate, estimatedDurationMinutes: 30, travelModeFromPrevious: "car" })
    ]
  ),

  // --- Day 7: Wed Apr 30 — Hakodate -> Tokyo (flight) ---
  buildDay(
    {
      dayNumber: 7,
      date: "2025-04-30",
      title: "Hakodate by car, then back to Tokyo",
      summary: "Short ORIX rental in Hakodate (11:00–18:00) for Mt. Hakodate & the morning market, then flight JL588 HKD→HND to Tokyo.",
      meals: lunchDinner("Hakodate Morning Market seafood bowl.", "Dinner back in Tokyo."),
      totalTransitMinutes: 120
    },
    [
      stop("d7-s1", { name: "ORIX Rent-A-Car — Hakodate Airport", category: "Rental car pickup", description: "Pick up: Wed Apr 30, 11:00 (same-day drop-off 18:00). 569-56 Takamatsucho, Hakodate.", coordinates: { lat: 41.7733, lng: 140.8206 }, formattedAddress: "569-56 Takamatsucho, Hakodate, Hokkaido 042-0952", estimatedDurationMinutes: 30, startTime: "11:00", endTime: "11:30", travelModeFromPrevious: "public_transport" }),
      stop("d7-s2", { name: "Mt. Hakodate & Motomachi", category: "Sightseeing", description: "Hakodate's hillside views, Motomachi district and the bay area.", coordinates: near(C.hakodate, 3), estimatedDurationMinutes: 180, travelModeFromPrevious: "car" }),
      stop("d7-s3", { name: "Flight JL588 — Hakodate (HKD) → Tokyo (HND)", category: "Flight", description: "Japan Airlines JL588, 19:30–21:00.", fareYen: 14000, coordinates: { lat: 41.77, lng: 140.8219 }, estimatedDurationMinutes: 90, startTime: "19:30", endTime: "21:00", travelModeFromPrevious: "car" })
    ]
  ),

  // --- Day 8: Tokyo food crawl (saved Tokyo Food list) ---
  buildDay(
    {
      dayNumber: 8,
      date: "2025-05-01",
      title: "Tokyo food shortlist",
      summary: "A Tokyo day built around the trip's saved 'Tokyo Food' list — sushi, ramen, tempura, yakitori and more. (Reconstructed from the Wanderlog saved list.)",
      meals: lunchDinner("Pick from the Tokyo ramen/udon shortlist.", "Sushi or yakitori from the shortlist.")
    },
    foodStops("d8", C.tokyo, tokyoFood)
  ),

  // --- Day 9: Sun May 4 — Tokyo -> Kumamoto (flight) ---
  buildDay(
    {
      dayNumber: 9,
      date: "2025-05-04",
      title: "Fly to Kyushu (Kumamoto)",
      summary: "Daytime in Tokyo, then the evening flight JL639 HND→KMJ to Kumamoto to start the Kyushu leg.",
      meals: lunchDinner("Last Tokyo lunch.", "Kumamoto dinner after landing."),
      totalTransitMinutes: 130
    },
    [
      stop("d9-s1", { name: "Tokyo — free morning", category: "Free time", description: "Open morning in Tokyo (shopping/last sights) before flying south.", coordinates: C.tokyo, estimatedDurationMinutes: 180, travelModeFromPrevious: "unknown" }),
      stop("d9-s2", { name: "Flight JL639 — Tokyo (HND) → Kumamoto (KMJ)", category: "Flight", description: "Japan Airlines JL639, 19:00–20:50.", fareYen: 15000, coordinates: { lat: 35.5494, lng: 139.7798 }, estimatedDurationMinutes: 110, startTime: "19:00", endTime: "20:50", travelModeFromPrevious: "public_transport" })
    ]
  ),

  // --- Day 10: Mon May 5 — Kumamoto / Beppu (rental car) ---
  buildDay(
    {
      dayNumber: 10,
      date: "2025-05-05",
      title: "Kumamoto to Beppu by car",
      summary: "Pick up the Toyota at Kumamoto Shinkansen store (08:00), explore Kumamoto, then drive to Beppu (AMANEK BEPPU YULA-RE).",
      meals: lunchDinner("Kumamoto ramen or basashi.", "Beppu onsen-town dinner."),
      totalTransitMinutes: 150
    },
    [
      stop("d10-s1", { name: "Toyota Rent a Car — Kumamoto Shinkansen Store", category: "Rental car pickup", description: "Pick up: Mon May 5, 08:00. 3 Chome-17-7 Kasuga, Nishi Ward, Kumamoto. (Drops in Fukuoka May 8.)", coordinates: C.kumamoto, formattedAddress: "3 Chome-17-7 Kasuga, Nishi Ward, Kumamoto, 860-0047", estimatedDurationMinutes: 30, startTime: "08:00", endTime: "08:30", travelModeFromPrevious: "walking" }),
      stop("d10-s2", { name: "Kumamoto Castle", category: "Castle / landmark", description: "One of Japan's great castles, in central Kumamoto.", costYen: 800, coordinates: near(C.kumamoto, 2), estimatedDurationMinutes: 120, travelModeFromPrevious: "car" }),
      stop("d10-s3", { name: "Beppu onsen town & AMANEK BEPPU YULA-RE", category: "Onsen / lodging", description: "Drive to Beppu's hot-spring 'hells' and check in at AMANEK BEPPU YULA-RE.", coordinates: C.beppu, estimatedDurationMinutes: 150, travelModeFromPrevious: "car" })
    ]
  ),

  // --- Day 11: Kyushu -> Fukuoka (car drop) ---
  buildDay(
    {
      dayNumber: 11,
      date: "2025-05-08",
      title: "Kyushu drive to Fukuoka",
      summary: "Continue through Kyushu and return the car in Fukuoka (Hakata) by 12:00; evening in Fukuoka.",
      meals: lunchDinner("Hakata tonkotsu ramen.", "Yatai (street food stalls) in Fukuoka."),
      totalTransitMinutes: 120
    },
    [
      stop("d11-s1", { name: "Toyota Rent a Car drop-off — Fukuoka (Hakata)", category: "Rental car drop-off", description: "Drop off: Thu May 8, 12:00. 1 Chome-4-10 Toko, Hakata Ward, Fukuoka.", coordinates: C.fukuoka, formattedAddress: "1 Chome-4-10 Toko, Hakata Ward, Fukuoka, 812-0008", estimatedDurationMinutes: 30, startTime: "11:30", endTime: "12:00", travelModeFromPrevious: "car" }),
      stop("d11-s2", { name: "Fukuoka — Hakata & Tenjin", category: "City exploration", description: "Explore Hakata and Tenjin; canal city and riverside yatai.", coordinates: near(C.fukuoka, 2), estimatedDurationMinutes: 180, travelModeFromPrevious: "public_transport" })
    ]
  ),

  // --- Day 12: Fri May 9 — Yamaguchi -> Hiroshima (rental car) ---
  buildDay(
    {
      dayNumber: 12,
      date: "2025-05-09",
      title: "Yamaguchi day trip, on to Hiroshima",
      summary: "Same-day Toyota rental at Shin-Yamaguchi (08:00–18:00), then continue to Hiroshima (Sotetsu Fresa Inn Hiroshima Sta.). Toyoko INN Shin Yamaguchi nearby.",
      meals: lunchDinner("Kawara soba in Yamaguchi.", "Hiroshima-style okonomiyaki."),
      totalTransitMinutes: 150
    },
    [
      stop("d12-s1", { name: "TOYOTA Rent a Car — Shin-Yamaguchi Station", category: "Rental car pickup", description: "Pick up: Fri May 9, 08:00 (same-day drop 18:00). 1-9 Ogorimiyukimachi, Yamaguchi.", coordinates: C.yamaguchi, formattedAddress: "1-9 Ogorimiyukimachi, Yamaguchi, 754-0011", estimatedDurationMinutes: 30, startTime: "08:00", endTime: "08:30", travelModeFromPrevious: "walking" }),
      stop("d12-s2", { name: "Motonosumi Inari Shrine area", category: "Sightseeing", description: "Yamaguchi highlights such as the seaside torii gates and karst plateau.", coordinates: near(C.yamaguchi, 3), estimatedDurationMinutes: 210, travelModeFromPrevious: "car" }),
      stop("d12-s3", { name: "Hiroshima & Sotetsu Fresa Inn Hiroshima Sta.", category: "City / lodging", description: "Transfer to Hiroshima and check in near the station.", coordinates: C.hiroshima, estimatedDurationMinutes: 120, travelModeFromPrevious: "public_transport" })
    ]
  ),

  // --- Day 13: Osaka food + nightlife (saved lists) ---
  buildDay(
    {
      dayNumber: 13,
      date: "2025-05-12",
      title: "Osaka — Namba food & clubs",
      summary: "Osaka day from the saved 'Osaka Food' and 'Osaka Clubs' lists, based at KAMON HOTEL Namba. Okonomiyaki, ramen and Dotonbori nightlife. (Reconstructed from the Wanderlog saved lists.)",
      meals: lunchDinner("Okonomiyaki or takoyaki in Namba.", "Yakiniku/izakaya, then clubs in Dotonbori/Umeda.")
    },
    [...foodStops("d13", C.osaka, osakaFood), ...foodStops("d13c", C.osaka, osakaClubs, osakaFood.length)]
  ),

  // --- Day 14: Mount Yoshino day trip from Osaka ---
  buildDay(
    {
      dayNumber: 14,
      date: "2025-05-13",
      title: "Day trip: Mount Yoshino",
      summary: "Day trip from Osaka to Mount Yoshino, a UNESCO World Heritage site famous for cherry trees, temples and pilgrimage routes.",
      meals: lunchDinner("Kakinoha-zushi or soba near Yoshino.", "Back in Osaka for dinner."),
      totalTransitMinutes: 150
    },
    [
      stop("d14-s1", { name: "Mount Yoshino", category: "Mountain / nature & parks", description: "UNESCO World Heritage site with thousands of cherry trees, ancient temples and pilgrimage routes.", costYen: 1500, coordinates: C.yoshino, estimatedDurationMinutes: 300, startTime: "10:00", endTime: "15:00", travelModeFromPrevious: "public_transport" })
    ]
  ),

  // --- Day 15: Kyoto food + sights (saved list) ---
  buildDay(
    {
      dayNumber: 15,
      date: "2025-05-15",
      title: "Kyoto — food shortlist & Gion",
      summary: "Kyoto day from the saved 'Kyoto Food' list, staying in Shimogyo Ward. Omurice, ramen, soba, Kobe beef and Pontocho bars. (Reconstructed from the Wanderlog saved list.)",
      meals: lunchDinner("Soba/curry or Kichi Kichi omurice (book ahead).", "Kobe beef or yakitori, nightcap in Pontocho.")
    },
    foodStops("d15", C.kyoto, kyotoFood)
  ),

  // --- Day 16: Mon May 19 — Kanazawa -> Shirakawa-go (rental car) ---
  buildDay(
    {
      dayNumber: 16,
      date: "2025-05-19",
      title: "Kanazawa to Shirakawa-go by car",
      summary: "Pick up the Toyota at Kanazawa Station East (08:00). Kanazawa (Henn na Hotel Kanazawa Korinbo), then drive to Shirakawa-go (CURIO Shirakawago).",
      meals: lunchDinner("Kaisen-don at Omicho Market, Kanazawa.", "Hida specialties near Shirakawa-go."),
      totalTransitMinutes: 150
    },
    [
      stop("d16-s1", { name: "TOYOTA Rent a Car — Kanazawa Station East Exit", category: "Rental car pickup", description: "Pick up: Mon May 19, 08:00. Honmachi 2-15-1, Porte Kanazawa Bldg 1F. (Drops in Matsumoto May 22.)", coordinates: C.kanazawa, formattedAddress: "〒920-0853 Ishikawa, Kanazawa, Honmachi, 2 Chome−15-1 ポルテ金沢ビル 1F", estimatedDurationMinutes: 30, startTime: "08:00", endTime: "08:30", travelModeFromPrevious: "walking" }),
      stop("d16-s2", { name: "Kenroku-en & Higashi Chaya", category: "Garden / district", description: "Kanazawa's famous garden and the Higashi Chaya geisha district.", coordinates: near(C.kanazawa, 2), estimatedDurationMinutes: 150, travelModeFromPrevious: "car" }),
      stop("d16-s3", { name: "Shirakawa-go & CURIO Shirakawago", category: "Historic village / lodging", description: "Gassho-zukuri thatched-roof village; check in at CURIO Shirakawago.", coordinates: C.shirakawago, estimatedDurationMinutes: 150, travelModeFromPrevious: "car" })
    ]
  ),

  // --- Day 17: Thu May 22 — Matsumoto (car drop) ---
  buildDay(
    {
      dayNumber: 17,
      date: "2025-05-22",
      title: "Through the Alps to Matsumoto",
      summary: "Drive across the Japan Alps and drop the car in Matsumoto (17:00). Matsumoto Castle; stay at Richmond Hotel Matsumoto.",
      meals: lunchDinner("Soba in the Alps.", "Matsumoto izakaya dinner."),
      totalTransitMinutes: 180
    },
    [
      stop("d17-s1", { name: "Matsumoto Castle", category: "Castle / landmark", description: "Original black-and-white 'Crow Castle', one of Japan's national treasures.", costYen: 700, coordinates: C.matsumoto, estimatedDurationMinutes: 120, travelModeFromPrevious: "car" }),
      stop("d17-s2", { name: "Toyota Rent-a-Car drop-off — Matsumoto", category: "Rental car drop-off", description: "Drop off: Thu May 22, 17:00. 2 Chome-1-20 Fukashi, Matsumoto, Nagano.", coordinates: near(C.matsumoto, 1), formattedAddress: "2 Chome-1-20 Fukashi, Matsumoto, Nagano 390-0815", estimatedDurationMinutes: 30, startTime: "16:30", endTime: "17:00", travelModeFromPrevious: "car" })
    ]
  ),

  // --- Day 18: Karuizawa ---
  buildDay(
    {
      dayNumber: 18,
      date: "2025-05-23",
      title: "Karuizawa resort day",
      summary: "Relaxed day in the Karuizawa highland resort (Tokyu Vacations Karuizawa) — forests, outlets and cafes.",
      meals: lunchDinner("Cafe lunch in Kyu-Karuizawa.", "Resort dinner."),
      totalTransitMinutes: 60
    },
    [
      stop("d18-s1", { name: "Kyu-Karuizawa Ginza & Shiraito Falls", category: "Resort town / nature", description: "Tree-lined shopping street and the nearby Shiraito Falls.", coordinates: C.karuizawa, estimatedDurationMinutes: 210, travelModeFromPrevious: "public_transport" })
    ]
  ),

  // --- Day 19: Sat May 24 — Utsunomiya day (rental car) ---
  buildDay(
    {
      dayNumber: 19,
      date: "2025-05-24",
      title: "Utsunomiya by car",
      summary: "Same-day Toyota rental in Utsunomiya (08:00–17:00) — gyoza capital — based around Richmond Hotel Utsunomiya.",
      meals: lunchDinner("Utsunomiya gyoza crawl.", "More gyoza & local beer."),
      totalTransitMinutes: 90
    },
    [
      stop("d19-s1", { name: "Toyota Rent-a-Car — Utsunomiya (Motoimaizumi)", category: "Rental car pickup", description: "Pick up: Sat May 24, 08:00 (drop 17:00 at Ekimae Dori). 1 Chome-20-17 Motoimaizumi, Utsunomiya.", coordinates: C.utsunomiya, formattedAddress: "1 Chome-20-17 Motoimaizumi, Utsunomiya, Tochigi 321-0954", estimatedDurationMinutes: 30, startTime: "08:00", endTime: "08:30", travelModeFromPrevious: "walking" }),
      stop("d19-s2", { name: "Oya History Museum & gyoza town", category: "Museum / sightseeing", description: "Dramatic underground Oya stone quarry, plus Utsunomiya's gyoza scene.", coordinates: near(C.utsunomiya, 2), estimatedDurationMinutes: 210, travelModeFromPrevious: "car" })
    ]
  ),

  // --- Day 20: Sun May 25 — Fuji area (rental car) + Asakusa ---
  buildDay(
    {
      dayNumber: 20,
      date: "2025-05-25",
      title: "Mt. Fuji area, then back to Tokyo (Asakusa)",
      summary: "Same-day Toyota rental from Shin-Fuji (09:00–18:00) for the optional Fuji-Hakone and Fuji-Q plans, then return to Tokyo (RESOL POSHTEL TOKYO ASAKUSA).",
      meals: lunchDinner("Hoto noodles near Lake Kawaguchi.", "Asakusa dinner back in Tokyo."),
      totalTransitMinutes: 180
    },
    [
      stop("d20-s1", { name: "Toyota Rent a Car — Shinfuji Ekimae", category: "Rental car pickup", description: "Pick up: Sun May 25, 09:00 (same-day drop 18:00). 650-3 Kawanarijima, Fuji, Shizuoka.", coordinates: C.fuji, formattedAddress: "650-3 Kawanarijima, Fuji, Shizuoka 416-0939", estimatedDurationMinutes: 30, startTime: "09:00", endTime: "09:30", travelModeFromPrevious: "walking" }),
      stop("d20-s2", { name: "Hakone Shrine", category: "Shinto shrine (optional plan)", description: "Lakefront shrine with a small museum; from the 'Optional — Fuji/Hakone' list.", coordinates: C.hakone, estimatedDurationMinutes: 75, travelModeFromPrevious: "car" }),
      stop("d20-s3", { name: "Owakudani, Hakone", category: "Scenic spot (optional plan)", description: "Volcanic valley with sulfur vents and black eggs (Oowakudani Kurotamagokan).", coordinates: near(C.hakone, 2), estimatedDurationMinutes: 90, travelModeFromPrevious: "car" }),
      stop("d20-s4", { name: "Hakone Open-Air Museum", category: "Sculpture museum (optional plan)", description: "Outdoor sculpture park with indoor exhibits and a natural hot-spring foot bath.", coordinates: near(C.hakone, 3), estimatedDurationMinutes: 90, travelModeFromPrevious: "car" }),
      stop("d20-s5", { name: "Mishima Sky Walk", category: "Suspension bridge (optional plan)", description: "Japan's longest pedestrian suspension bridge, with Mt. Fuji views.", coordinates: { lat: 35.1271, lng: 138.9233 }, estimatedDurationMinutes: 60, travelModeFromPrevious: "car" })
    ]
  ),

  // --- Day 21: Optional Fuji-Q + Ninja Dojo (saved extras) ---
  buildDay(
    {
      dayNumber: 21,
      date: "2025-05-26",
      title: "Optional extras — Fuji-Q & Ninja Dojo",
      summary: "Flex day for the saved optional plans: Fuji-Q Highland thrill park and the Ninja Dojo & Store experience in Tokyo. (Reconstructed from the Wanderlog 'optional' lists.)",
      meals: lunchDinner("Park food at Fuji-Q.", "Tokyo farewell dinner.")
    },
    [
      stop("d21-s1", { name: "Fuji-Q Highland", category: "Amusement park (optional plan)", description: "Amusement park with record-breaking roller coasters, a haunted attraction and a kids' area.", costYen: 6300, coordinates: C.fujiq, estimatedDurationMinutes: 300, startTime: "09:00", endTime: "14:00", travelModeFromPrevious: "car" }),
      stop("d21-s2", { name: "NINJA DOJO and STORE", category: "Experience / martial arts school", description: "Hands-on ninja experience and shop in Tokyo (from the saved 'untitled' list).", coordinates: { lat: 35.6906, lng: 139.7, },  estimatedDurationMinutes: 90, travelModeFromPrevious: "public_transport" })
    ]
  )
];

// =========================================================================
// Meal suggestions (between specific activities)
// =========================================================================

const FOOD_DAY_NUMBERS = new Set([8, 13, 15]);

// Cuisines chosen earlier in the trip feed back here so variety builds over the
// month — the recommender penalises repeats more as the traveller's variety
// preference rises.
const recentCuisines: string[] = [];

const mealSlotsForDay = (day: { dayNumber: number; stops: { id: string }[] }) => {
  if (FOOD_DAY_NUMBERS.has(day.dayNumber) || day.stops.length === 0) return [];
  const pool = poolForDay(day.dayNumber);
  const slot = (mealType: "lunch" | "dinner", time: string, afterStopId: string) => {
    const ctx: MealContext = {
      mealType,
      time,
      foodPreferences: TRIP_FOOD_PREFS,
      budgetLevel: TRIP_BUDGET,
      mealHistory: TRIP_MEAL_HISTORY,
      variety: TRIP_MEAL_VARIETY,
      recentCuisines: [...recentCuisines]
    };
    const options = recommendMeals(pool, ctx, 3);
    if (options[0]?.cuisine) recentCuisines.push(options[0].cuisine);
    return {
      id: `d${day.dayNumber}-${mealType}`,
      mealType,
      suggestedTime: time,
      afterStopId,
      options,
      note:
        mealType === "lunch"
          ? "Lunch break between the morning and afternoon stops."
          : "Dinner to wrap up the day near the last stop."
    };
  };
  return [
    slot("lunch", "12:30", day.stops[0].id),
    slot("dinner", "19:30", day.stops[day.stops.length - 1].id)
  ];
};

const daysWithMeals = days.map((day) => ({ ...day, mealSlots: mealSlotsForDay(day) }));

// =========================================================================
// Assemble + validate
// =========================================================================

const now = "2025-04-01T09:00:00.000Z";

export const japanTripPlan: TripPlan = tripPlanSchema.parse({
  id: "sample-japan-2025",
  title: "Trip to Japan",
  destination: "Japan",
  summary:
    "A ~1-month spring trip across Japan (Tokyo, Hokkaido, Kyushu, Yamaguchi/Hiroshima, Kansai, Hokuriku, the Japan Alps and the Fuji area), based on a shared Wanderlog itinerary. Used as a fixed test case for feature testing.",
  assumptions: [
    "Derived from the public Wanderlog 'Trip to Japan' by Itay Cohen (https://wanderlog.com/view/nbhrfkgccu/trip-to-japan/shared).",
    "Tokyo days 1-3 (Apr 24-26) use the source's real ordered stops; remaining days are anchored to the trip's real flights, hotels and rental cars.",
    "The source's saved restaurant/club/attraction lists (Tokyo Food, Kyoto Food, Osaka Food, Osaka Clubs, day trips, optionals) are placed into the matching city days.",
    "Coordinates for saved food/optional stops are approximate, offset from each city center for map/route testing.",
    "Flight times and rental-car pickup/drop-off times are taken from the itinerary; intermediate dates between captured legs are spaced for realism."
  ],
  days: daysWithMeals,
  globalWarnings: [
    { severity: "info", code: "RECONSTRUCTED_FIXTURE", message: "This itinerary is a reconstructed test fixture derived from a shared Wanderlog trip.", suggestedFix: "Use as-is for feature testing; do not treat times as booked." },
    { severity: "warning", code: "LONG_TRIP", message: "The trip spans roughly a month with several internal flights and rental-car legs.", suggestedFix: "Verify multi-region pacing when testing pacing/feasibility features." }
  ],
  alternatives: [
    { title: "Skip the optional Fuji-Q day", description: "Drop Day 21's Fuji-Q + Ninja Dojo to end the trip more slowly in Tokyo.", affectedDayNumber: 21, tradeoffs: ["Less travel fatigue at the end", "Miss the thrill-park experience"] },
    { title: "Swap Mount Yoshino for a rest day", description: "Replace the Day 14 Yoshino day trip with downtime in Osaka.", affectedDayNumber: 14, tradeoffs: ["More recovery mid-trip", "Miss a UNESCO World Heritage cherry-blossom site"] }
  ],
  currency: {
    // Amounts on stops/segments/todos are in their native currency (mostly ¥);
    // these rates convert any of them into the traveller's home currency (₪) for
    // a comparable estimate. Each rate is "units of ILS per 1 unit of the code".
    home: "ILS",
    local: "JPY",
    rates: { JPY: 0.025, ILS: 1, USD: 3.7 }
  },
  members: [
    { id: "m1", name: "Itay Cohen", role: "owner", email: "itay@example.com", color: "#2563eb" },
    { id: "m2", name: "Noa Levi", role: "editor", email: "noa@example.com", color: "#db2777" },
    { id: "m3", name: "Daniel Kim", role: "voter", email: "daniel@example.com", color: "#059669" },
    { id: "m4", name: "Maya Tan", role: "viewer", email: "maya@example.com", color: "#d97706" }
  ],
  todos: [
    { id: "t1", category: "documents", title: "Check passports & entry rules", status: "booked", detail: "All four travellers; Japan is visa-free for short stays for many nationalities.", recommendedLeadDays: 60, subtasks: [
      { id: "t1-a", title: "Passports valid 6+ months beyond return", done: true },
      { id: "t1-b", title: "Photocopy / photograph every passport", done: false },
      { id: "t1-c", title: "Confirm visa-free eligibility per traveller", done: true },
      { id: "t1-d", title: "Save emergency contacts & embassy details", optional: true, done: false }
    ] },
    { id: "t2", category: "insurance", title: "Buy travel insurance", status: "in_progress", detail: "Medical + trip-cancellation cover for the ~1-month trip. Edit the price once you've actually bought it.", cost: { amount: 320, currency: "ILS", perPerson: true }, recommendedLeadDays: 14 },
    { id: "t3", category: "transport", title: "Book the four internal flights", status: "booked", detail: "JAL JL531, JL2757, JL588, JL639 on their fixed dates.", recommendedLeadDays: 45 },
    { id: "t4", category: "transport", title: "Decide JR Pass vs point-to-point tickets", status: "todo", detail: "Heavy intercity rail — price a 7-day pass against individual fares.", recommendedLeadDays: 7 },
    { id: "t5", category: "transport", title: "Confirm the rental-car bookings", status: "in_progress", detail: "Sapporo, Hakodate, Kumamoto→Fukuoka, Shin-Yamaguchi, Kanazawa→Matsumoto, Utsunomiya and Fuji legs.", relatedDayNumber: 4, recommendedLeadDays: 21 },
    { id: "t6", category: "documents", title: "Get International Driving Permits", status: "todo", detail: "Required for every driver before any rental-car pickup.", recommendedLeadDays: 21 },
    { id: "t7", category: "lodging", title: "Confirm all hotel reservations", status: "booked", detail: "All 12 hotels across the route are reserved.", recommendedLeadDays: 30 },
    { id: "t8", category: "reservation", title: "Book Kichi Kichi Omurice (Kyoto)", status: "todo", detail: "Reservations open ~1 month ahead and fill within minutes — stays calm until the window opens, then it's urgent.", relatedDayNumber: 15, bookingOpensDaysBeforeTrip: 30, recommendedLeadDays: 29 },
    { id: "t9", category: "reservation", title: "Reserve a high-end Tokyo sushi counter", status: "optional", detail: "Sushisho Masa / Ebisu Endou — only if you want a splurge night.", relatedDayNumber: 8, reservationOptional: true, bookingOpensDaysBeforeTrip: 30, cost: { amount: 18000, currency: "JPY", perPerson: true } },
    { id: "t10", category: "reservation", title: "Ramen & izakaya food days", status: "not_required", detail: "Most food-list stops are walk-in; expect to queue at peak times.", reservationOptional: true },
    { id: "t11", category: "activity", title: "Buy Warner Bros. Studio Tour tickets", status: "booked", detail: "Timed entry; sells out weeks ahead.", relatedDayNumber: 3, cost: { amount: 6500, currency: "JPY", perPerson: true }, recommendedLeadDays: 40 },
    { id: "t12", category: "activity", title: "Pre-book Fuji-Q Highland passes", status: "todo", detail: "Optional thrill-park day.", relatedDayNumber: 21, reservationOptional: true, cost: { amount: 6300, currency: "JPY", perPerson: true }, recommendedLeadDays: 3 },
    { id: "t13", category: "transport", title: "Set up Suica/PASMO in your phone wallet", status: "todo", detail: "Tap-to-ride on Tokyo/Osaka transit and pay at convenience stores.", recommendedLeadDays: 2 },
    { id: "t14", category: "packing", title: "Pack for spring + onsen", status: "todo", detail: "Layers for April in Hokkaido; small towel and coins for the Beppu onsen.", recommendedLeadDays: 2, subtasks: [
      { id: "t14-a", title: "Light layers + one warm mid-layer", done: false },
      { id: "t14-b", title: "Comfortable walking shoes", done: false },
      { id: "t14-c", title: "Compact umbrella / light rain shell", done: false },
      { id: "t14-d", title: "Quick-dry onsen towel", optional: true, done: false },
      { id: "t14-e", title: "Coin purse for vending machines & lockers", optional: true, done: false },
      { id: "t14-f", title: "Reusable chopsticks / cutlery", optional: true, done: false },
      { id: "t14-g", title: "Daypack for day trips", done: false },
      { id: "t14-h", title: "Swimwear (Fuji-Q / hotel baths)", optional: true, done: false }
    ] },
    { id: "t15", category: "other", title: "Buy commodities & provisions", status: "todo", detail: "Day-to-day kit and consumables to sort before or on arrival.", recommendedLeadDays: 5, subtasks: [
      { id: "t15-a", title: "eSIM or pocket Wi-Fi for the group", done: false },
      { id: "t15-b", title: "Type A power adapter + multi-port charger", done: false },
      { id: "t15-c", title: "Power bank (carry-on only)", done: false },
      { id: "t15-d", title: "Personal medication + basic first-aid", done: false },
      { id: "t15-e", title: "Cash for first day (¥ from ATM/airport)", done: false },
      { id: "t15-f", title: "Hand towel (many restrooms have none)", optional: true, done: false },
      { id: "t15-g", title: "Motion-sickness tablets for winding drives", optional: true, done: false }
    ] },
    { id: "t16", category: "other", title: "Souvenirs & gifts", status: "optional", detail: "Omiyage, KitKats, crafts and presents to bring home — set aside budget and a spare bag.", reservationOptional: true, subtasks: [] }
  ],
  aiProvider: "fixture",
  travelDataProvider: "wanderlog-import",
  createdAt: now,
  updatedAt: now
});

/**
 * A matching TripRequest, so the same test case can also drive the consultation
 * and planner flows (not just the finished plan).
 */
export const japanTripRequest: TripRequest = tripRequestSchema.parse({
  destination: "Japan",
  startDate: "2025-04-24",
  endDate: "2025-05-26",
  travelers: 4,
  travelStyle: ["food-focused", "city + nature", "road trip"],
  interests: ["food", "anime & pop culture", "nature", "onsen", "history", "nightlife"],
  budgetLevel: "medium",
  pace: "intense",
  transportation: "mixed",
  foodPreferences: TRIP_FOOD_PREFS,
  mealHistory: TRIP_MEAL_HISTORY,
  mealVariety: TRIP_MEAL_VARIETY,
  mustSee: ["Tokyo", "Sapporo", "Hakodate", "Kyoto", "Osaka", "Mount Yoshino", "Mt. Fuji area"],
  constraints: ["internal flights on fixed dates", "rental cars on specific legs"]
});

export default japanTripPlan;
