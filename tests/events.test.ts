import { describe, expect, it } from "vitest";
import { inferCountryCode, rankEvents, scoreEventForUser } from "../src/events/scoring";
import { MockEventsProvider } from "../src/events/mockProvider";
import { EventItem } from "../src/events/types";

const event = (over: Partial<EventItem>): EventItem => ({
  id: "e",
  source: "test",
  title: "Event",
  category: "concert",
  start: "2026-07-01",
  popularity: 0.5,
  popularityEstimated: false,
  keywords: [],
  ...over
});

describe("event scoring", () => {
  it("rewards interest matches in the fit axis", () => {
    const onInterest = scoreEventForUser(event({ category: "sports", keywords: ["football"] }), ["football"]);
    const offInterest = scoreEventForUser(event({ category: "sports", keywords: ["football"] }), ["museums"]);
    expect(onInterest.fit).toBeGreaterThan(offInterest.fit);
    expect(onInterest.matchedInterests).toContain("football");
    expect(onInterest.reasons.some((reason) => reason.includes("football"))).toBe(true);
  });

  it("balances popularity against fit with even default weights", () => {
    // Very popular but off-interest vs less popular but on-interest.
    const popular = scoreEventForUser(event({ popularity: 1, keywords: ["opera"] }), ["hiking"]);
    const fitting = scoreEventForUser(event({ popularity: 0.5, category: "sports", keywords: ["hiking"] }), ["hiking"]);
    // Both axes matter — neither trivially dominates.
    expect(popular.score).toBeGreaterThan(0);
    expect(fitting.score).toBeGreaterThan(0);
    expect(fitting.fit).toBeGreaterThan(popular.fit);
    expect(popular.popularity).toBeGreaterThan(fitting.popularity);
  });

  it("ranks higher-scoring events first and de-duplicates by id", () => {
    const ranked = rankEvents(
      [event({ id: "a", popularity: 0.2 }), event({ id: "b", popularity: 0.9 }), event({ id: "b", popularity: 0.9 })],
      []
    );
    expect(ranked).toHaveLength(2);
    expect(ranked[0].id).toBe("b");
  });

  it("infers the most common country code", () => {
    expect(inferCountryCode([event({ countryCode: "PT" }), event({ countryCode: "PT" }), event({ countryCode: "ES" })])).toBe("PT");
    expect(inferCountryCode([event({ countryCode: undefined })])).toBeUndefined();
  });
});

describe("mock events provider", () => {
  it("returns dated, categorized seed events near the query", async () => {
    const events = await new MockEventsProvider().listEvents({ near: "Lisbon", startDate: "2026-07-01", countryCode: "PT" });
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((item) => item.title.length > 0 && item.start >= "2026-07-01")).toBe(true);
    expect(events.some((item) => item.category === "holiday")).toBe(true);
  });
});
