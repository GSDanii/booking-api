import { z } from 'zod';

const MAX_ID = 4_294_967_295;
const EARLIEST_DATE = Date.UTC(1000, 0, 1);
const LATEST_DATE = Date.UTC(2100, 0, 1);

// Only plain digits: coercion alone would also take "1e3" or "0x10".
const positiveInteger = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().min(1).max(MAX_ID));

export const idParams = z.object({ id: positiveInteger });

export const pageFields = {
  page: positiveInteger.default(1),
  pageSize: positiveInteger.pipe(z.number().max(50)).default(20),
};

export const pageQuery = z.object(pageFields);

// The range is what a DATETIME column can hold, cut at 2100.
export const zonedDateTime = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value))
  .refine((date) => date.getTime() >= EARLIEST_DATE && date.getTime() < LATEST_DATE, {
    error: 'Date out of range',
  });
