import { expect } from 'vitest';
import { z } from 'zod';

// What createApp needs and most tests do not care about. The limit is high so it stays out of the way.
export const testConfig = {
  jwtSecret: 'test-secret-with-at-least-32-characters',
  authRateLimit: 1000,
};

export const anyNumber: unknown = expect.any(Number);
export const anyString: unknown = expect.any(String);

export function accessTokenOf(body: unknown): string {
  return z.object({ accessToken: z.string() }).parse(body).accessToken;
}

export function idOf(body: unknown): number {
  return z.object({ id: z.number() }).parse(body).id;
}
