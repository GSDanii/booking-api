import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const source = fileURLToPath(new URL('./src/', import.meta.url));

export default defineConfig({
  // Vite does not take this from tsconfig: without it the entity decorators fail.
  oxc: { decorator: { legacy: true } },
  resolve: {
    alias: [{ find: /^#\/(.*)\.js$/, replacement: `${source}$1.ts` }],
  },
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    // Every file shares one database and the migration test drops its tables.
    fileParallelism: false,
  },
});
