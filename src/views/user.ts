import type { User } from '#/models/entities/user.js';

export function userView({ id, email, name, role }: User) {
  return { id, email, name, role };
}
