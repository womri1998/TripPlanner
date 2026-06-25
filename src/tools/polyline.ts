const encodeValue = (value: number): string => {
  let encoded = "";
  let shifted = value < 0 ? ~(value << 1) : value << 1;
  while (shifted >= 0x20) {
    encoded += String.fromCharCode((0x20 | (shifted & 0x1f)) + 63);
    shifted >>= 5;
  }
  return encoded + String.fromCharCode(shifted + 63);
};

export const encodePolyline = (points: Array<{ lat: number; lng: number }>): string => {
  let previousLat = 0;
  let previousLng = 0;
  return points.map((point) => {
    const lat = Math.round(point.lat * 1e5);
    const lng = Math.round(point.lng * 1e5);
    const output = encodeValue(lat - previousLat) + encodeValue(lng - previousLng);
    previousLat = lat;
    previousLng = lng;
    return output;
  }).join("");
};

export const buildGoogleMapsDirectionsUrl = (
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  mode: string
): string => {
  const travelMode = mode === "public_transport" ? "transit" : mode === "car" ? "driving" : mode === "bicycling" ? "bicycling" : "walking";
  const params = new URLSearchParams({
    api: "1",
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    travelmode: travelMode
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
};
