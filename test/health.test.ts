import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '#/app.js';
import { createLogger } from '#/config/logger.js';
import { testConfig } from './app.js';
import { createTestDataSource } from './database.js';
import { startDatabaseProxy } from './proxy.js';

const logger = createLogger('silent');

describe('GET /health', () => {
  it('answers ok while the database responds', async () => {
    const dataSource = await createTestDataSource().initialize();

    const response = await request(createApp({ ...testConfig, dataSource, logger })).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
    await dataSource.destroy();
  });

  it('answers 503, as any other query does, when the database cannot be reached', async () => {
    const proxy = await startDatabaseProxy();
    const dataSource = await createTestDataSource(proxy.port).initialize();
    const api = Router();
    api.get('/query', async () => {
      await dataSource.query('SELECT 1');
    });
    const app = createApp({ ...testConfig, dataSource, logger, api });
    proxy.stop();

    for (const path of ['/health', '/api/v1/query']) {
      const response = await request(app).get(path);

      expect(response.status).toBe(503);
      expect(response.type).toBe('application/problem+json');
      expect(response.body).toMatchObject({ status: 503, code: 'service_unavailable' });
    }
    await dataSource.destroy();
  });
});
