"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TripPlan } from "@tripplanner/core/schemas";
import { AttachmentSource, PhotoAttachment } from "@/src/photos/schemas";
import { CollaborativeTrip } from "@/src/collaboration/schemas";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { prepareImage, readImageExif } from "./exif";
import { LightboxSlide, PhotoLightbox } from "./PhotoLightbox";

type PhotoItem = {
  id: string;
  tripId: string;
  uploadedBy: string;
  mime: string;
  bytes: number;
  width?: number;
  height?: number;
  takenAt?: string;
  coordinates?: { lat: number; lng: number };
  caption?: string;
  tags: string[];
  attachment: PhotoAttachment;
  attachmentSource: AttachmentSource;
  matchConfidence?: number;
  needsReview: boolean;
  status: string;
  createdAt: string;
  updatedAt: string;
};

type UploadTarget = { uploadUrl: string; method: "PUT" | "POST"; headers?: Record<string, string>; stagingKey: string };
type ImportItem = { key: string; name: string; status: "working" | "done" | "error"; message?: string };

const SOURCE_LABEL: Record<AttachmentSource, string> = {
  auto_time_geo: "auto·time+place",
  auto_geo: "auto·place",
  auto_time: "auto·time",
  manual: "manual"
};

const jsonFetch = async <T,>(url: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error ?? "The request failed.");
  return data as T;
};

