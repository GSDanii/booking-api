import { setTimeout as sleep } from 'node:timers/promises';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '#/app.js';
import { createLogger } from '#/config/logger.js';
import { AccessTokens } from '#/models/access-token.js';
import { Booking, type BookingStatus } from '#/models/entities/booking.js';
import { Lesson } from '#/models/entities/lesson.js';
import { User } from '#/models/entities/user.js';
import { anyNumber, idOf, testConfig } from './app.js';
import { createTestDataSource, emptyTables } from './database.js';
import { insertLesson } from './records.js';

const dataSource = createTestDataSource();
const app = createApp({ ...testConfig, dataSource, logger: createLogger('silent') });
const tokens = new AccessTokens(testConfig.jwtSecret);

let adminToken: string;
let memberToken: string;

const yoga = {
  title: 'Yoga',
  startsAt: '2030-05-01T10:00:00Z',
  durationMinutes: 60,
  capacity: 10,
};

function get(path = '') {
  return request(app).get(`/api/v1/lessons${path}`);
}

function post(body: object, token = adminToken) {
  return request(app).post('/api/v1/lessons').auth(token, { type: 'bearer' }).send(body);
}

function rename(id: number | string, body: object, token = adminToken) {
  return request(app)
    .patch(`/api/v1/lessons/${String(id)}`)
    .auth(token, { type: 'bearer' })
    .send(body);
}

function cancel(id: number | string, token = adminToken) {
  return request(app)
    .post(`/api/v1/lessons/${String(id)}/cancel`)
    .auth(token, { type: 'bearer' });
}

async function insertBookings(lessonId: number, statuses: BookingStatus[]): Promise<void> {
  for (const [index, status] of statuses.entries()) {
    const email = `member-${String(lessonId)}-${String(index)}@example.test`;
    const user = dataSource.manager.create(User, { email, name: 'M', passwordHash: 'x' });
    await dataSource.manager.insert(User, user);
    await dataSource.manager.insert(Booking, { lessonId, userId: user.id, status });
  }
}

function storedLesson(id: number): Promise<Lesson> {
  return dataSource.manager.findOneByOrFail(Lesson, { id });
}

const past = new Date('2020-01-01T10:00:00Z');

beforeAll(async () => {
  await dataSource.initialize();
  adminToken = await tokens.issue({ id: 1, role: 'ADMIN' });
  memberToken = await tokens.issue({ id: 2, role: 'MEMBER' });
});
afterAll(async () => {
  await dataSource.destroy();
});
beforeEach(async () => {
  await emptyTables(dataSource);
});

describe('POST /lessons', () => {
  it('creates a lesson, without the milliseconds, with every place free', async () => {
    const response = await post({ ...yoga, startsAt: '2030-05-01T12:00:00.900+02:00' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: anyNumber,
      title: 'Yoga',
      startsAt: '2030-05-01T10:00:00.000Z',
      durationMinutes: 60,
      capacity: 10,
      placesLeft: 10,
      cancelled: false,
    });
    expect((await get(`/${String(idOf(response.body))}`)).body).toEqual(response.body);
  });

  it('answers 422 to a lesson that does not start in the future', async () => {
    const response = await post({ ...yoga, startsAt: past.toISOString() });

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'lesson_in_the_past' });
  });

  it.each([
    ['title', ''],
    ['title', 'a'.repeat(121)],
    ['startsAt', '2030-05-01T10:00:00'],
    ['startsAt', '2030-02-30T10:00:00Z'],
    ['startsAt', '2100-01-01T00:00:00Z'],
    ['durationMinutes', 0],
    ['durationMinutes', 1441],
    ['capacity', 0],
    ['capacity', 1001],
    ['capacity', 1.5],
  ])('answers 400 to %s "%s"', async (field, value) => {
    const response = await post({ ...yoga, [field]: value });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'validation_failed', errors: [{ field }] });
  });

  it('answers 401 without a token and 403 to a member', async () => {
    const anonymous = await request(app).post('/api/v1/lessons').send(yoga);
    const member = await post(yoga, memberToken);

    expect(anonymous.status).toBe(401);
    expect(anonymous.body).toMatchObject({ code: 'unauthenticated' });
    expect(member.status).toBe(403);
    expect(member.body).toMatchObject({ code: 'forbidden' });
  });
});

