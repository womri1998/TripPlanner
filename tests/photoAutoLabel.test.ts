import { describe, expect, it } from "vitest";
import { TripPlan } from "@tripplanner/core/schemas";
import { autoLabelPhoto } from "../src/photos/autoLabel";

const EIFFEL = { lat: 48.8584, lng: 2.2945 };
const LOUVRE = { lat: 48.8606, lng: 2.3376 };

// Minimal plan; autoLabelPhoto only reads day dates + stop coords/times/duration.
const plan = {
  days: [
    {
      dayNumber: 1,
      date: "2026-06-22",
      stops: [
        { id: "eiffel", coordinates: EIFFEL, startTime: "09:00", endTime: "11:00", estimatedDurationMinutes: 120 },
        { id: "louvre", coordinates: LOUVRE, startTime: "13:00", endTime: "15:00", estimatedDurationMinutes: 120 }
      ]
    }
  ]
} as unknown as TripPlan;

describe("autoLabelPhoto", () => {
  it("matches an activity with high confidence when time AND geo agree", () => {
    const result = autoLabelPhoto({ takenAt: "2026-06-22T10:00:00", coordinates: EIFFEL }, plan);
    expect(result.attachment).toEqual({ level: "activity", stopId: "eiffel" });
    expect(result.attachmentSource).toBe("auto_time_geo");
    expect(result.matchConfidence).toBeGreaterThanOrEqual(0.9);
    expect(result.needsReview).toBe(false);
  });

  it("uses geo alone when there is no usable timestamp", () => {
    const result = autoLabelPhoto({ coordinates: LOUVRE }, plan);
    expect(result.attachment).toEqual({ level: "activity", stopId: "louvre" });
    expect(result.attachmentSource).toBe("auto_geo");
    expect(result.needsReview).toBe(false);
  });

  it("uses time alone when there are no coordinates", () => {
    const result = autoLabelPhoto({ takenAt: "2026-06-22T13:30:00" }, plan);
    expect(result.attachment).toEqual({ level: "activity", stopId: "louvre" });
    expect(result.attachmentSource).toBe("auto_time");
  });

  it("trusts geo over time but flags for review when they disagree", () => {
    // Photo is at the Eiffel Tower but its timestamp falls in the Louvre window.
    const result = autoLabelPhoto({ takenAt: "2026-06-22T14:00:00", coordinates: EIFFEL }, plan);
    expect(result.attachment).toEqual({ level: "activity", stopId: "eiffel" });
    expect(result.attachmentSource).toBe("auto_geo");
    expect(result.needsReview).toBe(true);
  });

  it("falls back to the trip level (needs review) with no usable signal", () => {
    const result = autoLabelPhoto({}, plan);
    expect(result.attachment).toEqual({ level: "trip" });
    expect(result.attachmentSource).toBe("manual");
    expect(result.needsReview).toBe(true);
  });

  it("falls back to the trip level when there is no plan", () => {
    expect(autoLabelPhoto({ coordinates: EIFFEL }, undefined).attachment).toEqual({ level: "trip" });
  });
});
