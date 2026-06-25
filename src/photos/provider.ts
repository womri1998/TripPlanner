/**
 * Blob storage seam (ADR-0001 D1/D3 #4). The whole point: the client uploads bytes
 * *directly* to the returned target and only metadata flows through our API, so the
 * same call sites work whether bytes land on local disk now or Cloudflare R2 later.
 *
 * Upload contract: createUploadTarget → client PUTs bytes → finalize hashes + commits.
 *  - Local provider: uploadUrl is our /api/photos/[id]/blob route (bytes via writeStaged).
 *  - Cloud provider (future): uploadUrl is a presigned PUT straight to the bucket.
 */
export type UploadTarget = {
  /** Where the client PUTs raw bytes. Local: our route. Cloud: a presigned URL. */
  uploadUrl: string;
  method: "PUT" | "POST";
  /** Headers the client must echo on the upload (e.g. Content-Type). */
  headers?: Record<string, string>;
  /** Opaque handle the finalize step uses to find the uploaded-but-not-committed bytes. */
  stagingKey: string;
};

export interface PhotoStorageProvider {
  /** Reserve an upload slot for a photo and return where/how the client uploads. */
  createUploadTarget(input: { photoId: string; mime: string }): Promise<UploadTarget>;
  /** Persist raw bytes to staging (the local /blob route calls this; cloud skips it). */
  writeStaged(stagingKey: string, bytes: Uint8Array): Promise<void>;
  /** Read staged bytes back so finalize can hash them. */
  readStaged(stagingKey: string): Promise<Uint8Array>;
  /** Promote staged bytes to their permanent content-addressed key. */
  commit(input: { stagingKey: string; storageKey: string }): Promise<void>;
  /** Drop staged bytes (dedup hit, or an abandoned upload). */
  discardStaged(stagingKey: string): Promise<void>;
  /** Read the permanent blob (local serving / future migration). */
  readBlob(storageKey: string): Promise<Uint8Array>;
  /** A URL the browser can load the bytes from. Local: a streaming route. Cloud: presigned GET. */
  getReadUrl(input: { photoId: string; storageKey: string; expiresInSeconds?: number }): Promise<string>;
  /** Remove the permanent blob (after refCount reaches 0). */
  delete(storageKey: string): Promise<void>;
  /** Whether a permanent blob already exists (supports dedup). */
  exists(storageKey: string): Promise<boolean>;
}
