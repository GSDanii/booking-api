import type { BookingWithPosition } from '#/models/booking.js';

export function bookingView({ booking, waitlistPosition }: BookingWithPosition) {
  const { id, status, createdAt, lesson } = booking;
  return {
    id,
    status,
    waitlistPosition,
    createdAt,
    lesson: {
      id: lesson.id,
      title: lesson.title,
      startsAt: lesson.startsAt,
      cancelled: lesson.cancelledAt !== null,
    },
  };
}

// For whoever runs the lesson: who comes and who waits.
export function attendeeView({ booking, waitlistPosition }: BookingWithPosition) {
  const { id, status, createdAt, user } = booking;
  return {
    id,
    status,
    waitlistPosition,
    createdAt,
    user: { id: user.id, name: user.name, email: user.email },
  };
}
