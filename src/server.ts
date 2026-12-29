import { once } from 'node:events';
import { createApp } from '#/app.js';
import { loadEnv } from '#/config/env.js';
import { createLogger } from '#/config/logger.js';
import { createDataSource } from '#/db/create-data-source.js';

const env = loadEnv(process.env);
const logger = createLogger(env.LOG_LEVEL);
const dataSource = createDataSource(env);
await dataSource.initialize();

const app = createApp({
  dataSource,
  logger,
  jwtSecret: env.JWT_SECRET,
  authRateLimit: env.AUTH_RATE_LIMIT,
});
const server = app.listen(env.PORT, env.HOST, (error) => {
  if (error) throw error;
  logger.info({ host: env.HOST, port: env.PORT }, 'Listening');
});

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  logger.info({ signal }, 'Shutting down');
  const closed = once(server, 'close');
  server.close();
  await closed;
  await dataSource.destroy();
}

process.once('SIGTERM', (signal) => void shutdown(signal));
process.once('SIGINT', (signal) => void shutdown(signal));
