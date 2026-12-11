/**
 * Every successful response in this API has the same shape:
 *
 *   { "success": true, "data": <payload>, "meta": <optional> }
 *
 * and every failure has:
 *
 *   { "success": false, "error": { "message", "code", "details"? } }
 *
 * Keeping the envelope in one place means the React client has exactly one
 * unwrapping rule (see client/src/api/client.js) instead of one per endpoint.
 */

/**
 * @param {import('express').Response} res
 * @param {unknown} data Payload to send.
 * @param {{ status?: number, meta?: Record<string, unknown> }} [options]
 */
export function sendData(res, data, { status = 200, meta } = {}) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.status(status).json(body);
}

/**
 * Builds pagination metadata for list endpoints.
 *
 * @param {{ page: number, limit: number, total: number }} args
 */
export function paginationMeta({ page, limit, total }) {
  return {
    page,
    limit,
    total,
    pages: limit > 0 ? Math.ceil(total / limit) : 0,
  };
}
