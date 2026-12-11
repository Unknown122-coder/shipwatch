/**
 * Starts a real MongoDB on localhost:27017 with no Docker and no cloud
 * account, for anyone who just wants to run the app.
 *
 * It reuses the mongod binary that `mongodb-memory-server` already downloads
 * for the test suite, but points it at a persistent data directory
 * (`server/.local-mongo`) so data survives restarts. Production and the
 * documented setup paths use a normal MONGODB_URI; this is a convenience for
 * local development only.
 *
 * Usage: npm run db:local   (leave it running in its own terminal)
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbPath = path.join(serverDir, '.local-mongo');
mkdirSync(dbPath, { recursive: true });

const port = Number(process.env.LOCAL_DB_PORT ?? 27017);

const mongo = await MongoMemoryServer.create({
  instance: {
    port,
    dbPath,
    // Without this the data directory is wiped on shutdown.
    storageEngine: 'wiredTiger',
  },
});

console.log(`Local MongoDB running at ${mongo.getUri('shipwatch')}`);
console.log(`Data directory: ${dbPath}`);
console.log('Press Ctrl+C to stop.');

const stop = async () => {
  await mongo.stop();
  process.exit(0);
};

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
