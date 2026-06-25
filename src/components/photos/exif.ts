/**
 * Minimal, dependency-free EXIF reader for the L1 web import (ADR-0002). Pulls the
 * two fields auto-labeling needs — capture time + GPS — out of a JPEG's APP1/TIFF
 * block, client-side, so they survive to the /complete call.
 *
 * Deliberately small and best-effort: HEIC isn't parsed, and iOS Safari often
 * strips EXIF on upload entirely — in both cases we return {} and the server falls
 * back to trip-level placement (the documented degraded-iOS tier). Android and
 * desktop generally preserve EXIF and match precisely.
 */
export type ExtractedExif = {
  /** EXIF DateTimeOriginal as an ISO-ish local string "YYYY-MM-DDTHH:MM:SS". */
  takenAt?: string;
  coordinates?: { lat: number; lng: number };
};

const SOI = 0xffd8;
const APP1 = 0xffe1;
const SOS = 0xffda;

/** Locate the TIFF header inside the first Exif APP1 segment, or null. */
const findTiffStart = (view: DataView): number | null => {
  if (view.byteLength < 4 || view.getUint16(0) !== SOI) return null;
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset);
    if ((marker & 0xff00) !== 0xff00) return null;
    if (marker === SOS || marker === 0xffd9) return null;
    const size = view.getUint16(offset + 2);
    if (size < 2) return null;
    if (marker === APP1) {
      const sig = offset + 4;
      // "Exif\0\0"
      if (
        sig + 6 <= view.byteLength &&
        view.getUint8(sig) === 0x45 && view.getUint8(sig + 1) === 0x78 &&
        view.getUint8(sig + 2) === 0x69 && view.getUint8(sig + 3) === 0x66 &&
        view.getUint8(sig + 4) === 0x00 && view.getUint8(sig + 5) === 0x00
      ) {
        return sig + 6;
      }
    }
    offset += 2 + size;
  }
  return null;
};

type Entry = { type: number; count: number; valuePos: number };

const toIso = (value: string): string | undefined => {
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(value.trim());
  return match ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}` : undefined;
};

const parse = (view: DataView): ExtractedExif => {
  const tiff = findTiffStart(view);
  if (tiff === null) return {};
  const endian = view.getUint16(tiff);
  if (endian !== 0x4949 && endian !== 0x4d4d) return {};
  const little = endian === 0x4949;
  const u16 = (pos: number): number => view.getUint16(pos, little);
  const u32 = (pos: number): number => view.getUint32(pos, little);
  if (u16(tiff + 2) !== 0x002a) return {};

  const readIfd = (ifdPos: number): Map<number, Entry> => {
    const out = new Map<number, Entry>();
    if (ifdPos + 2 > view.byteLength) return out;
    const count = u16(ifdPos);
    for (let i = 0; i < count; i += 1) {
      const entry = ifdPos + 2 + i * 12;
      if (entry + 12 > view.byteLength) break;
      out.set(u16(entry), { type: u16(entry + 2), count: u32(entry + 4), valuePos: entry + 8 });
    }
    return out;
  };

  // Values larger than 4 bytes are stored at an offset (relative to the TIFF start).
  const dataPos = (entry: Entry, bytes: number): number => (bytes <= 4 ? entry.valuePos : tiff + u32(entry.valuePos));

  const readAscii = (entry: Entry): string => {
    const start = dataPos(entry, entry.count);
    let text = "";
    for (let i = 0; i < entry.count - 1 && start + i < view.byteLength; i += 1) {
      const code = view.getUint8(start + i);
      if (code === 0) break;
      text += String.fromCharCode(code);
    }
    return text;
  };

  const readRationals = (entry: Entry): number[] => {
    const start = dataPos(entry, entry.count * 8);
    const values: number[] = [];
    for (let i = 0; i < entry.count; i += 1) {
      const num = u32(start + i * 8);
      const den = u32(start + i * 8 + 4);
      values.push(den === 0 ? 0 : num / den);
    }
    return values;
  };

  const ifd0 = readIfd(tiff + u32(tiff + 4));
  const result: ExtractedExif = {};

  // Capture time lives in the Exif sub-IFD (DateTimeOriginal), with IFD0 DateTime as a fallback.
  const exifPtr = ifd0.get(0x8769);
  const exif = exifPtr ? readIfd(tiff + u32(exifPtr.valuePos)) : new Map<number, Entry>();
  const dateEntry = exif.get(0x9003) ?? ifd0.get(0x0132);
  if (dateEntry) result.takenAt = toIso(readAscii(dateEntry));

  // GPS sub-IFD: lat/long as degrees-minutes-seconds rationals plus a hemisphere ref.
  const gpsPtr = ifd0.get(0x8825);
  if (gpsPtr) {
    const gps = readIfd(tiff + u32(gpsPtr.valuePos));
    const latEntry = gps.get(0x0002);
    const lngEntry = gps.get(0x0004);
    if (latEntry && lngEntry && latEntry.count >= 3 && lngEntry.count >= 3) {
      const toDeg = (dms: number[]): number => dms[0] + (dms[1] ?? 0) / 60 + (dms[2] ?? 0) / 3600;
      const latRef = gps.get(0x0001) ? readAscii(gps.get(0x0001)!) : "N";
      const lngRef = gps.get(0x0003) ? readAscii(gps.get(0x0003)!) : "E";
      let lat = toDeg(readRationals(latEntry));
      let lng = toDeg(readRationals(lngEntry));
      if (/S/i.test(latRef)) lat = -lat;
      if (/W/i.test(lngRef)) lng = -lng;
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        result.coordinates = { lat, lng };
      }
    }
  }

  return result;
};

/** Extract EXIF time/GPS from an image file; never throws (returns {} on anything odd). */
export const readImageExif = async (file: File): Promise<ExtractedExif> => {
  try {
    // EXIF lives in the first ~128KB; only read that much to stay light on big photos.
    const head = file.slice(0, 131072);
    return parse(new DataView(await head.arrayBuffer()));
  } catch {
    return {};
  }
};

/** Longest edge of the generated thumbnail, in CSS pixels. */
const THUMB_MAX_EDGE = 480;

export type PreparedImage = { width?: number; height?: number; thumbnail: Blob | null };

/** Draw a downscaled JPEG thumbnail from an already-decoded bitmap. Null on failure. */
const rasterize = async (source: ImageBitmap, width: number, height: number): Promise<Blob | null> => {
  try {
    const scale = Math.min(1, THUMB_MAX_EDGE / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, w, h);
    return await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.8));
  } catch {
    return null;
  }
};

const dimensionsViaImg = (file: File): Promise<{ width?: number; height?: number }> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      resolve({});
      URL.revokeObjectURL(url);
    };
    image.src = url;
  });

/**
 * Decode the image once to read its dimensions and rasterize a small JPEG
 * thumbnail (uploaded alongside the original so the gallery never streams
 * full-res). Falls back to an <img> for dimensions only when createImageBitmap is
 * unavailable or can't decode the format (e.g. HEIC) — then `thumbnail` is null
 * and the server serves the original.
 */
export const prepareImage = async (file: File): Promise<PreparedImage> => {
  try {
    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(file);
      const width = bitmap.width;
      const height = bitmap.height;
      const thumbnail = await rasterize(bitmap, width, height);
      bitmap.close?.();
      return { width, height, thumbnail };
    }
  } catch {
    // fall through to the <img> path (no thumbnail)
  }
  return { ...(await dimensionsViaImg(file)), thumbnail: null };
};
