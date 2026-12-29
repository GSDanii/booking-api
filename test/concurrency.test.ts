import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '#/app.js';
import { createLogger } from '#/config/logger.js';
import { AccessTokens } from '#/models/access-token.js';
import { Booking } from '#/models/entities/booking.js';
import { Lesson } from '#/models/entities/lesson.js';
import { testConfig } from './app.js';
import { createTestDataSource, emptyTables } from './database.js';
import { insertLesson, insertMembers, type Member } from './records.js';
import { bookingRequests } from './requests.js';

const dataSource = createTestDataSource();
const app = createApp({ ...testConfig, dataSource, logger: createLogger('silent') });
const { book, cancel, changeCapacity } = bookingRequests(app);
const tokens = new AccessTokens(testConfig.jwtSecret);

let adminToken: string;

const bookingBody = z.object({
  id: z.number(),
  status: z.enum(['CONFIRMED', 'WAITLISTED', 'CANCELLED']),
  waitlistPosition: z.number().nullable(),
});

async function bookAll(lessonId: number, people: Member[]) {
  const responses = await Promise.all(people.map((member) => book(lessonId, member)));
  return responses.map(({ status, body }) => ({ status, booking: bookingBody.parse(body) }));
}

async function activeBookings(lessonId: number): Promise<Booking[]> {
  return await dataSource.manager.find(Booking, {
    where: { lessonId, active: 1 },
    order: { id: 'ASC' },
  });
}

function idsWith(status: Booking['status'], bookings: Booking[]): number[] {
  return bookings.filter((booking) => booking.status === status).map(({ id }) => id);
}

function times<Item>(count: number, create: (index: number) => Item): Item[] {
  return Array.from({ length: count }, (_, index) => create(index));
}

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

describe('many requests at once', () => {
  it('never sells a place twice: 50 people and 10 places', async () => {
    const people = await insertMembers(dataSource, tokens, 50);
    const lessonId = await insertLesson(dataSource, { capacity: 10 });

    const answers = await bookAll(lessonId, people);

    expect(answers.map(({ status }) => status)).toEqual(times(50, () => 201));
    const bookings = await activeBookings(lessonId);
    expect(idsWith('CONFIRMED', bookings)).toHaveLength(10);
    expect(idsWith('WAITLISTED', bookings)).toHaveLength(40);
    const positions = answers
      .flatMap(({ booking }) => booking.waitlistPosition ?? [])
      .sort((a, b) => a - b);
    expect(positions).toEqual(times(40, (index) => index + 1));
  });

  it('keeps one booking when the same person asks 20 times', async () => {
    const [member] = await insertMembers(dataSource, tokens, 1);
    if (!member) throw new Error('The member was not created');
    const lessonId = await insertLesson(dataSource);

    const answers = await bookAll(
      lessonId,
      times(20, () => member),
    );

    expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(answers.filter(({ status }) => status === 200)).toHaveLength(19);
    expect(new Set(answers.map(({ booking }) => booking.id)).size).toBe(1);
    expect(await activeBookings(lessonId)).toHaveLength(1);
  });

  it('moves up the first 10 of 15 waiting when 10 people cancel', async () => {
    const people = await insertMembers(dataSource, tokens, 25);
    const lessonId = await insertLesson(dataSource, { capacity: 10 });
    await bookAll(lessonId, people);
    const before = await activeBookings(lessonId);
    const tokenOf = new Map(people.map((member) => [member.id, member]));

    const cancellations = before.flatMap(({ id, status, userId }) => {
      const member = tokenOf.get(userId);
      return status === 'CONFIRMED' && member ? [cancel(id, member)] : [];
    });
    const responses = await Promise.all(cancellations);

    expect(responses.map(({ status }) => status)).toEqual(times(10, () => 204));
    const after = await activeBookings(lessonId);
    const waited = idsWith('WAITLISTED', before);
    expect(idsWith('CONFIRMED', after)).toEqual(waited.slice(0, 10));
    expect(idsWith('WAITLISTED', after)).toEqual(waited.slice(10));
  });

  it('keeps the places right while people book, cancel and the capacity changes', async () => {
    const people = await insertMembers(dataSource, tokens, 30);
    const lessonId = await insertLesson(dataSource, { capacity: 5 });
    const tokenOf = new Map(people.map((member) => [member.id, member]));

    for (let round = 0; round < 6; round += 1) {
      const current = await activeBookings(lessonId);
      const responses = await Promise.all([
        ...people
          .filter(({ id }) => (id + round) % 2 === 0)
          .map((member) => book(lessonId, member)),
        ...current.flatMap(({ id, userId }) => {
          const member = tokenOf.get(userId);
          return (id + round) % 3 === 0 && member ? [cancel(id, member)] : [];
        }),
        ...[4, 9, 6].map((capacity) =>
          changeCapacity(lessonId, capacity + (round % 3), adminToken),
        ),
      ]);

      // 409: a capacity below the bookings there were at that moment.
      expect([200, 201, 204, 409]).toEqual(
        expect.arrayContaining([...new Set(responses.map(({ status }) => status))]),
      );
      const { capacity } = await dataSource.manager.findOneByOrFail(Lesson, { id: lessonId });
      const bookings = await activeBookings(lessonId);
      const confirmed = idsWith('CONFIRMED', bookings).length;
      expect(confirmed).toBeLessThanOrEqual(capacity);
      if (confirmed < capacity) expect(idsWith('WAITLISTED', bookings)).toEqual([]);
    }
  });
});