const postJson = <T,>(url: string, body: unknown): Promise<T> =>
  jsonFetch<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function TripPhotosPanel({
  tripId,
  source,
  canManage,
  plan,
  serverTrip
}: {
  tripId: string;
  source: "draft" | "server";
  canManage: boolean;
  plan: TripPlan | null;
  serverTrip: CollaborativeTrip | null;
}): React.ReactElement {
  const { auth } = useAuth();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [imports, setImports] = useState<ImportItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [album, setAlbum] = useState<{ url?: string; openedBy?: string }>(() => ({ url: serverTrip?.googlePhotosAlbumUrl, openedBy: serverTrip?.albumOpenedBy }));
  const [albumInput, setAlbumInput] = useState("");
  const [albumBusy, setAlbumBusy] = useState(false);
  const [albumError, setAlbumError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Resolve a photo's attachment to a human label (shows the auto-labeling working).
  const labelFor = useMemo(() => {
    const stopNames = new Map<string, { name: string; day: number }>();
    for (const day of plan?.days ?? []) {
      for (const stop of day.stops) stopNames.set(stop.id, { name: stop.name, day: day.dayNumber });
    }
    return (attachment: PhotoAttachment): string => {
      switch (attachment.level) {
        case "activity": {
          const hit = stopNames.get(attachment.stopId);
          return hit ? `Day ${hit.day} · ${hit.name}` : "Activity";
        }
        case "day":
          return `Day ${attachment.dayNumber}`;
        case "segment":
          return "Travel leg";
        default:
          return "Whole trip";
      }
    };
  }, [plan]);

  const slides: LightboxSlide[] = useMemo(
    () =>
      photos.map((photo) => ({
        id: photo.id,
        title: labelFor(photo.attachment),
        subtitle: SOURCE_LABEL[photo.attachmentSource] + (photo.needsReview ? " · needs review" : "")
      })),
    [photos, labelFor]
  );

  const loadGallery = useCallback(async () => {
    if (source !== "server") {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setPhotos(await jsonFetch<PhotoItem[]>(`/api/trips/${tripId}/photos`));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }, [tripId, source]);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  const uploadOne = useCallback(
    async (file: File): Promise<void> => {
      const [exif, prepared] = await Promise.all([readImageExif(file), prepareImage(file)]);
      // Step 1: reserve a photo + upload target.
      const created = await postJson<{ photoId: string; upload: UploadTarget }>("/api/photos", {
        tripId,
        mime: file.type || "image/jpeg",
        bytes: file.size,
        filename: file.name
      });
      // Step 2: send the bytes directly to the target (local route now, presigned URL later).
      const put = await fetch(created.upload.uploadUrl, {
        method: created.upload.method,
        headers: created.upload.headers,
        body: file
      });
      if (!put.ok) {
        const data = await put.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Upload failed.");
      }
      // Step 2b: send the client-generated thumbnail (best-effort — on failure the
      // server simply serves the original). Must precede finalize, which commits it.
      if (prepared.thumbnail) {
        await fetch(`/api/photos/${created.photoId}/thumb`, {
          method: "PUT",
          headers: { "Content-Type": "image/jpeg" },
          body: prepared.thumbnail
        }).catch(() => undefined);
      }
      // Step 3: finalize — server hashes, dedups, commits the thumbnail, and auto-labels.
      await postJson(`/api/photos/${created.photoId}/complete`, {
        takenAt: exif.takenAt,
        coordinates: exif.coordinates,
        width: prepared.width,
        height: prepared.height
      });
    },
    [tripId]
  );

  const onFilesSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = ""; // allow re-selecting the same file later
      if (files.length === 0) return;
      setBusy(true);
      setImports(files.map((file, index) => ({ key: `${Date.now()}-${index}`, name: file.name, status: "working" })));
      // Sequential keeps per-file progress clear and is gentle on the single-writer store.
      for (let index = 0; index < files.length; index += 1) {
        try {
          await uploadOne(files[index]);
          setImports((current) => current.map((item, i) => (i === index ? { ...item, status: "done" } : item)));
        } catch (caught) {
          const message = caught instanceof Error ? caught.message : String(caught);
          setImports((current) => current.map((item, i) => (i === index ? { ...item, status: "error", message } : item)));
        }
      }
      setBusy(false);
      await loadGallery();
      // Clear the per-file progress shortly after a fully successful run.
      setImports((current) => (current.every((item) => item.status === "done") ? [] : current));
    },
    [uploadOne, loadGallery]
  );

  const removePhoto = useCallback(
    async (id: string) => {
      const previous = photos;
      setPhotos((current) => current.filter((photo) => photo.id !== id));
      try {
        await jsonFetch(`/api/photos/${id}`, { method: "DELETE" });
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : String(caught));
        setPhotos(previous);
      }
    },
    [photos]
  );

  const openAlbum = useCallback(async () => {
    if (!albumInput.trim()) return;
    setAlbumBusy(true);
    setAlbumError(null);
    try {
      const trip = await postJson<CollaborativeTrip>(`/api/collaboration/trips/${tripId}/album`, { url: albumInput.trim() });
      setAlbum({ url: trip.googlePhotosAlbumUrl, openedBy: trip.albumOpenedBy });
      setAlbumInput("");
    } catch (caught) {
      setAlbumError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setAlbumBusy(false);
    }
  }, [albumInput, tripId]);

  const removeAlbum = useCallback(async () => {
    setAlbumBusy(true);
    setAlbumError(null);
    try {
      const trip = await jsonFetch<CollaborativeTrip>(`/api/collaboration/trips/${tripId}/album`, { method: "DELETE" });
      setAlbum({ url: trip.googlePhotosAlbumUrl, openedBy: trip.albumOpenedBy });
    } catch (caught) {
      setAlbumError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setAlbumBusy(false);
    }
  }, [tripId]);

  if (source !== "server") {
    return (
      <section className="card empty-state">
        <span className="eyebrow">Photos</span>
        <h2>Save this trip first</h2>
        <p>Photos attach to a saved trip. Save this draft to your account, then import your photos and we’ll sort them onto the right day and activity automatically.</p>
      </section>
    );
  }

  const myId = auth.user?.id;
  const openerName = serverTrip?.members.find((member) => member.userId === album.openedBy)?.user?.name;

  return (
    <section className="card">
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <span className="eyebrow">Photos</span>
          <h2 style={{ margin: "2px 0 4px" }}>Trip gallery</h2>
          <p style={{ margin: 0, maxWidth: "52ch", color: "var(--muted, #5b667a)" }}>
            Import from your phone or computer — we read each photo’s time and location and file it onto the matching activity. Anything we’re unsure about is flagged for a quick check.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            onChange={onFilesSelected}
            style={{ display: "none" }}
            aria-hidden
          />
          <button
            type="button"
            className="primary-button"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
            style={{
              padding: "10px 16px",
              borderRadius: 10,
              border: "1px solid var(--border, #d5dae3)",
              background: busy ? "var(--muted, #94a3b8)" : "var(--accent, #1d4ed8)",
              color: "#fff",
              fontWeight: 600,
              cursor: busy ? "progress" : "pointer"
            }}
          >
            {busy ? "Importing…" : "Import from Photos"}
          </button>
        </div>
      </div>

      <div style={{ marginTop: 16, padding: 14, borderRadius: 12, border: "1px solid var(--border, #d5dae3)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span aria-hidden style={{ fontSize: 16 }}>🖼️</span>
          <strong>Shared Google Photos album</strong>
        </div>
        {album.url ? (
          <div style={{ marginTop: 8 }}>
            <a href={album.url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600 }}>
              View shared album on Google Photos ↗
            </a>
            <p style={{ margin: "6px 0 0", color: "var(--muted, #5b667a)", fontSize: 13 }}>
              Opened{openerName ? ` by ${openerName}` : ""} for the whole group — everyone was notified.
            </p>
            {canManage && (
              <button type="button" className="text-button" onClick={removeAlbum} disabled={albumBusy} style={{ marginTop: 6 }}>
                Remove album
              </button>
            )}
          </div>
        ) : (
          <div style={{ marginTop: 8 }}>
            <p style={{ margin: "0 0 8px", color: "var(--muted, #5b667a)", fontSize: 13, maxWidth: "60ch" }}>
              No in-app storage on the free plan — share photos through a Google Photos album instead. Paste a shared-album link; it opens <strong>once for the whole group</strong> and everyone gets notified.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="url"
                inputMode="url"
                value={albumInput}
                onChange={(event) => setAlbumInput(event.target.value)}
                placeholder="https://photos.app.goo.gl/…"
                aria-label="Google Photos shared album link"
                style={{ flex: "1 1 240px", minWidth: 0, padding: "9px 12px", borderRadius: 9, border: "1px solid var(--border, #d5dae3)", background: "var(--color-background-primary, #fff)" }}
              />
              <button
                type="button"
                onClick={openAlbum}
                disabled={albumBusy || !albumInput.trim()}
                style={{ padding: "9px 14px", borderRadius: 9, border: "1px solid var(--border, #d5dae3)", background: albumBusy ? "var(--muted, #94a3b8)" : "var(--accent, #1d4ed8)", color: "#fff", fontWeight: 600, cursor: albumBusy ? "progress" : "pointer" }}
              >
                {albumBusy ? "Opening…" : "Open shared album"}
              </button>
            </div>
            {albumError && <p style={{ color: "#b91c1c", marginTop: 8, fontSize: 13 }} role="alert">{albumError}</p>}
          </div>
        )}
      </div>

      {imports.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: "14px 0 0", display: "grid", gap: 4 }} aria-label="Import progress">
          {imports.map((item) => (
            <li key={item.key} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <span aria-hidden>{item.status === "done" ? "✅" : item.status === "error" ? "⚠️" : "⏳"}</span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "32ch" }}>{item.name}</span>
              {item.message && <em style={{ color: "#b91c1c" }}>{item.message}</em>}
            </li>
          ))}
        </ul>
      )}

      {error && <p style={{ color: "#b91c1c", marginTop: 12 }} role="alert">{error}</p>}

      {loading ? (
        <p style={{ marginTop: 16, color: "var(--muted, #5b667a)" }}>Loading photos…</p>
      ) : photos.length === 0 ? (
        <p style={{ marginTop: 16, color: "var(--muted, #5b667a)" }}>No photos yet. Import a few and they’ll appear here, grouped by where you took them.</p>
      ) : (
        <div
          style={{
            marginTop: 16,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
            gap: 10
          }}
        >
          {photos.map((photo, index) => {
            const canDelete = canManage || photo.uploadedBy === myId;
            return (
              <figure
                key={photo.id}
                style={{ position: "relative", margin: 0, borderRadius: 12, overflow: "hidden", aspectRatio: "1 / 1", background: "var(--surface-2, #eef1f6)" }}
              >
                <button
                  type="button"
                  onClick={() => setLightboxIndex(index)}
                  aria-label={`Open ${labelFor(photo.attachment)}`}
                  style={{ position: "absolute", inset: 0, padding: 0, border: "none", background: "none", cursor: "zoom-in" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- private, auth'd bytes; not a candidate for next/image */}
                  <img
                    src={`/api/photos/${photo.id}/thumb`}
                    alt={photo.caption ?? labelFor(photo.attachment)}
                    loading="lazy"
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                </button>
                {photo.needsReview && (
                  <span
                    title="We weren’t sure where this belongs — tap to confirm"
                    style={{ position: "absolute", top: 6, left: 6, fontSize: 11, fontWeight: 700, color: "#92400e", background: "#fde68a", padding: "2px 6px", borderRadius: 999, pointerEvents: "none" }}
                  >
                    Review
                  </span>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => removePhoto(photo.id)}
                    aria-label="Remove photo"
                    style={{ position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: "50%", border: "none", background: "rgba(15,23,42,0.6)", color: "#fff", cursor: "pointer", lineHeight: 1 }}
                  >
                    ×
                  </button>
                )}
                <figcaption
                  style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "14px 8px 6px", color: "#fff", fontSize: 11, background: "linear-gradient(to top, rgba(15,23,42,0.72), transparent)", pointerEvents: "none" }}
                >
                  <span style={{ display: "block", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {labelFor(photo.attachment)}
                  </span>
                  <span style={{ opacity: 0.85 }}>{SOURCE_LABEL[photo.attachmentSource]}</span>
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}

      {lightboxIndex !== null && slides.length > 0 && (
        <PhotoLightbox
          slides={slides}
          index={Math.min(lightboxIndex, slides.length - 1)}
          onClose={() => setLightboxIndex(null)}
          onIndexChange={setLightboxIndex}
        />
      )}
    </section>
  );
}
