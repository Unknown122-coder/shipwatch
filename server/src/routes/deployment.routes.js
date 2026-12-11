import { Router } from 'express';
import {
  createDeployment,
  deleteDeployment,
  getDeployment,
  listDeployments,
  updateDeployment,
} from '../controllers/deployment.controller.js';
import {
  createDeploymentSchema,
  deploymentIdParams,
  listDeploymentsQuery,
  updateDeploymentSchema,
} from '../validators/deployment.schema.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';

export const deploymentRouter = Router();

deploymentRouter.use(requireAuth);

deploymentRouter
  .route('/')
  .get(validate({ query: listDeploymentsQuery }), listDeployments)
  .post(validate({ body: createDeploymentSchema }), createDeployment);

deploymentRouter
  .route('/:id')
  .get(validate({ params: deploymentIdParams }), getDeployment)
  .patch(validate({ params: deploymentIdParams, body: updateDeploymentSchema }), updateDeployment)
  .delete(validate({ params: deploymentIdParams }), deleteDeployment);
