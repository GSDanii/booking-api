import { z } from 'zod';
import { pageFields, zonedDateTime } from './fields.js';

const title = z.string().trim().min(1).max(120);
const capacity = z.int().min(1).max(1000);

export const createLessonSchema = z.object({
  title,
  // MySQL would round the milliseconds, possibly into the next second.
  startsAt: zonedDateTime.transform((date) => new Date(Math.floor(date.getTime() / 1000) * 1000)),
  durationMinutes: z.int().min(1).max(1440),
  capacity,
});

export const updateLessonSchema = z
  .object({ title: title.optional(), capacity: capacity.optional() })
  .refine((changes) => changes.title !== undefined || changes.capacity !== undefined, {
    error: 'Send a title or a capacity',
  });

export const listLessonsSchema = z
  .object({ from: zonedDateTime.optional(), to: zonedDateTime.optional(), ...pageFields })
  .refine(({ from, to }) => !from || !to || to >= from, {
    path: ['to'],
    error: 'Must not be before from',
  });
