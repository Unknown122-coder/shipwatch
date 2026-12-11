import { z } from 'zod';
import { INCIDENT_STATUSES, SEVERITIES } from '../models/Incident.js';
import { assertOrderedRange, dateRangeQuery, objectId, paginationQuery } from './common.js';

const lifecycleRule = (body, ctx) => {
  if (body.detectedAt && body.resolvedAt && body.resolvedAt < body.detectedAt) {
    ctx.addIssue({
      code: 'custom',
      path: ['resolvedAt'],
      message: 'resolvedAt must be on or after detectedAt',
    });
  }
  if (body.status === 'resolved' && body.resolvedAt === null) {
    ctx.addIssue({
      code: 'custom',
      path: ['resolvedAt'],
      message: 'A resolved incident needs a resolvedAt timestamp',
    });
  }
};

export const createIncidentSchema = z
  .object({
    service: objectId,
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
    description: z.string().trim().max(2000).optional(),
    severity: z.enum(SEVERITIES).optional(),
    status: z.enum(INCIDENT_STATUSES).optional(),
    detectedAt: z.coerce.date().optional(),
    resolvedAt: z.coerce.date().nullish(),
    causedByDeployment: objectId.nullish(),
  })
  .superRefine(lifecycleRule);

export const updateIncidentSchema = z
  .object({
    title: z.string().trim().min(3).max(140).optional(),
    description: z.string().trim().max(2000).optional(),
    severity: z.enum(SEVERITIES).optional(),
    status: z.enum(INCIDENT_STATUSES).optional(),
    detectedAt: z.coerce.date().optional(),
    resolvedAt: z.coerce.date().nullish(),
    causedByDeployment: objectId.nullish(),
  })
  .superRefine((body, ctx) => {
    if (Object.keys(body).length === 0) {
      ctx.addIssue({ code: 'custom', path: [], message: 'Provide at least one field to update' });
    }
    lifecycleRule(body, ctx);
  });

export const listIncidentsQuery = paginationQuery
  .extend(dateRangeQuery.shape)
  .extend({
    service: objectId.optional(),
    status: z.enum(INCIDENT_STATUSES).optional(),
    severity: z.enum(SEVERITIES).optional(),
  })
  .superRefine(assertOrderedRange);

export const incidentIdParams = z.object({ id: objectId });
