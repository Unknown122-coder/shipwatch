import { computeDoraMetrics, computeServiceBreakdown } from '../services/metrics.service.js';
import { findOwnedService } from './service.controller.js';
import { sendData } from '../utils/respond.js';

/** GET /api/metrics/dora */
export async function getDoraMetrics(req, res) {
  const { from, to, service, granularity } = req.validated.query;

  // Filtering by a service the caller does not own should 404, not quietly
  // return an empty dashboard.
  if (service) await findOwnedService(service, req.user.id);

  const metrics = await computeDoraMetrics({
    userId: req.user.id,
    from,
    to,
    service,
    granularity,
  });

  return sendData(res, metrics);
}

/** GET /api/metrics/services */
export async function getServiceBreakdown(req, res) {
  const { from, to } = req.validated.query;
  const breakdown = await computeServiceBreakdown({ userId: req.user.id, from, to });
  return sendData(res, breakdown);
}
