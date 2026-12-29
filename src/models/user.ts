import type { DataSource } from 'typeorm';
import { AppError } from '#/errors/app-error.js';
import { User, type UserRole } from '#/models/entities/user.js';
import { hasErrorCode } from './database-error.js';
import { hashPassword, passwordMatches } from './password.js';

export interface NewUser {
  email: string;
  name: string;
  password: string;
}

export class UserModel {
  constructor(private readonly dataSource: DataSource) {}

  // The unique index decides whether the email is taken: asking first would let two requests through.
  async create({ email, name, password }: NewUser, role: UserRole): Promise<User> {
    const { manager } = this.dataSource;
    const passwordHash = await hashPassword(password);
    const user = manager.create(User, { email, name, passwordHash, role });
    try {
      await manager.insert(User, user);
    } catch (error) {
      if (!hasErrorCode(error, 'ER_DUP_ENTRY')) throw error;
      throw new AppError(409, 'email_taken', 'Email already registered');
    }
    return user;
  }

  async authenticate(email: string, password: string): Promise<User> {
    const user = await this.dataSource.manager
      .createQueryBuilder(User, 'user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
      .getOne();
    const matches = await passwordMatches(user?.passwordHash, password);
    if (!user || !matches) {
      throw new AppError(401, 'invalid_credentials', 'Invalid email or password');
    }
    return user;
  }
}
