import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PhotoStorageProvider, UploadTarget } from "./provider";

/**
 * Dev/local implementation of the blob seam: bytes live under
 * `.tripplanner/photos` (override with PHOTO_STORAGE_DIR). Staged uploads land at
 * `staging/<photoId>`; committed blobs at the content-addressed `blobs/ab/<hash>`.
 * All keys are derived internally (UUIDs / sha256), never from user input.
 */
export class LocalPhotoStorageProvider implements PhotoStorageProvider {
  private base(): string {
    return process.env.PHOTO_STORAGE_DIR ?? path.join(process.cwd(), ".tripplanner", "photos");
  }

  private resolve(key: string): string {
    return path.join(this.base(), key);
  }

  async createUploadTarget(input: { photoId: string; mime: string }): Promise<UploadTarget> {
    return {
      uploadUrl: `/api/photos/${input.photoId}/blob`,
      method: "PUT",
      headers: { "Content-Type": input.mime },
      stagingKey: `staging/${input.photoId}`
    };
  }

  async writeStaged(stagingKey: string, bytes: Uint8Array): Promise<void> {
    const file = this.resolve(stagingKey);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes, { mode: 0o600 });
  }

  async readStaged(stagingKey: string): Promise<Uint8Array> {
    return new Uint8Array(await readFile(this.resolve(stagingKey)));
  }

  async commit(input: { stagingKey: string; storageKey: string }): Promise<void> {
    if (await this.exists(input.storageKey)) {
      // Identical bytes already stored (dedup) — just drop the staged copy.
      await rm(this.resolve(input.stagingKey), { force: true });
      return;
    }
    const dest = this.resolve(input.storageKey);
    await mkdir(path.dirname(dest), { recursive: true });
    await rename(this.resolve(input.stagingKey), dest);
  }

  async discardStaged(stagingKey: string): Promise<void> {
    await rm(this.resolve(stagingKey), { force: true });
  }

  async readBlob(storageKey: string): Promise<Uint8Array> {
    return new Uint8Array(await readFile(this.resolve(storageKey)));
  }

  async getReadUrl(input: { photoId: string }): Promise<string> {
    // Local has no signed URLs; the browser fetches bytes through our streaming route.
    return `/api/photos/${input.photoId}/raw`;
  }

  async delete(storageKey: string): Promise<void> {
    await rm(this.resolve(storageKey), { force: true });
  }

  async exists(storageKey: string): Promise<boolean> {
    try {
      await access(this.resolve(storageKey));
      return true;
    } catch {
      return false;
    }
  }
}
