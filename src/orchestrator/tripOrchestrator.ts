import { AlternativeAgent } from "../agents/alternativeAgent";
import { ConstraintCriticAgent } from "../agents/constraintCriticAgent";
import { LogisticsAgent } from "../agents/logisticsAgent";
import { PlannerAgent } from "../agents/plannerAgent";
import { PlaceResearchAgent } from "../agents/placeResearchAgent";
import { tripPlanSchema, tripRequestSchema, TripPlan } from "../domain/schemas";
import { getTravelDataProvider } from "../tools/providers/factory";

export class TripOrchestrator {
  private planner = new PlannerAgent();
  private critic = new ConstraintCriticAgent();
  private alternatives = new AlternativeAgent();

  public async generate(input: unknown): Promise<TripPlan> {
    const provider = getTravelDataProvider();
    const researcher = new PlaceResearchAgent(provider.placeProvider);
    const logistics = new LogisticsAgent(provider.routesProvider);

    const request = tripRequestSchema.parse(input);
    const skeleton = this.planner.buildSkeleton(request);
    const enriched = await researcher.enrichDays(request.destination, skeleton);
    const routed = await logistics.apply(enriched, request.transportation ?? "unknown", request.pace ?? "balanced");
    const criticOutput = this.critic.reviewDays(routed, request.pace ?? "balanced");
    const plan: TripPlan = {
      id: crypto.randomUUID(),
      title: `${request.destination} trip plan`,
      destination: request.destination,
      summary: `AI-assisted MVP itinerary assembled using ${provider.providerName} travel provider.`,
      assumptions: [
        "Opening hours are not verified in MVP mode.",
        "Costs and durations are coarse estimates.",
        provider.providerName === "mock" ? "Using mock provider data; switch TRAVEL_DATA_PROVIDER=google for real API attempts." : "Using Google provider with fallback behavior when APIs fail."
      ],
      days: criticOutput.days,
      globalWarnings: criticOutput.globalWarnings,
      alternatives: this.alternatives.propose(criticOutput.days),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    return tripPlanSchema.parse(plan);
  }

  public async recheck(input: unknown): Promise<TripPlan> {
    const plan = tripPlanSchema.parse(input);
    const reviewed = this.critic.reviewDays(plan.days, "balanced");
    return tripPlanSchema.parse({ ...plan, days: reviewed.days, globalWarnings: reviewed.globalWarnings, updatedAt: new Date().toISOString() });
  }

  public async lighterDay(planInput: unknown, dayNumber: number): Promise<TripPlan> {
    const provider = getTravelDataProvider();
    const logistics = new LogisticsAgent(provider.routesProvider);

    const plan = tripPlanSchema.parse(planInput);
    const lighterDays = this.alternatives.lightenDay(plan.days, dayNumber);
    const rerouted = await logistics.apply(lighterDays, "unknown", "balanced");
    const reviewed = this.critic.reviewDays(rerouted, "balanced");
    return tripPlanSchema.parse({ ...plan, days: reviewed.days, alternatives: this.alternatives.propose(reviewed.days), updatedAt: new Date().toISOString() });
  }
}

export const tripOrchestrator = new TripOrchestrator();
