import { ActivityType, RouteSegment, Stop, TripCurrency, TripPlan } from "./schemas";
import { inferActivityType } from "./activityTypes";

/**
 * Cost estimation. When a trip has no concrete price for something that clearly
 * costs money, we fill in a transparent, clearly-labeled estimate so the budget
 * is complete. Heuristics are anchored in USD and converted to the trip's home
 * currency via its USD rate when available (else used as rough home units).
 *
 * Estimates are *place-aware*: the specific stop's activity type, cost level and
 * name/category keywords refine the figure (a theme park ≫ a shrine), so two
 * "unknown price" attractions don't get the same number.
 *
 * Double-counting is avoided by construction: transport/lodging stops are left to
 * route fares / trip-level lodging; flights whose arriving leg already carries a
 * fare are skipped; insurance/car estimates are skipped when a concrete booking
 * price exists.
 */

export type BudgetBucket = "food" | "commodity" | "transportation" | "attractions" | "sports";
export type EstimateTier = "low" | "medium" | "high";

const ATTRACTION_USD = { themepark: 60, observation: 18, museum: 12, castle: 12, aquarium: 18, zoo: 16, temple: 5, garden: 6, onsen: 14, default: 10 };
const COST_LEVEL_USD: Record<string, number> = { free: 0, low: 7, medium: 16, high: 40, unknown: 0 };
const MEAL_USD = 16;
const SPORTS_USD = 25;
const SEGMENT_BASE_USD: Record<string, number> = { walking: 0, bicycling: 2, public_transport: 3, car: 8, unknown: 3 };
const LODGING_NIGHT_USD: Record<EstimateTier, number> = { low: 70, medium: 150, high: 300 };
const CAR_DAY_USD = 55;
const INSURANCE_DAY_USD = 7;
const FLIGHT_USD = 150;

const usdToHome = (usd: number, currency?: TripCurrency): number | null => {
  if (usd <= 0) return null;
  if (!currency) return usd;
  const usdRate = currency.rates.USD ?? currency.rates.usd;
  if (usdRate) return usd * usdRate;
  return usd; // no USD rate — use the figure as a rough home-currency amount
};

const attractionUsd = (stop: Stop): number => {
  const text = `${stop.category} ${stop.name}`.toLowerCase();
  if (/theme park|amusement|fuji-?q|studio tour|harry potter|e-?sports/.test(text)) return ATTRACTION_USD.themepark;
  if (/observation|tower|deck|\bsky\b/.test(text)) return ATTRACTION_USD.observation;
  if (/museum|gallery/.test(text)) return ATTRACTION_USD.museum;
  if (/castle|palace/.test(text)) return ATTRACTION_USD.castle;
  if (/aquarium/.test(text)) return ATTRACTION_USD.aquarium;
  if (/\bzoo\b|safari/.test(text)) return ATTRACTION_USD.zoo;
  if (/onsen|hot spring|\bspa\b/.test(text)) return ATTRACTION_USD.onsen;
  if (/temple|shrine/.test(text)) return ATTRACTION_USD.temple;
  if (/garden|\bpark\b|falls/.test(text)) return ATTRACTION_USD.garden;
  return ATTRACTION_USD.default;
};

/** Estimated home-currency cost for a stop without a concrete price, with its activity type. */
export const estimateStopHome = (stop: Stop, currency?: TripCurrency): { amountHome: number; type: ActivityType } | null => {
  if (stop.estimatedCost) return null;
  if (stop.costLevel === "free") return null;
  const type = stop.activityType ?? inferActivityType(stop.category, stop.name);
  let usd = 0;
  switch (type) {
    case "transport":
    case "lodging":
      return null; // covered by route fares / trip-level lodging
    case "food":
    case "nightlife":
      usd = stop.costLevel && stop.costLevel !== "unknown" ? COST_LEVEL_USD[stop.costLevel] : MEAL_USD;
      break;
    case "sports":
      usd = SPORTS_USD;
      break;
    case "relaxation":
      usd = ATTRACTION_USD.onsen;
      break;
    case "shopping":
    case "other":
      usd = 0; // discretionary — left to the souvenir/spending todos
      break;
    default:
      usd = stop.costLevel && stop.costLevel !== "unknown" ? COST_LEVEL_USD[stop.costLevel] : attractionUsd(stop);
  }
  const amountHome = usdToHome(usd, currency);
  return amountHome === null ? null : { amountHome, type };
};

