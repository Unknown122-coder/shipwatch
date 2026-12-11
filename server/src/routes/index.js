import { Router } from 'express';
import mongoose from 'mongoose';
import { authRouter } from './auth.routes.js';
import { serviceRouter } from './service.routes.js';
import { deploymentRouter } from './deployment.routes.js';
import { incidentRouter } from './incident.routes.js';
import { metricsRouter } from './metrics.routes.js';

export const apiRouter = Router();

/**
 * Liveness/readiness probe. Reports the database connection state so a failed
 * deploy can be told apart from a failed database at a glance.
 */
apiRouter.get('/health', (_req, res) => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const dbState = states[mongoose.connection.readyState] ?? 'unknown';

  res.status(dbState === 'connected' ? 200 : 503).json({
    success: dbState === 'connected',
    data: {
      status: dbState === 'connected' ? 'ok' : 'degraded',
      database: dbState,
      uptimeSeconds: Math.round(process.uptime()),
    },
  });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/services', serviceRouter);
apiRouter.use('/deployments', deploymentRouter);
apiRouter.use('/incidents', incidentRouter);
apiRouter.use('/metrics', metricsRouter);
