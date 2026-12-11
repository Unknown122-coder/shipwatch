import mongoose from 'mongoose';
import { z } from 'zod';

/** A string that MongoDB will accept as an ObjectId. */
export const objectId = z
  .string()
  .refine((value) => mongoose.Types.ObjectId.isValid(value), 'Must be a valid id');

export const idParams = z.object({ id: objectId });

/**
 * Shared list query: `?page=2&limit=50`.
 * Query strings are always text, so numbers are coerced before validation.
 */
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Shared window query: `?from=2026-11-01&to=2026-12-01`. */
export const dateRangeQuery = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

/**
 * Rejects `from` later than `to`. Applied with `.superRefine` on the schemas
 * that combine both, so the message points at a field the UI can highlight.
 *
 * @param {{ from?: Date, to?: Date }} value
 * @param {import('zod').RefinementCtx} ctx
 */
export function assertOrderedRange(value, ctx) {
  if (value.from && value.to && value.from > value.to) {
    ctx.addIssue({
      code: 'custom',
      path: ['from'],
      message: 'from must be before to',
    });
  }
}
