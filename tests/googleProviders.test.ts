import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GooglePlacesProvider,
  GoogleRoutesProvider,
  googlePlaceDetailsFieldMask
} from "../src/tools/providers/googleTravelDataProvider";

const candidate = {
  searchQuery: "Musée de l'Orangerie Paris",
  suggestedName: "Musée de l'Orangerie",
  category: "museum",
  description: "A compact art museum.",
  reason: "Matches an interest in art.",
  estimatedDurationMinutes: 90,
  costLevel: "medium" as const,
  travelModeFromPrevious: "walking" as const
};

describe("Google travel providers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("requests and parses rich Place Details fields", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        places: [{
          id: "place-1",
          displayName: { text: "Musée de l'Orangerie" },
          location: { latitude: 48.8638, longitude: 2.3226 }
        }]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        id: "place-1",
        displayName: { text: "Musée de l'Orangerie" },
        formattedAddress: "Jardin des Tuileries, Paris",
        location: { latitude: 48.8638, longitude: 2.3226 },
        rating: 4.6,
        userRatingCount: 21000,
        priceLevel: "PRICE_LEVEL_MODERATE",
        websiteUri: "https://example.org",
        googleMapsUri: "https://maps.google.com/example",
        currentOpeningHours: { openNow: true, weekdayDescriptions: ["Monday: 09:00–18:00"] },
        photos: [{
          name: "places/place-1/photos/photo-1",
          widthPx: 1200,
          authorAttributions: [{ displayName: "Photographer" }]
        }],
        reviews: [{ rating: 5, text: { text: "Beautiful." }, authorAttribution: { displayName: "A traveler" } }],
        editorialSummary: { text: "An impressionist collection." },
        generativeSummary: { overview: { text: "Known for Monet's Water Lilies." } }
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await new GooglePlacesProvider("key").enrichPlace("Paris", candidate);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({
      placeId: "place-1",
      rating: 4.6,
      userRatingCount: 21000,
      websiteUri: "https://example.org",
      googleMapsUri: "https://maps.google.com/example",
      generativeSummary: "Known for Monet's Water Lilies."
    });
    expect(result.data.photos[0].authorAttributions[0].displayName).toBe("Photographer");
    expect(googlePlaceDetailsFieldMask).toContain("reviews");
    expect(googlePlaceDetailsFieldMask).toContain("generativeSummary");
    expect(fetchMock.mock.calls[1][1].headers["X-Goog-FieldMask"]).toContain("photos");
  });

  it("requests overview route geometry with correctly shaped coordinates", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      routes: [{ duration: "780s", distanceMeters: 1800, polyline: { encodedPolyline: "abc123" } }]
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await new GoogleRoutesProvider("key").estimateRoute(
      { lat: 48.86, lng: 2.33 },
      { lat: 48.87, lng: 2.35 },
      "public_transport",
      "A",
      "B"
    );
    expect(result).toMatchObject({
      ok: true,
      data: { durationMinutes: 13, distanceKm: 1.8, encodedPolyline: "abc123" }
    });
    const requestBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(requestBody).toMatchObject({
      origin: { location: { latLng: { latitude: 48.86, longitude: 2.33 } } },
      travelMode: "TRANSIT",
      polylineQuality: "OVERVIEW"
    });
  });

  it("does not silently use mock data when the Google key is missing", async () => {
    const result = await new GooglePlacesProvider(undefined).enrichPlace("Paris", candidate);
    expect(result).toMatchObject({ ok: false, error: { code: "MISSING_API_KEY" } });
  });
});
