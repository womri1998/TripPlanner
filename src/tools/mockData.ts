const knownCoordinates: Record<string, { lat: number; lng: number }> = {
  paris: { lat: 48.8566, lng: 2.3522 },
  tokyo: { lat: 35.6762, lng: 139.6503 },
  rome: { lat: 41.9028, lng: 12.4964 },
  barcelona: { lat: 41.3874, lng: 2.1686 }
};

export const getDestinationCenter = (destination: string): { lat: number; lng: number } => {
  const key = destination.toLowerCase();
  return knownCoordinates[key] ?? { lat: 40.7128, lng: -74.006 };
};

export const offsetPoint = (lat: number, lng: number, i: number): { lat: number; lng: number } => ({
  lat: lat + (i * 0.01 - 0.015),
  lng: lng + (i * 0.008 - 0.012)
});
