import { EventCategory, EventItem, EventsQuery, IEventsProvider } from "./types";

/**
 * Deterministic seed events for offline development and tests (EVENTS_PROVIDER=mock).
 * Dated relative to the query window so they always read as "upcoming".
 */
export class MockEventsProvider implements IEventsProvider {
  public readonly providerName = "mock";

  public async listEvents(query: EventsQuery): Promise<EventItem[]> {
    const near = query.near?.trim() || "your destination";
    const base = query.startDate ? new Date(query.startDate) : new Date();
    const day = (offset: number): string => {
      const date = new Date(base);
      date.setDate(date.getDate() + offset);
      return date.toISOString().slice(0, 10);
    };

    const seeds: Array<Omit<EventItem, "id" | "source" | "city" | "countryCode">> = [
      { title: `${near} Jazz Festival`, category: "festival", start: day(3), popularity: 0.92, popularityEstimated: false, keywords: ["jazz", "music", "festival"] },
      { title: "International Football Derby", category: "sports", start: day(6), popularity: 0.88, popularityEstimated: false, keywords: ["football", "soccer", "sports"] },
      { title: "Contemporary Art Biennale", category: "expo", start: day(2), popularity: 0.6, popularityEstimated: false, keywords: ["art", "gallery", "design"] },
      { title: "Indie Rock Live", category: "concert", start: day(9), popularity: 0.5, popularityEstimated: false, keywords: ["rock", "music", "live"] },
      { title: "Open-Air Food Market", category: "community", start: day(1), popularity: 0.45, popularityEstimated: false, keywords: ["food", "market", "local"] },
      { title: "Ballet Gala", category: "performing_arts", start: day(5), popularity: 0.55, popularityEstimated: false, keywords: ["ballet", "dance", "theatre"] },
      { title: "National Holiday", category: "holiday" as EventCategory, start: day(4), popularity: 0.8, popularityEstimated: false, keywords: ["holiday", "public"] }
    ];

    return seeds.map((seed, index) => ({
      ...seed,
      id: `mock-${index}-${seed.start}`,
      source: "mock",
      city: query.near?.trim() || undefined,
      countryCode: query.countryCode,
      venueName: seed.category === "holiday" ? undefined : `${near} Arena`,
      url: "https://example.com/event",
      coordinates: query.coordinates
    }));
  }
}
