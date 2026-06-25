import { TravelMode } from "./schemas";

export type DashStyle = "solid" | "dashed" | "dotted" | "dashdot";

export type TransportStyle = {
  /** Human label for chips, legends, and tooltips. */
  label: string;
  /** Compact glyph used in chips and the map legend. */
  glyph: string;
  /** Line treatment that visually distinguishes the mode on the map. */
  dash: DashStyle;
  /** Accent colour used for chips, legend swatches, and the mode glyph. */
  accent: string;
};

/**
 * Per-mode visual language. Day colour still encodes the "part" of the trip;
 * the dash pattern below encodes *how* the traveller moves so a glance at the
 * map distinguishes a walk from a drive even when both belong to the same day.
 */
export const TRANSPORT_STYLES: Record<TravelMode, TransportStyle> = {
  car: { label: "Drive", glyph: "🚗", dash: "solid", accent: "#1f4ed8" },
  public_transport: { label: "Transit", glyph: "🚆", dash: "dashed", accent: "#7c3aed" },
  walking: { label: "Walk", glyph: "🚶", dash: "dotted", accent: "#059669" },
  bicycling: { label: "Cycle", glyph: "🚲", dash: "dashdot", accent: "#d97706" },
  unknown: { label: "Unknown", glyph: "•", dash: "dotted", accent: "#94a3b8" }
};

export const transportStyle = (mode: TravelMode): TransportStyle =>
  TRANSPORT_STYLES[mode] ?? TRANSPORT_STYLES.unknown;

export const transportLabel = (mode: TravelMode): string => transportStyle(mode).label;

/**
 * Describes a Google Maps polyline stroke for a given mode. Dashed and dotted
 * lines are drawn with repeating SVG symbols on an otherwise transparent
 * stroke; solid lines use a plain stroke. Returning a plain description (rather
 * than touching the google namespace) keeps this unit-testable without the SDK.
 */
export type StrokePattern = {
  /** When false the base stroke is hidden and `icons` carry the dashes. */
  solidStroke: boolean;
  /** SVG path for the repeating dash/dot symbol, or null for a solid line. */
  symbolPath: "circle" | "dash" | null;
  /** Gap between repeated symbols, as a CSS-style percentage string. */
  repeat: string;
  /** Scale of the repeating symbol relative to stroke weight. */
  symbolScale: number;
};

export const strokePatternForDash = (dash: DashStyle): StrokePattern => {
  switch (dash) {
    case "solid":
      return { solidStroke: true, symbolPath: null, repeat: "0", symbolScale: 0 };
    case "dashed":
      return { solidStroke: false, symbolPath: "dash", repeat: "14px", symbolScale: 3 };
    case "dotted":
      return { solidStroke: false, symbolPath: "circle", repeat: "10px", symbolScale: 1.4 };
    case "dashdot":
      return { solidStroke: false, symbolPath: "dash", repeat: "20px", symbolScale: 2.2 };
    default:
      return { solidStroke: true, symbolPath: null, repeat: "0", symbolScale: 0 };
  }
};

export const strokePatternForMode = (mode: TravelMode): StrokePattern =>
  strokePatternForDash(transportStyle(mode).dash);

/** Modes that appear in a plan, in a stable display order, for legends. */
export const orderedModes = (modes: Iterable<TravelMode>): TravelMode[] => {
  const order: TravelMode[] = ["walking", "public_transport", "car", "bicycling", "unknown"];
  const present = new Set(modes);
  return order.filter((mode) => present.has(mode));
};
