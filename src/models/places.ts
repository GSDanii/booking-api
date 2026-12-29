import type { EntityManager } from 'typeorm';
import { AppError } from '#/errors/app-error.js';
import { Booking } from '#/models/entities/booking.js';
import { Lesson } from '#/models/entities/lesson.js';

export function lessonNotFound(): AppError {
  return new AppError(404, 'lesson_not_found', 'Lesson not found');
}

export function lessonClosed(): AppError {
  return new AppError(409, 'lesson_closed', 'Lesson is cancelled or has already started');
}

export function hasStarted(lesson: Lesson): boolean {
  return lesson.startsAt <= new Date();
}

// Every change to a lesson or its bookings starts here, inside a READ COMMITTED transaction.
// Whoever holds the lock is the only one moving places of that lesson until the transaction ends.
export async function lockLesson(manager: EntityManager, id: number): Promise<Lesson> {
  const lesson = await manager
    .createQueryBuilder(Lesson, 'lesson')
    .setLock('pessimistic_write')
    .where('lesson.id = :id', { id })
    .getOne();
  if (!lesson) throw lessonNotFound();
  return lesson;
}

export async function countConfirmed(manager: EntityManager, lessonId: number): Promise<number> {
  return await manager.countBy(Booking, { lessonId, status: 'CONFIRMED' });
}

// Needs the lock on the lesson.
export async function giveFreePlacesToWaitlist(
  manager: EntityManager,
  { id: lessonId, capacity }: Lesson,
): Promise<void> {
  const free = capacity - (await countConfirmed(manager, lessonId));
  if (free <= 0) return;

  const next = await manager.find(Booking, {
    select: { id: true },
    where: { lessonId, status: 'WAITLISTED' },
    order: { id: 'ASC' },
    take: free,
  });
  if (next.length === 0) return;
  await manager.update(
    Booking,
    next.map(({ id }) => id),
    { status: 'CONFIRMED' },
  );
}
