"use client";

import { MealSlot, Stop, TripCurrency, TripPlan, WeatherSuitability } from "@tripplanner/core/schemas";
import { activityStyle, inferActivityType } from "@tripplanner/core/activityTypes";
import { typicalBusyness } from "@tripplanner/core/busyness";
import { formatWithHome } from "@tripplanner/core/money";
import { activateOnKey } from "../a11y";

export const photoUrl = (name: string): string => `/api/places/photo?name=${encodeURIComponent(name)}&maxWidth=900`;

/** Colour band + glyph for a weather-feasibility chip, by score and limiter. */
const weatherTone = (score: number): "good" | "fair" | "poor" => (score >= 0.7 ? "good" : score >= 0.4 ? "fair" : "poor");

const WEATHER_GLYPHS: Record<NonNullable<WeatherSuitability["limitingFactor"]>, string> = {
  ice: "❄️", cold: "❄️", snow: "❄️", heat: "🔥", rain: "🌧️", wind_low: "🌫️", wind_high: "💨", storm: "⛈️", closed: "🚫"
};

/**
 * A whole-day Google Maps directions link, but only when every available segment
 * shares one transport mode (mixed-mode days expose per-segment links instead).
 */
export const singleModeDayUrl = (plan: TripPlan, dayNumber: number): string | null => {
  const day = plan.days.find((candidate) => candidate.dayNumber === dayNumber);
  if (!day || day.stops.length < 2 || !day.routeSegments.length) return null;
  const available = day.routeSegments.filter((segment) => segment.status === "available");
  const modes = new Set(available.map((segment) => segment.mode));
  if (available.length !== day.routeSegments.length || modes.size !== 1) return null;
  const first = day.stops[0];
  const last = day.stops.at(-1);
  if (!first.coordinates || !last?.coordinates) return null;
  const mode = available[0].mode === "public_transport" ? "transit" : available[0].mode === "car" ? "driving" : available[0].mode;
  const params = new URLSearchParams({
    api: "1",
    origin: `${first.coordinates.lat},${first.coordinates.lng}`,
    destination: `${last.coordinates.lat},${last.coordinates.lng}`,
    travelmode: mode
  });
  const waypoints = day.stops.slice(1, -1).flatMap((stop) => (stop.coordinates ? [`${stop.coordinates.lat},${stop.coordinates.lng}`] : []));
  if (waypoints.length) params.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
};

