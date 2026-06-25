import { MockEventsProvider } from "./mockProvider";
import { NagerHolidaysProvider } from "./nagerHolidaysProvider";
import { TicketmasterEventsProvider } from "./ticketmasterProvider";
import { IEventsProvider } from "./types";

/**
 * Select the active events providers. The first is the "primary" ticketed-event
 * source whose failures should be visible (e.g. a missing key); the rest are
 * best-effort enrichers (holidays). PredictHQ can be added here later as a
 * primary that also covers holidays + a real popularity rank.
 *
 * - EVENTS_PROVIDER=mock  -> seeded offline data
 * - default               -> Ticketmaster (key-gated) + free Nager.Date holidays
 */
export const getEventsProviders = (): IEventsProvider[] => {
  const configured = (process.env.EVENTS_PROVIDER ?? "ticketmaster").toLowerCase();
  if (configured === "mock") return [new MockEventsProvider()];
  return [new TicketmasterEventsProvider(process.env.TICKETMASTER_API_KEY), new NagerHolidaysProvider()];
};
