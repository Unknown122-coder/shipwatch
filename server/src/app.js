import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { apiRouter } from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

/**
 * Builds the Express application.
 *
 * Kept separate from `index.js` (which owns the database connection and the
 * listening socket) so the test suite can mount the same app against an
 * in-memory MongoDB without binding a port.
 *
 * @returns {import('express').Express}
 */
export function createApp() {
  const app = express();

  // Behind a proxy (Render, Fly, nginx) this is what makes req.ip - and so
  // the rate limiter - see the real client address instead of the proxy's.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // No Origin header: curl, server-to-server calls and the test suite.
        if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
        return callback(new Error(`Origin ${origin} is not allowed by CORS`));
      },
      credentials: true,
    }),
  );

  // A metrics dashboard never needs large bodies; capping the size turns a
  // runaway payload into a clean 413 instead of memory pressure.
  app.use(express.json({ limit: '100kb' }));

  if (!env.isTest) {
    app.use(morgan(env.isProduction ? 'combined' : 'dev'));
  }

  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  // Must be registered last: Express picks error handlers by argument count,
  // and only ones mounted after the routes they protect will see their errors.
  app.use(errorHandler);

  return app;
}
