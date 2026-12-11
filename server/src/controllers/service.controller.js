import { Service } from '../models/Service.js';
import { Deployment } from '../models/Deployment.js';
import { Incident } from '../models/Incident.js';
import { ApiError } from '../utils/ApiError.js';
import { paginationMeta, sendData } from '../utils/respond.js';
import { escapeRegex } from '../utils/query.js';

/**
 * Loads a service the caller owns, or throws 404.
 *
 * Ownership is enforced in the query itself rather than by fetching and then
 * comparing: a service belonging to another account is indistinguishable from
 * one that does not exist, which is the behaviour we want.
 *
 * @param {string} id
 * @param {string} userId
 */
export async function findOwnedService(id, userId) {
  const service = await Service.findOne({ _id: id, createdBy: userId });
  if (!service) throw ApiError.notFound('Service not found');
  return service;
}

/** GET /api/services */
export async function listServices(req, res) {
  const { page, limit, search, tier } = req.validated.query;

  const filter = { createdBy: req.user.id };
  if (tier) filter.tier = tier;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: pattern }, { key: pattern }, { team: pattern }];
  }

  const [services, total] = await Promise.all([
    Service.find(filter)
      .sort({ name: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Service.countDocuments(filter),
  ]);

  return sendData(res, services, { meta: paginationMeta({ page, limit, total }) });
}

/** GET /api/services/:id */
export async function getService(req, res) {
  const service = await findOwnedService(req.validated.params.id, req.user.id);

  // Cheap context the detail view needs anyway.
  const [deployments, incidents] = await Promise.all([
    Deployment.countDocuments({ service: service.id, createdBy: req.user.id }),
    Incident.countDocuments({ service: service.id, createdBy: req.user.id }),
  ]);

  return sendData(res, { ...service.toJSON(), counts: { deployments, incidents } });
}

/** POST /api/services */
export async function createService(req, res) {
  const service = await Service.create({ ...req.validated.body, createdBy: req.user.id });
  return sendData(res, service, { status: 201 });
}

/** PATCH /api/services/:id */
export async function updateService(req, res) {
  const service = await findOwnedService(req.validated.params.id, req.user.id);
  Object.assign(service, req.validated.body);
  await service.save();
  return sendData(res, service);
}

/**
 * DELETE /api/services/:id[?force=true]
 *
 * Refuses by default when deployments or incidents still reference the
 * service, because silently orphaning history would quietly corrupt every
 * metric. `?force=true` is the explicit opt-in to delete the records too.
 */
export async function deleteService(req, res) {
  const service = await findOwnedService(req.validated.params.id, req.user.id);
  const { force } = req.validated.query;

  const scope = { service: service.id, createdBy: req.user.id };
  const [deployments, incidents] = await Promise.all([
    Deployment.countDocuments(scope),
    Incident.countDocuments(scope),
  ]);

  if ((deployments > 0 || incidents > 0) && !force) {
    throw ApiError.conflict(
      `'${service.name}' still has ${deployments} deployment(s) and ${incidents} incident(s). ` +
        'Re-send with ?force=true to delete them as well.',
      [{ field: 'id', message: 'Service has dependent records' }],
    );
  }

  // Incidents first: they point at deployments, so removing them first means
  // no incident is ever left referencing a deleted deployment.
  await Incident.deleteMany(scope);
  await Deployment.deleteMany(scope);
  await service.deleteOne();

  return sendData(res, {
    deleted: { service: service.id, deployments, incidents },
  });
}
