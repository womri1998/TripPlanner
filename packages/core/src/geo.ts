/**
 * Tiny geodesy helpers. Live tracking, visit inference and nearby ranking all
 * need straight-line distance between two coordinates; this is the single place
 * that knows the earth is round. Pure and SDK-free so it unit-tests cleanly.
 */

export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

/** Great-circle distance between two coordinates, in metres. */
export const haversineMeters = (a: LatLng, b: LatLng): number => {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** The closest point to `from` among `points`, with its distance in metres. */
export const nearestPointMeters = <T extends LatLng>(
  from: LatLng,
  points: T[]
): { point: T; meters: number } | null => {
  let best: { point: T; meters: number } | null = null;
  for (const point of points) {
    const meters = haversineMeters(from, point);
    if (!best || meters < best.meters) best = { point, meters };
  }
  return best;
};
