import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);
const required = z.string().min(1);

const schema = z.object({
  HOST: required.default('127.0.0.1'),
  PORT: port.default(3100),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DB_HOST: required,
  DB_PORT: port,
  DB_NAME: required,
  DB_USER: required,
  DB_PASSWORD: required,
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    return `${name} is ${source[name] ? 'invalid' : 'missing'}`;
  });
  throw new Error(`Invalid environment: ${problems.join(', ')}`);
}
