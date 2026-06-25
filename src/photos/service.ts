import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { requireMembership, requireRole } from "../collaboration/service";
import { Database, readStore, TripRecord, updateStore } from "../collaboration/store";
import { autoLabelPhoto } from "./autoLabel";
import { getPhotoStorageProvider } from "./factory";
import { PhotoStorageTier, TripPhoto, tripPhotoSchema } from "./schemas";

const GIB = 1024 ** 3;
/** Per-tier caps (ADR-0001 D6). `free` stores nothing in-app — link a Google Photos album. */
const TIER_BYTES: Record<PhotoStorageTier, number> = {
  free: 0,
  plus: 10 * GIB,
  standard: 50 * GIB,
  pro: 250 * GIB
};
/** Hard ceiling on a single upload, independent of tier. */
const MAX_PHOTO_BYTES = 64 * 1024 * 1024;
/** Client thumbnails are small (≈480px JPEG); reject anything that isn't. */
const MAX_THUMB_BYTES = 4 * 1024 * 1024;

/** A thumbnail shares its original's content hash, so it follows the same dedup + GC. */
const thumbKeyFor = (contentHash: string): string => `thumbs/${contentHash.slice(0, 2)}/${contentHash}`;

// Contributors who may add/replace photos; viewers are read-only.
const CONTRIBUTOR_ROLES = ["owner", "editor", "voter"] as const;

const requireTrip = (database: Database, tripId: string): TripRecord => {
  const trip = database.trips.find((candidate) => candidate.id === tripId);
  if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404, code: "TRIP_NOT_FOUND" });
  return trip;
};

const requirePhoto = (database: Database, photoId: string): TripPhoto => {
  const photo = database.tripPhotos.find((candidate) => candidate.id === photoId);
  if (!photo) throw Object.assign(new Error("Photo not found."), { status: 404, code: "PHOTO_NOT_FOUND" });
  return photo;
};

/** Owner-owns accounting (ADR-0001 D5): a shared trip's photos bill to this user. */
const billingOwnerId = (trip: TripRecord): string => trip.billingOwnerId ?? trip.ownerId;

const ownerTier = (database: Database, ownerId: string): PhotoStorageTier =>
  database.profiles.find((profile) => profile.userId === ownerId)?.photoStorageTier ?? "free";

/** Logical usage charged to an owner = sum of their trips' photo bytes (dedup is a physical win, not a logical discount). */
const ownerUsageBytes = (database: Database, ownerId: string, excludePhotoId?: string): number => {
  const tripIds = new Set(database.trips.filter((trip) => billingOwnerId(trip) === ownerId).map((trip) => trip.id));
  return database.tripPhotos
    .filter((photo) => tripIds.has(photo.tripId) && photo.id !== excludePhotoId)
    .reduce((sum, photo) => sum + photo.bytes, 0);
};

const ensureQuota = (database: Database, trip: TripRecord, incomingBytes: number, excludePhotoId?: string): void => {
  const ownerId = billingOwnerId(trip);
  const cap = TIER_BYTES[ownerTier(database, ownerId)];
  if (cap === 0) {
    throw Object.assign(
      new Error("This trip's plan has no in-app photo storage — link a Google Photos album, or upgrade to store photos here."),
      { status: 403, code: "PHOTO_STORAGE_TIER_REQUIRED" }
    );
  }
  if (ownerUsageBytes(database, ownerId, excludePhotoId) + incomingBytes > cap) {
    throw Object.assign(new Error("This trip's photo storage is full. Free up space or upgrade the plan."), { status: 413, code: "PHOTO_QUOTA_EXCEEDED" });
  }
};

/** The client-facing shape: internal keys (staging/storage/hash) stay server-side. */
const toPublicPhoto = (photo: TripPhoto) => ({
  id: photo.id,
  tripId: photo.tripId,
  uploadedBy: photo.uploadedBy,
  mime: photo.mime,
  bytes: photo.bytes,
  width: photo.width,
  height: photo.height,
  takenAt: photo.takenAt,
  coordinates: photo.coordinates,
  caption: photo.caption,
  tags: photo.tags,
  attachment: photo.attachment,
  attachmentSource: photo.attachmentSource,
  matchConfidence: photo.matchConfidence,
  needsReview: photo.needsReview,
  status: photo.status,
  thumbnailKey: photo.thumbnailKey,
  createdAt: photo.createdAt,
  updatedAt: photo.updatedAt
});

