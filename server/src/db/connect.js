import mongoose from 'mongoose';
import { env } from '../config/env.js';

// Reject writes containing fields that are not in the schema instead of
// silently dropping them - a typo'd field name should be a visible error.
mongoose.set('strictQuery', true);

/**
 * Opens the shared Mongoose connection. Safe to call once at boot.
 *
 * @param {string} [uri] Override used by the test harness.
 */
export async function connectDatabase(uri = env.MONGODB_URI) {
  mongoose.connection.on('error', (error) => {
    console.error('MongoDB connection error:', error.message);
  });

  await mongoose.connect(uri, {
    // Fail fast when the cluster is unreachable so boot errors are obvious.
    serverSelectionTimeoutMS: 10_000,
  });

  if (!env.isTest) {
    const { host, name } = mongoose.connection;
    console.log(`MongoDB connected (${host}/${name})`);
  }

  return mongoose.connection;
}

export async function disconnectDatabase() {
  await mongoose.connection.close();
}
