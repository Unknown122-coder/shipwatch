import { describe, expect, it } from 'vitest';
import { createDeployment, createIncident, createService, createUser } from './helpers.js';

describe('POST /api/services', () => {
  it('derives a URL-safe key from the name', async () => {
    const client = await createUser();
    const service = await createService(client, { name: 'Payments API v2' });
    expect(service.key).toBe('payments-api-v2');
  });

  it('accepts an explicit key and defaults the tier', async () => {
    const client = await createUser();
    const service = await createService(client, {
      name: 'Search',
      key: 'search-svc',
      tier: undefined,
    });
    expect(service).toMatchObject({ key: 'search-svc', tier: 'standard' });
  });

  it('rejects a key with illegal characters', async () => {
    const client = await createUser();
    const response = await client
      .post('/api/services')
      .send({ name: 'Bad Key', key: 'Not A Key!' })
      .expect(400);

    expect(response.body.error.details[0]).toMatchObject({ field: 'body.key' });
  });

  it('rejects a non-URL repo link', async () => {
    const client = await createUser();
    const response = await client
      .post('/api/services')
      .send({ name: 'Repo Test', repoUrl: 'github dot com' })
      .expect(400);

    expect(response.body.error.details[0].field).toBe('body.repoUrl');
  });

  it('rejects two services with the same key for one account', async () => {
    const client = await createUser();
    await createService(client, { name: 'Payments API' });

    const response = await client.post('/api/services').send({ name: 'Payments API' }).expect(409);

    expect(response.body.error.code).toBe('DUPLICATE_KEY');
  });

  it('allows two different accounts to use the same key', async () => {
    const first = await createUser();
    const second = await createUser();

    await createService(first, { name: 'Payments API' });
    const theirs = await createService(second, { name: 'Payments API' });

    expect(theirs.key).toBe('payments-api');
  });

  it('requires authentication', async () => {
    const { request, app } = await import('./helpers.js');
    await request(app).post('/api/services').send({ name: 'Anonymous' }).expect(401);
  });
});

describe('GET /api/services', () => {
  it("returns only the caller's services, with pagination metadata", async () => {
    const mine = await createUser();
    const theirs = await createUser();
    await createService(mine, { name: 'Alpha' });
    await createService(mine, { name: 'Beta' });
    await createService(theirs, { name: 'Not Mine' });

    const response = await mine.get('/api/services').expect(200);

    expect(response.body.data.map((service) => service.name)).toEqual(['Alpha', 'Beta']);
    expect(response.body.meta).toEqual({ page: 1, limit: 20, total: 2, pages: 1 });
  });

  it('paginates', async () => {
    const client = await createUser();
    for (const name of ['One', 'Two', 'Three']) {
      await createService(client, { name });
    }

    const response = await client.get('/api/services?page=2&limit=2').expect(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.meta).toMatchObject({ page: 2, pages: 2, total: 3 });
  });

  it('filters by search term and tier', async () => {
    const client = await createUser();
    await createService(client, { name: 'Payments API', team: 'core', tier: 'critical' });
    await createService(client, { name: 'Email Worker', team: 'growth', tier: 'standard' });

    const bySearch = await client.get('/api/services?search=payments').expect(200);
    expect(bySearch.body.data).toHaveLength(1);

    const byTeam = await client.get('/api/services?search=growth').expect(200);
    expect(byTeam.body.data[0].name).toBe('Email Worker');

    const byTier = await client.get('/api/services?tier=critical').expect(200);
    expect(byTier.body.data[0].name).toBe('Payments API');
  });

  it('treats regex characters in a search term as literal text', async () => {
    const client = await createUser();
    await createService(client, { name: 'C++ Builder' });

    // An unescaped "+" would make this an invalid regex and throw a 500.
    const response = await client.get('/api/services?search=C%2B%2B').expect(200);
    expect(response.body.data).toHaveLength(1);
  });

  it('rejects an out-of-range limit', async () => {
    const client = await createUser();
    const response = await client.get('/api/services?limit=500').expect(400);
    expect(response.body.error.details[0].field).toBe('query.limit');
  });
});

describe('GET /api/services/:id', () => {
  it('includes dependent record counts', async () => {
    const client = await createUser();
    const service = await createService(client);
    await createDeployment(client, service.id);
    await createIncident(client, service.id);

    const response = await client.get(`/api/services/${service.id}`).expect(200);
    expect(response.body.data.counts).toEqual({ deployments: 1, incidents: 1 });
  });

  it("returns 404 for another account's service", async () => {
    const mine = await createUser();
    const theirs = await createUser();
    const service = await createService(theirs, { name: 'Theirs' });

    await mine.get(`/api/services/${service.id}`).expect(404);
  });

  it('returns 400 for a malformed id', async () => {
    const client = await createUser();
    const response = await client.get('/api/services/not-an-object-id').expect(400);
    expect(response.body.error.details[0].field).toBe('params.id');
  });
});

describe('PATCH /api/services/:id', () => {
  it('updates only the fields provided', async () => {
    const client = await createUser();
    const service = await createService(client, { name: 'Payments API', team: 'core' });

    const response = await client
      .patch(`/api/services/${service.id}`)
      .send({ tier: 'high' })
      .expect(200);

    expect(response.body.data).toMatchObject({ name: 'Payments API', team: 'core', tier: 'high' });
  });

  it('rejects an empty body', async () => {
    const client = await createUser();
    const service = await createService(client);
    await client.patch(`/api/services/${service.id}`).send({}).expect(400);
  });

  it('rejects an invalid tier', async () => {
    const client = await createUser();
    const service = await createService(client);
    const response = await client
      .patch(`/api/services/${service.id}`)
      .send({ tier: 'platinum' })
      .expect(400);

    expect(response.body.error.details[0].field).toBe('body.tier');
  });
});

describe('DELETE /api/services/:id', () => {
  it('deletes a service with no history', async () => {
    const client = await createUser();
    const service = await createService(client);

    await client.delete(`/api/services/${service.id}`).expect(200);
    await client.get(`/api/services/${service.id}`).expect(404);
  });

  it('refuses to orphan deployments and incidents', async () => {
    const client = await createUser();
    const service = await createService(client);
    await createDeployment(client, service.id);
    await createIncident(client, service.id);

    const response = await client.delete(`/api/services/${service.id}`).expect(409);
    expect(response.body.error.message).toMatch(/1 deployment\(s\) and 1 incident\(s\)/);

    // Still there.
    await client.get(`/api/services/${service.id}`).expect(200);
  });

  it('cascades when force=true', async () => {
    const client = await createUser();
    const service = await createService(client);
    await createDeployment(client, service.id);
    await createIncident(client, service.id);

    const response = await client.delete(`/api/services/${service.id}?force=true`).expect(200);
    expect(response.body.data.deleted).toEqual({
      service: service.id,
      deployments: 1,
      incidents: 1,
    });

    const deployments = await client.get('/api/deployments').expect(200);
    const incidents = await client.get('/api/incidents').expect(200);
    expect(deployments.body.data).toHaveLength(0);
    expect(incidents.body.data).toHaveLength(0);
  });
});