/** Estimated home-currency fare for a route leg without a concrete cost. */
export const estimateSegmentHome = (segment: RouteSegment, currency?: TripCurrency): number | null => {
  if (segment.cost || segment.status === "unavailable") return null;
  const base = SEGMENT_BASE_USD[segment.mode] ?? SEGMENT_BASE_USD.unknown;
  const km = segment.distanceKm ?? 0;
  const perKm = segment.mode === "car" ? 0.2 : segment.mode === "public_transport" ? 0.1 : 0;
  return usdToHome(base + perKm * km, currency);
};

/**
 * Trip-level bookings the itinerary implies but rarely prices: lodging, travel
 * insurance, car rental, and any flights without a fare. Skipped when a concrete
 * booking already covers them.
 */
export const estimateTripBookingsHome = (
  plan: TripPlan,
  tier: EstimateTier = "medium"
): Array<{ category: BudgetBucket; label: string; amountHome: number }> => {
  const currency = plan.currency;
  const travelers = Math.max(1, plan.members.length || 2);
  const days = plan.days.length;
  const out: Array<{ category: BudgetBucket; label: string; amountHome: number }> = [];
  const add = (category: BudgetBucket, label: string, usd: number): void => {
    const amountHome = usdToHome(usd, currency);
    if (amountHome !== null) out.push({ category, label, amountHome: Math.round(amountHome) });
  };

  const activityTypeOf = (stop: Stop): ActivityType => stop.activityType ?? inferActivityType(stop.category, stop.name);

  // Lodging
  const hasLodgingCost =
    plan.todos.some((todo) => todo.category === "lodging" && todo.cost) ||
    plan.days.some((day) => day.stops.some((stop) => activityTypeOf(stop) === "lodging" && stop.estimatedCost));
  const nights = Math.max(0, days - 1);
  if (!hasLodgingCost && nights > 0) {
    const rooms = Math.ceil(travelers / 2);
    add("commodity", `Lodging (~${nights} nights × ${rooms} room${rooms > 1 ? "s" : ""})`, nights * rooms * LODGING_NIGHT_USD[tier]);
  }

  // Insurance
  if (!plan.todos.some((todo) => todo.category === "insurance" && todo.cost)) {
    add("commodity", "Travel insurance", days * travelers * INSURANCE_DAY_USD);
  }

  // Car rental
  const carDays = plan.days.filter((day) => day.routeSegments.some((segment) => segment.mode === "car")).length;
  const hasCarCost = plan.todos.some((todo) => todo.category === "transport" && /car|rental/i.test(todo.title) && todo.cost);
  if (carDays > 0 && !hasCarCost) add("transportation", `Car rental (~${carDays} days)`, carDays * CAR_DAY_USD);

  // Flights with no fare anywhere (stop cost or arriving leg)
  let unpricedFlights = 0;
  for (const day of plan.days) {
    day.stops.forEach((stop) => {
      if (!/flight/i.test(`${stop.category} ${stop.name}`) || stop.estimatedCost) return;
      const leg = day.routeSegments.find((segment) => segment.destinationStopId === stop.id);
      if (leg?.cost) return;
      unpricedFlights += 1;
    });
  }
  if (unpricedFlights > 0) add("transportation", `Flights (~${unpricedFlights})`, unpricedFlights * FLIGHT_USD * travelers);

  return out;
};
