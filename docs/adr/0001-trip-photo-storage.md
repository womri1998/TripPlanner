# ADR-0001 — Trip photo storage, hierarchy & auto-labeling

- **Status:** Accepted
- **Date:** 2026-06-22
- **Deciders:** @womri1998
- **Related:** `TASKS.md` T-007 (deployment-grade storage); [ADR-0002](0002-photo-ingestion-clients.md) (photo ingestion & auto-attach clients); existing provider/factory pattern (`src/llm/factory.ts`, `src/tools/providers/factory.ts`, `src/events/factory.ts`)

## Context

We want users to attach photos at four levels of an existing hierarchy —
**trip → day → route segment → activity (stop)** — with **automatic labeling**
(figuring out which level a photo belongs to without the user sorting them).

Constraints and facts about the current system:

- The data model already exposes the hierarchy in [`src/domain/schemas.ts`](../../src/domain/schemas.ts):
  `TripPlan → days[] (ItineraryDay) → stops[] (Stop = "activity")` and
  `routeSegments[] (RouteSegment)`. Each is addressable by `id` / `dayNumber` /
  `segmentId` / `stopId`.
- There is **no binary storage** anywhere today. Persistence is a single JSON
  file (`.tripplanner/data.json`) via [`src/collaboration/store.ts`](../../src/collaboration/store.ts),
  rewritten in full on every change. The existing `stop.photos` are *references*
  to Google Place photos, streamed on demand through the proxy at
  [`app/api/places/photo/route.ts`](../../app/api/places/photo/route.ts).
- Trips are collaborative: a `TripRecord` has an `ownerId`, and `MembershipRecord`
  grants roles (`owner` / `editor` / `voter` / `viewer`). Plans are snapshotted
  whole into `tripVersions` and `proposals`.
- **Scale target: design for millions of users.** A photo-heavy user may hold
  ~50 GB. We accept a low-effort initial implementation **only if** it does not
  require a rewrite to scale.

## Decision drivers

1. Reach millions of users without re-architecting (get the one-way-door
   decisions right now; defer expensive implementations).
2. Predictable, low cost at ~50 GB/user — especially **egress**, since a sharing
   feature serves bytes repeatedly.
3. Robust to re-labeling: auto-labeling moves a photo between levels; that must
   never move bytes.
4. Clear ownership/billing for **shared** trips.
5. Fit the codebase's existing provider/factory abstraction style.

## Decision

Treat this as **two decisions**, not one:

- **Bytes** (where photo data lives) → cloud object storage behind a provider interface.
- **Metadata** (hierarchy attachment + labels) → a dedicated, queryable table.

Only small control/metadata traffic flows through our API; **photo bytes move
directly between the browser and object storage via signed URLs.** Our compute
then scales with *requests for URLs*, not *terabytes served*.

### D1 — Blob backend: provider interface, `Postgres + R2/B2`, decoupled

- Put bytes behind a `PhotoStorageProvider` interface (same pattern as our LLM /
  travel-data / events factories). Ship a **local-disk** implementation for dev,
  swap in **Cloudflare R2** (or Backblaze B2) for production with no call-site
  changes.
- **Decouple blob storage from the database, and keep auth standalone.**
  Metadata lives in a **managed, vendor-neutral Postgres** (e.g. Neon / RDS /
  Cloud SQL); blobs live in R2/B2. **Authentication stays a separate concern**
  (the existing custom auth in [`src/auth/`](../../src/auth), or a dedicated auth
  library per T-007) — *not* coupled to the storage vendor. We explicitly do
  **not** consolidate on Supabase: bundling DB + Auth + Storage on one vendor is
  rejected so that Storage egress pricing never dictates the DB/Auth choice, and
  so the storage backend stays swappable.
- **Why R2/B2:** zero (R2) / near-zero (B2) egress. At ~50 GB/user, egress — not
  storage — is the variable that explodes, and a few heavy sharers can blow any
  flat budget on a metered-egress backend. R2 stays ~flat at **~$0.85/user/mo**
  regardless of sharing volume; B2 ~$0.30. R2 is S3-compatible, so we stay portable.

### D2 — Metadata: a dedicated `tripPhotos` table, never in the plan blob

Photo records live in their own table keyed `(tripId, photoId)`, **not** embedded
inside `TripPlan`. Embedding would duplicate photo metadata into every version /
proposal snapshot and force whole-blob rewrites of `data.json`; a table paginates
and indexes to millions of rows.

### D3 — The five "one-way door" seams (build now, all cheap)

