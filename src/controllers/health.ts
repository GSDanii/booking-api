import type { RequestHandler } from 'express';
import { serviceUnavailable } from '#/errors/app-error.js';

export function healthController(ping: () => Promise<void>): RequestHandler {
  return async (_request, response) => {
    try {
      await ping();
    } catch (error) {
      throw serviceUnavailable(error);
    }
    response.json({ status: 'ok' });
  };
}
