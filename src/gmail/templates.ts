import { GmailMessage } from "./client";
import { ParsedBooking } from "./booking";

/**
 * Deterministic parsers for common, well-structured confirmation emails. These
 * run first; anything they don't recognize falls through to the LLM parser.
 * One booking per email (the dominant one) keeps matching simple.
 */

const SYMBOL_TO_CODE: Record<string, string> = { "$": "USD", "€": "EUR", "£": "GBP", "¥": "JPY", "₪": "ILS" };

const senderName = (from: string): string => {
  const named = from.match(/^\s*"?([^"<]+?)"?\s*</);
  if (named) return named[1].trim();
  const domain = from.match(/@([\w.-]+)/);
  return domain ? domain[1] : from.trim();
};

const subjectTitle = (subject: string): string =>
  subject.replace(/^(re|fwd):\s*/i, "").replace(/\s+/g, " ").trim().slice(0, 80);

/** Find a money amount, preferring lines that look like a total/paid figure. */
export const extractAmount = (text: string): { amount: number; currency: string } | null => {
  const pattern = /(?:(USD|EUR|GBP|JPY|ILS|CAD|AUD|CHF)\s*)?([$€£¥₪])?\s*([\d][\d,]*(?:\.\d{1,2})?)/gi;
  const candidates: Array<{ amount: number; currency: string; prioritized: boolean }> = [];
  for (const line of text.split(/\n|\.|;/)) {
    const prioritized = /total|amount|grand|paid|charged|price|fare/i.test(line);
    let match: RegExpExecArray | null;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(line)) !== null) {
      const code = match[1]?.toUpperCase() ?? (match[2] ? SYMBOL_TO_CODE[match[2]] : undefined);
      if (!code) continue;
      const amount = Number(match[3].replace(/,/g, ""));
      if (!Number.isFinite(amount) || amount <= 0) continue;
      candidates.push({ amount, currency: code, prioritized });
    }
  }
  if (candidates.length === 0) return null;
  const prioritized = candidates.filter((candidate) => candidate.prioritized);
  const pool = prioritized.length ? prioritized : candidates;
  const best = pool.reduce((max, candidate) => (candidate.amount > max.amount ? candidate : max));
  return { amount: best.amount, currency: best.currency };
};

const extractConfirmation = (text: string): string | undefined =>
  text.match(/(?:confirmation|booking|reservation|reference|record locator|pnr)\s*(?:number|no\.?|code|#|id)?\s*[:#]?\s*([A-Z0-9]{5,10})/i)?.[1];

const extractRoute = (text: string): string | undefined => {
  const route = text.match(/\b([A-Z]{3})\s*(?:→|-|to|–|—|>)\s*([A-Z]{3})\b/);
  return route ? `${route[1]} → ${route[2]}` : undefined;
};

const extractDate = (text: string): string | undefined => {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const named = text.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})\b/i);
  if (named) {
    const parsed = new Date(`${named[1]} ${named[2]} ${named[3]}`);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return undefined;
};

const extractTime = (text: string): string | undefined => text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/)?.[0];

const extractDateTime = (text: string): string | undefined => {
  const date = extractDate(text);
  const time = extractTime(text);
  if (date && time) return `${date}T${time.padStart(5, "0")}`;
  return date;
};

export const parseWithTemplate = (message: GmailMessage): ParsedBooking | null => {
  const haystack = `${message.from} ${message.subject} ${message.body}`.toLowerCase();
  const money = extractAmount(message.body) ?? extractAmount(message.subject);
  const base = {
    provider: senderName(message.from),
    confirmation: extractConfirmation(message.body) ?? extractConfirmation(message.subject),
    amount: money?.amount,
    currency: money?.currency,
    source: "template" as const
  };

  const flight = message.subject.match(/\b([A-Z]{2}\d{2,4})\b/) ?? message.body.match(/\bflight\s+([A-Z]{2}\d{2,4})\b/i);
  if (/flight|boarding|e-?ticket|itinerary|airlines?\b/.test(haystack) && flight) {
    return { type: "flight", title: `Flight ${flight[1].toUpperCase()}`, start: extractDateTime(message.body), location: extractRoute(message.body), ...base };
  }
  if (/booking\.com|airbnb|hotel|ryokan|hostel|reservation confirmed|check-?in|\bnights?\b/.test(haystack)) {
    return { type: "lodging", title: subjectTitle(message.subject) || "Lodging booking", start: extractDate(message.body), ...base };
  }
  if (/car rental|rent-?a-?car|hertz|avis|budget|toyota rent|orix|enterprise|\bsixt\b/.test(haystack)) {
    return { type: "car_rental", title: subjectTitle(message.subject) || "Car rental", start: extractDateTime(message.body), ...base };
  }
  if (/insurance|\bpolicy\b|coverage|cover note/.test(haystack)) {
    return { type: "insurance", title: subjectTitle(message.subject) || "Travel insurance", ...base };
  }
  if (/reservation/.test(haystack) && /restaurant|\btable\b|opentable|tablecheck|dining|omakase|sushi|dinner|lunch/.test(haystack)) {
    return { type: "restaurant", title: subjectTitle(message.subject) || "Restaurant reservation", start: extractDateTime(message.body), ...base };
  }
  return null;
};
