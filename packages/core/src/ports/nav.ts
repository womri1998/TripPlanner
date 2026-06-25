import type { RouteSegment, Stop, TravelMode } from "../schemas";
import type { GeoPosition } from "./location";
import type { Unsubscribe } from "./types";

/**
 * A live, glanceable navigation update (ADR-0004 §D4, Phase A). Computed from
 * {@link LocationPort} against the itinerary — cheap, no entitlement, works everywhere.
 */
export interface NavGlance {
  destination: Pick<Stop, "id" | "name"> & { coordinates?: Stop["coordinates"] };
  /** Straight-line / route distance remaining, metres. */
  distanceRemainingM: number;
  /** Estimated time of arrival, seconds from now. */
  etaSeconds: number;
  /** Human, speakable next instruction, e.g. "In 300 m, turn left onto Rue de Rivoli". */
  nextInstruction?: string;
  /** Set once the driver should leave to arrive on time for the next stop. */
  leaveNow?: boolean;
}

/** A deep link that launches Apple/Google Maps for actual turn-by-turn (Phase A hand-off). */
export interface NavHandoff {
  url: string;
  mode: TravelMode;
}

/**
 * Live navigation.
 *
 * Phase A implementations compute {@link NavGlance}s and return Maps hand-off links —
 * CarPlay stays Driving-Task, no nav SDK. Phase B swaps in a turn-by-turn provider (Mapbox
 * Navigation SDK) behind this **same interface**, at which point the app takes the Apple
 * Navigation entitlement / Android Auto NAVIGATION category. The port boundary is what makes
 * Phase B a swap-in rather than a rewrite. See ADR-0004 §D4 and ADR-0003.
 */
export interface NavPort {
  /** Maps hand-off deep link for a leg. Always available — no entitlement required. */
  handoff(segment: RouteSegment, destination: Stop): NavHandoff;
  /** Stream live glances toward the next stop; returns a handle to stop. */
  startGlances(
    destination: Stop,
    onGlance: (glance: NavGlance) => void,
    currentPosition: () => Promise<GeoPosition>
  ): Unsubscribe;
  /** True only when a real turn-by-turn provider is installed (Phase B). */
  readonly supportsTurnByTurn: boolean;
}
