import type { ErrorRequestHandler } from 'express';
import { AppError, serviceUnavailable } from '#/errors/app-error.js';

const UNAVAILABLE_DATABASE_CODES = new Set<unknown>([
  'ER_LOCK_WAIT_TIMEOUT',
  'ER_CON_COUNT_ERROR',
  'ECONNREFUSED',
  'ECONNRESET',
  'EAI_AGAIN',
  'ENOTFOUND',
  'EPIPE',
  'ETIMEDOUT',
  'PROTOCOL_CONNECTION_LOST',
]);

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  if (error instanceof Error) {
    if ('code' in error && UNAVAILABLE_DATABASE_CODES.has(error.code)) {
      return serviceUnavailable(error);
    }

    // Express and its body parser mark the mistakes of the client with a 4xx status.
    if ('status' in error && typeof error.status === 'number' && error.status < 500) {
      return error.status === 413
        ? new AppError(413, 'payload_too_large', 'Request body too large')
        : new AppError(error.status, 'validation_failed', 'Invalid request');
    }
  }

  return new AppError(500, 'internal_error', 'Internal server error', { cause: error });
}

export const errorHandler: ErrorRequestHandler = (error, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const appError = toAppError(error);
  const { status, code, title, errors } = appError;
  if (status >= 500) request.log.error({ err: appError.cause ?? appError }, title);

  response.status(status).type('application/problem+json').json({ status, code, title, errors });
};
