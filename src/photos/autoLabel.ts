import { haversineMeters } from "@tripplanner/core/geo";
import { TripPlan } from "@tripplanner/core/schemas";
import { AttachmentSource, PhotoAttachment } from "./schemas";

/**
 * Deterministic auto-labeling (ADR-0001 D4). Given a photo's capture time and/or
 * GPS, decide which activity it belongs to by matching against the itinerary the
 * app already knows (day dates + stop time windows + stop coordinates). Pure and
 * SDK-free so it unit-tests cleanly; the same engine runs for web and native.
 *
 * Confidence drives `needsReview` so low-certainty matches surface for one-tap
 * confirmation rather than landing silently in the wrong place.
 */
export type AutoLabelInput = {
  takenAt?: string;
  coordinates?: { lat: number; lng: number };
};

export type AutoLabelResult = {
  attachment: PhotoAttachment;
  attachmentSource: AttachmentSource;
  matchConfidence: number;
  needsReview: boolean;
};

/** Within this distance of a stop counts as a strong geo match. */
const GEO_MATCH_METERS = 250;
/** Slack added around a stop's time window to absorb arrive-early / linger. */
const TIME_SLACK_MS = 15 * 60_000;
/** Below this confidence we ask the user to confirm. */
const REVIEW_THRESHOLD = 0.6;

type StopRef = {
  stopId: string;
  coordinates?: { lat: number; lng: number };
  start?: number;
  end?: number;
};

/**
 * Resolve a wall-clock instant from a day date + a stop time. EXIF carries no
 * zone, so this is intentionally naive (parsed as the host's interpretation);
 * cross-timezone correctness is tracked for a later pass (ADR-0002).
 */
const epochOf = (date: string | undefined, time: string | undefined): number | undefined => {
  if (!time) return undefined;
  if (time.includes("T")) {
    const parsed = Date.parse(time);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  if (date && /^\d{1,2}:\d{2}/.test(time)) {
    const parsed = Date.parse(`${date}T${time.length === 4 ? `0${time}` : time}:00`);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  return undefined;
};

const collectStops = (plan: TripPlan): StopRef[] => {
  const refs: StopRef[] = [];
  for (const day of plan.days) {
    for (const stop of day.stops) {
      const start = epochOf(day.date, stop.startTime);
      const end =
        epochOf(day.date, stop.endTime) ??
        (start !== undefined ? start + stop.estimatedDurationMinutes * 60_000 : undefined);
      refs.push({ stopId: stop.id, coordinates: stop.coordinates, start, end });
    }
  }
  return refs;
};

const activity = (
  stopId: string,
  attachmentSource: AttachmentSource,
  matchConfidence: number
): AutoLabelResult => ({
  attachment: { level: "activity", stopId },
  attachmentSource,
  matchConfidence,
  needsReview: matchConfidence < REVIEW_THRESHOLD
});

const TRIP_FALLBACK: AutoLabelResult = {
  attachment: { level: "trip" },
  attachmentSource: "manual",
  matchConfidence: 0,
  needsReview: true
};

export const autoLabelPhoto = (input: AutoLabelInput, plan: TripPlan | undefined): AutoLabelResult => {
  if (!plan || plan.days.length === 0) return TRIP_FALLBACK;
  const stops = collectStops(plan);

  // Geo: nearest stop within the match radius.
  let geoStopId: string | undefined;
  let geoMeters = Infinity;
  if (input.coordinates) {
    for (const stop of stops) {
      if (!stop.coordinates) continue;
      const meters = haversineMeters(input.coordinates, stop.coordinates);
      if (meters < geoMeters) {
        geoMeters = meters;
        geoStopId = stop.stopId;
      }
    }
    if (geoMeters > GEO_MATCH_METERS) geoStopId = undefined;
  }

  // Time: stop whose [start, end] window (with slack) contains the capture time.
  let timeStopId: string | undefined;
  const takenAt = input.takenAt ? Date.parse(input.takenAt) : NaN;
  if (!Number.isNaN(takenAt)) {
    for (const stop of stops) {
      if (stop.start === undefined || stop.end === undefined) continue;
      if (takenAt >= stop.start - TIME_SLACK_MS && takenAt <= stop.end + TIME_SLACK_MS) {
        timeStopId = stop.stopId;
        break;
      }
    }
  }

  // Combine the two signals.
  if (geoStopId && timeStopId) {
    return geoStopId === timeStopId
      ? activity(geoStopId, "auto_time_geo", 0.95)
      // Signals disagree: trust where (geo) over when, but flag for review.
      : activity(geoStopId, "auto_geo", 0.55);
  }
  if (geoStopId) {
    // Scale confidence by how close: touching the stop ≈ 0.85, edge of radius ≈ 0.6.
    const confidence = 0.85 - 0.25 * Math.min(1, geoMeters / GEO_MATCH_METERS);
    return activity(geoStopId, "auto_geo", Number(confidence.toFixed(2)));
  }
  if (timeStopId) return activity(timeStopId, "auto_time", 0.7);

  return TRIP_FALLBACK;
};
