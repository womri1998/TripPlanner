import { z } from "zod";

/** A booking parsed from a confirmation email (by template or LLM). */
export const bookingTypeSchema = z.enum([
  "flight",
  "lodging",
  "car_rental",
  "insurance",
  "restaurant",
  "activity",
  "transport",
  "other"
]);

export const parsedBookingSchema = z.object({
  type: bookingTypeSchema,
  title: z.string(),
  provider: z.string().optional(),
  confirmation: z.string().optional(),
  /** ISO date or date-time when the booking starts (departure / check-in / pickup). */
  start: z.string().optional(),
  end: z.string().optional(),
  location: z.string().optional(),
  amount: z.number().optional(),
  currency: z.string().optional(),
  perPerson: z.boolean().optional(),
  source: z.enum(["template", "llm"]).optional()
});

/** Wrapper the LLM returns (objects are easier for structured output than bare arrays). */
export const parsedBookingsSchema = z.object({ bookings: z.array(parsedBookingSchema) });

export type BookingType = z.infer<typeof bookingTypeSchema>;
export type ParsedBooking = z.infer<typeof parsedBookingSchema>;
