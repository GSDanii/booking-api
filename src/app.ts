import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { DataSource } from 'typeorm';
import { AccessTokens } from '#/models/access-token.js';
import { BookingModel } from '#/models/booking.js';
import { LessonModel } from '#/models/lesson.js';
import { UserModel } from '#/models/user.js';
import { errorHandler } from '#/middlewares/error-handler.js';
import { notFound } from '#/middlewares/not-found.js';
import { limitPerMinute } from '#/middlewares/rate-limit.js';
import { requestLogger } from '#/middlewares/request-logger.js';
import { authRoutes } from '#/routes/auth.js';
import { bookingRoutes } from '#/routes/bookings.js';
import { healthRoutes } from '#/routes/health.js';
import { lessonRoutes } from '#/routes/lessons.js';

interface AppDependencies {
  dataSource: DataSource;
  logger: Logger;
  jwtSecret: string;
  authRateLimit: number;
  api?: Router;
}

export function createApp({
  dataSource,
  logger,
  jwtSecret,
  authRateLimit,
  api = Router(),
}: AppDependencies): Express {
  const users = new UserModel(dataSource);
  const lessons = new LessonModel(dataSource);
  const bookings = new BookingModel(dataSource);
  const tokens = new AccessTokens(jwtSecret);
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger(logger));
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(healthRoutes(dataSource));
  app.use('/api/v1/auth', authRoutes(users, tokens, limitPerMinute(authRateLimit)));
  app.use('/api/v1/lessons', lessonRoutes(lessons, tokens));
  app.use('/api/v1', bookingRoutes(bookings, tokens));
  app.use('/api/v1', api);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
