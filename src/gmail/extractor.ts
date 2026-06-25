import { GmailMessage } from "./client";
import { ParsedBooking } from "./booking";
import { parseWithTemplate } from "./templates";
import { parseWithLLM } from "./llmParser";

/**
 * Hybrid extraction: try the deterministic template first; only when it doesn't
 * recognize the email do we spend an LLM call. Returns every booking found.
 */
export const extractBookings = async (messages: GmailMessage[]): Promise<ParsedBooking[]> => {
  const out: ParsedBooking[] = [];
  for (const message of messages) {
    const templated = parseWithTemplate(message);
    if (templated) {
      out.push(templated);
      continue;
    }
    out.push(...(await parseWithLLM(message)));
  }
  return out;
};
