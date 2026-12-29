import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);
const required = z.string().min(1);

// Migrations and commands only need the database.
const databaseSchema = z.object({
  DB_HOST: required,
  DB_PORT: port,
  DB_NAME: required,
  DB_USER: required,
  DB_PASSWORD: required,
});

const schema = databaseSchema.extend({
  HOST: required.default('127.0.0.1'),
  PORT: port.default(3100),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  JWT_SECRET: z.string().min(32),
  AUTH_RATE_LIMIT: z.coerce.number().int().min(1).default(20),
});

export type Env = z.infer<typeof schema>;
export type DatabaseEnv = z.infer<typeof databaseSchema>;

function load<Output>(shape: z.ZodType<Output>, source: NodeJS.ProcessEnv): Output {
  const result = shape.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    return `${name} is ${source[name] ? 'invalid' : 'missing'}`;
  });
  throw new Error(`Invalid environment: ${problems.join(', ')}`);
}

export function loadEnv(source: NodeJS.ProcessEnv): Env {
  return load(schema, source);
}

export function loadDatabaseEnv(source: NodeJS.ProcessEnv): DatabaseEnv {
  return load(databaseSchema, source);
}
