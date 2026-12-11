import { apiFetch } from './client.js';

/**
 * One function per API operation.
 *
 * Components never build URLs: if a route changes, it changes here. Query
 * hooks in hooks/queries.js wrap these with caching.
 */
export const api = {
  auth: {
    register: (body) => apiFetch('/auth/register', { method: 'POST', body }),
    login: (body) => apiFetch('/auth/login', { method: 'POST', body }),
    me: () => apiFetch('/auth/me'),
  },

  services: {
    list: (params) => apiFetch('/services', { params }),
    get: (id) => apiFetch(`/services/${id}`),
    create: (body) => apiFetch('/services', { method: 'POST', body }),
    update: (id, body) => apiFetch(`/services/${id}`, { method: 'PATCH', body }),
    remove: (id, { force } = {}) =>
      apiFetch(`/services/${id}`, { method: 'DELETE', params: { force } }),
  },

  deployments: {
    list: (params) => apiFetch('/deployments', { params }),
    get: (id) => apiFetch(`/deployments/${id}`),
    create: (body) => apiFetch('/deployments', { method: 'POST', body }),
    update: (id, body) => apiFetch(`/deployments/${id}`, { method: 'PATCH', body }),
    remove: (id) => apiFetch(`/deployments/${id}`, { method: 'DELETE' }),
  },

  incidents: {
    list: (params) => apiFetch('/incidents', { params }),
    get: (id) => apiFetch(`/incidents/${id}`),
    create: (body) => apiFetch('/incidents', { method: 'POST', body }),
    update: (id, body) => apiFetch(`/incidents/${id}`, { method: 'PATCH', body }),
    remove: (id) => apiFetch(`/incidents/${id}`, { method: 'DELETE' }),
  },

  metrics: {
    dora: (params) => apiFetch('/metrics/dora', { params }),
    services: (params) => apiFetch('/metrics/services', { params }),
  },

  health: () => apiFetch('/health'),
};
