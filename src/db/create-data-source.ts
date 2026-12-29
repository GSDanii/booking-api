import mysql, { type PoolOptions } from 'mysql2';
import { DataSource } from 'typeorm';
import type { DatabaseEnv } from '#/config/env.js';
import { CreateSchema1798502400000 } from '#/db/migrations/1798502400000-create-schema.js';
import { Booking } from '#/models/entities/booking.js';
import { Lesson } from '#/models/entities/lesson.js';
import { User } from '#/models/entities/user.js';

// TypeORM has no hook for new connections, so the session is set up through the driver it uses.
const driver = {
  createPool(options: PoolOptions) {
    const pool = mysql.createPool(options);
    pool.on('connection', (connection) => {
      connection.query("SET SESSION innodb_lock_wait_timeout = 5, time_zone = '+00:00'");
    });
    return pool;
  },
};

export function createDataSource(env: DatabaseEnv): DataSource {
  return new DataSource({
    type: 'mysql',
    driver,
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    timezone: 'Z',
    // mysql2 needs TLS to send the password; the certificate MySQL generates for itself cannot be verified.
    ssl: { rejectUnauthorized: false },
    synchronize: false,
    entities: [User, Lesson, Booking],
    migrations: [CreateSchema1798502400000],
  });
}
