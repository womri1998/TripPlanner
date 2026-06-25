import { Money, TripCurrency } from "./schemas";

/**
 * Money helpers. Amounts are stored in their own currency (often the local one,
 * e.g. JPY); a trip's `currency.rates` map converts any of them into the
 * traveller's home currency for a comparable estimate. Each rate is "units of
 * home per 1 unit of the keyed currency", so `rates[home]` is 1.
 */

const SYMBOLS: Record<string, string> = {
  USD: "$",
  JPY: "¥",
  ILS: "₪",
  EUR: "€",
  GBP: "£",
  AUD: "A$",
  CAD: "C$"
};

export const currencySymbol = (code: string): string => SYMBOLS[code.toUpperCase()] ?? `${code.toUpperCase()} `;

/** Convert a money amount into the trip's home currency, or null if no rate. */
export const toHome = (money: Money, currency?: TripCurrency): number | null => {
  if (!currency) return null;
  const rate = currency.rates[money.currency] ?? currency.rates[money.currency.toUpperCase()];
  if (rate === undefined) return null;
  return money.amount * rate;
};

/** Format a bare numeric amount in a currency code, e.g. "¥1,200". */
export const formatAmount = (amount: number, code: string): string =>
  `${currencySymbol(code)}${Math.round(amount).toLocaleString("en-US")}`;

/** Format a money amount in its own currency. */
export const formatMoney = (money: Money): string => formatAmount(money.amount, money.currency);

/**
 * Native amount plus a home-currency estimate, e.g. "¥1,200 (≈$8)". Falls back
 * to the native string alone when the amount is already in the home currency or
 * no conversion rate is available.
 */
export const formatWithHome = (money: Money, currency?: TripCurrency): string => {
  const native = formatMoney(money);
  if (!currency || money.currency.toUpperCase() === currency.home.toUpperCase()) return native;
  const home = toHome(money, currency);
  if (home === null) return native;
  return `${native} (≈${formatAmount(home, currency.home)})`;
};
