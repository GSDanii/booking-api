import { Router } from 'express';
import { bookingController } from '#/controllers/booking.js';
import { requireAdmin, requireLogin } from '#/middlewares/auth.js';
import type { AccessTokens } from '#/models/access-token.js';
import type { BookingModel } from '#/models/booking.js';

export function bookingRoutes(bookings: BookingModel, tokens: AccessTokens): Router {
  const { book, cancel, listMine, listOfLesson } = bookingController(bookings);
  const login = requireLogin(tokens);
  const router = Router();
  router.post('/lessons/:id/bookings', login, book);
  router.get('/lessons/:id/bookings', login, requireAdmin, listOfLesson);
  router.get('/me/bookings', login, listMine);
  router.delete('/bookings/:id', login, cancel);
  return router;
}
