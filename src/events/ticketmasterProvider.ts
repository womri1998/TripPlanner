import { ExternalServiceError } from "../tools/errors";
import { fetchEventsJson } from "./http";
import { EventCategory, EventItem, EventsQuery, IEventsProvider } from "./types";

type TmImage = { url?: string; width?: number; ratio?: string };
type TmClassification = {
  segment?: { name?: string };
  genre?: { name?: string };
  subGenre?: { name?: string };
};
type TmVenue = {
  name?: string;
  city?: { name?: string };
  country?: { countryCode?: string };
  location?: { latitude?: string; longitude?: string };
};
type TmEvent = {
  id?: string;
  name?: string;
  url?: string;
  images?: TmImage[];
  dates?: { start?: { dateTime?: string; localDate?: string } };
  classifications?: TmClassification[];
  _embedded?: { venues?: TmVenue[] };
};
type TmResponse = { _embedded?: { events?: TmEvent[] }; page?: { totalElements?: number } };

const SEGMENT_TO_CATEGORY: Record<string, EventCategory> = {
  music: "concert",
  sports: "sports",
  "arts & theatre": "performing_arts",
  "arts & theater": "performing_arts",
  miscellaneous: "community",
  film: "other"
};

const mapCategory = (classification?: TmClassification): EventCategory => {
  const segment = classification?.segment?.name?.toLowerCase() ?? "";
  if ((classification?.genre?.name ?? "").toLowerCase().includes("festival")) return "festival";
  return SEGMENT_TO_CATEGORY[segment] ?? "other";
};

const bestImage = (images?: TmImage[]): string | undefined =>
  images?.slice().sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url;

/**
 * Ticketmaster Discovery API (concerts, sports, arts & theatre). Free with an
 * API key. Discovery exposes no popularity metric, so popularity is a documented
 * heuristic: events are requested by relevance and the relevance rank is blended
 * with a small bonus for events that ship promotional imagery. `popularityEstimated`
 * is set so the UI can label it honestly. A real popularity signal arrives when
 * PredictHQ is dropped into this same seam.
 */
export class TicketmasterEventsProvider implements IEventsProvider {
  public readonly providerName = "ticketmaster";

  public constructor(private readonly apiKey?: string) {}

  public async listEvents(query: EventsQuery): Promise<EventItem[]> {
    if (!this.apiKey) {
      throw new ExternalServiceError("MISSING_API_KEY", "TICKETMASTER_API_KEY is not configured.", 502);
    }
    const size = Math.min(query.limit ?? 20, 50);
    const params = new URLSearchParams({ apikey: this.apiKey, size: String(size), sort: "relevance,desc" });
    if (query.coordinates) {
      params.set("latlong", `${query.coordinates.lat},${query.coordinates.lng}`);
      params.set("radius", String(query.radiusKm ?? 50));
      params.set("unit", "km");
    } else if (query.near) {
      params.set("city", query.near);
    }
    if (query.countryCode) params.set("countryCode", query.countryCode);
    if (query.startDate) params.set("startDateTime", `${query.startDate}T00:00:00Z`);
    if (query.endDate) params.set("endDateTime", `${query.endDate}T23:59:59Z`);

    const data = await fetchEventsJson<TmResponse>(
      `https://app.ticketmaster.com/discovery/v2/events.json?${params.toString()}`,
      "Ticketmaster Discovery"
    );
    const events = data._embedded?.events ?? [];

    return events.flatMap((event, index): EventItem[] => {
      const start = event.dates?.start?.dateTime ?? event.dates?.start?.localDate;
      if (!event.id || !event.name || !start) return [];
      const venue = event._embedded?.venues?.[0];
      const classification = event.classifications?.[0];
      const lat = venue?.location?.latitude ? Number(venue.location.latitude) : undefined;
      const lng = venue?.location?.longitude ? Number(venue.location.longitude) : undefined;
      // Relevance rank (0..1) softened so the top result isn't a hard 1.0, plus a
      // small bump for events with imagery (a rough proxy for promotion/scale).
      const relevance = 1 - index / Math.max(events.length, 10);
      const popularity = Math.min(1, Math.max(0.15, relevance * 0.85 + (event.images?.length ? 0.1 : 0)));
      return [{
        id: `tm-${event.id}`,
        source: "ticketmaster",
        title: event.name,
        category: mapCategory(classification),
        start,
        venueName: venue?.name,
        city: venue?.city?.name,
        countryCode: venue?.country?.countryCode,
        coordinates: lat !== undefined && lng !== undefined && !Number.isNaN(lat) && !Number.isNaN(lng) ? { lat, lng } : undefined,
        url: event.url,
        imageUrl: bestImage(event.images),
        popularity: Math.round(popularity * 100) / 100,
        popularityEstimated: true,
        keywords: [classification?.genre?.name, classification?.subGenre?.name, classification?.segment?.name]
          .filter((value): value is string => Boolean(value))
          .map((value) => value.toLowerCase())
      }];
    });
  }
}
