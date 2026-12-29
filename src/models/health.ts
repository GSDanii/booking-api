import type { EntityManager } from 'typeorm';

export async function pingDatabase(manager: EntityManager): Promise<void> {
  await manager.query('SELECT 1');
}