export function PlaceCard({
  stop,
  index,
  selected,
  currency,
  weather,
  onSelect
}: {
  stop: Stop;
  index: number;
  selected: boolean;
  currency?: TripCurrency;
  weather?: WeatherSuitability;
  onSelect: () => void;
}): React.ReactElement {
  const style = activityStyle(stop.activityType);
  const timeRange = stop.startTime && stop.endTime ? `${stop.startTime}–${stop.endTime}` : stop.startTime ?? null;
  const busyness = typicalBusyness(stop.activityType ?? inferActivityType(stop.category, stop.name), stop.startTime);
  return (
    <article
      className={`place-card ${selected ? "selected" : ""}`}
      style={{ ["--activity-color" as string]: style.color }}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`Stop ${index + 1}: ${stop.name}. Select to highlight on the map.`}
      onClick={onSelect}
      onKeyDown={activateOnKey(onSelect)}
    >
      <div className="place-heading">
        <span className="stop-number" style={{ background: style.color }}>{index + 1}</span>
        <div>
          <span className="eyebrow"><span className="activity-tag" style={{ color: style.color }}>{style.glyph} {style.label}</span> · {stop.category}</span>
          <h4>{stop.name}</h4>
        </div>
        {stop.rating !== undefined && <span className="rating">★ {stop.rating.toFixed(1)} <small>({stop.userRatingCount ?? 0})</small></span>}
      </div>
      {stop.photos.length > 0 && (
        <div className="photo-strip">
          {stop.photos.map((photo) => (
            <figure key={photo.name}>
              <img src={photoUrl(photo.name)} alt={`${stop.name} from Google Places`} />
              {photo.authorAttributions.length > 0 && (
                <figcaption>
                  Photo: {photo.authorAttributions.map((item) => item.displayName).filter(Boolean).join(", ")}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      )}
      <p>{stop.description}</p>
      {stop.reason && <p className="place-reason">{stop.reason}</p>}
      <div className="place-meta">
        {timeRange && <span className="time-chip">🕑 {timeRange}</span>}
        <span>{stop.estimatedDurationMinutes} min</span>
        {stop.estimatedCost ? (
          <span className="money-chip">{formatWithHome(stop.estimatedCost, currency)}{stop.estimatedCost.perPerson ? " pp" : ""}</span>
        ) : stop.priceLevel ? (
          <span>{stop.priceLevel.replaceAll("_", " ").toLowerCase()}</span>
        ) : null}
        {stop.currentOpeningHours?.openNow !== undefined && (
          <span className={stop.currentOpeningHours.openNow ? "open" : "closed"}>
            {stop.currentOpeningHours.openNow ? "Open now" : "Closed now"}
          </span>
        )}
        {busyness && (
          <span className={`busy-chip ${busyness.level}`} title={`Typical busyness around ${stop.startTime} (estimate, not live)`}>
            ◍ {busyness.label}
          </span>
        )}
        {weather && (
          <span className={`weather-chip ${weatherTone(weather.score)}`} title={weather.message}>
            {weather.limitingFactor ? WEATHER_GLYPHS[weather.limitingFactor] : "☀️"} {Math.round(weather.score * 100)}% {weather.activity}
            {weather.basis === "climate_normal" ? " · avg" : ""}
          </span>
        )}
      </div>
      {stop.formattedAddress && <small className="address">{stop.formattedAddress}</small>}
      {(stop.generativeSummary || stop.editorialSummary) && <p className="google-summary">{stop.generativeSummary ?? stop.editorialSummary}</p>}
      {stop.reviews[0]?.text && (
        <blockquote>
          “{stop.reviews[0].text}”
          <small>{stop.reviews[0].authorName ? ` — ${stop.reviews[0].authorName}` : ""}</small>
        </blockquote>
      )}
      {stop.warnings.map((warning) => <div className={`inline-warning ${warning.severity}`} key={`${warning.code}-${warning.message}`}>{warning.message}</div>)}
      <div className="place-actions">
        {stop.websiteUri && <a href={stop.websiteUri} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>Website</a>}
        {stop.googleMapsUri && <a href={stop.googleMapsUri} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>Open in Google Maps</a>}
      </div>
    </article>
  );
}

export function MealSlotCard({ slot, currency }: { slot: MealSlot; currency?: TripCurrency }): React.ReactElement {
  const label = slot.mealType.charAt(0).toUpperCase() + slot.mealType.slice(1);
  return (
    <div className="meal-slot">
      <div className="meal-slot-head">
        <span className="meal-eyebrow">🍴 {label}{slot.suggestedTime ? ` · ${slot.suggestedTime}` : ""}</span>
        {slot.note && <span className="meal-note">{slot.note}</span>}
      </div>
      <div className="meal-options">
        {slot.options.map((option, index) => (
          <div className={`meal-option ${option.recommended ? "recommended" : ""}`} key={`${slot.id}-${index}`}>
            <div className="meal-option-head">
              <strong>{option.name}</strong>
              {option.recommended && <span className="meal-pick">Top pick</span>}
            </div>
            <div className="meal-meta">
              {option.cuisine && <span className="cuisine">{option.cuisine}</span>}
              {option.estimatedCost && <span className="money-chip">{formatWithHome(option.estimatedCost, currency)}</span>}
              {option.rating !== undefined && <span className="meal-rating">★ {option.rating.toFixed(1)}</span>}
              {option.estimatedWaitMinutes !== undefined && (
                <span className={option.estimatedWaitMinutes >= 20 ? "meal-wait busy" : "meal-wait"}>⏱ ~{option.estimatedWaitMinutes}m wait</span>
              )}
            </div>
            {option.reason && <p className="meal-reason">{option.reason}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
