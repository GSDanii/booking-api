import { Router } from 'express';
import type { DataSource } from 'typeorm';
import { healthController } from '#/controllers/health.js';
import { pingDatabase } from '#/models/health.js';

export function healthRoutes(dataSource: DataSource): Router {
  const router = Router();
  router.get(
    '/health',
    healthController(() => pingDatabase(dataSource.manager)),
  );
  return router;
}
