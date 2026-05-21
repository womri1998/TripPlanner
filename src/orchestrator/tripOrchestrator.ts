import { AlternativeAgent } from "../agents/alternativeAgent";
import { ConstraintCriticAgent } from "../agents/constraintCriticAgent";
import { LogisticsAgent } from "../agents/logisticsAgent";
import { PlannerAgent } from "../agents/plannerAgent";
import { PlaceResearchAgent } from "../agents/placeResearchAgent";
import { tripPlanSchema, tripRequestSchema, TripPlan } from "../domain/schemas";

export class TripOrchestrator {
  private planner = new PlannerAgent();
  private researcher = new PlaceResearchAgent();
  private logistics = new LogisticsAgent();
  private critic = new ConstraintCriticAgent();
  private alternatives = new AlternativeAgent();

  public generate(input: unknown): TripPlan {
    const request = tripRequestSchema.parse(input);
    const skeleton = this.planner.buildSkeleton(request);
    const enriched = this.researcher.enrichDays(request.destination, skeleton);
    const routed = this.logistics.apply(enriched, request.transportation ?? "unknown");
    const criticOutput = this.critic.reviewDays(routed, request.pace ?? "balanced");
    const plan: TripPlan = {
      id: crypto.randomUUID(),
      title: `${request.destination} trip plan`,
      destination: request.destination,
      summary: "AI-assisted MVP itinerary assembled from mock place + routing tools.",
      assumptions: [
        "Travel times are mocked and should be replaced with real routing APIs.",
        "Opening hours are not verified in MVP mode.",
        "Costs and durations are coarse estimates."
      ],
      days: criticOutput.days,
      globalWarnings: criticOutput.globalWarnings,
      alternatives: this.alternatives.propose(criticOutput.days),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    return tripPlanSchema.parse(plan);
  }

  public recheck(input: unknown): TripPlan {
    const plan = tripPlanSchema.parse(input);
    const reviewed = this.critic.reviewDays(plan.days, "balanced");
    return tripPlanSchema.parse({ ...plan, days: reviewed.days, globalWarnings: reviewed.globalWarnings, updatedAt: new Date().toISOString() });
  }

  public lighterDay(planInput: unknown, dayNumber: number): TripPlan {
    const plan = tripPlanSchema.parse(planInput);
    const lighterDays = this.alternatives.lightenDay(plan.days, dayNumber);
    const rerouted = this.logistics.apply(lighterDays, "unknown");
    const reviewed = this.critic.reviewDays(rerouted, "balanced");
    return tripPlanSchema.parse({ ...plan, days: reviewed.days, alternatives: this.alternatives.propose(reviewed.days), updatedAt: new Date().toISOString() });
  }
}

export const tripOrchestrator = new TripOrchestrator();
