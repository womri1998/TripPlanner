import type { GeoCoordinate, PermissionState } from "./types";

/** A captured or imported image. */
export interface CapturedMedia {
  /** Local file URI, object URL, or blob URL — platform-specific, opaque to the domain. */
  uri: string;
  mimeType: string;
  width?: number;
  height?: number;
  /** Capture time, epoch milliseconds, when the platform exposes it. */
  takenAt?: number;
  /**
   * GPS from EXIF/library metadata when available. Per ADR-0002, this is reliable only
   * via native library access — iOS Safari strips it on web upload.
   */
  location?: GeoCoordinate;
}

/**
 * Live camera capture. Web → `getUserMedia`/file input; Expo → `expo-camera` /
 * `react-native-vision-camera`; Tauri → camera plugin. For bulk import from the photo
 * library (the Polarsteps-style auto-attach of ADR-0002), see {@link MediaLibraryPort}.
 */
export interface CameraPort {
  requestAccess(): Promise<PermissionState>;
  isAvailable(): Promise<boolean>;
  /** Capture a single photo; resolves null if the user cancels. */
  capturePhoto(options?: { allowEditing?: boolean }): Promise<CapturedMedia | null>;
}
