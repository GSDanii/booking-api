import { randomUUID } from 'node:crypto';
import { In, type DataSource } from 'typeorm';
import { loadEnv } from '#/config/env.js';
import { createLogger } from '#/config/logger.js';
import { AccessTokens } from '#/models/access-token.js';
import { Booking } from '#/models/entities/booking.js';
import { Lesson } from '#/models/entities/lesson.js';
import { User } from '#/models/entities/user.js';
import { runCommand } from './run-command.js';

const PEOPLE = 100;
const PLACES = 10;
const HOUR_MS = 60 * 60 * 1000;

async function createPeople({ manager }: DataSource): Promise<number[]> {
  const users = Array.from({ length: PEOPLE }, () =>
    // Not a valid hash, so nobody can sign in with these accounts.
    manager.create(User, { email: `${randomUUID()}@example.test`, name: 'Rush', passwordHash: '' }),
  );
  await manager.insert(User, users);
  return users.map(({ id }) => id);
}

async function createLesson({ manager }: DataSource): Promise<number> {
  const lesson = manager.create(Lesson, {
    title: 'Rush',
    startsAt: new Date(Date.now() + HOUR_MS),
    durationMinutes: 60,
    capacity: PLACES,
  });
  await manager.insert(Lesson, lesson);
  return lesson.id;
}

async function sendAll(lessonId: number, userIds: number[]): Promise<number[]> {
  const env = loadEnv(process.env);
  const tokens = new AccessTokens(env.JWT_SECRET);
  const url = `http://127.0.0.1:${String(env.PORT)}/api/v1/lessons/${String(lessonId)}/bookings`;
  const headers = await Promise.all(
    userIds.map(async (id) => ({
      Authorization: `Bearer ${await tokens.issue({ id, role: 'MEMBER' })}`,
    })),
  );
  const responses = await Promise.all(
    headers.map((header) => fetch(url, { method: 'POST', headers: header })),
  );
  return responses.map(({ status }) => status);
}

async function rush(dataSource: DataSource): Promise<void> {
  const { manager } = dataSource;
  const userIds = await createPeople(dataSource);
  const lessonId = await createLesson(dataSource);
  try {
    const startedAt = performance.now();
    const statuses = await sendAll(lessonId, userIds);
    const elapsed = Math.round(performance.now() - startedAt);
    const confirmed = await manager.countBy(Booking, { lessonId, status: 'CONFIRMED' });
    const waiting = await manager.countBy(Booking, { lessonId, status: 'WAITLISTED' });

    console.table({
      'requests at once': PEOPLE,
      'answered 201': statuses.filter((status) => status === 201).length,
      places: PLACES,
      confirmed,
      waiting,
      milliseconds: elapsed,
    });
    if (confirmed !== PLACES || waiting !== PEOPLE - PLACES) process.exitCode = 1;
  } finally {
    await manager.delete(Booking, { lessonId });
    await manager.delete(Lesson, { id: lessonId });
    await manager.delete(User, { id: In(userIds) });
  }
}

await runCommand(createLogger('info'), 'Rush failed: is the API running?', rush);
