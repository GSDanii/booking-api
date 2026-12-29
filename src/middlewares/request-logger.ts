import type { Request, RequestHandler, Response } from 'express';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { serializeError } from '#/config/logger.js';

// Requests are logged without headers or body, so no token or password reaches the logs.
export function requestLogger(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    wrapSerializers: false,
    serializers: {
      req: ({ id, method, originalUrl }: Request) => ({ id, method, url: originalUrl }),
      res: ({ statusCode }: Response) => ({ statusCode }),
      err: serializeError,
    },
  });
}
