import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestDataSource } from './database.js';

const dataSource = createTestDataSource();

async function tableExists(name: string): Promise<boolean> {
  const queryRunner = dataSource.createQueryRunner();
  const exists = await queryRunner.hasTable(name);
  await queryRunner.release();
  return exists;
}

beforeAll(async () => {
  await dataSource.initialize();
});
afterAll(async () => {
  await dataSource.destroy();
});

it('applies, reverts and applies the migrations again', async () => {
  for (const table of ['users', 'lessons', 'bookings']) {
    expect(await tableExists(table)).toBe(true);
  }

  for (let pending = dataSource.migrations.length; pending > 0; pending -= 1) {
    await dataSource.undoLastMigration();
  }

  for (const table of ['users', 'lessons', 'bookings']) {
    expect(await tableExists(table)).toBe(false);
  }

  await dataSource.runMigrations();

  for (const table of ['users', 'lessons', 'bookings']) {
    expect(await tableExists(table)).toBe(true);
  }
});
