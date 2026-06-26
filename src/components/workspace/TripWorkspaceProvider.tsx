"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RouteSegment, TripPlan, TripRequest, TripTodo, tripRequestSchema } from "@tripplanner/core/schemas";
import { CollaborativeTrip, MemberRole, TripVisibility } from "@/src/collaboration/schemas";
import { SocialUser } from "@/src/social/types";
import { MapViewMode } from "../TripMap";
import { useAuth } from "../auth/AuthProvider";
import { clearDraft, readDraft, writeDraft } from "./draftStore";

type CompareKind = "ai" | "day" | "collaborator";
type Source = "draft" | "server";
type Status = "loading" | "ready" | "error";

const requestJson = async <T,>(url: string, body?: unknown, method = body ? "POST" : "GET"): Promise<T> => {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "The request failed.");
  return data as T;
};

/** Build a minimal planning request from a plan (server trips don't store the original). */
const deriveRequest = (plan: TripPlan, travelers?: number): TripRequest =>
  tripRequestSchema.parse({
    destination: plan.destination,
    numberOfDays: plan.days.length || undefined,
    travelers: travelers || plan.members.length || undefined,
    transportation: "mixed"
  });

export type WorkspaceContextValue = {
  tripId: string;
  source: Source;
  status: Status;
  error: string | null;
  plan: TripPlan | null;
  request: TripRequest;
  role: MemberRole;
  /** owner/editor — may edit the itinerary and see Management. */
  canManage: boolean;
  /** Whether edits persist (owner/editor on a server trip, or any draft). */
  canEdit: boolean;
  /** True when viewing someone else's public trip — no edits/persistence. */
  readOnly: boolean;
  /** Author of a public trip being viewed read-only. */
  publicAuthor: SocialUser | null;
  visibility: TripVisibility;
  inviteCode: string | null;
  serverTrip: CollaborativeTrip | null;

  // selection
  selectedDayNumber: number;
  selectedStopId: string | null;
  selectedSegmentId: string | null;
  mapView: MapViewMode;
  setSelectedDay: (dayNumber: number) => void;
  selectStop: (dayNumber: number, stopId: string) => void;
  selectSegment: (segment: RouteSegment) => void;
  setMapView: (mode: MapViewMode) => void;

  // comparison overlay
  comparePlan: TripPlan | null;
  compareLabel: string;
  compareKind: CompareKind | null;
  compareBusy: boolean;
  proposeLighter: (dayNumber: number) => Promise<void>;
  proposeRainProof: (dayNumber: number) => Promise<void>;
  compareWithDay: (otherDayNumber: number) => void;
  setComparison: (plan: TripPlan, label: string, kind: CompareKind) => void;
  clearComparison: () => void;
  applyComparison: () => void;

  // mutations
  busy: "refine" | "save" | null;
  actionMessage: string | null;
  applyPlan: (plan: TripPlan) => Promise<void>;
  /** Apply a change to the trip's todos and persist it (draft → localStorage; server owner/editor → PATCH). */
  updateTodos: (updater: (todos: TripTodo[]) => TripTodo[]) => void;
  refine: (instruction: string) => Promise<string>;
  save: () => Promise<void>;
  /** Copy the current plan into a fresh local draft (used for "Use as inspiration"). */
  cloneToDraft: () => void;
  /** Owner-only: flip the trip between public and private. */
  updateVisibility: (visibility: TripVisibility) => Promise<void>;
  reload: () => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useTripWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useTripWorkspace must be used inside <TripWorkspaceProvider>.");
  return value;
}

