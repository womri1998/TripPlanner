import { describe, expect, it } from "vitest";
import { stopSchema, tripRequestSchema } from "@tripplanner/core/schemas";

describe("tripRequestSchema", () => {
  it("accepts a minimal valid request", () => {
    expect(() => tripRequestSchema.parse({ destination: "Rome" })).not.toThrow();
  });

  it("allows an omitted destination so the consultation can run from scratch", () => {
    // Destination is optional and resolves to "" so downstream code can rely on
    // a string; the UI keeps "Build trip" disabled until one is chosen.
    expect(tripRequestSchema.parse({}).destination).toBe("");
    expect(tripRequestSchema.parse({ destination: "" }).destination).toBe("");
  });

  it("accepts rich Google place details and photo attribution", () => {
    const stop = stopSchema.parse({
      id: "1",
      placeId: "places/1",
      name: "Museum",
      category: "museum",
      description: "Art collection",
      estimatedDurationMinutes: 90,
      rating: 4.7,
      userRatingCount: 1234,
      websiteUri: "https://example.com",
      googleMapsUri: "https://maps.google.com/example",
      photos: [{ name: "places/1/photos/2", authorAttributions: [{ displayName: "A photographer" }] }]
    });
    expect(stop.photos[0].authorAttributions[0].displayName).toBe("A photographer");
    expect(stop.reviews).toEqual([]);
  });
});
