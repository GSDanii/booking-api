import type { z } from 'zod';
import { validationFailed } from '#/errors/app-error.js';

export function parse<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  throw validationFailed(
    result.error.issues.map(({ path, message }) => ({ field: path.join('.') || 'body', message })),
  );
}
