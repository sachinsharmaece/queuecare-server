import type { ErrorCode } from '../../contracts/errors.js';

// Thrown anywhere a request should end in a specific status; the error middleware turns
// it into the { error: { code, message, details } } envelope.
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details: unknown = null,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
