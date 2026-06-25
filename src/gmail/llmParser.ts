import { getLLMProvider } from "../llm/factory";
import { GmailMessage } from "./client";
import { ParsedBooking, parsedBookingsSchema } from "./booking";

const prompt = (message: GmailMessage): string =>
  [
    "Extract every concrete travel booking from this email as structured JSON.",
    "Types: flight, lodging, car_rental, insurance, restaurant, activity, transport, other.",
    "Include amount + ISO 4217 currency when a price is shown, ISO date/date-time for start/end",
    "(departure / check-in / pickup), a confirmation code if present, and a short title.",
    "If the email is not a booking confirmation, return an empty bookings array.",
    "",
    `From: ${message.from}`,
    `Subject: ${message.subject}`,
    `Date: ${message.date}`,
    "Body:",
    message.body.slice(0, 4000)
  ].join("\n");

/** LLM fallback for emails the deterministic templates don't recognize. */
export const parseWithLLM = async (message: GmailMessage): Promise<ParsedBooking[]> => {
  const result = await getLLMProvider().extractJson(parsedBookingsSchema, "email_bookings", prompt(message));
  if (!result) return []; // offline/mock — templates only
  return result.bookings.map((booking) => ({ ...booking, source: "llm" as const }));
};
