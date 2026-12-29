import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '#/app.js';
import { createLogger } from '#/config/logger.js';
import { AccessTokens } from '#/models/access-token.js';
import { Lesson } from '#/models/entities/lesson.js';
import { anyNumber, anyString, idOf, testConfig } from './app.js';
import { createTestDataSource, emptyTables } from './database.js';
import { insertLesson, insertMembers, type Member } from './records.js';
import { bookingRequests } from './requests.js';

const dataSource = createTestDataSource();
const app = createApp({ ...testConfig, dataSource, logger: createLogger('silent') });
const { book, cancel, changeCapacity } = bookingRequests(app);
const tokens = new AccessTokens(testConfig.jwtSecret);

let adminToken: string;

function listMine({ token }: Member, query = '') {
  return request(app).get(`/api/v1/me/bookings${query}`).auth(token, { type: 'bearer' });
}

function listOfLesson(lessonId: number, query = '', token = adminToken) {
  return request(app)
    .get(`/api/v1/lessons/${String(lessonId)}/bookings${query}`)
    .auth(token, { type: 'bearer' });
}

async function threeMembers(): Promise<[Member, Member, Member]> {
  const [first, second, third] = await insertMembers(dataSource, tokens, 3);
  if (!first || !second || !third) throw new Error('Members were not created');
  return [first, second, third];
}

const past = new Date('2020-01-01T10:00:00Z');
const closed: [string, Partial<Lesson>][] = [
  ['cancelled', { cancelledAt: new Date() }],
  ['started', { startsAt: past }],
];

beforeAll(async () => {
  await dataSource.initialize();
  adminToken = await tokens.issue({ id: 1, role: 'ADMIN' });
});
afterAll(async () => {
  await dataSource.destroy();
});
beforeEach(async () => {
  await emptyTables(dataSource);
});

describe('POST /lessons/:id/bookings', () => {
  it('confirms while there are places and then puts people on the waitlist in order', async () => {
    const [ana, ben, eva] = await threeMembers();
    const lessonId = await insertLesson(dataSource, { capacity: 1 });

    const confirmed = await book(lessonId, ana);
    const first = await book(lessonId, ben);
    const second = await book(lessonId, eva);

    expect(confirmed.status).toBe(201);
    expect(confirmed.body).toEqual({
      id: anyNumber,
      status: 'CONFIRMED',
      waitlistPosition: null,
      createdAt: anyString,
      lesson: {
        id: lessonId,
        title: 'Yoga',
        startsAt: '2030-05-01T10:00:00.000Z',
        cancelled: false,
      },
    });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ status: 'WAITLISTED', waitlistPosition: 1 });
    expect(second.body).toMatchObject({ status: 'WAITLISTED', waitlistPosition: 2 });
  });

  it('answers 200 with the same booking when asked again', async () => {
    const [ana, ben] = await threeMembers();
    const lessonId = await insertLesson(dataSource, { capacity: 1 });

    for (const member of [ana, ben]) {
      const created = await book(lessonId, member);
      const repeated = await book(lessonId, member);

      expect(repeated.status).toBe(200);
      expect(repeated.body).toEqual(created.body);
    }
  });

  it('starts at the end of the waitlist after cancelling and booking again', async () => {
    const [ana, ben, eva] = await threeMembers();
    const lessonId = await insertLesson(dataSource, { capacity: 1 });
    await book(lessonId, ana);
    const waiting = await book(lessonId, ben);
    await book(lessonId, eva);

    await cancel(idOf(waiting.body), ben);
    const again = await book(lessonId, ben);

    expect(again.status).toBe(201);
    expect(again.body).toMatchObject({ waitlistPosition: 2 });
    expect(idOf(again.body)).not.toBe(idOf(waiting.body));
  });

  it.each(closed)('answers 409 to a %s lesson', async (_name, fields) => {
    const [ana] = await threeMembers();

    const response = await book(await insertLesson(dataSource, fields), ana);

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'lesson_closed' });
  });

  it('answers 401 when the user of the token no longer exists', async () => {
    const token = await tokens.issue({ id: 4_294_967_295, role: 'MEMBER' });

    const response = await book(await insertLesson(dataSource), { token });

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: 'unauthenticated' });
  });

  it('answers 404 to a lesson that does not exist and 401 without a token', async () => {
    const [ana] = await threeMembers();

    const missing = await book(4_294_967_295, ana);
    const anonymous = await request(app).post('/api/v1/lessons/1/bookings');

    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ code: 'lesson_not_found' });
    expect(anonymous.status).toBe(401);
  });
});

