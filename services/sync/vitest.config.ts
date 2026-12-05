import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // One disposable database: the files must not run beside each other.
    fileParallelism: false,
  },
});
