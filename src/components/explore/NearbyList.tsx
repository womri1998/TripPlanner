"use client";

import { ExploreItem, PlaceTravel } from "@tripplanner/core/explore";
import { activityStyle, inferActivityType } from "@tripplanner/core/activityTypes";
import { transportStyle } from "@tripplanner/core/transport";
import { activateOnKey } from "@/src/components/a11y";

type Props = {
  items: ExploreItem[];
  selectedId: string | null;
  visitedStopIds: string[];
  onSelect: (item: ExploreItem) => void;
  onMarkVisited: (stopId: string, visited: boolean) => void;
};

const itemKey = (item: ExploreItem): string => item.stopId ?? item.place.placeId ?? item.place.name;

const formatDistance = (meters: number): string =>
  meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;

const formatKm = (km?: number): string => (km === undefined ? "" : ` · ${km < 10 ? km.toFixed(1) : Math.round(km)} km`);

function TravelChip({ leg }: { leg: PlaceTravel }): React.ReactElement {
  const style = transportStyle(leg.mode);
  return (
    <span className={`explore-travel-chip ${leg.status === "available" ? "" : "muted"}`} title={style.label}>
      <span aria-hidden>{style.glyph}</span>
      {leg.status === "available" ? `${leg.minutes} min${formatKm(leg.km)}` : "—"}
    </span>
  );
}

function ScoreBar({ label, score, variant }: { label: string; score: number; variant: "good" | "warn" }): React.ReactElement {
  return (
    <div className="explore-score">
      <span className="explore-score-label">{label}</span>
      <div className="explore-score-track">
        <span className={`explore-score-fill ${variant}`} style={{ width: `${score}%` }} />
      </div>
      <span className="explore-score-value">{score}</span>
    </div>
  );
}

export function NearbyList({ items, selectedId, visitedStopIds, onSelect, onMarkVisited }: Props): React.ReactElement {
  if (items.length === 0) {
    return <p className="explore-empty">No places yet — start tracking to discover what&apos;s around you.</p>;
  }

  return (
    <div className="explore-list">
      {items.map((item) => {
        const key = itemKey(item);
        const type = item.place.activityType ?? inferActivityType(item.place.category, item.place.name);
        const style = activityStyle(type);
        const visited = item.stopId ? visitedStopIds.includes(item.stopId) : false;
        return (
          <article
            key={key}
            className={`explore-card ${selectedId === key ? "selected" : ""} ${visited ? "visited" : ""}`}
            role="button"
            tabIndex={0}
            aria-pressed={selectedId === key}
            aria-label={`${item.place.name}. Select to focus on the map.`}
            onClick={() => onSelect(item)}
            onKeyDown={activateOnKey(() => onSelect(item))}
          >
            <div className="explore-card-head">
              <span className="activity-chip" style={{ borderColor: style.color, color: style.color }}>
                {style.glyph} {style.label}
              </span>
              <span className={`explore-source ${item.source}`}>{item.source === "planned" ? "On your plan" : "Discover"}</span>
              <span className="explore-distance">{formatDistance(item.distanceMeters)}</span>
            </div>

            <h4 className="explore-name">{item.place.name}</h4>
            <p className="explore-meta">
              {item.place.rating !== undefined && <span>★ {item.place.rating.toFixed(1)}{item.place.userRatingCount ? ` (${item.place.userRatingCount})` : ""}</span>}
              {item.place.category && <span>{item.place.category}</span>}
            </p>

            <div className="explore-travel-row">
              {item.travel.length > 0
                ? item.travel.map((leg) => <TravelChip key={leg.mode} leg={leg} />)
                : <span className="explore-travel-chip muted">Travel unavailable</span>}
            </div>

            <div className="explore-scores">
              <ScoreBar label="Fun" score={item.score.fun.score} variant="good" />
              <ScoreBar label="Physical" score={item.score.physical.score} variant="warn" />
              <ScoreBar label="Cost" score={item.score.cost.score} variant="warn" />
            </div>

            <div className="explore-card-actions">
              {item.place.googleMapsUri && (
                <a href={item.place.googleMapsUri} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>
                  Directions ↗
                </a>
              )}
              {item.stopId && (
                <button
                  type="button"
                  className="text-button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onMarkVisited(item.stopId!, !visited);
                  }}
                >
                  {visited ? "Mark not visited" : "Mark visited"}
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