const createUploadInputSchema = z.object({
  tripId: z.string().min(1),
  mime: z.string().regex(/^image\//, "Only image uploads are supported."),
  bytes: z.number().int().positive().max(MAX_PHOTO_BYTES),
  filename: z.string().optional()
});

/** Step 1: reserve a photo row + an upload target the client PUTs bytes to. */
export const createPhotoUpload = (userId: string, input: unknown) =>
  updateStore(async (database) => {
    const body = createUploadInputSchema.parse(input);
    const trip = requireTrip(database, body.tripId);
    requireRole(requireMembership(database, trip.id, userId), [...CONTRIBUTOR_ROLES]);
    ensureQuota(database, trip, body.bytes);
    const photoId = randomUUID();
    const target = await getPhotoStorageProvider().createUploadTarget({ photoId, mime: body.mime });
    const now = new Date().toISOString();
    const photo = tripPhotoSchema.parse({
      id: photoId,
      tripId: trip.id,
      uploadedBy: userId,
      mime: body.mime,
      bytes: body.bytes,
      stagingKey: target.stagingKey,
      status: "pending",
      createdAt: now,
      updatedAt: now
    });
    database.tripPhotos.push(photo);
    return { photoId, upload: target };
  });

/** Step 2 (local provider only): sink for the direct byte upload. */
export const writePhotoBlob = async (userId: string, photoId: string, bytes: Uint8Array): Promise<{ ok: true }> => {
  if (bytes.byteLength === 0) throw Object.assign(new Error("Empty upload."), { status: 400, code: "EMPTY_UPLOAD" });
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw Object.assign(new Error("Photo exceeds the size limit."), { status: 413, code: "PHOTO_TOO_LARGE" });
  const stagingKey = await readStore((database) => {
    const photo = requirePhoto(database, photoId);
    const trip = requireTrip(database, photo.tripId);
    requireRole(requireMembership(database, trip.id, userId), [...CONTRIBUTOR_ROLES]);
    if (photo.uploadedBy !== userId) throw Object.assign(new Error("Only the uploader can upload these bytes."), { status: 403, code: "NOT_UPLOADER" });
    if (!photo.stagingKey) throw Object.assign(new Error("This photo is already finalized."), { status: 409, code: "ALREADY_FINALIZED" });
    return photo.stagingKey;
  });
  await getPhotoStorageProvider().writeStaged(stagingKey, bytes);
  return { ok: true };
};

/** Step 2b (optional): stage a client-generated thumbnail; finalize commits it. */
export const writePhotoThumb = async (userId: string, photoId: string, bytes: Uint8Array): Promise<{ ok: true }> => {
  if (bytes.byteLength === 0) throw Object.assign(new Error("Empty thumbnail."), { status: 400, code: "EMPTY_UPLOAD" });
  if (bytes.byteLength > MAX_THUMB_BYTES) throw Object.assign(new Error("Thumbnail exceeds the size limit."), { status: 413, code: "THUMB_TOO_LARGE" });
  const stagingKey = await readStore((database) => {
    const photo = requirePhoto(database, photoId);
    const trip = requireTrip(database, photo.tripId);
    requireRole(requireMembership(database, trip.id, userId), [...CONTRIBUTOR_ROLES]);
    if (photo.uploadedBy !== userId) throw Object.assign(new Error("Only the uploader can upload these bytes."), { status: 403, code: "NOT_UPLOADER" });
    if (!photo.stagingKey) throw Object.assign(new Error("This photo is already finalized."), { status: 409, code: "ALREADY_FINALIZED" });
    return photo.stagingKey;
  });
  await getPhotoStorageProvider().writeStaged(`${stagingKey}.thumb`, bytes);
  return { ok: true };
};

const completeInputSchema = z.object({
  takenAt: z.string().optional(),
  coordinates: z.object({ lat: z.number(), lng: z.number() }).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional()
});

/** Step 3: hash + dedup + commit bytes, auto-label, mark ready. */
export const completePhoto = async (userId: string, photoId: string, input: unknown) => {
  const meta = completeInputSchema.parse(input);
  const provider = getPhotoStorageProvider();
  // Phase 1 (read-only): authz + locate the staged bytes.
  const loaded = await readStore((database) => {
    const photo = requirePhoto(database, photoId);
    const trip = requireTrip(database, photo.tripId);
    requireRole(requireMembership(database, trip.id, userId), [...CONTRIBUTOR_ROLES]);
    if (!photo.stagingKey) throw Object.assign(new Error("No uploaded bytes to finalize."), { status: 409, code: "NOTHING_TO_FINALIZE" });
    return { stagingKey: photo.stagingKey, plan: trip.plan };
  });
  // Hash the (potentially large) bytes outside the global write lock.
  const bytes = await provider.readStaged(loaded.stagingKey);
  const size = bytes.byteLength;
  const contentHash = createHash("sha256").update(bytes).digest("hex");
  const storageKey = `blobs/${contentHash.slice(0, 2)}/${contentHash}`;
  const label = autoLabelPhoto({ takenAt: meta.takenAt, coordinates: meta.coordinates }, loaded.plan);
  // Phase 2 (write lock): quota recheck + dedup/commit + mutate.
  return updateStore(async (database) => {
    const photo = requirePhoto(database, photoId);
    const trip = requireTrip(database, photo.tripId);
    ensureQuota(database, trip, size, photoId);
    const existing = database.blobRefs.find((ref) => ref.contentHash === contentHash);
    if (existing) {
      existing.refCount += 1;
      await provider.discardStaged(loaded.stagingKey);
    } else {
      await provider.commit({ stagingKey: loaded.stagingKey, storageKey });
      database.blobRefs.push({ contentHash, bytes: size, refCount: 1, createdAt: new Date().toISOString() });
    }
    // Commit the client thumbnail (if uploaded) to a key tied to the same blob, so
    // it shares the original's dedup + GC. Absent → the gallery serves the original.
    const thumbStaging = `${loaded.stagingKey}.thumb`;
    const thumbnailKey = thumbKeyFor(contentHash);
    if (await provider.exists(thumbStaging)) {
      await provider.commit({ stagingKey: thumbStaging, storageKey: thumbnailKey });
    }
    photo.thumbnailKey = (await provider.exists(thumbnailKey)) ? thumbnailKey : undefined;
    photo.bytes = size;
    photo.contentHash = contentHash;
    photo.storageKey = storageKey;
    photo.stagingKey = undefined;
    photo.takenAt = meta.takenAt;
    photo.coordinates = meta.coordinates;
    photo.width = meta.width;
    photo.height = meta.height;
    photo.attachment = label.attachment;
    photo.attachmentSource = label.attachmentSource;
    photo.matchConfidence = label.matchConfidence;
    photo.needsReview = label.needsReview;
    photo.status = "ready";
    photo.updatedAt = new Date().toISOString();
    return toPublicPhoto(photo);
  });
};

/** Whole-trip gallery, ordered by capture time (ADR-0001 D4). */
export const listTripPhotos = (userId: string, tripId: string) =>
  readStore((database) => {
    requireMembership(database, tripId, userId);
    return database.tripPhotos
      .filter((photo) => photo.tripId === tripId && photo.status === "ready")
      .sort((a, b) => (a.takenAt ?? a.createdAt).localeCompare(b.takenAt ?? b.createdAt))
      .map(toPublicPhoto);
  });

/** A URL the browser loads the bytes from (local: a streaming route; cloud: presigned). */
export const getPhotoReadUrl = async (userId: string, photoId: string): Promise<{ url: string }> => {
  const loaded = await readStore((database) => {
    const photo = requirePhoto(database, photoId);
    requireMembership(database, photo.tripId, userId);
    if (photo.status !== "ready") throw Object.assign(new Error("Photo is not ready."), { status: 409, code: "PHOTO_NOT_READY" });
    return { storageKey: photo.storageKey };
  });
  const url = await getPhotoStorageProvider().getReadUrl({ photoId, storageKey: loaded.storageKey });
  return { url };
};

/** Stream the bytes (local provider's read path; authz'd). `thumb` falls back to the original. */
export const streamPhoto = async (
  userId: string,
  photoId: string,
  variant: "original" | "thumb" = "original"
): Promise<{ bytes: Uint8Array; mime: string }> => {
  const loaded = await readStore((database) => {
    const photo = requirePhoto(database, photoId);
    requireMembership(database, photo.tripId, userId);
    if (photo.status !== "ready") throw Object.assign(new Error("Photo is not ready."), { status: 409, code: "PHOTO_NOT_READY" });
    const useThumb = variant === "thumb" && Boolean(photo.thumbnailKey);
    return { storageKey: useThumb ? photo.thumbnailKey! : photo.storageKey, mime: useThumb ? "image/jpeg" : photo.mime };
  });
  const bytes = await getPhotoStorageProvider().readBlob(loaded.storageKey);
  return { bytes, mime: loaded.mime };
};

/** Delete a photo and refcount-GC its blob (ADR-0001 D5). */
export const deletePhoto = (userId: string, photoId: string) =>
  updateStore(async (database) => {
    const photo = requirePhoto(database, photoId);
    const trip = requireTrip(database, photo.tripId);
    const member = requireMembership(database, trip.id, userId);
    if (photo.uploadedBy !== userId) requireRole(member, ["owner", "editor"]);
    const provider = getPhotoStorageProvider();
    if (photo.stagingKey) await provider.discardStaged(photo.stagingKey);
    if (photo.contentHash) {
      const ref = database.blobRefs.find((candidate) => candidate.contentHash === photo.contentHash);
      if (ref) {
        ref.refCount -= 1;
        if (ref.refCount <= 0) {
          await provider.delete(photo.storageKey);
          await provider.delete(thumbKeyFor(photo.contentHash)); // no-op when no thumbnail was stored
          database.blobRefs = database.blobRefs.filter((candidate) => candidate.contentHash !== photo.contentHash);
        }
      }
    }
    database.tripPhotos = database.tripPhotos.filter((candidate) => candidate.id !== photoId);
    return { ok: true as const };
  });
