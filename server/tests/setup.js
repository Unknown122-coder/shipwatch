import { afterAll, afterEach, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

/**
 * Test environment.
 *
 * These are assigned at module scope, before any test file is imported,
 * because `src/config/env.js` validates the environment the moment it is
 * loaded and exits the process if a variable is missing. MONGODB_URI is a
 * placeholder here - the real in-memory URI is only known once the server has
 * started, and is passed to connectDatabase() directly in beforeAll.
 */
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/shipwatch-placeholder';
process.env.JWT_SECRET = 'test-jwt-secret-value-0123456789';
// bcrypt's cost factor dominates the runtime of every auth test; the minimum
// is fine for tests and keeps the suite under a few seconds.
process.env.BCRYPT_ROUNDS = '4';

/** @type {MongoMemoryServer} */
let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const { connectDatabase } = await import('../src/db/connect.js');
  await connectDatabase(mongoServer.getUri('shipwatch-test'));
});

// Every test starts from an empty database, so tests cannot depend on the
// order they run in.
afterEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer?.stop();
});
