import { createLogger } from '#/config/logger.js';
import { UserModel } from '#/models/user.js';
import { registerSchema } from '#/schemas/auth.js';
import { parse } from '#/schemas/parse.js';
import { runCommand } from './run-command.js';

const logger = createLogger('info');
const failure = 'Admin not created: check ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD';

await runCommand(logger, failure, async (dataSource) => {
  const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;
  const admin = parse(registerSchema, {
    email: ADMIN_EMAIL,
    name: ADMIN_NAME,
    password: ADMIN_PASSWORD,
  });
  const { id, email } = await new UserModel(dataSource).create(admin, 'ADMIN');
  logger.info({ id, email }, 'Admin created');
});
