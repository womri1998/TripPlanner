import { ChatMessage, PlannerDayDraft, TripPlan, TripRequest } from "@tripplanner/core/schemas";

const plannerPrinciples = `
You are the planning intelligence for a serious trip-planning application.
Create customized, practical itineraries from the user's actual preferences.
When groupPreferences are present, balance the named travelers explicitly. Do not flatten conflicting budgets,
pace, accessibility, or interests into one imaginary average; explain compromises through day summaries and reasons.
Do not claim factual details such as ratings, opening hours, addresses, or coordinates.
Instead, provide specific Google Places search queries that a separate verified data layer can resolve.
Cluster each day geographically, respect the requested pace and daily time window, include meal needs,
avoid duplicates, and choose walking, public_transport, car, or bicycling separately for each leg.
Use unknown only when no reasonable mode can be selected.
`;

export const consultationPrompt = (messages: ChatMessage[], request: TripRequest): string => `
${plannerPrinciples}
Act as a concise travel consultant. Use the conversation to update the structured request.
Ask one focused follow-up question when essential information is missing; otherwise say the plan is ready.
Never erase an existing preference unless the user explicitly changes it.

Current request:
${JSON.stringify(request)}

Conversation:
${JSON.stringify(messages)}
`;

export const createPlanPrompt = (request: TripRequest): string => `
${plannerPrinciples}
Produce the complete itinerary draft. The number of returned days must equal numberOfDays, or 3 when omitted.
Search queries must identify real, specific places in the destination and include enough locality to disambiguate.
Use the lodging as the geographic anchor when provided. Include the user's must-sees unless excluded or infeasible.

Trip request:
${JSON.stringify(request)}
`;

export const repairPlanPrompt = (
  request: TripRequest,
  days: PlannerDayDraft[],
  issues: string[]
): string => `
${plannerPrinciples}
Repair only the affected days. Replace unresolved searches with specific alternatives and reduce or regroup
infeasible schedules. Return every repaired day and its day number; do not return unchanged days.

Trip request:
${JSON.stringify(request)}

Current affected day drafts:
${JSON.stringify(days)}

Verified-data or feasibility issues:
${JSON.stringify(issues)}
`;

export const refinePlanPrompt = (request: TripRequest, plan: TripPlan, instruction: string): string => `
${plannerPrinciples}
Apply the user's refinement to the existing itinerary. Return only days that must change.
Preserve all unaffected days. Use fresh place search queries for changed or new stops.

Trip request:
${JSON.stringify(request)}

Existing itinerary:
${JSON.stringify(plan.days.map((day) => ({
  dayNumber: day.dayNumber,
  date: day.date,
  title: day.title,
  summary: day.summary,
  stops: day.stops.map((stop) => ({
    name: stop.name,
    searchQuery: stop.searchQuery,
    category: stop.category,
    description: stop.description,
    reason: stop.reason,
    estimatedDurationMinutes: stop.estimatedDurationMinutes,
    costLevel: stop.costLevel,
    startTime: stop.startTime,
    endTime: stop.endTime,
    travelModeFromPrevious: stop.travelModeFromPrevious
  })),
  meals: day.meals
})))}

User refinement:
${instruction}
`;
