import { loadDatabaseEnv } from '#/config/env.js';
import { createDataSource } from './create-data-source.js';

// The TypeORM CLI needs a file whose only data source is its default export.
export default createDataSource(loadDatabaseEnv(process.env));
