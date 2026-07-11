/**
 * Next.js instrumentation hook. `onRequestError` is a global safety net that
 * reports server-side errors which bubble all the way up (e.g. an uncaught
 * throw in a route that doesn't use the standard error handler, or a rendering
 * error). Routes that catch and return via `apiErrorResponse` are already logged
 * to telemetry; this hook stays console-only because Next also compiles
 * instrumentation for non-node runtimes, where the telemetry recorder's
 * `node:crypto` import breaks static asset compilation.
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
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  console.error("[instrumentation] uncaught request error", {
    error,
    route: request?.path,
    method: request?.method,
    context
  });
}
