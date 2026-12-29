import mysql, { type PoolOptions } from 'mysql2';
import { DataSource } from 'typeorm';
import type { Env } from '#/config/env.js';
import { CreateSchema1798502400000 } from '#/db/migrations/1798502400000-create-schema.js';

type DatabaseEnv = Pick<Env, 'DB_HOST' | 'DB_PORT' | 'DB_NAME' | 'DB_USER' | 'DB_PASSWORD'>;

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
    migrations: [CreateSchema1798502400000],
  });
}