| # | Decision | Why it must be right now |
|---|---|---|
| 1 | Metadata in its own `tripPhotos` table (D2) | Queryable at scale; avoids version duplication |
| 2 | Bytes behind `PhotoStorageProvider` (D1) | local disk → R2/B2, zero call-site change |
| 3 | **Content-addressed object keys** `blobs/{sha256[0:2]}/{sha256}` — *not* hierarchy-encoded | Re-labeling never moves bytes; gives free dedup; sharded prefix avoids hot partitions |
| 4 | Upload contract = **get target → PUT direct → finalize** | Local route now, presigned URL later — same client code; bypasses our servers and Vercel's 4.5 MB body cap |
| 5 | Photo row carries `status` (`pending`→`ready`); processing modeled async | Run EXIF/thumbnail/label inline today, move to a queue+workers later with no schema/UX change |

Plus: **ULID/UUIDv7 ids** (sortable + shardable, no central sequence) and
**per-tier quota fields** so tiered plans and lifecycle are enforceable later.

### D4 — Automatic labeling (uses data we already have)

On `finalize`, read EXIF and resolve the attachment without asking the user:

- **EXIF timestamp** → match `day.date` + stop `startTime`/`endTime` windows →
  attach to the **activity** (or the **segment** if it falls between stops).
- **EXIF GPS** → nearest `stop.coordinates` via the haversine already in
  [`src/domain/geo.ts`](../../src/domain/geo.ts).
- **Both agree** → high confidence (`auto_time_geo`); otherwise fall back to
  **trip** level. The user can always override (sets `attachmentSource = manual`).

Content tags (beach/food/landmark) need a Vision API and are **deferred**.

**Metadata-source constraint (see [ADR-0002](0002-photo-ingestion-clients.md)):**
auto-labeling is only as good as the EXIF we receive. Native photo-library access
(iOS PhotoKit `PHAsset.location`, Android MediaStore) yields reliable time + GPS;
**web upload on iOS strips EXIF**, degrading to time-only or none. Because matching
is probabilistic, every auto-labeled photo carries a **`matchConfidence`** (0–1)
and a **`needsReview`** flag so the UI can surface low-confidence matches for
one-tap confirmation (Polarsteps-style adjust). Photos within an activity are
**ordered by `takenAt`**.

### D5 — Shared-trip ownership & accounting

Separate **physical** responsibility (who pays the cloud) from **logical**
responsibility (whose quota it counts against):

- **Physical = dedup'd + reference-counted.** One blob per `contentHash`,
  `refCount` incremented per referencing photo, garbage-collected at 0. Pay once.
- **Logical = owner-owns (default).** A shared trip's photos roll up to the trip's
  **billing owner** (`trip.billingOwnerId`, default `ownerId`). Members upload
  without spending their personal quota — this preserves the collaborative album.
  Mirrors iCloud Shared Photo Library / Google Shared Drives; avoids the
  Dropbox-personal anti-pattern of charging every member the full size.
- **Guardrails:** cap per-trip by the billing owner's tier; owner/editors control
  who can upload; crossing the free cap prompts *anyone* in the trip to upgrade or
  take over billing (the upsell moment).
- **Churn:** every photo records `uploadedBy` (provenance, moderation, GDPR
  "remove my contributions"). If the **owner** leaves, transfer `billingOwnerId`
  to another editor — never orphan the trip.
- R2's **free egress** means a viral shared trip viewed by many costs the owner
  nothing extra; we do not need an S3 "Requester Pays"–style scheme.

### D6 — Cost / business model

Tiered plans (iCloud / Google One model), infra masked but the cost gradient kept;
**never "unlimited."** 50 GB is a **generous cap**, not the expected average —
most users won't use the photo feature heavily, so the few extreme users sit under
a hard ceiling and **blended GB/user stays low**. Prices are deliberately left
open (set later). The tiers:

| Tier | In-app storage | Photo experience |
|---|---|---|
| **Free** | **0 GB** | No in-app photo storage. Instead, **export/link a Google Photos shared album** to the trip (see D7). Zero COGS to us. |
| **Plus** | **10 GB** | Hierarchical, auto-labeled in-app photos |
| **Standard** | **50 GB** | Same; the generous cap most paid users never reach |
| **Pro** | **250 GB** | Same + archive of old trips to Infrequent Access / B2 |

Levers that keep millions viable (all behind the seams): optimize-on-upload
re-encode (AVIF/WebP/HEIC), content-hash dedup, archive cold trips to R2
Infrequent Access / B2, thumbnails for galleries + full-res on click. Because the
free tier holds **no** bytes and R2 egress is free, our variable cost tracks paid
conversion, not total user count.

### D7 — Free tier via a linked Google Photos album

Free users get photos on a trip **without any of our storage** by attaching a
Google Photos **shared album** to the trip. Two mechanisms, primary first:

