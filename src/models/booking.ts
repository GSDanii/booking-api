import type { DataSource, EntityManager } from 'typeorm';
import { AppError, unauthenticated } from '#/errors/app-error.js';
import { Booking } from '#/models/entities/booking.js';
import { Lesson } from '#/models/entities/lesson.js';
import { hasErrorCode } from './database-error.js';
import {
  countConfirmed,
  giveFreePlacesToWaitlist,
  hasStarted,
  lessonClosed,
  lessonNotFound,
  lockLesson,
} from './places.js';
import { readSnapshot } from './read-snapshot.js';

export interface BookingWithPosition {
  booking: Booking;
  // From 1, or null when the booking is not waiting.
  waitlistPosition: number | null;
}

interface PageRequest {
  page: number;
  pageSize: number;
}

// One query for all of them: each waiting booking counts those of its lesson up to itself.
async function withPositions(
  manager: EntityManager,
  bookings: Booking[],
): Promise<BookingWithPosition[]> {
  const waiting = bookings.filter(({ status }) => status === 'WAITLISTED').map(({ id }) => id);
  if (waiting.length === 0) {
    return bookings.map((booking) => ({ booking, waitlistPosition: null }));
  }

  const rows = await manager
    .createQueryBuilder(Booking, 'booking')
    .innerJoin(
      Booking,
      'ahead',
      "ahead.lessonId = booking.lessonId AND ahead.status = 'WAITLISTED' AND ahead.id <= booking.id",
    )
    .select('booking.id', 'id')
    .addSelect('COUNT(*)', 'position')
    .where('booking.id IN (:...waiting)', { waiting })
    .groupBy('booking.id')
    .getRawMany<{ id: number; position: string }>();
  const positions = new Map(rows.map(({ id, position }) => [id, Number(position)]));

  return bookings.map((booking) => ({
    booking,
    waitlistPosition: positions.get(booking.id) ?? null,
  }));
}

export class BookingModel {
  constructor(private readonly dataSource: DataSource) {}

  // Asking again for the same lesson returns the booking there already is.
  async book(lessonId: number, userId: number) {
    return await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const lesson = await lockLesson(manager, lessonId);
      if (lesson.cancelledAt || hasStarted(lesson)) throw lessonClosed();

      const existing = await manager.findOneBy(Booking, { lessonId, userId, active: 1 });
      const booking = existing ?? (await this.insert(manager, lesson, userId));
      booking.lesson = lesson;

      const [result = { booking, waitlistPosition: null }] = await withPositions(manager, [
        booking,
      ]);
      return { ...result, created: existing === null };
    });
  }

  async cancel(id: number, userId: number): Promise<void> {
    await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const { lessonId } = await this.getOwn(manager, id, userId);
      const lesson = await lockLesson(manager, lessonId);
      // Read again: it may have changed while waiting for the lock.
      const { status } = await this.getOwn(manager, id, userId);
      if (status === 'CANCELLED') return;
      if (!lesson.cancelledAt && hasStarted(lesson)) throw lessonClosed();

      await manager.update(Booking, { id }, { status: 'CANCELLED', cancelledAt: new Date() });
      if (!lesson.cancelledAt) await giveFreePlacesToWaitlist(manager, lesson);
    });
  }

  async listOfUser(userId: number, { page, pageSize }: PageRequest) {
    return await readSnapshot(this.dataSource, async (manager) => {
      const [bookings, total] = await manager.findAndCount(Booking, {
        where: { userId },
        relations: { lesson: true },
        order: { id: 'DESC' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
      return { items: await withPositions(manager, bookings), total };
    });
  }

  async listOfLesson(lessonId: number, { page, pageSize }: PageRequest) {
    return await readSnapshot(this.dataSource, async (manager) => {
      if (!(await manager.existsBy(Lesson, { id: lessonId }))) throw lessonNotFound();

      const [bookings, total] = await manager.findAndCount(Booking, {
        where: { lessonId, active: 1 },
        relations: { user: true },
        // MySQL sorts an ENUM by the order of its values: confirmed first, then waiting.
        order: { status: 'ASC', id: 'ASC' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
      return { items: await withPositions(manager, bookings), total };
    });
  }

  private async insert(manager: EntityManager, lesson: Lesson, userId: number): Promise<Booking> {
    const isFull = (await countConfirmed(manager, lesson.id)) >= lesson.capacity;
    const booking = manager.create(Booking, {
      lessonId: lesson.id,
      userId,
      status: isFull ? 'WAITLISTED' : 'CONFIRMED',
    });
    try {
      await manager.insert(Booking, booking);
    } catch (error) {
      // The lesson is locked, so the missing row is the user of the token.
      if (hasErrorCode(error, 'ER_NO_REFERENCED_ROW_2')) throw unauthenticated();
      throw error;
    }
    return booking;
  }

  private async getOwn(manager: EntityManager, id: number, userId: number): Promise<Booking> {
    const booking = await manager.findOneBy(Booking, { id, userId });
    if (!booking) throw new AppError(404, 'booking_not_found', 'Booking not found');
    return booking;
  }
}