export function TripWorkspaceProvider({ tripId, children }: { tripId: string; children: React.ReactNode }): React.ReactElement {
  const router = useRouter();
  const { auth, openAccount } = useAuth();

  const [source, setSource] = useState<Source>(tripId === "draft" ? "draft" : "server");
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlanState] = useState<TripPlan | null>(null);
  const [request, setRequest] = useState<TripRequest>(() => tripRequestSchema.parse({ destination: "" }));
  const [serverTrip, setServerTrip] = useState<CollaborativeTrip | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [publicAuthor, setPublicAuthor] = useState<SocialUser | null>(null);
  const [visibilityState, setVisibilityState] = useState<TripVisibility>("public");

  const [selectedDayNumber, setSelectedDayNumber] = useState(1);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [mapView, setMapView] = useState<MapViewMode>("trip");

  const [comparePlan, setComparePlan] = useState<TripPlan | null>(null);
  const [compareLabel, setCompareLabel] = useState("Comparison");
  const [compareKind, setCompareKind] = useState<CompareKind | null>(null);
  const [compareBusy, setCompareBusy] = useState(false);

  const [busy, setBusy] = useState<"refine" | "save" | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const initSelection = useCallback((nextPlan: TripPlan) => {
    setSelectedDayNumber(nextPlan.days[0]?.dayNumber ?? 1);
    setSelectedStopId(null);
    setSelectedSegmentId(null);
    setMapView("trip");
  }, []);

  const clearComparison = useCallback(() => {
    setComparePlan(null);
    setCompareKind(null);
    setCompareLabel("Comparison");
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      setStatus("loading");
      setError(null);
      clearComparison();
      if (tripId === "draft") {
        const draft = readDraft();
        if (!draft) {
          setStatus("error");
          setError("No draft trip yet. Plan a trip or import one to get started.");
          return;
        }
        setSource("draft");
        setServerTrip(null);
        setReadOnly(false);
        setPublicAuthor(null);
        setVisibilityState("public");
        setPlanState(draft.plan);
        setRequest(draft.request ? tripRequestSchema.parse(draft.request) : deriveRequest(draft.plan));
        initSelection(draft.plan);
        setStatus("ready");
        return;
      }
      // Member view: full collaborative trip (editable per role).
      try {
        const trip = await requestJson<CollaborativeTrip>(`/api/collaboration/trips/${tripId}`);
        if (cancelled) return;
        setSource("server");
        setServerTrip(trip);
        setReadOnly(false);
        setPublicAuthor(null);
        setVisibilityState(trip.visibility ?? "public");
        if (trip.plan) {
          setPlanState(trip.plan);
          // Prefer the persisted request (preference-faithful); derive only for older trips.
          setRequest(trip.request ? tripRequestSchema.parse(trip.request) : deriveRequest(trip.plan, trip.members.length));
          initSelection(trip.plan);
        } else {
          setPlanState(null);
        }
        setStatus("ready");
        return;
      } catch {
        // Not a member — fall back to a public, read-only view below.
      }

      try {
        const pub = await requestJson<{
          trip: { plan: TripPlan; visibility: TripVisibility; title: string; destination: string };
          author: SocialUser | null;
        }>(`/api/social/trips/${tripId}`);
        if (cancelled) return;
        setSource("server");
        setServerTrip(null);
        setReadOnly(true);
        setPublicAuthor(pub.author);
        setVisibilityState(pub.trip.visibility);
        setPlanState(pub.trip.plan);
        setRequest(deriveRequest(pub.trip.plan));
        initSelection(pub.trip.plan);
        setStatus("ready");
      } catch (caught) {
        if (cancelled) return;
        setStatus("error");
        setError(caught instanceof Error ? caught.message : String(caught));
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [tripId, reloadKey, initSelection, clearComparison]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  // When an editable trip is opened, refresh forecasts for any day that has
  // entered the forecast window (server-side: persists + notifies members of
  // newly at-risk days). Runs once per trip; if it upgrades a day's weather we
  // reload so the fresh odds show. Best-effort — failures are silent. The reload
  // re-runs this effect, but the now-fresh days aren't stale, so it can't loop.
  const refreshedTripRef = useRef<string | null>(null);
  useEffect(() => {
    if (status !== "ready" || source !== "server" || readOnly || !plan) return;
    if (refreshedTripRef.current === tripId) return;
    refreshedTripRef.current = tripId;
    void (async () => {
      try {
        const result = await requestJson<{ changed: boolean; newlyAtRiskDays: number[] }>(
          `/api/trips/${tripId}/refresh-weather`,
          {}
        );
        if (!result.changed) return;
        reload();
        setActionMessage(
          result.newlyAtRiskDays.length
            ? `Forecast updated — Day ${result.newlyAtRiskDays.join(", ")} now looks rough for outdoor plans. Consider rain-proofing.`
            : "Refreshed the weather forecast for your upcoming days."
        );
      } catch {
        /* weather refresh is best-effort — never block the trip view */
      }
    })();
  }, [status, source, readOnly, plan, tripId, reload]);

  const persist = useCallback(
    async (nextPlan: TripPlan): Promise<void> => {
      if (readOnly) return; // viewing someone else's public trip — never write
      if (source === "draft") {
        writeDraft(nextPlan, request);
        return;
      }
      // Voters/viewers can edit locally but not save — they submit changes as a
      // proposal instead, so skip the (would-be 403) persist.
      const myRole = serverTrip?.members.find((member) => member.userId === auth.user?.id)?.role;
      if (myRole !== "owner" && myRole !== "editor") return;
      await requestJson<CollaborativeTrip>(`/api/collaboration/trips/${tripId}`, {
        plan: nextPlan,
        title: nextPlan.title,
        destination: nextPlan.destination
      }, "PATCH");
    },
    [source, tripId, request, readOnly, serverTrip, auth.user]
  );

  const applyPlan = useCallback(
    async (nextPlan: TripPlan): Promise<void> => {
      setPlanState(nextPlan);
      setSelectedDayNumber((current) => (nextPlan.days.some((day) => day.dayNumber === current) ? current : nextPlan.days[0]?.dayNumber ?? 1));
      setSelectedSegmentId(null);
      clearComparison();
      await persist(nextPlan);
    },
    [persist, clearComparison]
  );

  // Lightweight persisted mutation for the task board: updates todos in place
  // and saves, without the selection/comparison resets applyPlan does for
  // structural changes. Optimistic — keeps the local change if the save fails,
  // surfacing the error in the action banner.
  const updateTodos = useCallback(
    (updater: (todos: TripTodo[]) => TripTodo[]): void => {
      setPlanState((current) => {
        if (!current) return current;
        const next = { ...current, todos: updater(current.todos) };
        void persist(next).catch((caught) =>
          setActionMessage(caught instanceof Error ? `Couldn’t save your change: ${caught.message}` : "Couldn’t save your change.")
        );
        return next;
      });
    },
    [persist]
  );

  const refine = useCallback(
    async (instruction: string): Promise<string> => {
      if (!plan) throw new Error("There is no itinerary to refine yet.");
      setBusy("refine");
      setActionMessage(null);
      try {
        const result = await requestJson<{ plan: TripPlan; assistantMessage: string }>("/api/trips/refine", {
          request,
          plan,
          instruction
        });
        await applyPlan(result.plan);
        return result.assistantMessage;
      } finally {
        setBusy(null);
      }
    },
    [plan, request, applyPlan]
  );

  const proposeLighter = useCallback(
    async (dayNumber: number): Promise<void> => {
      if (!plan) return;
      setCompareBusy(true);
      setActionMessage(null);
      try {
        const suggestion = await requestJson<TripPlan>("/api/trips/day-alternatives", { plan, dayNumber });
        setComparePlan(suggestion);
        setCompareKind("ai");
        setCompareLabel(`AI lighter version · Day ${dayNumber}`);
        setSelectedDayNumber(dayNumber);
        setSelectedSegmentId(null);
        setMapView("day");
      } finally {
        setCompareBusy(false);
      }
    },
    [plan]
  );

  const proposeRainProof = useCallback(
    async (dayNumber: number): Promise<void> => {
      if (!plan) return;
      setCompareBusy(true);
      setActionMessage(null);
      try {
        const suggestion = await requestJson<TripPlan>("/api/trips/rain-proof", { plan, dayNumber });
        setComparePlan(suggestion);
        setCompareKind("ai");
        setCompareLabel(`Rain-proofed · Day ${dayNumber}`);
        setSelectedDayNumber(dayNumber);
        setSelectedSegmentId(null);
        setMapView("day");
      } finally {
        setCompareBusy(false);
      }
    },
    [plan]
  );

  const compareWithDay = useCallback(
    (otherDayNumber: number): void => {
      if (!plan) return;
      const sourceDay = plan.days.find((day) => day.dayNumber === otherDayNumber);
      const target = selectedDayNumber;
      if (!sourceDay) return;
      setComparePlan({
        ...plan,
        days: [{ ...sourceDay, dayNumber: target, routeSegments: sourceDay.routeSegments.map((segment) => ({ ...segment, dayNumber: target })) }]
      });
      setCompareKind("day");
      setCompareLabel(`Day ${otherDayNumber}`);
      setSelectedSegmentId(null);
      setMapView("day");
    },
    [plan, selectedDayNumber]
  );

  const setComparison = useCallback((overlay: TripPlan, label: string, kind: CompareKind): void => {
    setComparePlan(overlay);
    setCompareKind(kind);
    setCompareLabel(label);
    setSelectedSegmentId(null);
    setMapView(kind === "day" ? "day" : "trip");
  }, []);

  const applyComparison = useCallback((): void => {
    if (!comparePlan || compareKind === "day") return;
    void applyPlan(comparePlan);
  }, [comparePlan, compareKind, applyPlan]);

  const setSelectedDay = useCallback((dayNumber: number): void => {
    setSelectedDayNumber(dayNumber);
    setSelectedSegmentId(null);
    setMapView("day");
  }, []);

  const selectStop = useCallback((dayNumber: number, stopId: string): void => {
    setSelectedDayNumber(dayNumber);
    setSelectedStopId(stopId);
    setSelectedSegmentId(null);
    setMapView("day");
  }, []);

  const selectSegment = useCallback((segment: RouteSegment): void => {
    setSelectedDayNumber(segment.dayNumber);
    setSelectedSegmentId(segment.id);
    setMapView("segment");
  }, []);

  const save = useCallback(async (): Promise<void> => {
    if (source !== "draft" || !plan) return;
    if (!auth.user) {
      setActionMessage("Log in to save this trip to your account.");
      openAccount();
      return;
    }
    setBusy("save");
    setActionMessage(null);
    try {
      const trip = await requestJson<CollaborativeTrip>("/api/collaboration/trips", {
        plan,
        request,
        title: plan.title,
        destination: plan.destination
      });
      clearDraft();
      router.push(`/trips/${trip.id}/overview`);
    } catch (caught) {
      setActionMessage(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(null);
    }
  }, [source, plan, auth.user, openAccount, router]);

  const cloneToDraft = useCallback((): void => {
    if (!plan) return;
    writeDraft(plan, request);
    router.push("/trips/draft/overview");
  }, [plan, request, router]);

  const updateVisibility = useCallback(
    async (visibility: TripVisibility): Promise<void> => {
      if (source !== "server" || readOnly) return;
      await requestJson<CollaborativeTrip>(`/api/collaboration/trips/${tripId}`, { visibility }, "PATCH");
      setVisibilityState(visibility);
    },
    [source, readOnly, tripId]
  );

  const role: MemberRole = useMemo(() => {
    if (source === "draft") return "owner";
    if (readOnly) return "viewer";
    return serverTrip?.members.find((member) => member.userId === auth.user?.id)?.role ?? "viewer";
  }, [source, readOnly, serverTrip, auth.user]);

  const value: WorkspaceContextValue = {
    tripId,
    source,
    status,
    error,
    plan,
    request,
    role,
    canManage: !readOnly && (role === "owner" || role === "editor"),
    canEdit: source === "draft" || (source === "server" && !readOnly && (role === "owner" || role === "editor")),
    readOnly,
    publicAuthor,
    visibility: visibilityState,
    inviteCode: serverTrip?.inviteCode ?? null,
    serverTrip,
    selectedDayNumber,
    selectedStopId,
    selectedSegmentId,
    mapView,
    setSelectedDay,
    selectStop,
    selectSegment,
    setMapView,
    comparePlan,
    compareLabel,
    compareKind,
    compareBusy,
    proposeLighter,
    proposeRainProof,
    compareWithDay,
    setComparison,
    clearComparison,
    applyComparison,
    busy,
    actionMessage,
    applyPlan,
    updateTodos,
    refine,
    save,
    cloneToDraft,
    updateVisibility,
    reload
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
