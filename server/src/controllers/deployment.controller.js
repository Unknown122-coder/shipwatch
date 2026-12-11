import { Deployment } from '../models/Deployment.js';
import { Incident } from '../models/Incident.js';
import { ApiError } from '../utils/ApiError.js';
import { paginationMeta, sendData } from '../utils/respond.js';
import { dateFilter } from '../utils/query.js';
import { findOwnedService } from './service.controller.js';

const SERVICE_FIELDS = 'name key tier team';

/**
 * Validates that a rollback target exists, belongs to the caller and covers
 * the same service. Rolling back a different service's deployment would be a
 * data-entry mistake that silently distorts the failure rate.
 *
 * @param {string} rollbackOfId
 * @param {string} serviceId
 * @param {string} userId
 */
async function assertRollbackTarget(rollbackOfId, serviceId, userId) {
  const target = await Deployment.findOne({ _id: rollbackOfId, createdBy: userId });
  if (!target) {
    throw ApiError.badRequest('The deployment being rolled back was not found', [
      { field: 'rollbackOf', message: 'Unknown deployment' },
    ]);
  }
  if (String(target.service) !== String(serviceId)) {
    throw ApiError.badRequest('A rollback must target a deployment of the same service', [
      { field: 'rollbackOf', message: 'Belongs to a different service' },
    ]);
  }
  return target;
}

/** GET /api/deployments */
export async function listDeployments(req, res) {
  const { page, limit, service, environment, status, from, to } = req.validated.query;

  const filter = { createdBy: req.user.id };
  if (service) filter.service = service;
  if (environment) filter.environment = environment;
  if (status) filter.status = status;
  const deployedAt = dateFilter(from, to);
  if (deployedAt) filter.deployedAt = deployedAt;

  const [deployments, total] = await Promise.all([
    Deployment.find(filter)
      .populate('service', SERVICE_FIELDS)
      .populate('rollbackOf', 'version deployedAt')
      .sort({ deployedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Deployment.countDocuments(filter),
  ]);

  return sendData(res, deployments, { meta: paginationMeta({ page, limit, total }) });
}

/** GET /api/deployments/:id */
export async function getDeployment(req, res) {
  const deployment = await Deployment.findOne({
    _id: req.validated.params.id,
    createdBy: req.user.id,
  })
    .populate('service', SERVICE_FIELDS)
    .populate('rollbackOf', 'version deployedAt');

  if (!deployment) throw ApiError.notFound('Deployment not found');

  const attributedIncidents = await Incident.find({
    causedByDeployment: deployment.id,
    createdBy: req.user.id,
  }).select('title severity status detectedAt resolvedAt');

  return sendData(res, { ...deployment.toJSON(), attributedIncidents });
}

/** POST /api/deployments */
export async function createDeployment(req, res) {
  const body = req.validated.body;

  // Proves the service exists and is the caller's before writing a child row.
  await findOwnedService(body.service, req.user.id);
  if (body.rollbackOf) {
    await assertRollbackTarget(body.rollbackOf, body.service, req.user.id);
  }

  const deployment = await Deployment.create({ ...body, createdBy: req.user.id });
  await deployment.populate('service', SERVICE_FIELDS);

  return sendData(res, deployment, { status: 201 });
}

/** PATCH /api/deployments/:id */
export async function updateDeployment(req, res) {
  const deployment = await Deployment.findOne({
    _id: req.validated.params.id,
    createdBy: req.user.id,
  });
  if (!deployment) throw ApiError.notFound('Deployment not found');

  const body = req.validated.body;
  if (body.rollbackOf) {
    await assertRollbackTarget(body.rollbackOf, deployment.service, req.user.id);
  }
  if (body.rollbackOf === null) {
    deployment.isRollback = false;
  }

  Object.assign(deployment, body);
  await deployment.save();
  await deployment.populate('service', SERVICE_FIELDS);

  return sendData(res, deployment);
}

/**
 * DELETE /api/deployments/:id
 *
 * Incidents blaming this deployment are unlinked rather than deleted: the
 * outage still happened, only its attribution is gone. Leaving a dangling
 * reference would make the change failure rate count a deployment that no
 * longer exists.
 */
export async function deleteDeployment(req, res) {
  const deployment = await Deployment.findOne({
    _id: req.validated.params.id,
    createdBy: req.user.id,
  });
  if (!deployment) throw ApiError.notFound('Deployment not found');

  const [unlinkedIncidents, clearedRollbacks] = await Promise.all([
    Incident.updateMany(
      { causedByDeployment: deployment.id },
      { $set: { causedByDeployment: null } },
    ),
    Deployment.updateMany(
      { rollbackOf: deployment.id },
      { $set: { rollbackOf: null, isRollback: false } },
    ),
  ]);

  await deployment.deleteOne();

  return sendData(res, {
    deleted: deployment.id,
    unlinkedIncidents: unlinkedIncidents.modifiedCount,
    clearedRollbackLinks: clearedRollbacks.modifiedCount,
  });
}
