import type { LessonWithPlaces } from '#/models/lesson.js';

export function lessonView({ lesson, placesLeft }: LessonWithPlaces) {
  const { id, title, startsAt, durationMinutes, capacity, cancelledAt } = lesson;
  return {
    id,
    title,
    startsAt,
    durationMinutes,
    capacity,
    placesLeft,
    cancelled: cancelledAt !== null,
  };
}
