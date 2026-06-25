"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTripWorkspace } from "./TripWorkspaceProvider";
import { TripSubNav } from "./TripSubNav";
import { WorkspaceSkeleton } from "../feedback/Skeleton";
import { downloadTripJson } from "../trip/tripFile";

const sourceBadge = (source: string, visibility: string): string =>
  source === "draft" ? "Draft" : visibility === "public" ? "Public" : "Private";

/** Sections usable before a plan exists — e.g. the free-tier shared photo album. */
const PLAN_OPTIONAL_SECTIONS = new Set(["photos"]);

/**
 * The persistent workspace chrome: a loading/error gate, a summary header with
 * export/save actions, and the section sub-nav. Sections render inside it.
 */
export function WorkspaceFrame({ children }: { children: React.ReactNode }): React.ReactElement {
  const ws = useTripWorkspace();
  const pathname = usePathname() ?? "";

  if (ws.status === "loading") {
    return <WorkspaceSkeleton />;
  }
  if (ws.status === "error") {
    return (
      <div className="workspace-state error card">
        <span className="eyebrow">Trip workspace</span>
        <h2>Couldn’t open this trip</h2>
        <p>{ws.error}</p>
        <Link className="primary-action" href="/">Plan a new trip</Link>
      </div>
    );
  }

  const plan = ws.plan;
  const stopCount = plan ? plan.days.reduce((sum, day) => sum + day.stops.length, 0) : 0;
  // `/trips/{tripId}/{section}` → the active section slug.
  const section = pathname.split("/")[3] ?? "";

  return (
    <div className="workspace">
      <header className="workspace-header card">
        <div className="workspace-heading">
          <span className="eyebrow">
            {(plan?.destination || "Trip")} · {ws.readOnly && ws.publicAuthor ? `by ${ws.publicAuthor.displayName}` : sourceBadge(ws.source, ws.visibility)}
            {ws.readOnly && <span className="readonly-tag">Read-only</span>}
          </span>
          <h1>{plan?.title ?? "Untitled trip"}</h1>
          {plan && (
            <p className="workspace-sub">
              {plan.days.length} days · {stopCount} stops{plan.members.length ? ` · ${plan.members.length} travelers` : ""}
              {plan.aiProvider ? ` · ${plan.aiProvider}` : ""}
            </p>
          )}
        </div>
        <div className="workspace-actions">
          {plan && <button type="button" className="secondary-action" onClick={() => downloadTripJson(plan)}>Export</button>}
          {ws.readOnly && plan && (
            <button type="button" className="primary-action" onClick={ws.cloneToDraft}>Use as inspiration</button>
          )}
          {ws.source === "draft" && plan && (
            <button type="button" className="primary-action" disabled={ws.busy === "save"} onClick={() => void ws.save()}>
              {ws.busy === "save" ? "Saving…" : "Save to my trips"}
            </button>
          )}
        </div>
      </header>

      {ws.actionMessage && <div className="workspace-message" role="status">{ws.actionMessage}</div>}

      <TripSubNav />

      <div className="trip-section">
        {plan || PLAN_OPTIONAL_SECTIONS.has(section) ? (
          children
        ) : (
          <section className="card empty-state">
            <span className="eyebrow">No itinerary yet</span>
            <h2>This trip has no generated plan</h2>
            <p>Open the Management section to rebuild it for the group, or plan a new one.</p>
          </section>
        )}
      </div>
    </div>
  );
}
