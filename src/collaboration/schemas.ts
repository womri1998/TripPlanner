import { z } from "zod";
import { mealHistoryEntrySchema, tripPlanSchema, tripRequestSchema } from "@tripplanner/core/schemas";
import { trailPointSchema, visitSchema } from "@tripplanner/core/progress";

export const memberRoleSchema = z.enum(["owner", "editor", "voter", "viewer"]);

/** Who can discover a trip. Public trips power the social feed (planned next). */
export const tripVisibilitySchema = z.enum(["public", "private"]);

export const preferenceSetSchema = z.object({
  budgetLevel: z.enum(["low", "medium", "high"]).optional(),
  pace: z.enum(["relaxed", "balanced", "intense"]).optional(),
  interests: z.array(z.string()).default([]),
  foodPreferences: z.array(z.string()).default([]),
  /** Cross-trip taste model that feeds the meal recommender. */
  mealHistory: z.array(mealHistoryEntrySchema).default([]),
  /** 0 = stick to favourites, 1 = maximise variety. */
  mealVariety: z.number().min(0).max(1).optional(),
  accessibilityNeeds: z.array(z.string()).default([]),
  mustSee: z.array(z.string()).default([]),
  exclusions: z.array(z.string()).default([]),
  notes: z.string().optional()
});

export const publicUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  image: z.string().optional(),
  googleLinked: z.boolean(),
  localPasswordEnabled: z.boolean()
});

export const profileSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  bio: z.string().default(""),
  homeCity: z.string().default(""),
  avatarUrl: z.string().optional(),
  defaultPreferences: preferenceSetSchema,
  /** Photo storage plan (ADR-0001 D6); absent/`free` = no in-app storage, link an album. */
  photoStorageTier: z.enum(["free", "plus", "standard", "pro"]).optional()
});

export const tripMemberSchema = z.object({
  userId: z.string(),
  role: memberRoleSchema,
  joinedAt: z.string(),
  preferences: preferenceSetSchema,
  user: publicUserSchema.optional()
});

export const pollOptionSchema = z.object({
  id: z.string(),
  label: z.string()
});

export const pollVoteSchema = z.object({
  userId: z.string(),
  optionIds: z.array(z.string()),
  updatedAt: z.string()
});

export const pollSchema = z.object({
  id: z.string(),
  tripId: z.string(),
  question: z.string(),
  kind: z.enum(["place", "date", "budget", "activity", "custom"]),
  multipleChoice: z.boolean(),
  status: z.enum(["open", "closed"]),
  options: z.array(pollOptionSchema).min(2),
  votes: z.array(pollVoteSchema),
  createdBy: z.string(),
  createdAt: z.string(),
  closesAt: z.string().optional()
});

export const collaborativeTripSchema = z.object({
  id: z.string(),
  title: z.string(),
  destination: z.string(),
  ownerId: z.string(),
  inviteCode: z.string(),
  visibility: tripVisibilitySchema.default("public"),
  plan: tripPlanSchema.optional(),
  /** The request the plan was generated from (optional; absent on older trips). */
  request: tripRequestSchema.optional(),
  /** Defaults to `ownerId` when unset (ADR-0001 D5 owner-owns accounting). */
  billingOwnerId: z.string().optional(),
  /** Free-tier linked Google Photos shared album (ADR-0001 D7). */
  googlePhotosAlbumUrl: z.string().url().optional(),
  /** Who opened the shared album, and when (it opens once per group). */
  albumOpenedBy: z.string().optional(),
  albumOpenedAt: z.string().optional(),
  members: z.array(tripMemberSchema),
  polls: z.array(pollSchema),
  createdAt: z.string(),
  updatedAt: z.string()
});

/**
 * Per-traveller GPS progress on a trip: the recorded location trail plus the
 * visits derived from it (one record per member per trip). Stored separately
 * from the plan so the itinerary stays immutable and versioning is unaffected.
 */
export const tripProgressSchema = z.object({
  tripId: z.string(),
  userId: z.string(),
  trail: z.array(trailPointSchema).default([]),
  /** Derived (inferred + manual) visits, cached for display. */
  visits: z.array(visitSchema).default([]),
  /** Manual overrides keyed by stopId: true = confirm visited, false = clear. */
  overrides: z.record(z.string(), z.boolean()).default({}),
  /** Explicit departure times keyed by stopId ("I'm leaving now"), ISO strings. */
  departures: z.record(z.string(), z.string()).default({}),
  updatedAt: z.string()
});

/** An in-app notification as delivered to the client (see store NotificationRecord). */
export const notificationSchema = z.object({
  id: z.string(),
  userId: z.string(),
  tripId: z.string().optional(),
  type: z.string(),
  title: z.string(),
  body: z.string().optional(),
  url: z.string().optional(),
  actorId: z.string().optional(),
  createdAt: z.string(),
  readAt: z.string().optional()
});

export type Notification = z.infer<typeof notificationSchema>;
export type MemberRole = z.infer<typeof memberRoleSchema>;
export type TripVisibility = z.infer<typeof tripVisibilitySchema>;
export type TripProgress = z.infer<typeof tripProgressSchema>;
export type PreferenceSet = z.infer<typeof preferenceSetSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type UserProfile = z.infer<typeof profileSchema>;
export type TripMember = z.infer<typeof tripMemberSchema>;
export type Poll = z.infer<typeof pollSchema>;
export type CollaborativeTrip = z.infer<typeof collaborativeTripSchema>;
