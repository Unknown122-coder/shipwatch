import { Deployment } from '../models/Deployment.js';
import { Incident } from '../models/Incident.js';
import { ApiError } from '../utils/ApiError.js';
import { paginationMeta, sendData } from '../utils/respond.js';
import { dateFilter } from '../utils/query.js';
import { findOwnedService } from './service.controller.js';

const SERVICE_FIELDS = 'name key tier team';

/**
 * Validates the deployment an incident blames.
 *
 * The attribution drives the change failure rate, so it has to point at the
 * caller's own deployment of the same service - otherwise one service's
 * outage could count against another service's delivery record.
 *
 * @param {string} deploymentId
 * @param {string} serviceId
 * @param {string} userId
 */
async function assertAttribution(deploymentId, serviceId, userId) {
  const deployment = await Deployment.findOne({ _id: deploymentId, createdBy: userId });
  if (!deployment) {
    throw ApiError.badRequest('The deployment this incident is attributed to was not found', [
      { field: 'causedByDeployment', message: 'Unknown deployment' },
    ]);
  }
  if (String(deployment.service) !== String(serviceId)) {
    throw ApiError.badRequest(
      'An incident can only be attributed to a deployment of its own service',
      [{ field: 'causedByDeployment', message: 'Belongs to a different service' }],
    );
  }
  return deployment;
}

/** GET /api/incidents */
export async function listIncidents(req, res) {
  const { page, limit, service, status, severity, from, to } = req.validated.query;

  const filter = { createdBy: req.user.id };
  if (service) filter.service = service;
  if (status) filter.status = status;
  if (severity) filter.severity = severity;
  const detectedAt = dateFilter(from, to);
  if (detectedAt) filter.detectedAt = detectedAt;

  const [incidents, total] = await Promise.all([
    Incident.find(filter)
      .populate('service', SERVICE_FIELDS)
      .populate('causedByDeployment', 'version deployedAt status')
      // Unresolved incidents first, then most recent: the list doubles as the
      // "what needs attention" view.
      .sort({ status: 1, detectedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Incident.countDocuments(filter),
  ]);

  return sendData(res, incidents, { meta: paginationMeta({ page, limit, total }) });
}

/** GET /api/incidents/:id */
export async function getIncident(req, res) {
  const incident = await Incident.findOne({
    _id: req.validated.params.id,
    createdBy: req.user.id,
  })
    .populate('service', SERVICE_FIELDS)
    .populate('causedByDeployment', 'version deployedAt status commitSha');

  if (!incident) throw ApiError.notFound('Incident not found');
  return sendData(res, incident);
}

/** POST /api/incidents */
export async function createIncident(req, res) {
  const body = req.validated.body;

  await findOwnedService(body.service, req.user.id);
  if (body.causedByDeployment) {
    await assertAttribution(body.causedByDeployment, body.service, req.user.id);
  }

  const incident = await Incident.create({ ...body, createdBy: req.user.id });
  await incident.populate('service', SERVICE_FIELDS);

  return sendData(res, incident, { status: 201 });
}

/** PATCH /api/incidents/:id */
export async function updateIncident(req, res) {
  const incident = await Incident.findOne({
    _id: req.validated.params.id,
    createdBy: req.user.id,
  });
  if (!incident) throw ApiError.notFound('Incident not found');

  const body = req.validated.body;
  if (body.causedByDeployment) {
    await assertAttribution(body.causedByDeployment, incident.service, req.user.id);
  }

  // Re-opening a resolved incident has to clear the resolution timestamp, or
  // the record would claim to be open while still reporting a restore time.
  if (body.status && body.status !== 'resolved' && body.resolvedAt === undefined) {
    incident.resolvedAt = null;
  }

  Object.assign(incident, body);
  await incident.save();
  await incident.populate('service', SERVICE_FIELDS);

  return sendData(res, incident);
}

/** DELETE /api/incidents/:id */
export async function deleteIncident(req, res) {
  const incident = await Incident.findOneAndDelete({
    _id: req.validated.params.id,
    createdBy: req.user.id,
  });
  if (!incident) throw ApiError.notFound('Incident not found');

  return sendData(res, { deleted: incident.id });
}
