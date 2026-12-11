import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Each test file boots its own in-memory MongoDB (see tests/setup.js), so
    // files must not share a process - and running them serially keeps memory
    // use to one mongod at a time.
    setupFiles: ['./tests/setup.js'],
    fileParallelism: false,
    // Starting the in-memory server is slower than a normal unit test.
    testTimeout: 20_000,
    hookTimeout: 120_000,
    include: ['tests/**/*.test.js'],
  },
});
