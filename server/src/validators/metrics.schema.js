import { z } from 'zod';
import { assertOrderedRange, dateRangeQuery, objectId } from './common.js';

/**
 * `?from=&to=&service=` for every metrics endpoint.
 *
 * The window defaults are applied in the metrics service rather than here,
 * so that "last 30 days" is computed at request time and documented in one
 * place next to the maths that uses it.
 */
export const metricsQuery = dateRangeQuery
  .extend({
    service: objectId.optional(),
    /** Bucket size for the trend series returned alongside the metrics. */
    granularity: z.enum(['day', 'week']).default('day'),
  })
  .superRefine(assertOrderedRange);
