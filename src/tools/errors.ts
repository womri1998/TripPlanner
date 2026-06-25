import { ProviderErrorCode } from "@tripplanner/core/providerSchemas";

export class ExternalServiceError extends Error {
  public constructor(
    public readonly code: ProviderErrorCode,
    message: string,
    public readonly status = 502,
    public readonly details?: string
  ) {
    super(message);
    this.name = "ExternalServiceError";
  }
}
