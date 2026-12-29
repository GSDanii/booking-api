import { pino, type DestinationStream, type Logger } from 'pino';

export interface LoggedError {
  type?: string;
  message: string;
  code?: unknown;
  stack?: string;
  cause?: LoggedError;
}

// Database errors carry the query and its parameters, which can hold password hashes: only these fields are logged.
export function serializeError(error: unknown): LoggedError {
  if (!(error instanceof Error)) return { message: String(error) };

  return {
    type: error.name,
    message: error.message,
    code: 'code' in error ? error.code : undefined,
    stack: error.stack,
    cause: error.cause === undefined ? undefined : serializeError(error.cause),
  };
}

export function createLogger(level: string, destination?: DestinationStream): Logger {
  return pino({ level, serializers: { err: serializeError } }, destination);
}
