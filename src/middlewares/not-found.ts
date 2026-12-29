import type { RequestHandler } from 'express';
import { AppError } from '#/errors/app-error.js';

export const notFound: RequestHandler = () => {
  throw new AppError(404, 'not_found', 'Resource not found');
};
