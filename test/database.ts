import type { DataSource } from 'typeorm';
import { createDataSource } from '#/db/create-data-source.js';

// The db-test service of compose.yaml.
export const testDatabase = {
  DB_HOST: '127.0.0.1',
  DB_PORT: 3311,
  DB_NAME: 'booking_test',
  DB_USER: 'booking_test',
  DB_PASSWORD: 'booking_test_password',
};

export function createTestDataSource(port = testDatabase.DB_PORT) {
  return createDataSource({ ...testDatabase, DB_PORT: port });
}

// Bookings first: they reference the other two.
export async function emptyTables(dataSource: DataSource): Promise<void> {
  for (const table of ['bookings', 'lessons', 'users']) {
    await dataSource.query(`DELETE FROM ${table}`);
  }
}
