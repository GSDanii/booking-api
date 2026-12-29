import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { createLogger } from '#/config/logger.js';
import { BookingModel } from '#/models/booking.js';
import { Lesson } from '#/models/entities/lesson.js';
import { LessonModel } from '#/models/lesson.js';
import { UserModel } from '#/models/user.js';
import { runCommand } from './run-command.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const LESSONS = [
  { title: 'Yoga', capacity: 12 },
  { title: 'Pilates', capacity: 8 },
  { title: 'Spinning', capacity: 3 },
  { title: 'Boxing', capacity: 10 },
];
const MEMBERS = ['Ana', 'Ben', 'Eva', 'Leo', 'Mia'];

const logger = createLogger('info');

function daysFromNow(days: number): Date {
  const date = new Date(Date.now() + days * DAY_MS);
  date.setUTCHours(18, 0, 0, 0);
  return date;
}

async function seed(dataSource: DataSource): Promise<void> {
  if (await dataSource.manager.existsBy(Lesson, {})) {
    logger.info('There are lessons already: nothing to do');
    return;
  }

  const users = new UserModel(dataSource);
  const lessons = new LessonModel(dataSource);
  const bookings = new BookingModel(dataSource);
  const memberIds: number[] = [];
  for (const name of MEMBERS) {
    // Nobody knows the password: these accounts only fill lessons.
    const account = { name, email: `${randomUUID()}@example.test`, password: randomUUID() };
    memberIds.push((await users.create(account, 'MEMBER')).id);
  }
  for (const [index, { title, capacity }] of LESSONS.entries()) {
    const startsAt = daysFromNow(index + 1);
    const { lesson } = await lessons.create({ title, capacity, startsAt, durationMinutes: 60 });
    for (const memberId of memberIds) await bookings.book(lesson.id, memberId);
  }
  logger.info({ lessons: LESSONS.length, members: MEMBERS.length }, 'Example data created');
}

await runCommand(logger, 'Example data not created', seed);
