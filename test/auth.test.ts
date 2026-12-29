import { Router } from 'express';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '#/app.js';
import { createLogger } from '#/config/logger.js';
import { getCurrentUser, requireAdmin, requireLogin } from '#/middlewares/auth.js';
import { AccessTokens } from '#/models/access-token.js';
import { accessTokenOf, anyNumber, anyString, idOf, testConfig } from './app.js';
import { createTestDataSource, emptyTables } from './database.js';

const logs: string[] = [];
const logger = createLogger('info', { write: (line: string) => logs.push(line) });
const dataSource = createTestDataSource();
const tokens = new AccessTokens(testConfig.jwtSecret);

const api = Router();
api.get('/whoami', requireLogin(tokens), (incoming, response) => {
  response.json(getCurrentUser(incoming));
});
api.get('/admin-only', requireLogin(tokens), requireAdmin, (_incoming, response) => {
  response.json({});
});

const app = createApp({ ...testConfig, dataSource, logger, api });

const account = { email: 'ada@example.test', name: 'Ada', password: 'correct horse battery' };

function register(body: object = account) {
  return request(app).post('/api/v1/auth/register').send(body);
}

function login(body: object) {
  return request(app).post('/api/v1/auth/login').send(body);
}

function whoami(authorization: string) {
  return request(app).get('/api/v1/whoami').set('Authorization', authorization);
}

interface TokenOptions {
  secret?: string;
  algorithm?: string;
  issuer?: string;
  expiresAt?: string;
}

async function sign({
  secret = testConfig.jwtSecret,
  algorithm = 'HS256',
  issuer = 'booking-api',
  expiresAt = '1h',
}: TokenOptions = {}): Promise<string> {
  return await new SignJWT({ role: 'ADMIN' })
    .setProtectedHeader({ alg: algorithm })
    .setSubject('1')
    .setIssuer(issuer)
    .setExpirationTime(expiresAt)
    .sign(new TextEncoder().encode(secret));
}

function unsigned(): string {
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');
  const payload = { sub: '1', role: 'ADMIN', iss: 'booking-api', exp: 4_000_000_000 };
  return `${encode({ alg: 'none' })}.${encode(payload)}.`;
}

beforeAll(async () => {
  await dataSource.initialize();
});
afterAll(async () => {
  await dataSource.destroy();
});
beforeEach(async () => {
  await emptyTables(dataSource);
  logs.length = 0;
});

describe('POST /auth/register', () => {
  it('creates a member and answers without the password or its hash', async () => {
    const response = await register();

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: anyNumber,
      email: account.email,
      name: 'Ada',
      role: 'MEMBER',
    });
  });

  it('ignores a role sent in the body', async () => {
    const response = await register({ ...account, role: 'ADMIN' });

    expect(response.body).toMatchObject({ role: 'MEMBER' });
  });

  it('trims the email and lowercases it', async () => {
    const response = await register({ ...account, email: '  Ada@Example.TEST ' });

    expect(response.body).toMatchObject({ email: account.email });
    expect((await login({ ...account, email: 'ADA@example.test' })).status).toBe(200);
  });

  it('answers 409 to an email that is taken', async () => {
    await register();

    const response = await register({ ...account, email: 'ADA@example.test' });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'email_taken' });
  });

  it('creates one account when the same email registers twice at once', async () => {
    const responses = await Promise.all([register(), register()]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('answers 400 naming the fields and not their values', async () => {
    const response = await register({ email: 'not-an-email', name: '', password: 'too-short' });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'validation_failed' });
    expect(response.body).toHaveProperty('errors', [
      { field: 'email', message: anyString },
      { field: 'name', message: anyString },
      { field: 'password', message: anyString },
    ]);
    expect(response.text).not.toContain('too-short');
    expect(response.text).not.toContain('not-an-email');
  });

  it('answers 400 without a body', async () => {
    const response = await request(app).post('/api/v1/auth/register');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'validation_failed' });
  });
});

describe('POST /auth/login', () => {
  it('returns a token that identifies the user', async () => {
    const registered = await register();

    const response = await login(account);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      accessToken: anyString,
      tokenType: 'Bearer',
      expiresIn: 3600,
    });
    expect((await whoami(`Bearer ${accessTokenOf(response.body)}`)).body).toEqual({
      id: idOf(registered.body),
      role: 'MEMBER',
    });
  });

  it('answers the same to an unknown email and to a wrong password', async () => {
    await register();

    const wrongPassword = await login({ ...account, password: 'wrong horse battery' });
    const unknownEmail = await login({ ...account, email: 'nobody@example.test' });

    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toMatchObject({ code: 'invalid_credentials' });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.text).toBe(wrongPassword.text);
  });

  it('writes neither passwords nor tokens to the logs', async () => {
    await register();
    const loggedIn = await login(account);
    const accessToken = accessTokenOf(loggedIn.body);
    await login({ ...account, password: 'wrong horse battery' });
    await whoami(`Bearer ${accessToken}`);

    const output = logs.join('');
    expect(output).toContain('/api/v1/auth/login');
    expect(output).not.toContain('horse battery');
    expect(output).not.toContain(accessToken);
    expect(output).not.toContain('argon2');
  });
});

describe('authentication', () => {
  const rejected = { status: 401, code: 'unauthenticated', title: 'Authentication required' };

  it('accepts a token signed as the API signs them', async () => {
    expect((await whoami(`Bearer ${await sign()}`)).status).toBe(200);
  });

  it.each([
    ['expired', () => sign({ expiresAt: '-1m' })],
    ['signed with another key', () => sign({ secret: 'another-secret-with-32-characters!!' })],
    ['signed with another algorithm', () => sign({ algorithm: 'HS384' })],
    ['not signed', () => Promise.resolve(unsigned())],
    ['from another issuer', () => sign({ issuer: 'someone-else' })],
    ['malformed', () => Promise.resolve('not.a.token')],
  ])('answers 401 to a token %s', async (_name, createToken) => {
    const response = await whoami(`Bearer ${await createToken()}`);

    expect(response.status).toBe(401);
    expect(response.body).toEqual(rejected);
  });

  it.each(['', 'Basic abc', 'Bearer'])('answers 401 to the header "%s"', async (header) => {
    const response = await whoami(header);

    expect(response.status).toBe(401);
    expect(response.body).toEqual(rejected);
  });

  it('answers 403 to a member on an admin route', async () => {
    await register();
    const loggedIn = await login(account);
    const accessToken = accessTokenOf(loggedIn.body);

    const response = await request(app)
      .get('/api/v1/admin-only')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'forbidden' });
  });
});

describe('rate limit', () => {
  it('answers 429 with Retry-After once the limit is passed', async () => {
    const limited = createApp({ ...testConfig, authRateLimit: 2, dataSource, logger });
    const attempt = () => request(limited).post('/api/v1/auth/login').send(account);

    expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(401);
    const response = await attempt();

    expect(response.status).toBe(429);
    expect(response.body).toMatchObject({ code: 'too_many_requests' });
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    expect((await request(limited).get('/health')).status).toBe(200);
  });
});