describe('GET /lessons', () => {
  it('lists upcoming lessons by start and id, one page at a time', async () => {
    const later = await insertLesson(dataSource, { startsAt: new Date('2030-06-01T10:00:00Z') });
    const first = await insertLesson(dataSource);
    const tied = await insertLesson(dataSource);
    await insertLesson(dataSource, { startsAt: past });
    await insertLesson(dataSource, { cancelledAt: new Date() });

    const pageOne = await get('?pageSize=2');
    const pageTwo = await get('?pageSize=2&page=2');

    expect(pageOne.body).toMatchObject({
      items: [{ id: first }, { id: tied }],
      page: 1,
      pageSize: 2,
      total: 3,
    });
    expect(pageTwo.body).toMatchObject({ items: [{ id: later }], page: 2, total: 3 });
  });

  it('answers 20 per page by default', async () => {
    expect((await get()).body).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });
  });

  it('filters between from and to, both included', async () => {
    const old = await insertLesson(dataSource, { startsAt: past });
    const next = await insertLesson(dataSource);
    await insertLesson(dataSource, { startsAt: new Date('2030-06-01T10:00:00Z') });

    const response = await get(`?from=2020-01-01T11:00:00%2B01:00&to=${yoga.startsAt}`);

    expect(response.body).toMatchObject({ items: [{ id: old }, { id: next }], total: 2 });
  });

  it('counts only confirmed bookings as taken places', async () => {
    const busy = await insertLesson(dataSource);
    const empty = await insertLesson(dataSource);
    await insertBookings(busy, ['CONFIRMED', 'CONFIRMED', 'WAITLISTED', 'CANCELLED']);

    const response = await get();

    expect(response.body).toMatchObject({
      items: [
        { id: busy, placesLeft: 8 },
        { id: empty, placesLeft: 10 },
      ],
    });
    expect((await get(`/${String(busy)}`)).body).toMatchObject({ placesLeft: 8 });
  });

  it.each([
    'page=0',
    'page=1e3',
    'pageSize=51',
    'page=1&page=2',
    'from=2030-01-01',
    'from=2030-01-01T10:00:00',
    'from=2030-02-01T00:00:00Z&to=2030-01-01T00:00:00Z',
  ])('answers 400 to %s', async (query) => {
    const response = await get(`?${query}`);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'validation_failed' });
  });
});

describe('GET /lessons/:id', () => {
  it('shows a cancelled lesson', async () => {
    const id = await insertLesson(dataSource, { cancelledAt: new Date() });

    const response = await get(`/${String(id)}`);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id, cancelled: true });
  });

  it('answers 404 to a lesson that does not exist', async () => {
    const response = await get('/4294967295');

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'lesson_not_found' });
  });

  it.each(['0', '-1', '1.5', 'abc', '4294967296'])('answers 400 to the id %s', async (id) => {
    const response = await get(`/${id}`);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'validation_failed' });
  });
});

describe('PATCH /lessons/:id', () => {
  it('changes the title and nothing else', async () => {
    const id = await insertLesson(dataSource);
    await insertBookings(id, ['CONFIRMED']);

    const response = await rename(id, { title: 'Pilates', startsAt: '2031-01-01T10:00:00Z' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      title: 'Pilates',
      startsAt: '2030-05-01T10:00:00.000Z',
      placesLeft: 9,
    });
    expect((await storedLesson(id)).title).toBe('Pilates');
  });

  it.each([
    ['cancelled', { cancelledAt: new Date() }],
    ['started', { startsAt: past }],
  ])('answers 409 to a %s lesson', async (_name, fields) => {
    const id = await insertLesson(dataSource, fields);

    const response = await rename(id, { title: 'Pilates' });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'lesson_closed' });
    expect((await storedLesson(id)).title).toBe('Yoga');
  });

  it('answers 400 without a title', async () => {
    const response = await rename(await insertLesson(dataSource), {});

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'validation_failed' });
  });

  it('answers 404 to a lesson that does not exist', async () => {
    const response = await rename(1, { title: 'Pilates' });

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'lesson_not_found' });
  });

  it('answers 403 to a member', async () => {
    const response = await rename(
      await insertLesson(dataSource),
      { title: 'Pilates' },
      memberToken,
    );

    expect(response.status).toBe(403);
  });
});

describe('POST /lessons/:id/cancel', () => {
  it('cancels once and answers 204 again without moving the date', async () => {
    const id = await insertLesson(dataSource);

    expect((await cancel(id)).status).toBe(204);
    const { cancelledAt } = await storedLesson(id);
    await sleep(1100);
    expect((await cancel(id)).status).toBe(204);

    expect(cancelledAt).not.toBeNull();
    expect((await storedLesson(id)).cancelledAt).toEqual(cancelledAt);
    expect((await get()).body).toMatchObject({ total: 0 });
  });

  it('answers 204 to a cancelled lesson that would have started', async () => {
    const id = await insertLesson(dataSource, { startsAt: past, cancelledAt: past });

    expect((await cancel(id)).status).toBe(204);
  });

  it('answers 409 to a lesson that has started', async () => {
    const id = await insertLesson(dataSource, { startsAt: past });

    const response = await cancel(id);

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'lesson_closed' });
  });

  it('looks at the clock once it holds the lock on the lesson', async () => {
    const id = await insertLesson(dataSource, { startsAt: new Date(Date.now() + 2000) });
    const holder = dataSource.createQueryRunner();
    await holder.startTransaction();
    await holder.query('SELECT id FROM lessons WHERE id = ? FOR UPDATE', [id]);

    // A Supertest request is only sent once something waits for it.
    const pending = Promise.resolve(cancel(id));
    await sleep(3000);
    await holder.commitTransaction();
    await holder.release();

    expect((await pending).status).toBe(409);
  }, 15_000);

  it('answers 404 to a lesson that does not exist', async () => {
    const response = await cancel(1);

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'lesson_not_found' });
  });

  it('answers 403 to a member', async () => {
    const response = await cancel(await insertLesson(dataSource), memberToken);

    expect(response.status).toBe(403);
  });
});
