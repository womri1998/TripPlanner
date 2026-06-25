import { Money, TripCurrency } from "./schemas";

/**
 * Lightweight, static currency reference used to give generated trips a
 * native-currency context plus a home-currency estimate. Rates are coarse and
 * for rough budgeting only — not live FX.
 */

/** Approximate USD value of 1 unit of each currency. */
const USD_PER: Record<string, number> = {
  USD: 1,
  JPY: 0.0067,
  EUR: 1.08,
  GBP: 1.27,
  ILS: 0.27,
  THB: 0.028,
  KRW: 0.00073,
  AUD: 0.66,
  CAD: 0.74,
  CHF: 1.12,
  CNY: 0.14,
  INR: 0.012,
  MXN: 0.058,
  SGD: 0.74,
  AED: 0.27,
  VND: 0.00004
};

/** Map a destination string to the currency used on the ground. */
const DESTINATION_CURRENCY: Array<[RegExp, string]> = [
  [/japan|tokyo|osaka|kyoto|hokkaido|kanazawa/i, "JPY"],
  [/united kingdom|\buk\b|london|england|scotland|wales/i, "GBP"],
  [/united states|\busa\b|america|new york|california|hawaii/i, "USD"],
  [/israel|tel aviv|jerusalem/i, "ILS"],
  [/thailand|bangkok|phuket/i, "THB"],
  [/korea|seoul|busan/i, "KRW"],
  [/australia|sydney|melbourne/i, "AUD"],
  [/canada|toronto|vancouver/i, "CAD"],
  [/china|beijing|shanghai/i, "CNY"],
  [/india|delhi|mumbai|goa/i, "INR"],
  [/mexico|cancun|mexico city/i, "MXN"],
  [/singapore/i, "SGD"],
  [/dubai|abu dhabi|emirates|\buae\b/i, "AED"],
  [/vietnam|hanoi|ho chi minh/i, "VND"],
  [/france|italy|spain|germany|portugal|greece|netherlands|ireland|austria|belgium|paris|rome|madrid|berlin|lisbon|amsterdam/i, "EUR"]
];

const rate = (code: string, home: string): number | undefined => {
  const usdPerCode = USD_PER[code.toUpperCase()];
  const usdPerHome = USD_PER[home.toUpperCase()];
  if (!usdPerCode || !usdPerHome) return undefined;
  return usdPerCode / usdPerHome; // home units per 1 code unit
};

/**
 * Build a TripCurrency for a destination. `home` is the traveller's currency
 * (defaults to USD). Returns undefined only if the home currency is unknown.
 */
export const currencyForDestination = (destination: string, home = "USD"): TripCurrency | undefined => {
  const local = DESTINATION_CURRENCY.find(([pattern]) => pattern.test(destination))?.[1] ?? home;
  const rates: Record<string, number> = {};
  for (const code of new Set([home, local, "USD"])) {
    const value = rate(code, home);
    if (value !== undefined) rates[code] = value;
  }
  if (rates[home] === undefined) return undefined;
  return { home, local, rates };
};

/** Reference per-person spend per cost bucket, in USD. */
const USD_BUCKET: Record<string, number> = { free: 0, low: 10, medium: 28, high: 65, unknown: 14 };

/**
 * Turn a coarse cost bucket into a concrete amount in the trip's local
 * currency, so generated trips show real money rather than just a label.
 */
export const estimateLocalCost = (costLevel: string | undefined, currency: TripCurrency): Money | undefined => {
  const usd = USD_BUCKET[costLevel ?? "unknown"];
  if (usd === undefined) return undefined;
  const code = currency.local ?? currency.home;
  if (usd === 0) return { amount: 0, currency: code, perPerson: true };
  const usdPerCode = USD_PER[code.toUpperCase()];
  if (!usdPerCode) return undefined;
  const local = usd / usdPerCode;
  const rounded = local >= 1000 ? Math.round(local / 100) * 100 : local >= 100 ? Math.round(local / 10) * 10 : Math.round(local);
  return { amount: rounded, currency: code, perPerson: true };
};
