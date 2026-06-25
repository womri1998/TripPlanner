import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseWithTemplate } from "../src/gmail/templates";
import { applyProposals, buildProposals } from "../src/gmail/matcher";
import { extractBookings } from "../src/gmail/extractor";
import { GmailMessage } from "../src/gmail/client";
import { ParsedBooking } from "../src/gmail/booking";
import { japanTripPlan } from "../src/tools/sampleTrips/japanTrip";

const message = (over: Partial<GmailMessage>): GmailMessage => ({ id: "1", from: "", subject: "", date: "", body: "", snippet: "", ...over });

describe("gmail template parsing", () => {
  it("parses a flight e-ticket", () => {
    const booking = parseWithTemplate(message({
      from: "Japan Airlines <noreply@jal.com>",
      subject: "Your e-ticket confirmation JL531",
      body: "Flight JL531 HND → CTS departs 2025-04-26 at 20:40. Total: JPY 13,000. Confirmation number: ABC123."
    }));
    expect(booking?.type).toBe("flight");
    expect(booking?.title).toBe("Flight JL531");
    expect(booking?.amount).toBe(13000);
    expect(booking?.currency).toBe("JPY");
    expect(booking?.confirmation).toBe("ABC123");
    expect(booking?.location).toBe("HND → CTS");
    expect(booking?.start).toBe("2025-04-26T20:40");
  });

  it("parses a hotel and an insurance confirmation", () => {
    const hotel = parseWithTemplate(message({
      from: "Booking.com <noreply@booking.com>",
      subject: "Your booking is confirmed",
      body: "Check-in 2025-05-01 for 3 nights. Total price: ILS 1,200. Confirmation: XYZ789."
    }));
    expect(hotel?.type).toBe("lodging");
    expect(hotel?.amount).toBe(1200);
    expect(hotel?.currency).toBe("ILS");

    const insurance = parseWithTemplate(message({
      from: "Insurer <x@insure.com>",
      subject: "Your travel insurance policy",
      body: "Policy number: POL12345. Premium: USD 50."
    }));
    expect(insurance?.type).toBe("insurance");
    expect(insurance?.amount).toBe(50);
  });

  it("returns null for a non-booking email", () => {
    expect(parseWithTemplate(message({ from: "News <n@news.com>", subject: "Our newsletter", body: "Thanks for subscribing to updates." }))).toBeNull();
  });
});

describe("gmail matching against the sample trip", () => {
  it("matches a flight to its stop and applies price + time", () => {
    const flight: ParsedBooking = { type: "flight", title: "Flight JL531", amount: 13000, currency: "JPY", confirmation: "ABC123", start: "2025-04-26T20:40", source: "template" };
    const { proposals } = buildProposals(japanTripPlan, [flight]);
    expect(proposals).toHaveLength(1);
    expect(proposals[0].targetKind).toBe("stop");
    expect(proposals[0].targetId).toBe("d3-s3");
    expect(proposals[0].updates.money?.amount).toBe(13000);

    const applied = applyProposals(japanTripPlan, proposals);
    const stop = applied.days.flatMap((day) => day.stops).find((candidate) => candidate.id === "d3-s3");
    expect(stop?.estimatedCost?.amount).toBe(13000);
    expect(stop?.startTime).toBe("20:40");
  });

  it("matches an insurance booking to the insurance todo", () => {
    const insurance: ParsedBooking = { type: "insurance", title: "Travel insurance", amount: 300, currency: "ILS", source: "template" };
    const { proposals } = buildProposals(japanTripPlan, [insurance]);
    expect(proposals[0]?.targetKind).toBe("todo");
    expect(proposals[0]?.targetId).toBe("t2");
    const applied = applyProposals(japanTripPlan, proposals);
    expect(applied.todos.find((todo) => todo.id === "t2")?.cost?.amount).toBe(300);
  });
});

describe("gmail extractor LLM fallback", () => {
  beforeEach(() => {
    process.env.LLM_PROVIDER = "mock";
  });
  afterEach(() => {
    delete process.env.LLM_PROVIDER;
  });

  it("falls back to the LLM (mock returns nothing offline) for unrecognized emails", async () => {
    const bookings = await extractBookings([message({ subject: "Our newsletter", body: "Thanks for subscribing." })]);
    expect(bookings).toEqual([]);
  });
});
