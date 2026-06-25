import { TripPlan, TripRequest } from "@tripplanner/core/schemas";

/**
 * The local "draft" trip. A draft lets anyone generate, import, or explore an
 * itinerary in the full workspace without an account; "Save to my trips"
 * promotes it to a server trip. Persisted in localStorage and broadcast via a
 * window event so open tabs/components stay in sync.
 */
export type TripDraft = { plan: TripPlan; request?: TripRequest; savedAt: string };

const KEY = "tripplanner.draft.v1";
export const DRAFT_EVENT = "tripplanner-draft-change";

export const readDraft = (): TripDraft | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as TripDraft) : null;
  } catch {
    return null;
  }
};

export const writeDraft = (plan: TripPlan, request?: TripRequest): void => {
  if (typeof window === "undefined") return;
  const draft: TripDraft = { plan, request, savedAt: new Date().toISOString() };
  window.localStorage.setItem(KEY, JSON.stringify(draft));
  window.dispatchEvent(new Event(DRAFT_EVENT));
};

export const clearDraft = (): void => {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(DRAFT_EVENT));
};
