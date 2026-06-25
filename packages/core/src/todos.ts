import { TripPlan, TripTodo } from "./schemas";

/**
 * Dynamic task urgency. Urgency is derived from "today" versus the trip start
 * and each task's timing window, so the same checklist gets more pressing as
 * the trip approaches — and a reservation that only opens N days out stays
 * "locked" (low pressure) until its window arrives, then jumps to urgent.
 */

export type UrgencyLevel = "done" | "locked" | "later" | "upcoming" | "soon" | "urgent" | "overdue";

export type TodoUrgency = {
  level: UrgencyLevel;
  /** Higher sorts first. */
  rank: number;
  /** Short hint, e.g. "Due in 4d", "Opens in 12d", "3d overdue". */
  label: string;
  daysUntilDeadline: number | null;
};

const MS_PER_DAY = 86_400_000;
const DONE_STATUSES = new Set<TripTodo["status"]>(["booked", "not_required"]);

const startOfDay = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const daysBetween = (from: Date, to: Date): number =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / MS_PER_DAY);

/** Earliest dated day in the plan, used as the trip start. */
export const tripStartDate = (plan: TripPlan): Date | null => {
  const dates = plan.days.map((day) => day.date).filter((date): date is string => Boolean(date)).sort();
  if (!dates.length) return null;
  const parsed = new Date(dates[0]);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const computeUrgency = (todo: TripTodo, tripStart: Date | null, now: Date = new Date()): TodoUrgency => {
  if (DONE_STATUSES.has(todo.status)) {
    return {
      level: "done",
      rank: -1,
      label: todo.status === "booked" ? "Done" : "Not needed",
      daysUntilDeadline: null
    };
  }
  if (!tripStart) {
    return { level: "upcoming", rank: 30, label: "When you can", daysUntilDeadline: null };
  }

  const daysUntilTrip = daysBetween(now, tripStart);

  // Booking window hasn't opened yet → low pressure, count down to it.
  if (todo.bookingOpensDaysBeforeTrip !== undefined && daysUntilTrip > todo.bookingOpensDaysBeforeTrip) {
    return {
      level: "locked",
      rank: 10,
      label: `Opens in ${daysUntilTrip - todo.bookingOpensDaysBeforeTrip}d`,
      daysUntilDeadline: null
    };
  }

  const deadline = todo.dueDate
    ? new Date(todo.dueDate)
    : todo.recommendedLeadDays !== undefined
      ? new Date(tripStart.getTime() - todo.recommendedLeadDays * MS_PER_DAY)
      : tripStart;
  const daysUntilDeadline = daysBetween(now, deadline);

  // Window is open (and not yet handled) → it's actionable right now.
  const windowOpen = todo.bookingOpensDaysBeforeTrip !== undefined && daysUntilTrip <= todo.bookingOpensDaysBeforeTrip;

  if (daysUntilDeadline < 0) {
    return { level: "overdue", rank: 100, label: `${Math.abs(daysUntilDeadline)}d overdue`, daysUntilDeadline };
  }
  if (daysUntilDeadline <= 3 || windowOpen) {
    const label = windowOpen && daysUntilDeadline > 3 ? "Book now" : daysUntilDeadline === 0 ? "Due today" : `Due in ${daysUntilDeadline}d`;
    return { level: "urgent", rank: 80 + (3 - Math.min(3, daysUntilDeadline)), label, daysUntilDeadline };
  }
  if (daysUntilDeadline <= 7) {
    return { level: "soon", rank: 60, label: `Due in ${daysUntilDeadline}d`, daysUntilDeadline };
  }
  if (daysUntilDeadline <= 21) {
    return { level: "upcoming", rank: 40, label: `Due in ${daysUntilDeadline}d`, daysUntilDeadline };
  }
  return { level: "later", rank: 20, label: `Due in ${daysUntilDeadline}d`, daysUntilDeadline };
};
