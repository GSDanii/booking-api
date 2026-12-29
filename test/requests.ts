import type { Express } from 'express';
import request from 'supertest';
import type { Member } from './records.js';

export function bookingRequests(app: Express) {
  function book(lessonId: number, { token }: Pick<Member, 'token'>) {
    return request(app)
      .post(`/api/v1/lessons/${String(lessonId)}/bookings`)
      .auth(token, { type: 'bearer' });
  }

  function cancel(bookingId: number, { token }: Pick<Member, 'token'>) {
    return request(app)
      .delete(`/api/v1/bookings/${String(bookingId)}`)
      .auth(token, { type: 'bearer' });
  }

  function changeCapacity(lessonId: number, capacity: number, adminToken: string) {
    return request(app)
      .patch(`/api/v1/lessons/${String(lessonId)}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ capacity });
  }

  return { book, cancel, changeCapacity };
}
