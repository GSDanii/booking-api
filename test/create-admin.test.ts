import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createTestDataSource, emptyTables, testDatabase } from './database.js';

const run = promisify(execFile);
const dataSource = createTestDataSource();
const password = 'correct horse battery';
const failure = z.object({ stdout: z.string(), stderr: z.string() });

const admin = {
  ADMIN_EMAIL: 'Admin@example.test',
  ADMIN_NAME: 'Admin',
  ADMIN_PASSWORD: password,
};

async function createAdmin(variables: Record<string, string>) {
  const env = {
    PATH: process.env.PATH,
    ...testDatabase,
    DB_PORT: String(testDatabase.DB_PORT),
    ...variables,
  };
  try {
    const { stdout, stderr } = await run(
      process.execPath,
      ['--conditions=source', '--import', 'tsx', 'src/commands/create-admin.ts'],
      { env },
    );
    return { failed: false, output: stdout + stderr };
  } catch (error) {
    const { stdout, stderr } = failure.parse(error);
    return { failed: true, output: stdout + stderr };
  }
}

async function storedUsers(): Promise<object[]> {
  return await dataSource.query('SELECT email, name, role, password_hash FROM users');
}

beforeAll(async () => {
  await dataSource.initialize();
});
afterAll(async () => {
  await dataSource.destroy();
});
beforeEach(async () => {
  await emptyTables(dataSource);
});

describe('create-admin', () => {
  it('creates an admin without printing the password or its hash', async () => {
    const { failed, output } = await createAdmin(admin);

    expect(failed).toBe(false);
    expect(output).toContain('Admin created');
    expect(output).not.toContain(password);
    expect(output).not.toContain('argon2');
    expect(await storedUsers()).toMatchObject([{ email: 'admin@example.test', role: 'ADMIN' }]);
  });

  it('fails and changes nothing when the email exists', async () => {
    await createAdmin(admin);
    const before = await storedUsers();

    const { failed, output } = await createAdmin({ ...admin, ADMIN_NAME: 'Other' });

    expect(failed).toBe(true);
    expect(output).toContain('Email already registered');
    expect(output).not.toContain(password);
    expect(output).not.toContain('argon2');
    expect(await storedUsers()).toEqual(before);
  });

  it('fails without a password', async () => {
    const { failed, output } = await createAdmin({
      ADMIN_EMAIL: admin.ADMIN_EMAIL,
      ADMIN_NAME: admin.ADMIN_NAME,
    });

    expect(failed).toBe(true);
    expect(output).toContain('"field":"password"');
    expect(await storedUsers()).toEqual([]);
  });

  it('does not print a password that is too short', async () => {
    const { failed, output } = await createAdmin({ ...admin, ADMIN_PASSWORD: 'short-one' });

    expect(failed).toBe(true);
    expect(output).not.toContain('short-one');
  });
}, 30_000);
