import { z } from "zod";

/**
 * Where a photo attaches in the trip hierarchy (ADR-0001 D2). A photo points *at*
 * a level rather than being embedded in the plan, so re-labeling never touches the
 * plan blob and a whole-trip gallery is a single query.
 */
export const photoAttachmentSchema = z.discriminatedUnion("level", [
  z.object({ level: z.literal("trip") }),
  z.object({ level: z.literal("day"), dayNumber: z.number().int().positive() }),
  z.object({ level: z.literal("segment"), segmentId: z.string() }),
  z.object({ level: z.literal("activity"), stopId: z.string() })
]);

/** How the attachment was decided — auto from EXIF time/geo, or set by a human. */
export const attachmentSourceSchema = z.enum(["auto_time", "auto_geo", "auto_time_geo", "manual"]);

/** Lifecycle of the upload (ADR-0001 D3 #5: processing is modeled async). */
export const photoStatusSchema = z.enum(["pending", "processing", "ready", "failed"]);

/** Paid storage tiers (ADR-0001 D6). `free` = no in-app bytes; use a linked album. */
export const photoStorageTierSchema = z.enum(["free", "plus", "standard", "pro"]);

/**
 * One user photo. Lives in its own collection keyed by tripId (sibling to the
 * plan, like tripProgress), never inside the plan. `storageKey` is the
 * content-addressed blob location; `stagingKey` is the pre-finalize upload slot.
 */
export const tripPhotoSchema = z.object({
  id: z.string(),
  tripId: z.string(),
  /** Provenance — for ordering attribution, moderation and GDPR erasure. */
  uploadedBy: z.string(),
  mime: z.string(),
  bytes: z.number().int().nonnegative().default(0),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** sha256 of the bytes → dedup key (ADR-0001 D3 #3). */
  contentHash: z.string().default(""),
  /** Permanent content-addressed key, e.g. blobs/ab/ab12… */
  storageKey: z.string().default(""),
  thumbnailKey: z.string().optional(),
  /** Pre-finalize upload location; cleared once committed. */
  stagingKey: z.string().optional(),
  /** EXIF DateTimeOriginal (client/native supplied). */
  takenAt: z.string().optional(),
  /** EXIF GPS (client/native supplied). */
  coordinates: z.object({ lat: z.number(), lng: z.number() }).optional(),
  caption: z.string().optional(),
  tags: z.array(z.string()).default([]),
  attachment: photoAttachmentSchema.default({ level: "trip" }),
  attachmentSource: attachmentSourceSchema.default("manual"),
  /** Auto-label confidence 0–1 (undefined when set manually). */
  matchConfidence: z.number().min(0).max(1).optional(),
  /** Surface low-confidence matches for one-tap confirmation. */
  needsReview: z.boolean().default(false),
  status: photoStatusSchema.default("pending"),
  createdAt: z.string(),
  updatedAt: z.string()
});

/**
 * Physical blob, reference-counted (ADR-0001 D5): bytes are stored once and shared
 * across photos/trips with the same content; garbage-collected when refCount hits 0.
 */
export const blobRefSchema = z.object({
  contentHash: z.string(),
  bytes: z.number().int().nonnegative(),
  refCount: z.number().int().nonnegative(),
  createdAt: z.string()
});

export type PhotoAttachment = z.infer<typeof photoAttachmentSchema>;
export type AttachmentSource = z.infer<typeof attachmentSourceSchema>;
export type PhotoStatus = z.infer<typeof photoStatusSchema>;
export type PhotoStorageTier = z.infer<typeof photoStorageTierSchema>;
export type TripPhoto = z.infer<typeof tripPhotoSchema>;
export type BlobRef = z.infer<typeof blobRefSchema>;
