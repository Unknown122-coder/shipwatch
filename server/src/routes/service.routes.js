import { Router } from 'express';
import {
  createService,
  deleteService,
  getService,
  listServices,
  updateService,
} from '../controllers/service.controller.js';
import {
  createServiceSchema,
  deleteServiceQuery,
  listServicesQuery,
  serviceIdParams,
  updateServiceSchema,
} from '../validators/service.schema.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';

export const serviceRouter = Router();

// Every service route is account-scoped, so authentication is applied once
// here rather than being repeated (and possibly forgotten) per route.
serviceRouter.use(requireAuth);

serviceRouter
  .route('/')
  .get(validate({ query: listServicesQuery }), listServices)
  .post(validate({ body: createServiceSchema }), createService);

serviceRouter
  .route('/:id')
  .get(validate({ params: serviceIdParams }), getService)
  .patch(validate({ params: serviceIdParams, body: updateServiceSchema }), updateService)
  .delete(validate({ params: serviceIdParams, query: deleteServiceQuery }), deleteService);
