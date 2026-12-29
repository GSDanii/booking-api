import { randomUUID } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

// Checked when there is no account, so that an unknown email takes as long as a wrong password.
const fakeHash = await hash(randomUUID());

export async function hashPassword(password: string): Promise<string> {
  return await hash(password);
}

export async function passwordMatches(
  passwordHash: string | undefined,
  password: string,
): Promise<boolean> {
  const matches = await verify(passwordHash ?? fakeHash, password);
  return passwordHash !== undefined && matches;
}
