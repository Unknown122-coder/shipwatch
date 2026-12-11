import { ApiError } from '../utils/ApiError.js';

/**
 * Builds a middleware that validates the request against Zod schemas.
 *
 * Parsed output is attached to `req.validated` rather than written back over
 * `req.body` / `req.query`, because in Express 5 `req.query` is a lazy getter
 * that cannot be reassigned. Controllers therefore always read from
 * `req.validated`, which is guaranteed to be coerced and defaulted.
 *
 * @param {{ body?: import('zod').ZodType, query?: import('zod').ZodType, params?: import('zod').ZodType }} schemas
 * @returns {import('express').RequestHandler}
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};
    const fieldErrors = [];

    for (const source of ['params', 'query', 'body']) {
      const schema = schemas[source];
      if (!schema) continue;

      const result = schema.safeParse(req[source]);
      if (result.success) {
        validated[source] = result.data;
      } else {
        for (const issue of result.error.issues) {
          fieldErrors.push({
            field: [source, ...issue.path].join('.'),
            message: issue.message,
          });
        }
      }
    }

    if (fieldErrors.length > 0) {
      return next(ApiError.badRequest('Request validation failed', fieldErrors));
    }

    req.validated = validated;
    return next();
  };
}
