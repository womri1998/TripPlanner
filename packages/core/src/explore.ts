import { z } from "zod";
import { activityTypeSchema, placePhotoSchema, travelModeSchema } from "./schemas";
import { placeScoreSchema } from "./placeScore";

/**
 * Wire contract for the Explore page: nearby points of interest (both live
 * discoveries and the trip's own unvisited stops), each with per-mode travel
 * from the traveller's current position and a fun/physical/cost score.
 */

export const coordinatesSchema = z.object({ lat: z.number(), lng: z.number() });

const costLevelSchema = z.enum(["free", "low", "medium", "high", "unknown"]);

/** A discoverable place, trimmed to what the Explore UI needs. */
export const nearbyPlaceSchema = z.object({
  placeId: z.string().optional(),
  name: z.string(),
  category: z.string().default(""),
  activityType: activityTypeSchema.optional(),
  coordinates: coordinatesSchema,
  formattedAddress: z.string().optional(),
  rating: z.number().min(0).max(5).optional(),
  userRatingCount: z.number().int().nonnegative().optional(),
  priceLevel: z.string().optional(),
  costLevel: costLevelSchema.optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
  photos: z.array(placePhotoSchema).max(3).default([]),
  googleMapsUri: z.string().optional(),
  websiteUri: z.string().optional(),
  editorialSummary: z.string().optional()
});

/** Travel from the traveller to a place by a single mode. */
export const placeTravelSchema = z.object({
  mode: travelModeSchema,
  minutes: z.number().int().nonnegative(),
  km: z.number().nonnegative().optional(),
  status: z.enum(["available", "unavailable"])
});

/** One ranked Explore card: a place + how to get there + how it scores. */
export const exploreItemSchema = z.object({
  source: z.enum(["live", "planned"]),
  place: nearbyPlaceSchema,
  travel: z.array(placeTravelSchema).default([]),
  score: placeScoreSchema,
  /** Straight-line distance from the traveller, in metres. */
  distanceMeters: z.number().nonnegative(),
  /** Set when source === "planned": which itinerary stop this is. */
  stopId: z.string().optional(),
  dayNumber: z.number().int().positive().optional(),
  visited: z.boolean().optional()
});

export const exploreResultSchema = z.object({
  origin: coordinatesSchema,
  radiusM: z.number(),
  items: z.array(exploreItemSchema),
  generatedAt: z.string(),
  provider: z.string().optional()
});

/** A planned stop the client hands to the stateless nearby endpoint to merge in. */
export const plannedStopRefSchema = z.object({
  stopId: z.string(),
  placeId: z.string().optional(),
  dayNumber: z.number().int().positive(),
  name: z.string(),
  category: z.string().default(""),
  activityType: activityTypeSchema.optional(),
  coordinates: coordinatesSchema,
  rating: z.number().min(0).max(5).optional(),
  userRatingCount: z.number().int().nonnegative().optional(),
  priceLevel: z.string().optional(),
  costLevel: costLevelSchema.optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
  googleMapsUri: z.string().optional()
});

export const ALL_TRAVEL_MODES = ["walking", "public_transport", "car", "bicycling"] as const;

export const exploreRequestSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  radiusM: z.number().min(100).max(5000).default(1500),
  modes: z.array(travelModeSchema).default([...ALL_TRAVEL_MODES]),
  interests: z.array(z.string()).default([]),
  /** Categories/types to bias the live search toward (optional). */
  includedTypes: z.array(z.string()).default([]),
  plannedStops: z.array(plannedStopRefSchema).default([]),
  visitedStopIds: z.array(z.string()).default([]),
  /** Cap on live POIs returned, before planned stops are merged in. */
  limit: z.number().int().min(1).max(20).default(12)
});

export type NearbyPlace = z.infer<typeof nearbyPlaceSchema>;
export type PlaceTravel = z.infer<typeof placeTravelSchema>;
export type ExploreItem = z.infer<typeof exploreItemSchema>;
export type ExploreResult = z.infer<typeof exploreResultSchema>;
export type PlannedStopRef = z.infer<typeof plannedStopRefSchema>;
export type ExploreRequest = z.infer<typeof exploreRequestSchema>;
