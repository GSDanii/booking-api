import type { DataSource, EntityManager } from 'typeorm';

// Answers that need several queries see the same moment in all of them, without locking anybody.
export async function readSnapshot<Result>(
  dataSource: DataSource,
  read: (manager: EntityManager) => Promise<Result>,
): Promise<Result> {
  return await dataSource.transaction('REPEATABLE READ', read);
}
