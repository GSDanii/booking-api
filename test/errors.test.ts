import { Router } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '#/app.js';
import { createLogger } from '#/config/logger.js';
import { testConfig } from './app.js';
import { createTestDataSource } from './database.js';

const logs: string[] = [];
const logger = createLogger('info', { write: (line: string) => logs.push(line) });
const dataSource = createTestDataSource();

const api = Router();
api.get('/failure', () => {
  throw Object.assign(new Error('secret detail'), { parameters: ['secret parameter'] });
});
api.post('/echo', (incoming, response) => {
  response.json(incoming.body);
});
api.get('/locked', async () => {
  await dataSource.transaction(async (manager) => {
    await manager.query("SELECT * FROM users WHERE email = 'lock@example.test' FOR UPDATE");
  });
});

const app = createApp({ ...testConfig, dataSource, logger, api });

beforeAll(async () => {
  await dataSource.initialize();
});
afterAll(async () => {
  await dataSource.destroy();
});
beforeEach(() => {
  logs.length = 0;
});

describe('errors', () => {
  it('answers 404 to an unknown route', async () => {
    const response = await request(app).get('/api/v1/unknown');

    expect(response.status).toBe(404);
    expect(response.type).toBe('application/problem+json');
    expect(response.body).toEqual({ status: 404, code: 'not_found', title: 'Resource not found' });
  });

  it('answers 400 to malformed JSON', async () => {
    const response = await request(app)
      .post('/api/v1/echo')
      .set('Content-Type', 'application/json')
      .send('{"broken"');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ status: 400, code: 'validation_failed' });
  });

  it('answers 413 to a body over 100 kb', async () => {
    const response = await request(app)
      .post('/api/v1/echo')
      .send({ text: 'a'.repeat(101 * 1024) });

    expect(response.status).toBe(413);
    expect(response.body).toMatchObject({ status: 413, code: 'payload_too_large' });
  });

  it('answers 500 without details and logs the error', async () => {
    const response = await request(app).get('/api/v1/failure');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      status: 500,
      code: 'internal_error',
      title: 'Internal server error',
    });
    expect(logs.join('')).toContain('secret detail');
    expect(logs.join('')).not.toContain('secret parameter');
  });

  it('logs neither the authorization header nor the body', async () => {
    await request(app)
      .post('/api/v1/echo')
      .set('Authorization', 'Bearer hidden-token')
      .send({ password: 'hidden-password' });

    expect(logs.join('')).toContain('/api/v1/echo');
    expect(logs.join('')).not.toContain('hidden-');
  });

  it('answers 503 after waiting 5 seconds for a lock', async () => {
    await dataSource.query(
      "INSERT INTO users (email, name, password_hash) VALUES ('lock@example.test', 'Lock', 'x')",
    );
    const holder = dataSource.createQueryRunner();
    await holder.startTransaction();
    await holder.query("SELECT * FROM users WHERE email = 'lock@example.test' FOR UPDATE");

    const startedAt = Date.now();
    const response = await request(app).get('/api/v1/locked');
    const waited = Date.now() - startedAt;

    await holder.rollbackTransaction();
    await holder.release();
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ status: 503, code: 'service_unavailable' });
    expect(waited).toBeGreaterThanOrEqual(4000);
    expect(waited).toBeLessThan(9000);
  }, 15_000);
});
