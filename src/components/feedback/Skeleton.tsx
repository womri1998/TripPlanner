import type { CSSProperties } from "react";

/** A single shimmering placeholder block. Decorative — the surrounding
 *  loading container carries the accessible "Loading…" announcement. */
export function Skeleton({ style, className }: { style?: CSSProperties; className?: string }): React.ReactElement {
  return <span className={`skeleton ${className ?? ""}`} style={style} aria-hidden />;
}

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

/** Placeholder grid matching the "My trips" tile layout. */
export function TripGridSkeleton({ count = 6 }: { count?: number }): React.ReactElement {
  return (
    <div className="trips-grid" role="status" aria-label="Loading your trips">
      <span className="sr-only">Loading your trips…</span>
      {range(count).map((index) => (
        <div key={index} className="card trip-tile" aria-hidden>
          <Skeleton style={{ width: 80, height: 11 }} />
          <Skeleton style={{ width: "70%", height: 20 }} />
          <Skeleton style={{ width: "100%", height: 12 }} />
          <Skeleton style={{ width: 90, height: 11 }} />
        </div>
      ))}
    </div>
  );
}

/** Placeholder grid matching the social feed card layout. */
export function FeedGridSkeleton({ count = 4 }: { count?: number }): React.ReactElement {
  return (
    <div className="feed-grid" role="status" aria-label="Loading the feed">
      <span className="sr-only">Loading the feed…</span>
      {range(count).map((index) => (
        <div key={index} className="card feed-card" aria-hidden>
          <Skeleton style={{ width: "100%", height: 150, borderRadius: 0 }} />
          <div className="feed-body">
            <Skeleton style={{ width: "55%", height: 14 }} />
            <Skeleton style={{ width: "90%", height: 18 }} />
            <Skeleton style={{ width: "100%", height: 12 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Placeholder matching the trip workspace chrome (header + sub-nav + cards). */
export function WorkspaceSkeleton(): React.ReactElement {
  return (
    <div className="workspace" role="status" aria-label="Loading trip">
      <span className="sr-only">Loading trip…</span>
      <div className="card workspace-header" aria-hidden>
        <div className="workspace-heading" style={{ display: "grid", gap: 9 }}>
          <Skeleton style={{ width: 130, height: 12 }} />
          <Skeleton style={{ width: 280, height: 26 }} />
          <Skeleton style={{ width: 200, height: 12 }} />
        </div>
      </div>
      <div className="trip-subnav" aria-hidden>
        {range(6).map((index) => (
          <Skeleton key={index} style={{ width: 96, height: 34, borderRadius: 9 }} />
        ))}
      </div>
      <div className="overview-grid" aria-hidden>
        {range(4).map((index) => (
          <div key={index} className="card" style={{ display: "grid", gap: 12 }}>
            <Skeleton style={{ width: 150, height: 14 }} />
            <Skeleton style={{ width: "100%", height: 96 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
