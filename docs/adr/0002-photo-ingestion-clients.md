# ADR-0002 — Photo ingestion & auto-attach clients

- **Status:** Accepted
- **Date:** 2026-06-22
- **Deciders:** @womri1998
- **Related:** [ADR-0001](0001-trip-photo-storage.md) (storage, hierarchy & auto-labeling); `TASKS.md` T-007

## Context

[ADR-0001](0001-trip-photo-storage.md) makes the **backend client-agnostic**: a
provider interface for blobs, a `tripPhotos` table, content-hash dedup with
refcount, owner-owns accounting, and a time+geo **matching engine** (ADR-0001 D4).
This ADR decides the other half — **how photos get in**, and how far we take
"automatic, seamlessly ordered for the group" (the Polarsteps goal).

Grounding facts (researched 2026-06-22):

- **Polarsteps does not auto-ingest photos.** Its background GPS "Travel Tracker"
  auto-builds the **route/timeline**; **photos are manually bulk-selected** from
  the library and then **auto-placed** onto that timeline by time/place. So the
  "seamless" feel = auto-timeline + smart placement + one-tap bulk import — *not*
  background photo pulling. We already have the timeline: the itinerary itself.
- **There is no camera-app API** on iOS or Android. The camera embeds EXIF
  (timestamp always; GPS only if the user granted *the camera* location
  permission). The integration point is the **photo library**, not the camera.
- **iOS Safari strips EXIF on web upload** (HEIC→JPG conversion; iOS 16.4+ strips
  even "Most Compatible"). So reliable time+GPS requires **native library access**
  — iOS PhotoKit `PHAsset.location` / Android MediaStore read metadata from the
  library DB and bypass file-byte stripping.
- GPS is **optional** (depends on camera permission); **time is the reliable
  backbone**. Cross-timezone trips need TZ-aware interpretation (use the
  stop/destination timezone) or photos land on the wrong day.

## Decision

Adopt a **staged automation ladder**. Ship value on the web now; commit to native
only when we want the genuinely seamless, geo-accurate, background experience.

| Level | What | Metadata quality | Status |
|---|---|---|---|
| **L0** | Manual upload + server EXIF auto-label (ADR-0001 v1) | Good on Android/desktop/native-share; degraded iOS web | **Now** |
| **L1** | Web "Import from Photos": system multi-select + client EXIF (`exifr`) + auto-snap to itinerary; time-primary, geo when present | Same iOS caveat | **Next** |
| **L2** | **Native library access** (PhotoKit / MediaStore) via **React Native + Expo**: reliable time+geo, on-open + **background sync** (BGProcessingTask / WorkManager), Photos **share extension** | **Reliable both** | **Later — framework chosen (see below)** |
| **L3** | Optional background **Travel Tracker** location to auto-build/refine the itinerary timeline and tighten matching | Best | **Optional** |

The web app **caps at L1** (one-tap bulk import, time-primary matching, unreliable
iOS geo). **True "seamless / background / geo-accurate" = L2+ native.** L1 still
*feels* mostly automatic because the itinerary provides the timeline to snap onto.

## Client framework for L2 — decision

**Chosen: React Native + Expo.** Options mapped on the axes that mattered
(complexity, technical debt, extra features unlocked):

| Option | Code reuse | Complexity | Tech debt it invites | Extra features | Mac to ship iOS? |
|---|---|---|---|---|---|
| Stay web / PWA (L1) | 100% | Lowest | *Capability* debt — permanently iOS-capped; native gets built later anyway | Android Web Share Target; limited iOS PWA push; **no background sync** | No |
| Capacitor (wrap web) | High (UI+logic) | Low–Med | Next.js **SSR↔static-export** mismatch; WebView perf ceiling; hard parts (library scan, bg sync) **still need custom Swift/Kotlin plugins** → hybrid maintenance | App store, push, share (custom); heavy media/bg fights the WebView | Yes (or cloud Mac) |
| **React Native + Expo** ✅ | Logic/domain reuse; **UI rewritten** in RN | Medium | **Two UIs** (web + RN) → monorepo to keep domain DRY; RN upgrade treadmill (eased by Expo SDK) | Full native: `expo-media-library` (reliable `creationTime`+`location`), background fetch, push, `react-native-maps`, geofencing for **L3** | **No — EAS cloud builds iOS** |
| Flutter | ~0 (Dart) | Med–High | **Second language**; cannot reuse TS/zod domain (`schemas.ts`, `geo.ts`…); JS-centric hiring mismatch | Same native ceiling; best UI perf | Yes (or Codemagic) |
| Native Swift/Kotlin | 0 | Highest | **Two codebases + two languages** → largest maintenance surface; worst reuse | Everything, newest APIs first | Yes |

