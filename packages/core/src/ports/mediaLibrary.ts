import type { GeoCoordinate, PermissionState } from "./types";

/** An asset read from the device photo library. */
export interface LibraryAsset {
  id: string;
  uri: string;
  mimeType: string;
  /** Library `creationTime`, epoch milliseconds. The reliable matching backbone (ADR-0002). */
  takenAt?: number;
  /** Library GPS, present only if the camera had location permission (ADR-0002). */
  location?: GeoCoordinate;
}

export interface PickOptions {
  /** Cap the number of assets returned. */
  max?: number;
  /** Only assets captured at/after this time (epoch ms) — e.g. the trip start. */
  sinceEpochMs?: number;
}

/**
 * Photo-library access for auto-attach (ADR-0002 L2). Native implementations (PhotoKit /
 * MediaStore) read `creationTime` + `location` directly from the library DB, bypassing the
 * iOS-web EXIF stripping. Web caps at a degraded upload tier; Tauri uses a file picker.
 */
export interface MediaLibraryPort {
  requestAccess(): Promise<PermissionState>;
  pickAssets(options?: PickOptions): Promise<LibraryAsset[]>;
}
