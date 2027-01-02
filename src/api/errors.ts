/** One error type for the data layer, so screens can branch on cause instead of matching messages. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }

  /** Not signed in, or the session lapsed. */
  get isAuthError(): boolean {
    return this.status === 401;
  }

  /** Signed in, but not allowed to do this. */
  get isPermissionError(): boolean {
    return this.status === 403;
  }
}

/** The request never reached the server. */
export class NetworkError extends Error {
  constructor(message = 'Couldn’t reach Salon Pulse. Check your connection and try again.') {
    super(message);
    this.name = 'NetworkError';
  }
}

/** Something safe to show a person. */
export function toUserMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}