**Why React Native + Expo:**

1. **Windows dev box is the deciding factor.** iOS builds normally need a Mac;
   **Expo EAS Build compiles iOS in the cloud**, so this is the only native path
   that needs no Mac — and it avoids local native toolchains and the OneDrive
   build friction. (An Apple Developer account, ~$99/yr, is still required to ship
   to TestFlight/App Store — true of any native option.)
2. **Reuses the TS investment.** A monorepo (pnpm/turbo) shares `packages/domain`
   (`schemas.ts`, `geo.ts`, money, API clients) between web and mobile; we stay in
   React/hooks.
3. **`expo-media-library` is a near-exact fit** for the capability gate — it reads
   PhotoKit/MediaStore `creationTime` + `location`, the exact data iOS *web* strips.
4. **Highest native ceiling within JS** — background fetch, push,
   `react-native-maps`, geofencing for L3.

**Why not the others:** Capacitor's reuse is a mirage for *this* feature (the
background library scan still needs hand-written native plugins, plus the Next.js
SSR friction); Flutter discards all TS/zod domain reuse and adds Dart; native
Swift/Kotlin is two codebases/languages — overkill given the web/TS investment.

## Group "seamless" model (already supported by ADR-0001)

- **Per-device, per-member permission:** each member grants their own library
  access on their own phone; we only ever ingest the signed-in member's photos.
- **Server-side merge** into the shared trip: **dedup by `contentHash`** (the same
  group shot from N phones → one blob, refcounted), **order by `takenAt`** within
  each activity, owner-owns billing.
- **`matchConfidence` + `needsReview`** (ADR-0001) drive a one-tap confirm/adjust UI
  for low-confidence auto-matches.

## Platform mechanics (reference)

**iOS — PhotoKit:** `PHAuthorizationStatus` (full vs limited library access);
`PHAsset.creationDate` / `PHAsset.location`; `PHPhotoLibraryChangeObserver` to
detect new photos; `BGProcessingTask` / `BGAppRefreshTask` for *opportunistic*
background sync (not real-time); `NSPhotoLibraryUsageDescription`; HEIC decode.

**Android — MediaStore:** `READ_MEDIA_IMAGES` (Android 13+), partial "selected
photos" access (Android 14); query by `DATE_TAKEN`; lat/lng via
`ExifInterface` / MediaStore columns; `WorkManager` periodic background sync;
optional foreground service during an active trip. More permissive than iOS.

**Both:** GPS present only if the user granted the camera location permission;
otherwise time-only. Filter noise (screenshots, non-camera images, videos).

## Consequences

**Positive**
- Clear path to Polarsteps-class auto-attach; the **backend is untouched** across
  L0–L3 (native clients call the same `createUploadTarget → finalize` endpoints).
- Web ships real value immediately; native is an additive phase, not a rewrite.

**Negative / costs**
- True seamlessness requires **native apps** (build + app-store + maintenance).
- **iOS web will always be the degraded tier** (stripped metadata).
- iOS background sync is opportunistic, not continuous.
- RN+Expo specifics: a **second UI** (web + RN) to maintain — mitigated by a
  shared-domain **monorepo**; an **Apple Developer account** (~$99/yr) and EAS
  build pipeline; RN/Expo SDK upgrade cadence.

**Risks**
- Library-permission UX and privacy messaging; battery (if L3 tracking);
  timezone correctness; HEIC handling; distinguishing camera photos from noise.

## Open questions

1. Is **L1 web bulk import** worth shipping given the iOS metadata caveat, or jump
   straight to L2 (React Native + Expo) once we commit to native?
2. Background-sync cadence and battery policy for L3.
3. Monorepo tooling for the web + RN split (pnpm workspaces + Turborepo vs Nx).

## References

- [Polarsteps — how the Travel Tracker works](https://support.polarsteps.com/hc/en-us/articles/24266585115026-How-does-the-Travel-Tracker-work-Does-it-use-GPS)
- [Polarsteps — adding photos (manual)](https://support.polarsteps.com/hc/en-us/articles/24267419977874-How-do-I-add-photos-to-my-trip)
- [WebKit bug 207088 — iOS upload strips EXIF](https://bugs.webkit.org/show_bug.cgi?id=207088)
- Apple PhotoKit / Android MediaStore developer documentation
