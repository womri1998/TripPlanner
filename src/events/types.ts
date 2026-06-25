/**
 * Events domain. A provider-neutral shape for "things happening" that a traveler
 * might plan a trip around — concerts, sports, festivals, performing arts, and
 * public holidays. Providers (Ticketmaster, Nager.Date, a mock, and later
 * PredictHQ) map their responses into EventItem so scoring and UI stay stable.
 */

export type EventCategory =
  | "concert"
  | "festival"
  | "performing_arts"
  | "sports"
  | "holiday"
  | "expo"
  | "community"
  | "other";

export type EventItem = {
  id: string;
  source: string;
  title: string;
  category: EventCategory;
  /** ISO date or date-time the event starts. */
  start: string;
  end?: string;
  venueName?: string;
  city?: string;
  /** ISO 3166-1 alpha-2, when known. */
  countryCode?: string;
  coordinates?: { lat: number; lng: number };
  url?: string;
  imageUrl?: string;
  /**
   * 0..1 general popularity / attractiveness. Real for providers that expose it
   * (PredictHQ rank); a transparent heuristic for Ticketmaster (see provider).
   */
  popularity: number;
  /** True when popularity is a derived estimate rather than a provider metric. */
  popularityEstimated: boolean;
  /** Free-text terms (sub-genre, performer, sport) used for interest matching. */
  keywords: string[];
};

export type EventsQuery = {
  /** City / destination free text. */
  near?: string;
  /** ISO 3166-1 alpha-2 country code (drives holidays, filters events). */
  countryCode?: string;
  coordinates?: { lat: number; lng: number };
  radiusKm?: number;
  /** ISO date (yyyy-mm-dd). */
  startDate?: string;
  endDate?: string;
  categories?: EventCategory[];
  limit?: number;
};

export interface IEventsProvider {
  readonly providerName: string;
  /**
   * Returns events for the query. Throws ExternalServiceError on a hard failure
   * (e.g. a missing API key) so the caller can surface it visibly rather than
   * silently degrading to empty/fake data.
   */
  listEvents(query: EventsQuery): Promise<EventItem[]>;
}
