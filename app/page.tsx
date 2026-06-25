"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PlanComposer } from "@/src/components/plan/PlanComposer";
import { ImportTripButton } from "@/src/components/trip/ImportTripButton";
import { DiscoverRail } from "@/src/components/discover/DiscoverRail";
import { writeDraft } from "@/src/components/workspace/draftStore";
import { japanTripPlan, japanTripRequest } from "@/src/tools/sampleTrips/japanTrip";
import { rebasePlanDates } from "@tripplanner/core/planDates";

export default function DiscoverPage(): React.ReactElement {
  const router = useRouter();
  const [seed, setSeed] = useState<{ destination?: string; startDate?: string } | null>(null);

  const exploreExample = (): void => {
    writeDraft(rebasePlanDates(japanTripPlan, 24), japanTripRequest);
    router.push("/trips/draft/overview");
  };

  return (
    <div className="discover-page">
      <section className="discover-hero">
        <span className="eyebrow">AI-native itinerary studio</span>
        <h1>Plan a trip from scratch</h1>
        <p>Describe who’s coming and what you love — with or without a destination. The planner drafts it, Google verifies every place and route, and you refine from there.</p>
        <div className="discover-hero-actions">
          <button type="button" className="secondary-action" onClick={exploreExample}>Explore the “Trip to Japan” example</button>
          <ImportTripButton />
        </div>
      </section>

      <div className="discover-grid">
        <PlanComposer seed={seed} />
        <DiscoverRail onPlanAround={(destination, startDate) => setSeed({ destination, startDate })} />
      </div>
    </div>
  );
}
