import { Between, IsNull, MoreThanOrEqual, type DataSource, type EntityManager } from 'typeorm';
import { AppError } from '#/errors/app-error.js';
import { Booking } from '#/models/entities/booking.js';
import { Lesson } from '#/models/entities/lesson.js';
import {
  countConfirmed,
  giveFreePlacesToWaitlist,
  hasStarted,
  lessonClosed,
  lessonNotFound,
  lockLesson,
} from './places.js';
import { readSnapshot } from './read-snapshot.js';

export interface NewLesson {
  title: string;
  startsAt: Date;
  durationMinutes: number;
  capacity: number;
}

export interface LessonChanges {
  title?: string | undefined;
  capacity?: number | undefined;
}

export interface LessonFilter {
  from?: Date | undefined;
  to?: Date | undefined;
  page: number;
  pageSize: number;
}

export interface LessonWithPlaces {
  lesson: Lesson;
  placesLeft: number;
}

// One grouped query for the whole page.
async function withPlaces(manager: EntityManager, lessons: Lesson[]): Promise<LessonWithPlaces[]> {
  if (lessons.length === 0) return [];

  const rows = await manager
    .createQueryBuilder(Booking, 'booking')
    .select('booking.lessonId', 'lessonId')
    .addSelect('COUNT(*)', 'total')
    .where('booking.lessonId IN (:...ids)', { ids: lessons.map(({ id }) => id) })
    .andWhere("booking.status = 'CONFIRMED'")
    .groupBy('booking.lessonId')
    .getRawMany<{ lessonId: number; total: string }>();
  const taken = new Map(rows.map(({ lessonId, total }) => [lessonId, Number(total)]));

  return lessons.map((lesson) => ({
    lesson,
    placesLeft: lesson.capacity - (taken.get(lesson.id) ?? 0),
  }));
}

async function withItsPlaces(manager: EntityManager, lesson: Lesson): Promise<LessonWithPlaces> {
  return { lesson, placesLeft: lesson.capacity - (await countConfirmed(manager, lesson.id)) };
}

export class LessonModel {
  constructor(private readonly dataSource: DataSource) {}

  async create(data: NewLesson): Promise<LessonWithPlaces> {
    const { manager } = this.dataSource;
    const lesson = manager.create(Lesson, { ...data, cancelledAt: null });
    if (hasStarted(lesson)) {
      throw new AppError(422, 'lesson_in_the_past', 'A lesson must start in the future');
    }
    await manager.insert(Lesson, lesson);
    return { lesson, placesLeft: lesson.capacity };
  }

  async list({ from = new Date(), to, page, pageSize }: LessonFilter) {
    return await readSnapshot(this.dataSource, async (manager) => {
      const [lessons, total] = await manager.findAndCount(Lesson, {
        where: { cancelledAt: IsNull(), startsAt: to ? Between(from, to) : MoreThanOrEqual(from) },
        order: { startsAt: 'ASC', id: 'ASC' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
      return { items: await withPlaces(manager, lessons), total };
    });
  }

  async get(id: number): Promise<LessonWithPlaces> {
    return await readSnapshot(this.dataSource, async (manager) => {
      const lesson = await manager.findOneBy(Lesson, { id });
      if (!lesson) throw lessonNotFound();
      return await withItsPlaces(manager, lesson);
    });
  }

  async update(id: number, changes: LessonChanges): Promise<LessonWithPlaces> {
    return await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const lesson = await lockLesson(manager, id);
      if (lesson.cancelledAt || hasStarted(lesson)) throw lessonClosed();

      const { title = lesson.title, capacity = lesson.capacity } = changes;
      if (capacity < (await countConfirmed(manager, id))) {
        throw new AppError(409, 'capacity_below_bookings', 'More places are already booked');
      }
      await manager.update(Lesson, { id }, { title, capacity });

      const updated = Object.assign(lesson, { title, capacity });
      await giveFreePlacesToWaitlist(manager, updated);
      return await withItsPlaces(manager, updated);
    });
  }

  async cancel(id: number): Promise<void> {
    await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const lesson = await lockLesson(manager, id);
      if (lesson.cancelledAt) return;
      if (hasStarted(lesson)) throw lessonClosed();
      await manager.update(Lesson, { id }, { cancelledAt: new Date() });
    });
  }
}
