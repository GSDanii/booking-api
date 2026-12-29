import type { RequestHandler } from 'express';
import { getCurrentUser } from '#/middlewares/auth.js';
import type { BookingModel } from '#/models/booking.js';
import { idParams, pageQuery } from '#/schemas/fields.js';
import { parse } from '#/schemas/parse.js';
import { attendeeView, bookingView } from '#/views/booking.js';
import { pageView } from '#/views/page.js';

export function bookingController(bookings: BookingModel) {
  const book: RequestHandler = async (request, response) => {
    const { id: lessonId } = parse(idParams, request.params);
    const { created, ...booking } = await bookings.book(lessonId, getCurrentUser(request).id);
    response.status(created ? 201 : 200).json(bookingView(booking));
  };

  const cancel: RequestHandler = async (request, response) => {
    const { id } = parse(idParams, request.params);
    await bookings.cancel(id, getCurrentUser(request).id);
    response.status(204).end();
  };

  const listMine: RequestHandler = async (request, response) => {
    const page = parse(pageQuery, request.query);
    const found = await bookings.listOfUser(getCurrentUser(request).id, page);
    response.json(pageView({ ...found, ...page }, bookingView));
  };

  const listOfLesson: RequestHandler = async (request, response) => {
    const { id: lessonId } = parse(idParams, request.params);
    const page = parse(pageQuery, request.query);
    const found = await bookings.listOfLesson(lessonId, page);
    response.json(pageView({ ...found, ...page }, attendeeView));
  };

  return { book, cancel, listMine, listOfLesson };
}
