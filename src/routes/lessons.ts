import { Router } from 'express';
import { lessonController } from '#/controllers/lesson.js';
import { requireAdmin, requireLogin } from '#/middlewares/auth.js';
import type { AccessTokens } from '#/models/access-token.js';
import type { LessonModel } from '#/models/lesson.js';

export function lessonRoutes(lessons: LessonModel, tokens: AccessTokens): Router {
  const { create, list, show, update, cancel } = lessonController(lessons);
  const admin = [requireLogin(tokens), requireAdmin];
  const router = Router();
  router.get('/', list);
  router.get('/:id', show);
  router.post('/', admin, create);
  router.patch('/:id', admin, update);
  router.post('/:id/cancel', admin, cancel);
  return router;
}
