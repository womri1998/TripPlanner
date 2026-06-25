import { readStore, updateStore } from "../collaboration/store";
import { refreshAccessToken } from "../calendar/googleCalendarClient";
import { TripPlan, tripPlanSchema } from "@tripplanner/core/schemas";
import { gmailGetMessage, gmailListMessageIds } from "./client";
import { extractBookings } from "./extractor";
import { buildProposals, BookingProposal } from "./matcher";
import { ParsedBooking } from "./booking";

export type GmailStatus = { connected: boolean; googleEmail?: string; updatedAt?: string };

export const getGmailStatus = async (userId: string): Promise<GmailStatus> =>
  readStore((database) => {
    const connection = database.gmailConnections.find((candidate) => candidate.userId === userId);
    return connection ? { connected: true, googleEmail: connection.googleEmail, updatedAt: connection.updatedAt } : { connected: false };
  });

export const disconnectGmail = async (userId: string): Promise<void> =>
  updateStore((database) => {
    database.gmailConnections = database.gmailConnections.filter((connection) => connection.userId !== userId);
  });

/** A valid access token for the user, refreshing and persisting it when expired. */
export const getGmailAccessToken = async (userId: string): Promise<string> => {
  const connection = await readStore((database) => database.gmailConnections.find((candidate) => candidate.userId === userId));
  if (!connection) throw Object.assign(new Error("Gmail is not connected."), { status: 409, code: "GMAIL_NOT_CONNECTED" });

  const fresh = connection.accessToken && connection.accessTokenExpiresAt && new Date(connection.accessTokenExpiresAt).getTime() - Date.now() > 60_000;
  if (fresh && connection.accessToken) return connection.accessToken;

  const { accessToken, expiresAt } = await refreshAccessToken(connection.refreshToken);
  await updateStore((database) => {
    const record = database.gmailConnections.find((candidate) => candidate.userId === userId);
    if (record) {
      record.accessToken = accessToken;
      record.accessTokenExpiresAt = expiresAt;
      record.updatedAt = new Date().toISOString();
    }
  });
  return accessToken;
};

export type ScanResponse = { scanned: number; bookings: ParsedBooking[]; proposals: BookingProposal[]; unmatched: ParsedBooking[] };

// Booking-confirmation senders/subjects to look for. Read-only; capped low.
const SCAN_QUERY = [
  "(subject:(confirmation OR booking OR reservation OR itinerary OR \"e-ticket\" OR \"check-in\")",
  "OR from:(booking.com OR airbnb OR expedia OR hotels.com OR hertz OR avis OR \"rentalcars\" OR jal OR ana OR ryanair OR easyjet OR delta OR united))",
  "-in:spam -category:promotions newer_than:1y"
].join(" ");

export const scanInbox = async (userId: string, planInput: unknown): Promise<ScanResponse> => {
  const plan: TripPlan = tripPlanSchema.parse(planInput);
  const accessToken = await getGmailAccessToken(userId);
  const ids = await gmailListMessageIds(accessToken, SCAN_QUERY, 15);
  const messages = await Promise.all(ids.map((id) => gmailGetMessage(accessToken, id)));
  const bookings = await extractBookings(messages);
  const { proposals, unmatched } = buildProposals(plan, bookings);
  return { scanned: messages.length, bookings, proposals, unmatched };
};
