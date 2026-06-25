import { CalendarEvent } from "@tripplanner/core/calendar";

/**
 * Thin Google Calendar API client. Network-facing; the pure event model and
 * diff live in @tripplanner/core/calendar. Requires real Google OAuth credentials
 * and a connected calendar.events token — not exercised by the offline tests.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const eventsUrl = (calendarId: string): string =>
  `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;

export const refreshAccessToken = async (
  refreshToken: string
): Promise<{ accessToken: string; expiresAt: string }> => {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw Object.assign(new Error("Google OAuth credentials are not configured."), { status: 503 });
  }
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  const data = (await response.json()) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!response.ok || !data.access_token) {
    throw Object.assign(new Error(data.error_description ?? "Calendar token refresh failed."), { status: 401, code: data.error });
  }
  return { accessToken: data.access_token, expiresAt: new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString() };
};

const toGoogleEvent = (event: CalendarEvent, timeZone: string): Record<string, unknown> => ({
  summary: event.summary,
  description: event.description,
  location: event.location,
  start: { dateTime: event.start, timeZone },
  end: { dateTime: event.end, timeZone },
  extendedProperties: { private: { tripPlannerKey: event.key } },
  source: { title: "TripPlanner" }
});

export interface CalendarClient {
  insert(event: CalendarEvent): Promise<string>;
  patch(eventId: string, event: CalendarEvent): Promise<void>;
  remove(eventId: string): Promise<void>;
}

export type CalendarClientFactory = (accessToken: string, calendarId: string, timeZone: string) => CalendarClient;

export const googleCalendarClient: CalendarClientFactory = (accessToken, calendarId, timeZone) => {
  const headers = { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" };
  const base = eventsUrl(calendarId);
  return {
    async insert(event) {
      const response = await fetch(base, { method: "POST", headers, body: JSON.stringify(toGoogleEvent(event, timeZone)) });
      const data = (await response.json()) as { id?: string; error?: { message?: string } };
      if (!response.ok || !data.id) {
        throw Object.assign(new Error(data.error?.message ?? "Calendar insert failed."), { status: response.status });
      }
      return data.id;
    },
    async patch(eventId, event) {
      const response = await fetch(`${base}/${encodeURIComponent(eventId)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify(toGoogleEvent(event, timeZone))
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        throw Object.assign(new Error(data.error?.message ?? "Calendar update failed."), { status: response.status });
      }
    },
    async remove(eventId) {
      const response = await fetch(`${base}/${encodeURIComponent(eventId)}`, { method: "DELETE", headers });
      // 410/404 mean it's already gone — treat as success.
      if (!response.ok && response.status !== 410 && response.status !== 404) {
        const data = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        throw Object.assign(new Error(data.error?.message ?? "Calendar delete failed."), { status: response.status });
      }
    }
  };
};
