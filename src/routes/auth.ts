import { Router, type RequestHandler } from 'express';
import { authController } from '#/controllers/auth.js';
import type { AccessTokens } from '#/models/access-token.js';
import type { UserModel } from '#/models/user.js';

export function authRoutes(users: UserModel, tokens: AccessTokens, limit: RequestHandler): Router {
  const { register, login } = authController(users, tokens);
  const router = Router();
  router.use(limit);
  router.post('/register', register);
  router.post('/login', login);
  return router;
}
