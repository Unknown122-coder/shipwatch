import { Router } from 'express';
import { getDoraMetrics, getServiceBreakdown } from '../controllers/metrics.controller.js';
import { metricsQuery } from '../validators/metrics.schema.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';

export const metricsRouter = Router();

metricsRouter.use(requireAuth);

/** The four DORA metrics plus trend series for the dashboard. */
metricsRouter.get('/dora', validate({ query: metricsQuery }), getDoraMetrics);

/** One row per service, for the comparison table. */
metricsRouter.get('/services', validate({ query: metricsQuery }), getServiceBreakdown);
