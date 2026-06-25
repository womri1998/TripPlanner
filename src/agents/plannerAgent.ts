import { ChatMessage, ConsultationResult, PlannerDayDraft, PlannerDraft, PlannerRepair, TripPlan, TripRequest } from "@tripplanner/core/schemas";
import { ILLMProvider } from "../llm/types";

export class PlannerAgent {
  public constructor(private readonly llm: ILLMProvider) {}

  public consult(messages: ChatMessage[], request: TripRequest): Promise<ConsultationResult> {
    return this.llm.consult(messages, request);
  }

  public createDraft(request: TripRequest): Promise<PlannerDraft> {
    return this.llm.createPlan(request);
  }

  public repair(request: TripRequest, days: PlannerDayDraft[], issues: string[]): Promise<PlannerRepair> {
    return this.llm.repairPlan(request, days, issues);
  }

  public refine(request: TripRequest, plan: TripPlan, instruction: string): Promise<PlannerRepair> {
    return this.llm.refinePlan(request, plan, instruction);
  }
}
