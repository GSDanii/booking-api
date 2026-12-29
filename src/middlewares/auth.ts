import type { Request, RequestHandler } from 'express';
import { AppError, unauthenticated } from '#/errors/app-error.js';
import type { AccessTokens, CurrentUser } from '#/models/access-token.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: CurrentUser;
  }
}

export function requireLogin(tokens: AccessTokens): RequestHandler {
  return async (request, _response, next) => {
    const token = /^Bearer (\S+)$/i.exec(request.get('authorization') ?? '')?.[1];
    if (!token) throw unauthenticated();
    request.user = await tokens.verify(token);
    next();
  };
}

export function getCurrentUser(request: Request): CurrentUser {
  if (!request.user) throw unauthenticated();
  return request.user;
}

export const requireAdmin: RequestHandler = (request, _response, next) => {
  if (getCurrentUser(request).role !== 'ADMIN') {
    throw new AppError(403, 'forbidden', 'Not allowed');
  }
  next();
};
