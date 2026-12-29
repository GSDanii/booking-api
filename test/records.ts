import type { DataSource } from 'typeorm';
import type { AccessTokens } from '#/models/access-token.js';
import { Lesson } from '#/models/entities/lesson.js';
import { User } from '#/models/entities/user.js';

export interface Member {
  id: number;
  token: string;
}

// Straight into the tables: registering dozens of accounts would only measure the password hashing.
export async function insertMembers(
  dataSource: DataSource,
  tokens: AccessTokens,
  count: number,
): Promise<Member[]> {
  const users = Array.from({ length: count }, (_, index) =>
    dataSource.manager.create(User, {
      email: `member-${String(index + 1)}@example.test`,
      name: `Member ${String(index + 1)}`,
      passwordHash: 'x',
    }),
  );
  await dataSource.manager.insert(User, users);
  return await Promise.all(
    users.map(async ({ id }) => ({ id, token: await tokens.issue({ id, role: 'MEMBER' }) })),
  );
}

export async function insertLesson(
  dataSource: DataSource,
  fields: Partial<Lesson> = {},
): Promise<number> {
  const lesson = dataSource.manager.create(Lesson, {
    title: 'Yoga',
    startsAt: new Date('2030-05-01T10:00:00Z'),
    durationMinutes: 60,
    capacity: 10,
    ...fields,
  });
  await dataSource.manager.insert(Lesson, lesson);
  return lesson.id;
}
