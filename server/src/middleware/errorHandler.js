import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/** Catch-all for unmatched routes, so a typo'd URL gets JSON and not HTML. */
export function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} does not exist`));
}

/**
 * Single exit point for every error in the API.
 *
 * Express 5 forwards rejected promises from async handlers here automatically,
 * so controllers can `throw` instead of wrapping every call in try/catch.
 *
 * Known error types are translated into a client-safe status and message;
 * anything unrecognised becomes a 500 with its details logged but not sent.
 */
// eslint-disable-next-line no-unused-vars -- Express identifies error handlers by arity (4 args).
export function errorHandler(error, req, res, _next) {
  const normalised = normalise(error);

  if (normalised.statusCode >= 500) {
    console.error(`[${req.method} ${req.originalUrl}] ${error.stack ?? error}`);
  }

  const body = {
    success: false,
    error: {
      message: normalised.message,
      code: normalised.code,
    },
  };

  if (normalised.details) body.error.details = normalised.details;
  // The stack is a debugging aid for local work only; never ship it.
  if (!env.isProduction && normalised.statusCode >= 500 && error.stack) {
    body.error.stack = error.stack.split('\n').slice(0, 5);
  }

  res.status(normalised.statusCode).json(body);
}

/**
 * Maps a thrown value onto `{ statusCode, message, code, details }`.
 *
 * @param {unknown} error
 */
function normalise(error) {
  if (error instanceof ApiError) {
    return error;
  }

  // Schema rules from the models (required, enum, minlength, custom validators).
  if (error instanceof mongoose.Error.ValidationError) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: Object.values(error.errors).map((fieldError) => ({
        field: fieldError.path,
        message: fieldError.message,
      })),
    };
  }

  // A malformed ObjectId in a path or filter, e.g. /api/services/not-an-id.
  if (error instanceof mongoose.Error.CastError) {
    return {
      statusCode: 400,
      code: 'INVALID_ID',
      message: `'${error.value}' is not a valid ${error.kind === 'ObjectId' ? 'id' : error.kind}`,
      details: [{ field: error.path, message: 'Malformed value' }],
    };
  }

  // Unique index violation - e.g. two accounts with the same email, or one
  // account registering the same service key twice.
  if (error?.code === 11000) {
    const field = Object.keys(error.keyPattern ?? {}).join(', ') || 'field';
    return {
      statusCode: 409,
      code: 'DUPLICATE_KEY',
      message: `A record with this ${field} already exists`,
      details: [{ field, message: 'Must be unique' }],
    };
  }

  // Defensive: validate() normally converts these before they reach here.
  if (error instanceof ZodError) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }

  if (error?.type === 'entity.parse.failed') {
    return { statusCode: 400, code: 'MALFORMED_JSON', message: 'Request body is not valid JSON' };
  }

  return {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong on our side',
  };
}
