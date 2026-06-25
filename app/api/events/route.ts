import { NextResponse } from "next/server";
import { getEventsProviders } from "@/src/events/factory";
import { inferCountryCode, rankEvents } from "@/src/events/scoring";
import { EventCategory, EventsQuery } from "@/src/events/types";
import { getSessionUser } from "@/src/auth/session";
import { readStore } from "@/src/collaboration/store";
import { apiErrorResponse } from "@/src/server/api";
import { guardExpensiveRequest } from "@/src/server/guard";
import { withTelemetry } from "@/src/telemetry/instrument";

const num = (value: string | null): number | undefined => {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const csv = (value: string | null): string[] => (value ?? "").split(",").map((item) => item.trim()).filter(Boolean);

export const GET = withTelemetry("events.list", async (request: Request): Promise<NextResponse> => {
  try {
    guardExpensiveRequest(request, "events.list", { limit: 60 });
    const params = new URL(request.url).searchParams;
    const lat = num(params.get("lat"));
    const lng = num(params.get("lng"));
    const limit = num(params.get("limit")) ?? 12;
    const categories = csv(params.get("categories")) as EventCategory[];

    const query: EventsQuery = {
      near: params.get("near")?.trim() || undefined,
      countryCode: params.get("countryCode")?.trim().toUpperCase() || undefined,
      coordinates: lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
      radiusKm: num(params.get("radiusKm")),
      startDate: params.get("start") || undefined,
      endDate: params.get("end") || undefined,
      categories: categories.length ? categories : undefined,
      limit
    };

    // Interest signal for fit scoring: saved profile interests + any passed inline.
    const user = await getSessionUser(request);
    const profileInterests = user
      ? await readStore((database) => database.profiles.find((profile) => profile.userId === user.id)?.defaultPreferences.interests ?? [])
      : [];
    const interests = [...new Set([...profileInterests, ...csv(params.get("interests"))])];

    const [primary, ...rest] = getEventsProviders();
    const primaryEvents = await primary.listEvents(query); // hard failures (e.g. missing key) surface visibly
    const countryCode = query.countryCode ?? inferCountryCode(primaryEvents);
    const enrichment = await Promise.allSettled(rest.map((provider) => provider.listEvents({ ...query, countryCode })));
    const more = enrichment.flatMap((result) => (result.status === "fulfilled" ? result.value : []));

    const events = rankEvents([...primaryEvents, ...more], interests, { startDate: query.startDate, endDate: query.endDate }).slice(0, limit);

    return NextResponse.json({
      events,
      providerName: primary.providerName,
      countryCode,
      interestsUsed: interests,
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
});
