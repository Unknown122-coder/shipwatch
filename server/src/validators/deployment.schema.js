import { z } from 'zod';
import { DEPLOYMENT_STATUSES, ENVIRONMENTS } from '../models/Deployment.js';
import { assertOrderedRange, dateRangeQuery, objectId, paginationQuery } from './common.js';

export const createDeploymentSchema = z
  .object({
    service: objectId,
    version: z.string().trim().min(1, 'Version is required').max(60),
    environment: z.enum(ENVIRONMENTS).optional(),
    status: z.enum(DEPLOYMENT_STATUSES).optional(),
    commitSha: z
      .union([
        z.literal(''),
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[0-9a-f]{7,40}$/, 'Commit SHA must be 7-40 hexadecimal characters'),
      ])
      .optional(),
    firstCommitAt: z.coerce.date({ error: 'firstCommitAt must be a valid date' }),
    deployedAt: z.coerce.date().optional(),
    rollbackOf: objectId.nullish(),
    notes: z.string().trim().max(500).optional(),
  })
  .superRefine((body, ctx) => {
    if (body.deployedAt && body.firstCommitAt > body.deployedAt) {
      ctx.addIssue({
        code: 'custom',
        path: ['firstCommitAt'],
        message: 'firstCommitAt must be on or before deployedAt',
      });
    }
  });

export const updateDeploymentSchema = z
  .object({
    version: z.string().trim().min(1).max(60).optional(),
    environment: z.enum(ENVIRONMENTS).optional(),
    status: z.enum(DEPLOYMENT_STATUSES).optional(),
    commitSha: z
      .union([
        z.literal(''),
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[0-9a-f]{7,40}$/),
      ])
      .optional(),
    firstCommitAt: z.coerce.date().optional(),
    deployedAt: z.coerce.date().optional(),
    rollbackOf: objectId.nullish(),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update');

export const listDeploymentsQuery = paginationQuery
  .extend(dateRangeQuery.shape)
  .extend({
    service: objectId.optional(),
    environment: z.enum(ENVIRONMENTS).optional(),
    status: z.enum(DEPLOYMENT_STATUSES).optional(),
  })
  .superRefine(assertOrderedRange);

export const deploymentIdParams = z.object({ id: objectId });
