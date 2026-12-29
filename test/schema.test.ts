import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDataSource } from './database.js';

const dataSource = createTestDataSource();

async function book(status: 'CONFIRMED' | 'WAITLISTED' | 'CANCELLED'): Promise<void> {
  await dataSource.query(
    `INSERT INTO bookings (lesson_id, user_id, status)
     SELECT lessons.id, users.id, ? FROM lessons, users
     WHERE lessons.title = 'Schema' AND users.email = 'schema@example.test'`,
    [status],
  );
}

async function createLesson(capacity: number, duration: number): Promise<void> {
  await dataSource.query(
    `INSERT INTO lessons (title, starts_at, duration_minutes, capacity)
     VALUES ('Schema', '2030-01-01 10:00:00', ?, ?)`,
    [duration, capacity],
  );
}

beforeAll(async () => {
  await dataSource.initialize();
  await dataSource.query(
    "INSERT INTO users (email, name, password_hash) VALUES ('schema@example.test', 'Schema', 'x')",
  );
  await createLesson(10, 60);
});
afterAll(async () => {
  await dataSource.destroy();
});

describe('schema', () => {
  it('keeps any number of cancelled bookings and a single active one', async () => {
    await book('CANCELLED');
    await book('CANCELLED');
    await book('CONFIRMED');

    await expect(book('CONFIRMED')).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
    await expect(book('WAITLISTED')).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  });

  it.each([
    ['capacity', 0, 60],
    ['duration', 10, 0],
  ])('rejects a lesson with %s 0', async (_name, capacity, duration) => {
    await expect(createLesson(capacity, duration)).rejects.toMatchObject({
      code: 'ER_CHECK_CONSTRAINT_VIOLATED',
    });
  });
});