describe('DELETE /bookings/:id', () => {
  it('gives the place to the first person waiting', async () => {
    const [ana, ben, eva] = await threeMembers();
    const lessonId = await insertLesson(dataSource, { capacity: 1 });
    const booking = await book(lessonId, ana);
    await book(lessonId, ben);
    await book(lessonId, eva);

    expect((await cancel(idOf(booking.body), ana)).status).toBe(204);

    expect((await listMine(ana)).body).toMatchObject({ items: [{ status: 'CANCELLED' }] });
    expect((await listMine(ben)).body).toMatchObject({
      items: [{ status: 'CONFIRMED', waitlistPosition: null }],
    });
    expect((await listMine(eva)).body).toMatchObject({
      items: [{ status: 'WAITLISTED', waitlistPosition: 1 }],
    });
  });

  it('moves nobody when the booking was waiting', async () => {
    const [ana, ben, eva] = await threeMembers();
    const lessonId = await insertLesson(dataSource, { capacity: 1 });
    await book(lessonId, ana);
    const waiting = await book(lessonId, ben);
    await book(lessonId, eva);

    await cancel(idOf(waiting.body), ben);

    expect((await listOfLesson(lessonId)).body).toMatchObject({
      items: [
        { user: { id: ana.id }, status: 'CONFIRMED' },
        { user: { id: eva.id }, status: 'WAITLISTED', waitlistPosition: 1 },
      ],
      total: 2,
    });
  });

  it('answers 204 again without giving a second place away', async () => {
    const [ana, ben, eva] = await threeMembers();
    const lessonId = await insertLesson(dataSource, { capacity: 1 });
    const booking = await book(lessonId, ana);
    await book(lessonId, ben);
    await book(lessonId, eva);

    await cancel(idOf(booking.body), ana);

    expect((await cancel(idOf(booking.body), ana)).status).toBe(204);
    expect((await listMine(eva)).body).toMatchObject({ items: [{ status: 'WAITLISTED' }] });
  });

  it('answers 404 to a booking of somebody else, and leaves it as it was', async () => {
    const [ana, ben] = await threeMembers();
    const booking = await book(await insertLesson(dataSource), ana);

    const response = await cancel(idOf(booking.body), ben);

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'booking_not_found' });
    expect((await listMine(ana)).body).toMatchObject({ items: [{ status: 'CONFIRMED' }] });
  });

  it('answers 409 once the lesson has started', async () => {
    const [ana] = await threeMembers();
    const lessonId = await insertLesson(dataSource);
    const booking = await book(lessonId, ana);
    await dataSource.manager.update(Lesson, { id: lessonId }, { startsAt: past });

    const response = await cancel(idOf(booking.body), ana);

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'lesson_closed' });
  });

  it('is allowed in a cancelled lesson, where nobody moves up', async () => {
    const [ana, ben] = await threeMembers();
    const lessonId = await insertLesson(dataSource, { capacity: 1 });
    const booking = await book(lessonId, ana);
    await book(lessonId, ben);
    await dataSource.manager.update(Lesson, { id: lessonId }, { cancelledAt: new Date() });

    expect((await cancel(idOf(booking.body), ana)).status).toBe(204);
    expect((await listMine(ben)).body).toMatchObject({
      items: [{ status: 'WAITLISTED', lesson: { cancelled: true } }],
    });
  });

  it('answers 401 without a token', async () => {
    expect((await request(app).delete('/api/v1/bookings/1')).status).toBe(401);
  });
});

