import { Router } from 'express';
import {
  createIncident,
  deleteIncident,
  getIncident,
  listIncidents,
  updateIncident,
} from '../controllers/incident.controller.js';
import {
  createIncidentSchema,
  incidentIdParams,
  listIncidentsQuery,
  updateIncidentSchema,
} from '../validators/incident.schema.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';

export const incidentRouter = Router();

incidentRouter.use(requireAuth);

incidentRouter
  .route('/')
  .get(validate({ query: listIncidentsQuery }), listIncidents)
  .post(validate({ body: createIncidentSchema }), createIncident);

incidentRouter
  .route('/:id')
  .get(validate({ params: incidentIdParams }), getIncident)
  .patch(validate({ params: incidentIdParams, body: updateIncidentSchema }), updateIncident)
  .delete(validate({ params: incidentIdParams }), deleteIncident);