- **Link an album (v1, primary):** user pastes an existing Google Photos
  shared-album URL (validated to a Google Photos host); we store just the URL on
  the trip and render a "View album" entry. **Zero API, zero OAuth scopes, zero
  COGS.** This is the literal "link it to the trip easily." The album **opens once
  per group** — any member can trigger it, but it's idempotent (concurrent clicks
  can't double-open, since `updateStore` serializes), and **every other member is
  notified in-app** when it does (via a minimal `notifications` store + nav bell).
- **Export to a new album (deferred):** an "Export trip photos to Google Photos"
  action that creates an **app-created** album in the user's account via the
  Photos Library API and links it. Richer, but needs OAuth + the restricted-scope
  burden, so it comes later.

**Consequence to accept:** media that lives in Google Photos **cannot be
per-activity auto-labeled** — the API strips GPS and an album is a flat,
human-viewing bucket. So free tier = a **trip-level album link**, not the
hierarchical trip→day→segment→activity experience. Hierarchy + auto-labeling is a
**paid feature**, which also cleanly differentiates the tiers.

## Data model (illustrative — `src/photos/schemas.ts`)

```ts
export const photoAttachmentSchema = z.discriminatedUnion("level", [
  z.object({ level: z.literal("trip") }),
  z.object({ level: z.literal("day"), dayNumber: z.number().int().positive() }),
  z.object({ level: z.literal("segment"), segmentId: z.string() }),
  z.object({ level: z.literal("activity"), stopId: z.string() }),
]);

export const tripPhotoSchema = z.object({
  id: z.string(),                 // ULID — sortable, shardable
  tripId: z.string(),
  contentHash: z.string(),        // sha256(bytes) → dedup key
  storageKey: z.string(),         // blobs/{hash[0:2]}/{hash}
  thumbnailKey: z.string().optional(),
  mime: z.string(),
  bytes: z.number().int().nonnegative(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  takenAt: z.string().optional(),                                   // EXIF DateTimeOriginal
  coordinates: z.object({ lat: z.number(), lng: z.number() }).optional(), // EXIF GPS
  caption: z.string().optional(),
  tags: z.array(z.string()).default([]),
  attachment: photoAttachmentSchema,
  attachmentSource: z.enum(["auto_time", "auto_geo", "auto_time_geo", "manual"]).default("manual"),
  matchConfidence: z.number().min(0).max(1).optional(), // auto-label confidence
  needsReview: z.boolean().default(false),              // surface low-confidence matches for 1-tap confirm
  status: z.enum(["pending", "processing", "ready", "failed"]).default("pending"),
  uploadedBy: z.string(),         // userId — provenance for moderation / GDPR
  createdAt: z.string(),
  updatedAt: z.string(),
});

// Physical blob, reference-counted: pay once, charge logical-per-trip.
export const blobRefSchema = z.object({
  contentHash: z.string(),
  bytes: z.number().int().nonnegative(),
  refCount: z.number().int().nonnegative(),
  createdAt: z.string(),
});
```

Record deltas: add `billingOwnerId` (default `ownerId`) to `TripRecord`; add a
storage `tier`/`quota` concept to the user/profile; add `tripPhotos` and
`blobRefs` collections to the `Database` type in
[`src/collaboration/store.ts`](../../src/collaboration/store.ts).

## API surface

```ts
export interface PhotoStorageProvider {
  createUploadTarget(i: { tripId: string; mime: string; bytes: number }): Promise<UploadTarget>;
  finalize(i: { storageKey: string }): Promise<{ contentHash: string; bytes: number }>;
  getReadUrl(i: { storageKey: string; expiresInSeconds?: number }): Promise<string>;
  delete(i: { storageKey: string }): Promise<void>;
}
```

- `POST /api/photos` — authz (trip member, role can edit) → create `pending` row + return upload target.
- `POST /api/photos/:id/complete` — finalize: hash → dedup against `blobRefs` (incr `refCount` or create), **quota-check the trip's `billingOwnerId`**, read EXIF, generate one thumbnail, auto-label, set `ready`.
- `GET  /api/photos/:id/url` — authz → short-lived signed read URL.
- `DELETE /api/photos/:id` — authz → decrement `refCount`, GC blob at 0.
- `GET  /api/trips/:tripId/photos` — list / paginate.

## Alternatives considered

**Blob backend**

