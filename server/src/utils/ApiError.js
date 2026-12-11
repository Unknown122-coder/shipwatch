/**
 * Application error carrying an HTTP status code.
 *
 * Anything thrown from a route handler that is an ApiError is trusted: the
 * central error handler sends its message and status to the client verbatim.
 * Any other error is treated as unexpected and reported as a generic 500, so
 * internal details (stack traces, driver messages) never leak to callers.
 */
export class ApiError extends Error {
  /**
   * @param {number} statusCode HTTP status to respond with.
   * @param {string} message Message safe to show the client.
   * @param {{ code?: string, details?: unknown }} [options]
   */
  constructor(statusCode, message, { code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code ?? defaultCodeFor(statusCode);
    this.details = details;
    Error.captureStackTrace?.(this, ApiError);
  }

  static badRequest(message, details) {
    return new ApiError(400, message, { code: 'BAD_REQUEST', details });
  }

  static unauthorized(message = 'Authentication required') {
    return new ApiError(401, message, { code: 'UNAUTHORIZED' });
  }

  static forbidden(message = 'You do not have access to this resource') {
    return new ApiError(403, message, { code: 'FORBIDDEN' });
  }

  static notFound(message = 'Resource not found') {
    return new ApiError(404, message, { code: 'NOT_FOUND' });
  }

  static conflict(message, details) {
    return new ApiError(409, message, { code: 'CONFLICT', details });
  }

  static unprocessable(message, details) {
    return new ApiError(422, message, { code: 'UNPROCESSABLE', details });
  }
}

function defaultCodeFor(statusCode) {
  const codes = {
    400: 'BAD_REQUEST',
    401: 'UNAUTHORIZED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    409: 'CONFLICT',
    422: 'UNPROCESSABLE',
    429: 'RATE_LIMITED',
  };
  return codes[statusCode] ?? 'INTERNAL_ERROR';
}