describe('PATCH /lessons/:id with a capacity', () => {
  it('gives the new places to as many people waiting', async () => {
    const people = await insertMembers(dataSource, tokens, 5);
    const lessonId = await insertLesson(dataSource, { capacity: 1 });
    for (const member of people) await book(lessonId, member);

    const response = await changeCapacity(lessonId, 3, adminToken);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ title: 'Yoga', capacity: 3, placesLeft: 0 });
    expect((await listOfLesson(lessonId)).body).toMatchObject({
      items: people.map(({ id }, index) => ({
        user: { id },
        status: index < 3 ? 'CONFIRMED' : 'WAITLISTED',
        waitlistPosition: index < 3 ? null : index - 2,
      })),
    });
  });

  it('goes down to the confirmed bookings and no further', async () => {
    const [ana, ben] = await threeMembers();
    const lessonId = await insertLesson(dataSource);
    await book(lessonId, ana);
    await book(lessonId, ben);

    expect((await changeCapacity(lessonId, 2, adminToken)).body).toMatchObject({ placesLeft: 0 });
    const response = await changeCapacity(lessonId, 1, adminToken);

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'capacity_below_bookings' });
    expect((await dataSource.manager.findOneByOrFail(Lesson, { id: lessonId })).capacity).toBe(2);
  });

  it.each([0, 1001, 1.5])('answers 400 to a capacity of %s', async (capacity) => {
    const response = await changeCapacity(await insertLesson(dataSource), capacity, adminToken);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ errors: [{ field: 'capacity' }] });
  });
});

describe('GET /me/bookings', () => {
  it('lists only mine, newest first and one page at a time', async () => {
    const [ana, ben] = await threeMembers();
    const older = await book(await insertLesson(dataSource), ana);
    const newer = await book(await insertLesson(dataSource), ana);
    await book(await insertLesson(dataSource), ben);

    const pageOne = await listMine(ana, '?pageSize=1');
    const pageTwo = await listMine(ana, '?pageSize=1&page=2');

    expect(pageOne.body).toEqual({ items: [newer.body], page: 1, pageSize: 1, total: 2 });
    expect(pageTwo.body).toEqual({ items: [older.body], page: 2, pageSize: 1, total: 2 });
  });

  it('answers 401 without a token and 400 to a page over 50', async () => {
    const [ana] = await threeMembers();

    expect((await request(app).get('/api/v1/me/bookings')).status).toBe(401);
    expect((await listMine(ana, '?pageSize=51')).status).toBe(400);
  });
});

describe('GET /lessons/:id/bookings', () => {
  it('shows who comes and who waits, without the cancelled ones', async () => {
    const [ana, ben, eva] = await threeMembers();
    const lessonId = await insertLesson(dataSource, { capacity: 1 });
    const gone = await book(lessonId, eva);
    await cancel(idOf(gone.body), eva);
    await book(lessonId, ana);
    await book(lessonId, ben);

    const response = await listOfLesson(lessonId);

    expect(response.body).toEqual({
      items: [
        {
          id: anyNumber,
          status: 'CONFIRMED',
          waitlistPosition: null,
          createdAt: anyString,
          user: { id: ana.id, name: 'Member 1', email: 'member-1@example.test' },
        },
        {
          id: anyNumber,
          status: 'WAITLISTED',
          waitlistPosition: 1,
          createdAt: anyString,
          user: { id: ben.id, name: 'Member 2', email: 'member-2@example.test' },
        },
      ],
      page: 1,
      pageSize: 20,
      total: 2,
    });
  });

  it('keeps the position of the whole waitlist on later pages', async () => {
    const people = await insertMembers(dataSource, tokens, 4);
    const lessonId = await insertLesson(dataSource, { capacity: 1 });
    for (const member of people) await book(lessonId, member);

    const response = await listOfLesson(lessonId, '?pageSize=2&page=2');

    expect(response.body).toMatchObject({
      items: [{ waitlistPosition: 2 }, { waitlistPosition: 3 }],
    });
  });

  it('answers 404 to a lesson that does not exist and 403 to a member', async () => {
    const [ana] = await threeMembers();

    const missing = await listOfLesson(4_294_967_295);
    const member = await listOfLesson(await insertLesson(dataSource), '', ana.token);

    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ code: 'lesson_not_found' });
    expect(member.status).toBe(403);
  });
});
