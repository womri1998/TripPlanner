import { z } from "zod";

export const providerErrorCodeSchema = z.enum([
  "MISSING_API_KEY",
  "INVALID_CONFIGURATION",
  "NO_PLACE_FOUND",
  "AMBIGUOUS_PLACE_RESULT",
  "ROUTE_UNAVAILABLE",
  "PHOTO_UNAVAILABLE",
  "LLM_FAILURE",
  "STRUCTURED_OUTPUT_INVALID",
  "API_FAILURE"
]);

export const providerErrorSchema = z.object({
  code: providerErrorCodeSchema,
  message: z.string(),
  retryable: z.boolean().default(false),
  details: z.string().optional()
});

export type ProviderErrorCode = z.infer<typeof providerErrorCodeSchema>;
export type ProviderError = z.infer<typeof providerErrorSchema>;
