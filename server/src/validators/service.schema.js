import { z } from 'zod';
import { SERVICE_TIERS } from '../models/Service.js';
import { objectId, paginationQuery } from './common.js';

const optionalUrl = z.union([z.literal(''), z.url('Must be a valid URL')]).optional();

export const createServiceSchema = z.object({
  name: z.string().trim().min(2, 'Service name must be at least 2 characters').max(80),
  key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Key may only contain lowercase letters, numbers and hyphens')
    .max(40)
    .optional(),
  description: z.string().trim().max(500).optional(),
  repoUrl: optionalUrl,
  team: z.string().trim().max(60).optional(),
  tier: z.enum(SERVICE_TIERS).optional(),
});

/** PATCH semantics: every field optional, but the body may not be empty. */
export const updateServiceSchema = createServiceSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update');

export const listServicesQuery = paginationQuery.extend({
  /** Case-insensitive match against name, key or team. */
  search: z.string().trim().max(80).optional(),
  tier: z.enum(SERVICE_TIERS).optional(),
});

export const deleteServiceQuery = z.object({
  /** Opt-in cascade: also delete the service's deployments and incidents. */
  force: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export const serviceIdParams = z.object({ id: objectId });
