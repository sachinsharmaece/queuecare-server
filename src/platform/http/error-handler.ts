import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ErrorEnvelope } from '../../contracts/errors.js';
import { AppError } from '../errors/app-error.js';
import { logger } from '../logging/logger.js';

type ErrorResponse = { status: number; body: ErrorEnvelope };

function envelope(status: number, error: ErrorEnvelope['error']): ErrorResponse {
  return { status, body: { error } };
}

// body-parser and other http-errors producers attach a status and a type.
function isHttpError(error: unknown): error is { status: number; type?: string; message: string } {
  return error instanceof Error && 'status' in error && typeof error.status === 'number';
}

function toErrorResponse(error: unknown): ErrorResponse {
  if (error instanceof AppError) {
    return envelope(error.status, {
      code: error.code,
      message: error.message,
      details: error.details,
    });
  }
  if (isHttpError(error) && error.type === 'entity.parse.failed') {
    return envelope(400, {
      code: 'malformed_request',
      message: 'Request body is not valid JSON',
      details: null,
    });
  }
  if (isHttpError(error) && error.type === 'entity.too.large') {
    return envelope(413, {
      code: 'payload_too_large',
      message: 'Request body is too large',
      details: null,
    });
  }
  if (isHttpError(error) && error.status >= 400 && error.status < 500) {
    return envelope(error.status, { code: 'bad_request', message: error.message, details: null });
  }
  // Never echo an unexpected error's message: it can contain query fragments or PII.
  return envelope(500, { code: 'internal_error', message: 'Internal server error', details: null });
}

export const notFound: RequestHandler = (req) => {
  throw new AppError(404, 'route_not_found', `No route for ${req.method} ${req.path}`);
};

// Registered last, after every router.
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  // Once streaming has started the envelope cannot be sent; Express closes the socket.
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, body } = toErrorResponse(error);
  if (status >= 500) logger.error({ err: error }, 'unhandled error');
  res.status(status).json(body);
};
