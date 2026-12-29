import type { RequestHandler } from 'express';
import { TOKEN_LIFETIME_SECONDS, type AccessTokens } from '#/models/access-token.js';
import type { UserModel } from '#/models/user.js';
import { loginSchema, registerSchema } from '#/schemas/auth.js';
import { parse } from '#/schemas/parse.js';
import { accessTokenView } from '#/views/access-token.js';
import { userView } from '#/views/user.js';

export function authController(users: UserModel, tokens: AccessTokens) {
  const register: RequestHandler = async (request, response) => {
    const user = await users.create(parse(registerSchema, request.body), 'MEMBER');
    response.status(201).json(userView(user));
  };

  const login: RequestHandler = async (request, response) => {
    const { email, password } = parse(loginSchema, request.body);
    const user = await users.authenticate(email, password);
    response.json(accessTokenView(await tokens.issue(user), TOKEN_LIFETIME_SECONDS));
  };

  return { register, login };
}