| Option | Storage /GB-mo | Egress /GB | Verdict |
|---|---|---|---|
| **Cloudflare R2** | $0.015 | **$0** | **Chosen** — flat cost, S3-compatible, portable |
| Backblaze B2 | ~$0.006 | free to 3× stored | Viable cheaper alt; slightly less mature DX |
| Vercel Blob | $0.023 | $0.05 | Best DX on Vercel; egress scales 5–17× with sharing |
| Supabase Storage | $0.021 | $0.09 | Great for DB/Auth; egress too costly for blobs at scale |
| Server filesystem | — | — | Local-only; dies on serverless/multi-instance; OneDrive sync issues |
| DB as blobs (base64 / bytea) | — | — | Rejected — bloats store, whole-file rewrites, anti-pattern |

**Google Photos as the backend — rejected.** Since 2025-03-31 the broad read
scopes (`photoslibrary.readonly` etc.) were removed; the Library API only sees
**app-created** media. The Picker API returns `baseUrl`s that expire (~1h) and may
not be stored, so we'd download + store bytes ourselves anyway. The API **strips
GPS**, breaking geo auto-labeling; Photos scopes are "restricted" (CASA security
assessment + annual review); an album maps nothing to our hierarchy. **Therefore
not the substrate. Instead promoted to the free-tier mechanism (D7):** free users
link/export a flat shared album; hierarchical, auto-labeled photos are a paid
feature backed by our own storage.

**Metadata embedded in the plan blob — rejected** (version duplication, whole-file
rewrites, unqueryable at scale). See D2.

**Storage accounting — uploader-owns / split / trip-as-entity.** Rejected as the
*default*: uploader-owns lets a free member's cap block the shared album and
orphans photos on departure; split billing is operationally painful. **Owner-owns
chosen**, with trip-as-entity (per-seat / split) left open for power groups (D5).

## Consequences

**Positive**
- Scales to millions without rewrite; expensive pieces (CDN, workers, transforms,
  archive tiering) bolt on behind the seams.
- Predictable, low, egress-proof cost; sharing doesn't blow the budget.
- Re-labeling is metadata-only; dedup is free; quota/billing is unambiguous.
- Reuses the codebase's provider/factory idiom.

**Negative / costs**
- More moving parts than a naive `photos[]`-in-the-plan prototype (~1 day extra).
- Introduces external infra + credentials (R2/B2) and a Postgres dependency
  (aligns with T-007 either way).
- Owner-owns means a trip owner can be surprised by members' uploads — mitigated
  by per-trip caps and upload controls.

**Risks / obligations at scale**
- Backups, GDPR erasure-on-delete, abandoned-account lifecycle, abuse/DMCA and
  content moderation become real once we hold user media. Budget for them.

## Scope

**v1 (low effort, all five seams):** `tripPhotos` + `blobRefs` tables; local-disk
`PhotoStorageProvider`; the three core endpoints; inline EXIF + one thumbnail +
time/geo auto-label (with `matchConfidence` + `needsReview`, per-activity ordering
by `takenAt`); **client-generated thumbnail** uploaded alongside the original and
deduped/GC'd with it (keyed `thumbs/<hash>` off the same content hash — no server
image library); owner-owns accounting with refcount; tier/quota fields with
enforcement at `finalize`; **free-tier "link a Google Photos album" (paste URL)**.

**Deferred (no schema/client change):** R2/B2 provider; CDN; async worker queue;
image-transform/AVIF service; archive/IA lifecycle tiering; dedup enforcement
tuning; moderation/AV scanning; multi-region; **Google Photos API "export to
app-created album"**; trip-as-entity split billing; AI content tags.

## Resolved questions

1. **50 GB is a generous cap, not the average.** Most users use photos lightly;
   extreme users sit under a hard ceiling → blended GB/user stays low (D6).
2. **Managed Postgres + standalone Auth + R2/B2.** No Supabase consolidation;
   storage stays vendor-swappable (D1).
3. **Tiers: Free 0 GB (Google Photos album link), Plus 10 GB, Standard 50 GB,
   Pro 250 GB.** Prices left open (D6/D7).

## Remaining open questions

1. Free-tier Google Photos: ship **link-paste only** at v1, or also build the
   API **export-to-app-created-album** flow? (ADR assumes link-paste first.)
2. Managed Postgres provider (Neon vs RDS vs Cloud SQL) and the standalone auth
   choice (keep custom `src/auth` vs adopt a library) — tracked under T-007.
3. Exact tier prices.

## References

- [Google Photos API updates](https://developers.google.com/photos/support/updates)
- [Picker API launch / Library API changes](https://developers.googleblog.com/en/google-photos-picker-api-launch-and-library-api-updates/)
- [Google Photos authorization scopes](https://developers.google.com/photos/overview/authorization)
- [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [Vercel Blob pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing)
- [Cloud storage cost comparison](https://www.buildmvpfast.com/api-costs/cloud-storage)
