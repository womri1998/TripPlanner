import { fetchEventsJson } from "./http";
import { EventItem, EventsQuery, IEventsProvider } from "./types";

type NagerHoliday = {
  date?: string;
  localName?: string;
  name?: string;
  countryCode?: string;
  global?: boolean;
  types?: string[];
};

/**
 * Public holidays from Nager.Date (free, no key, global). Needs an ISO-2 country
 * code on the query — the events route infers it from ticketed-event results when
 * the caller doesn't supply one. Holidays are broadly "popular" by nature, so
 * nationwide (global) holidays score higher than regional observances.
 */
export class NagerHolidaysProvider implements IEventsProvider {
  public readonly providerName = "nager";

  public async listEvents(query: EventsQuery): Promise<EventItem[]> {
    const country = query.countryCode?.toUpperCase();
    if (!country) return [];

    const startYear = query.startDate ? new Date(query.startDate).getUTCFullYear() : new Date().getUTCFullYear();
    const endYear = query.endDate ? new Date(query.endDate).getUTCFullYear() : startYear;
    const years = Array.from(new Set([startYear, Math.min(endYear, startYear + 1)]));

    const windowStart = query.startDate ?? new Date().toISOString().slice(0, 10);
    const windowEnd = query.endDate;

    const all = (
      await Promise.all(
        years.map((year) =>
          fetchEventsJson<NagerHoliday[]>(`https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`, "Nager.Date holidays").catch(() => [])
        )
      )
    ).flat();

    return all.flatMap((holiday): EventItem[] => {
      if (!holiday.date || (!holiday.localName && !holiday.name)) return [];
      if (holiday.date < windowStart) return [];
      if (windowEnd && holiday.date > windowEnd) return [];
      const global = holiday.global !== false;
      return [{
        id: `nager-${country}-${holiday.date}`,
        source: "nager",
        title: holiday.localName ?? holiday.name ?? "Public holiday",
        category: "holiday",
        start: holiday.date,
        countryCode: holiday.countryCode ?? country,
        popularity: global ? 0.8 : 0.55,
        popularityEstimated: false,
        keywords: ["holiday", "public", ...(holiday.types ?? []).map((type) => type.toLowerCase())]
      }];
    });
  }
}
