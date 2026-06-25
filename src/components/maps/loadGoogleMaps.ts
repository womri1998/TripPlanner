/**
 * Single Google Maps JS loader shared by every map in the app. Injecting the
 * script more than once throws ("You have included the Google Maps JavaScript API
 * multiple times"), so the promise + the `__tripPlannerMapsReady` callback live
 * here and every map (TripMap, ExploreMap, …) awaits the same singleton.
 */

declare global {
  interface Window {
    __tripPlannerMapsReady?: () => void;
  }
}

let mapsLoader: Promise<void> | null = null;

export const loadGoogleMaps = (apiKey: string): Promise<void> => {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.maps) return Promise.resolve();
  if (mapsLoader) return mapsLoader;

  mapsLoader = new Promise((resolve, reject) => {
    window.__tripPlannerMapsReady = () => resolve();
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&loading=async&libraries=geometry,marker&v=weekly&callback=__tripPlannerMapsReady`;
    script.async = true;
    script.onerror = () => reject(new Error("Google Maps JavaScript API failed to load."));
    document.head.appendChild(script);
  });
  return mapsLoader;
};

/** The public browser key, or "" when unconfigured (callers render a hint). */
export const googleMapsBrowserKey = (): string =>
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_API_KEY ?? "";
