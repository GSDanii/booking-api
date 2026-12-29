import type { DataSource } from 'typeorm';
import { loadDatabaseEnv } from '#/config/env.js';
import type { createLogger } from '#/config/logger.js';
import { createDataSource } from '#/db/create-data-source.js';
import { AppError } from '#/errors/app-error.js';

export async function runCommand(
  logger: ReturnType<typeof createLogger>,
  failure: string,
  command: (dataSource: DataSource) => Promise<void>,
): Promise<void> {
  try {
    const dataSource = await createDataSource(loadDatabaseEnv(process.env)).initialize();
    try {
      await command(dataSource);
    } finally {
      await dataSource.destroy();
    }
  } catch (error) {
    // The serializer keeps the query parameters, and with them the password hashes, out of the output.
    const fields = error instanceof AppError ? error.errors : undefined;
    logger.error({ err: error, fields }, failure);
    process.exitCode = 1;
  }
}
