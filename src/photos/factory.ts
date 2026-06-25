import { LocalPhotoStorageProvider } from "./localProvider";
import { PhotoStorageProvider } from "./provider";

/**
 * Selects the blob backend (ADR-0001 D1). `local` ships now; an `r2`/`b2`
 * presigned-URL provider drops in here later with no call-site changes — the
 * same pattern as getTravelDataProvider / the LLM and events factories.
 */
export const getPhotoStorageProvider = (): PhotoStorageProvider => {
  const configured = (process.env.PHOTO_STORAGE_PROVIDER ?? "local").toLowerCase();
  switch (configured) {
    case "local":
      return new LocalPhotoStorageProvider();
    // case "r2": return new R2PhotoStorageProvider(...);  // deferred (ADR-0001 D1)
    default:
      return new LocalPhotoStorageProvider();
  }
};
