"use client";

import { useState } from "react";
import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { ExploreMap } from "@/src/components/explore/ExploreMap";
import { NearbyList } from "@/src/components/explore/NearbyList";
import { ProgressPanel } from "@/src/components/explore/ProgressPanel";
import { useExplore } from "@/src/components/explore/useExplore";
import { ExploreItem } from "@tripplanner/core/explore";
import { TripPlan } from "@tripplanner/core/schemas";

const itemKey = (item: ExploreItem): string => item.stopId ?? item.place.placeId ?? item.place.name;

const geoHint: Record<string, string> = {
  denied: "Location permission was blocked. Enable it in your browser settings to track your trip.",
  unsupported: "This browser can't share location. Try a mobile device or a Chromium browser over HTTPS/localhost.",
  error: "Couldn't read your location — make sure GPS/location services are on."
};

function ExploreWorkspace({ plan }: { plan: TripPlan }): React.ReactElement {
  const ws = useTripWorkspace();
  const explore = useExplore({
    tripId: ws.tripId,
    plan,
    isServerTrip: ws.source === "server",
    interests: ws.request.interests
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const tracking = explore.geoStatus === "watching" || explore.geoStatus === "locating";
  const select = (item: ExploreItem): void => {
    setSelectedId(itemKey(item));
    if (item.dayNumber) ws.setSelectedDay(item.dayNumber);
  };

  return (
    <div className="explore-layout">
      <div className="explore-main">
        <section className="card explore-toolbar">
          <div className="explore-toolbar-row">
            <button
              type="button"
              className={tracking ? "secondary-action" : "primary-action"}
              onClick={() => (tracking ? explore.stopTracking() : explore.startTracking())}
            >
              {explore.geoStatus === "locating" ? "Locating…" : tracking ? "Stop tracking" : "Start live tracking"}
            </button>
            <label className="explore-radius">
              Radius
              <input
                type="range"
                min={300}
                max={5000}
                step={100}
                value={explore.radiusM}
                onChange={(event) => explore.setRadiusM(Number(event.target.value))}
              />
              <span>{(explore.radiusM / 1000).toFixed(1)} km</span>
            </label>
            <button type="button" className="text-button" onClick={explore.refresh} disabled={!explore.position || explore.loading}>
              {explore.loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {!ws.plan && <p className="explore-hint">Plan a trip first to overlay your stops.</p>}
          {!tracking && explore.geoStatus === "idle" && (
            <p className="explore-hint">Tracking uses your device GPS to show what&apos;s nearby and follow your progress. Nothing is shared until you start.</p>
          )}
          {explore.geoError && geoHint[explore.geoStatus] && <div className="inline-warning warning">{geoHint[explore.geoStatus]}</div>}
          {explore.error && <div className="inline-warning warning">{explore.error}</div>}
        </section>

        <ExploreMap
          position={explore.position}
          items={explore.items}
          visitedStopIds={explore.visitedStopIds}
          selectedId={selectedId}
          onSelect={select}
        />

        <NearbyList
          items={explore.items}
          selectedId={selectedId}
          visitedStopIds={explore.visitedStopIds}
          onSelect={select}
          onMarkVisited={explore.markVisited}
        />
      </div>

      <aside className="explore-side">
        <ProgressPanel
          plan={plan}
          visitedStopIds={explore.visitedStopIds}
          visits={explore.visits}
          nudges={explore.nudges}
          dayNumber={ws.selectedDayNumber}
          onMarkVisited={explore.markVisited}
          onDepartNow={explore.departNow}
          onApplyTrim={ws.canEdit ? (next) => void ws.applyPlan(next) : undefined}
        />
      </aside>
    </div>
  );
}

export default function ExplorePage(): React.ReactElement | null {
  const ws = useTripWorkspace();
  if (!ws.plan) return null;
  return <ExploreWorkspace plan={ws.plan} />;
}
