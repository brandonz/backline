import type { PartyError, PartyErrorCode } from "@backline/protocol";

export class BacklineError extends Error {
  public constructor(
    public readonly code: PartyErrorCode,
    message: string
  ) {
    super(message);
    this.name = "BacklineError";
  }

  public toWire(): PartyError {
    return { code: this.code, message: this.message };
  }
}

export class PartyCodeConflictError extends Error {
  public constructor() {
    super("The party code is already reserved.");
    this.name = "PartyCodeConflictError";
  }
}

export function toPartyError(error: unknown): PartyError {
  if (error instanceof BacklineError) {
    return error.toWire();
  }

  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected server error occurred."
  };
}
