/**
 * The single place that knows how to talk to the ShipWatch API.
 *
 * Every endpoint returns the same envelope, so unwrapping it - and turning a
 * failure envelope into a thrown error with field details attached - happens
 * once here rather than in every component.
 */

/** Base URL. In development Vite proxies /api to the Express server. */
const API_BASE = import.meta.env.VITE_API_URL ?? '/api';

const TOKEN_KEY = 'shipwatch.token';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    // Private browsing or blocked storage: the app still works, the session
    // just will not survive a reload.
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore - see getToken */
  }
}

/** Error carrying everything the UI needs to render a useful message. */
export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    /** @type {{ field: string, message: string }[]} */
    this.details = details ?? [];
  }

  /**
   * Maps server-side field errors onto form field names.
   *
   * The API prefixes the location ("body.email", "query.limit"); forms know
   * their fields as "email", so the prefix is stripped here.
   *
   * @returns {Record<string, string>}
   */
  get fieldErrors() {
    return this.details.reduce((errors, detail) => {
      const field = String(detail.field ?? '').replace(/^(body|query|params)\./, '');
      if (field && !errors[field]) errors[field] = detail.message;
      return errors;
    }, {});
  }
}

/** Called when the API rejects our token, so the app can sign out cleanly. */
let onUnauthorized = () => {};
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

/**
 * Performs a JSON request against the API.
 *
 * @param {string} path Path after /api, e.g. "/services".
 * @param {{ method?: string, body?: unknown, params?: Record<string, unknown>, signal?: AbortSignal }} [options]
 */
export async function apiFetch(path, { method = 'GET', body, params, signal } = {}) {
  const url = new URL(`${API_BASE}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(params ?? {})) {
    // Skip empty filters so the server applies its own defaults.
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  }

  const token = getToken();
  let response;
  try {
    response = await fetch(url, {
      method,
      signal,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    // fetch only rejects for network-level problems, which deserve a clearer
    // message than "Failed to fetch".
    throw new ApiError('Cannot reach the API. Is the server running?', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  }

  if (response.status === 204) return null;

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(`Unexpected response from the server (${response.status})`, {
      status: response.status,
      code: 'BAD_RESPONSE',
    });
  }

  if (!response.ok || payload?.success === false) {
    const error = payload?.error ?? {};
    if (response.status === 401) onUnauthorized();
    throw new ApiError(error.message ?? `Request failed (${response.status})`, {
      status: response.status,
      code: error.code,
      details: error.details,
    });
  }

  // `meta` (pagination) is only present on list endpoints.
  return payload.meta ? { data: payload.data, meta: payload.meta } : payload.data;
}
