/**
 * Next.js instrumentation hook. `onRequestError` is a global safety net that
 * captures server-side errors which bubble all the way up (e.g. an uncaught
 * throw in a route that doesn't use the standard error handler, or a rendering
 * error). Routes that catch and return via `apiErrorResponse` are already logged
 * there; this only fills the gaps.
 */

export function register(): void {
  // No global setup required today; the hook below does the work.
}

type RequestErrorContext = {
  routerKind?: string;
  routePath?: string;
  routeType?: string;
};

export async function onRequestError(
  error: unknown,
  request: { path?: string; method?: string },
  context: RequestErrorContext
): Promise<void> {
  try {
    const { logError } = await import("./src/telemetry/recorders");
    logError({
      error,
      level: "error",
      route: request?.path,
      method: request?.method,
      context: { source: "onRequestError", ...context }
    });
  } catch {
    // Never let telemetry failures mask the original error.
  }
}
