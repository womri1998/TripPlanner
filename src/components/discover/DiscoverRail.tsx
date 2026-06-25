"use client";

import { EventsRail } from "./EventsRail";
import { InspirationRail } from "./InspirationRail";

/** The Discover side rail: a live feed of others' trips and the events rail. */
export function DiscoverRail({ onPlanAround }: { onPlanAround?: (destination: string, startDate?: string) => void }): React.ReactElement {
  return (
    <aside className="discover-rail">
      <InspirationRail />
      <EventsRail onPlanAround={onPlanAround} />
    </aside>
  );
}
