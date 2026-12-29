import { createTestDataSource } from './database.js';

export default async function setup(): Promise<void> {
  const dataSource = createTestDataSource();
  try {
    await dataSource.initialize();
  } catch (cause) {
    throw new Error(
      'The test database is not running. Start it with: docker compose --profile test up -d --wait db-test',
      { cause },
    );
  }
  await dataSource.dropDatabase();
  await dataSource.runMigrations();
  await dataSource.destroy();
}
