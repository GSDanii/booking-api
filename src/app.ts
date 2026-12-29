import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { DataSource } from 'typeorm';
import { errorHandler } from '#/middlewares/error-handler.js';
import { notFound } from '#/middlewares/not-found.js';
import { requestLogger } from '#/middlewares/request-logger.js';
import { healthRoutes } from '#/routes/health.js';

interface AppDependencies {
  dataSource: DataSource;
  logger: Logger;
  api?: Router;
}

export function createApp({ dataSource, logger, api = Router() }: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger(logger));
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(healthRoutes(dataSource));
  app.use('/api/v1', api);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
