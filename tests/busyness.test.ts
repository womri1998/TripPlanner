import { describe, expect, it } from "vitest";
import { busynessLevel, parseHour, typicalBusyness } from "@tripplanner/core/busyness";

describe("typical busyness", () => {
  it("returns null without a known time", () => {
    expect(typicalBusyness("food", undefined)).toBeNull();
    expect(parseHour("nope")).toBeNull();
  });

  it("peaks at meal times for food venues", () => {
    const lunch = typicalBusyness("food", "13:00")!;
    const afternoon = typicalBusyness("food", "16:00")!;
    expect(lunch.score).toBeGreaterThan(afternoon.score);
    expect(lunch.level === "busy" || lunch.level === "packed").toBe(true);
  });

  it("models late-night peaks for nightlife", () => {
    const lateNight = typicalBusyness("nightlife", "22:30")!;
    const afternoon = typicalBusyness("nightlife", "15:00")!;
    expect(lateNight.score).toBeGreaterThan(afternoon.score);
  });

  it("maps scores to levels and is always labeled an estimate", () => {
    expect(busynessLevel(10)).toBe("quiet");
    expect(busynessLevel(90)).toBe("packed");
    expect(typicalBusyness("culture", "11:00")!.source).toBe("typical");
  });
});
