import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Per-request telemetry context, carried implicitly through the async call tree
 * via {@link AsyncLocalStorage}. Setting it once in the route wrapper lets the
 * LLM layer, the external-API layer, and the error logger all attribute their
 * events to the right request / user / country without threading parameters
 * through every function signature.
 */
export interface RequestContext {
  requestId: string;
  feature?: string;
  route?: string;
  method?: string;
  userId?: string;
  userEmail?: string;
  sessionId?: string;
  country?: string;
  ip?: string;
  userAgent?: string;
  startedAt: number;
  /** Mutable per-request rollups, incremented by the recorders. */
  rollup: {
    llmCalls: number;
    externalCalls: number;
    tokensTotal: number;
    costUsd: number;
    /**
     * Signatures (code + message) of errors already logged this request, so the
     * same failure passing through both a handler and the wrapper — or the same
     * upstream error repeated across many stops — is recorded only once, while
     * genuinely different errors are all kept.
     */
    loggedErrors: Set<string>;
  };
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Run `fn` with `context` available to every recorder it (transitively) calls. */
export const runWithContext = <T>(context: RequestContext, fn: () => Promise<T>): Promise<T> =>
  storage.run(context, fn);

/** The active request context, or `undefined` outside any instrumented request. */
export const getContext = (): RequestContext | undefined => storage.getStore();

/** Attach the resolved user identity to the active context (best effort). */
export const setContextUser = (userId?: string, userEmail?: string): void => {
  const context = getContext();
  if (!context) return;
  context.userId = userId;
  context.userEmail = userEmail;
  if (userId) context.sessionId = `u:${userId}`;
};

/** Fold per-call usage into the active request's rollups. */
export const addRollup = (patch: Partial<RequestContext["rollup"]>): void => {
  const context = getContext();
  if (!context) return;
  if (patch.llmCalls) context.rollup.llmCalls += patch.llmCalls;
  if (patch.externalCalls) context.rollup.externalCalls += patch.externalCalls;
  if (patch.tokensTotal) context.rollup.tokensTotal += patch.tokensTotal;
  if (patch.costUsd) context.rollup.costUsd += patch.costUsd;
};

/** Build a fresh, empty rollup object for a new request context. */
export const newRollup = (): RequestContext["rollup"] => ({
  llmCalls: 0,
  externalCalls: 0,
  tokensTotal: 0,
  costUsd: 0,
  loggedErrors: new Set<string>()
});
