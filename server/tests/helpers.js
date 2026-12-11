import request from 'supertest';
import { createApp } from '../src/app.js';

export const app = createApp();

let userCounter = 0;

/**
 * Registers a fresh account and returns an authenticated request helper.
 *
 * Returning a pre-authorised wrapper (rather than a bare token) keeps the
 * tests focused on what they assert instead of repeating the header.
 *
 * @param {{ email?: string, password?: string, name?: string }} [overrides]
 */
export async function createUser(overrides = {}) {
  userCounter += 1;
  const credentials = {
    name: overrides.name ?? `Test User ${userCounter}`,
    email: overrides.email ?? `user${userCounter}@example.com`,
    password: overrides.password ?? 'correct horse battery',
  };

  const response = await request(app).post('/api/auth/register').send(credentials).expect(201);
  const { token, user } = response.body.data;

  return {
    credentials,
    token,
    user,
    /** Adds the bearer header to a supertest request. */
    auth: (req) => req.set('Authorization', `Bearer ${token}`),
    get: (url) => request(app).get(url).set('Authorization', `Bearer ${token}`),
    post: (url) => request(app).post(url).set('Authorization', `Bearer ${token}`),
    patch: (url) => request(app).patch(url).set('Authorization', `Bearer ${token}`),
    delete: (url) => request(app).delete(url).set('Authorization', `Bearer ${token}`),
  };
}

/**
 * Creates a service for the given account and returns its JSON body.
 *
 * @param {Awaited<ReturnType<typeof createUser>>} client
 * @param {Record<string, unknown>} [overrides]
 */
export async function createService(client, overrides = {}) {
  const response = await client
    .post('/api/services')
    .send({ name: 'Payments API', tier: 'critical', ...overrides })
    .expect(201);
  return response.body.data;
}

/**
 * Creates a deployment, defaulting the chronology to something valid.
 *
 * @param {Awaited<ReturnType<typeof createUser>>} client
 * @param {string} serviceId
 * @param {Record<string, unknown>} [overrides]
 */
export async function createDeployment(client, serviceId, overrides = {}) {
  const deployedAt = overrides.deployedAt ?? new Date().toISOString();
  const response = await client
    .post('/api/deployments')
    .send({
      service: serviceId,
      version: 'v1.0.0',
      firstCommitAt: new Date(new Date(deployedAt).getTime() - hours(2)).toISOString(),
      deployedAt,
      ...overrides,
    })
    .expect(201);
  return response.body.data;
}

/**
 * Creates an incident for a service.
 *
 * @param {Awaited<ReturnType<typeof createUser>>} client
 * @param {string} serviceId
 * @param {Record<string, unknown>} [overrides]
 */
export async function createIncident(client, serviceId, overrides = {}) {
  const response = await client
    .post('/api/incidents')
    .send({
      service: serviceId,
      title: 'Checkout latency spike',
      severity: 'sev2',
      ...overrides,
    })
    .expect(201);
  return response.body.data;
}

export const minutes = (n) => n * 60 * 1000;
export const hours = (n) => n * 60 * minutes(1);
export const days = (n) => n * 24 * hours(1);

/** An ISO timestamp `n` days before now - the window the dashboard defaults to. */
export const daysAgo = (n) => new Date(Date.now() - days(n)).toISOString();

export { request };
