import { recordExternalCall } from "../telemetry/recorders";
import { ExternalServiceError } from "../tools/errors";

/** Fetch JSON with a timeout, mapping transport/HTTP failures to ExternalServiceError. */
export const fetchEventsJson = async <T>(url: string, label: string, init?: RequestInit, timeoutMs = 8000): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: controller.signal });
  } catch (caught) {
    recordExternalCall({ system: "events", operation: label, durationMs: Date.now() - startedAt, success: false, errorCode: "API_FAILURE" });
    throw new ExternalServiceError("API_FAILURE", `${label} request failed.`, 502, caught instanceof Error ? caught.message : undefined);
  } finally {
    clearTimeout(timer);
  }
  recordExternalCall({ system: "events", operation: label, durationMs: Date.now() - startedAt, success: response.ok, statusCode: response.status });
  if (!response.ok) {
    throw new ExternalServiceError("API_FAILURE", `${label} returned ${response.status}.`, response.status === 401 || response.status === 403 ? 502 : 502, await response.text().catch(() => undefined));
  }
  return (await response.json()) as T;
};
