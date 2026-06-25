import { Money, TripPlan } from "@tripplanner/core/schemas";
import { inferActivityType } from "@tripplanner/core/activityTypes";
import { ParsedBooking, BookingType } from "./booking";

/**
 * Match parsed bookings to itinerary items and propose non-destructive updates
 * (price, departure/check-in time, due date, confirmation note). The user
 * reviews and applies; nothing is written until they do.
 */

export type BookingProposal = {
  id: string;
  bookingType: BookingType;
  bookingTitle: string;
  targetKind: "stop" | "todo";
  targetId: string;
  targetLabel: string;
  changes: string[];
  updates: { money?: Money; startTime?: string; endTime?: string; dueDate?: string; note?: string };
};

export type ScanResult = { proposals: BookingProposal[]; unmatched: ParsedBooking[] };

const PER_PERSON_BY_TYPE: Record<BookingType, boolean> = {
  flight: true, restaurant: true, activity: true, insurance: true,
  lodging: false, car_rental: false, transport: true, other: true
};

const timePart = (iso?: string): string | undefined => iso?.match(/T([01]?\d|2[0-3]):([0-5]\d)/)?.[0]?.slice(1);
const datePart = (iso?: string): string | undefined => iso?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
const flightNumber = (title: string): string | undefined => title.match(/\b([A-Z]{2}\d{2,4})\b/)?.[1];
const words = (value: string): string[] => value.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3);

const moneyFor = (booking: ParsedBooking): Money | undefined =>
  booking.amount && booking.currency
    ? { amount: booking.amount, currency: booking.currency.toUpperCase(), perPerson: booking.perPerson ?? PER_PERSON_BY_TYPE[booking.type] }
    : undefined;

type Target = { kind: "stop" | "todo"; id: string; label: string };

const matchTarget = (plan: TripPlan, booking: ParsedBooking): Target | null => {
  const stops = plan.days.flatMap((day) => day.stops.map((stop) => ({ stop, day })));
  const activityType = (s: { category: string; name: string; activityType?: string }) => s.activityType ?? inferActivityType(s.category, s.name);
  const stopTarget = (entry: { stop: { id: string; name: string }; day: { dayNumber: number } }): Target => ({ kind: "stop", id: entry.stop.id, label: `${entry.stop.name} · Day ${entry.day.dayNumber}` });
  const todo = (predicate: (todo: { category: string; title: string }) => boolean): Target | null => {
    const found = plan.todos.find(predicate);
    return found ? { kind: "todo", id: found.id, label: found.title } : null;
  };
  const titleWords = words(booking.title);
  const byWords = () => stops.find((entry) => titleWords.some((word) => entry.stop.name.toLowerCase().includes(word)));

  switch (booking.type) {
    case "flight": {
      const number = flightNumber(booking.title);
      const byNumber = number ? stops.find((entry) => new RegExp(`\\b${number}\\b`).test(entry.stop.name)) : undefined;
      const flightStop = byNumber ?? stops.find((entry) => /flight/i.test(`${entry.stop.category} ${entry.stop.name}`));
      return flightStop ? stopTarget(flightStop) : todo((item) => item.category === "transport" && /flight/i.test(item.title));
    }
    case "lodging": {
      const named = byWords();
      if (named && activityType(named.stop) === "lodging") return stopTarget(named);
      return todo((item) => item.category === "lodging") ?? (stops.find((entry) => activityType(entry.stop) === "lodging") ? stopTarget(stops.find((entry) => activityType(entry.stop) === "lodging")!) : null);
    }
    case "car_rental":
      return todo((item) => item.category === "transport" && /car|rental/i.test(item.title))
        ?? (stops.find((entry) => /rental|rent a car|rent-a-car/i.test(`${entry.stop.category} ${entry.stop.name}`)) ? stopTarget(stops.find((entry) => /rental|rent a car|rent-a-car/i.test(`${entry.stop.category} ${entry.stop.name}`))!) : null);
    case "insurance":
      return todo((item) => item.category === "insurance");
    case "restaurant":
    case "activity": {
      const named = byWords();
      if (named) return stopTarget(named);
      return todo((item) => (item.category === "reservation" || item.category === "activity") && titleWords.some((word) => item.title.toLowerCase().includes(word)));
    }
    default:
      return null;
  }
};

export const buildProposals = (plan: TripPlan, bookings: ParsedBooking[]): ScanResult => {
  const proposals: BookingProposal[] = [];
  const unmatched: ParsedBooking[] = [];

  bookings.forEach((booking, index) => {
    const target = matchTarget(plan, booking);
    const money = moneyFor(booking);
    const start = timePart(booking.start);
    const end = timePart(booking.end);
    const due = datePart(booking.start);

    if (!target) {
      unmatched.push(booking);
      return;
    }

    const updates: BookingProposal["updates"] = {};
    const changes: string[] = [];
    if (money) {
      updates.money = money;
      changes.push(`price ${money.amount.toLocaleString()} ${money.currency}${money.perPerson ? " pp" : ""}`);
    }
    if (target.kind === "stop") {
      if (start) { updates.startTime = start; changes.push(`starts ${start}`); }
      if (end) { updates.endTime = end; changes.push(`ends ${end}`); }
    } else if (due) {
      updates.dueDate = due;
      changes.push(`due ${due}`);
    }
    if (booking.confirmation) {
      updates.note = `Confirmation ${booking.confirmation}${booking.provider ? ` (${booking.provider})` : ""}`;
      changes.push(`confirmation ${booking.confirmation}`);
    }

    if (changes.length === 0) {
      unmatched.push(booking);
      return;
    }

    proposals.push({
      id: `proposal-${index}`,
      bookingType: booking.type,
      bookingTitle: booking.title,
      targetKind: target.kind,
      targetId: target.id,
      targetLabel: target.label,
      changes,
      updates
    });
  });

  return { proposals, unmatched };
};

/** Apply selected proposals to a plan, returning a new plan (pure). */
export const applyProposals = (plan: TripPlan, proposals: BookingProposal[]): TripPlan => {
  const byStop = new Map(proposals.filter((p) => p.targetKind === "stop").map((p) => [p.targetId, p]));
  const byTodo = new Map(proposals.filter((p) => p.targetKind === "todo").map((p) => [p.targetId, p]));
  if (byStop.size === 0 && byTodo.size === 0) return plan;

  return {
    ...plan,
    days: plan.days.map((day) => ({
      ...day,
      stops: day.stops.map((stop) => {
        const proposal = byStop.get(stop.id);
        if (!proposal) return stop;
        return {
          ...stop,
          estimatedCost: proposal.updates.money ?? stop.estimatedCost,
          startTime: proposal.updates.startTime ?? stop.startTime,
          endTime: proposal.updates.endTime ?? stop.endTime,
          description: proposal.updates.note ? `${stop.description} — ${proposal.updates.note}`.trim() : stop.description
        };
      })
    })),
    todos: plan.todos.map((todo) => {
      const proposal = byTodo.get(todo.id);
      if (!proposal) return todo;
      return {
        ...todo,
        cost: proposal.updates.money ?? todo.cost,
        dueDate: proposal.updates.dueDate ?? todo.dueDate,
        status: proposal.updates.money && todo.status === "todo" ? "booked" : todo.status,
        detail: proposal.updates.note ? `${todo.detail ? `${todo.detail} ` : ""}${proposal.updates.note}`.trim() : todo.detail
      };
    }),
    updatedAt: new Date().toISOString()
  };
};
