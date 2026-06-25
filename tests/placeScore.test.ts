import { describe, expect, it } from "vitest";
import { normalizeCostLevel, scorePlace } from "@tripplanner/core/placeScore";

describe("scorePlace — fun", () => {
  it("rates a popular, highly-rated experience above an obscure low-rated one", () => {
    const popular = scorePlace({ activityType: "experience", rating: 4.8, userRatingCount: 5000 });
    const obscure = scorePlace({ activityType: "experience", rating: 3.2, userRatingCount: 3 });
    expect(popular.fun.score).toBeGreaterThan(obscure.fun.score);
  });

  it("scores transport and lodging as low fun", () => {
    const transport = scorePlace({ activityType: "transport", rating: 4.6, userRatingCount: 2000 });
    const lodging = scorePlace({ activityType: "lodging", rating: 4.6, userRatingCount: 2000 });
    expect(transport.fun.score).toBeLessThan(40);
    expect(lodging.fun.score).toBeLessThan(40);
  });

  it("boosts fun when the place matches a stated interest", () => {
    const base = { activityType: "food" as const, category: "Ramen restaurant", name: "Ramen House", rating: 4.5, userRatingCount: 500 };
    const without = scorePlace(base);
    const withInterest = scorePlace(base, { interests: ["ramen"] });
    expect(withInterest.fun.score).toBeGreaterThan(without.fun.score);
  });
});

describe("scorePlace — cost", () => {
  it("is zero for a free place and maxed for a very expensive one", () => {
    expect(scorePlace({ priceLevel: "PRICE_LEVEL_FREE" }).cost.score).toBe(0);
    expect(scorePlace({ priceLevel: "PRICE_LEVEL_EXPENSIVE" }).cost.score).toBe(100);
  });
});

describe("normalizeCostLevel", () => {
  it("maps Google price levels onto our buckets", () => {
    expect(normalizeCostLevel("PRICE_LEVEL_INEXPENSIVE")).toBe("low");
    expect(normalizeCostLevel("PRICE_LEVEL_MODERATE")).toBe("medium");
    expect(normalizeCostLevel("PRICE_LEVEL_VERY_EXPENSIVE")).toBe("high");
  });

  it("prefers an explicit cost level over the price hint", () => {
    expect(normalizeCostLevel("PRICE_LEVEL_EXPENSIVE", "low")).toBe("low");
  });
});
