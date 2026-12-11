import { describe, expect, it } from 'vitest';
import {
  createDeployment,
  createIncident,
  createService,
  createUser,
  daysAgo,
  hours,
  minutes,
} from './helpers.js';

describe('POST /api/incidents', () => {
  it('opens an incident with sensible defaults', async () => {
    const client = await createUser();
    const service = await createService(client);

    const incident = await createIncident(client, service.id, { severity: undefined });

    expect(incident).toMatchObject({ status: 'open', severity: 'sev3' });
    expect(incident.resolvedAt).toBeNull();
    expect(incident.timeToRestoreMs).toBeNull();
  });

  it('fills in resolvedAt when an incident is created already resolved', async () => {
    const client = await createUser();
    const service = await createService(client);

    const incident = await createIncident(client, service.id, { status: 'resolved' });

    // Resolution is one fact in two fields; the model keeps them consistent.
    expect(incident.resolvedAt).not.toBeNull();
    expect(incident.timeToRestoreMs).toBeGreaterThanOrEqual(0);
  });

  it('infers resolved status from a resolvedAt timestamp', async () => {
    const client = await createUser();
    const service = await createService(client);

    const incident = await createIncident(client, service.id, {
      detectedAt: daysAgo(2),
      resolvedAt: daysAgo(1),
    });

    expect(incident.status).toBe('resolved');
    expect(incident.timeToRestoreMs).toBe(hours(24));
  });

  it('rejects a resolution that precedes detection', async () => {
    const client = await createUser();
    const service = await createService(client);

    const response = await client
      .post('/api/incidents')
      .send({
        service: service.id,
        title: 'Time travel',
        detectedAt: daysAgo(1),
        resolvedAt: daysAgo(3),
      })
      .expect(400);

    expect(response.body.error.details[0]).toMatchObject({ field: 'body.resolvedAt' });
  });

  it('rejects a title that is too short', async () => {
    const client = await createUser();
    const service = await createService(client);

    const response = await client
      .post('/api/incidents')
      .send({ service: service.id, title: 'x' })
      .expect(400);

    expect(response.body.error.details[0].field).toBe('body.title');
  });

  it('rejects an unknown severity', async () => {
    const client = await createUser();
    const service = await createService(client);

    const response = await client
      .post('/api/incidents')
      .send({ service: service.id, title: 'Bad severity', severity: 'sev9' })
      .expect(400);

    expect(response.body.error.details[0].field).toBe('body.severity');
  });

  it('attributes an incident to a deployment of the same service', async () => {
    const client = await createUser();
    const service = await createService(client);
    const deployment = await createDeployment(client, service.id, { version: 'v3.0.0' });

    const incident = await createIncident(client, service.id, {
      causedByDeployment: deployment.id,
    });

    expect(incident.causedByDeployment).toBe(deployment.id);
  });

  it('refuses to blame a deployment of a different service', async () => {
    const client = await createUser();
    const payments = await createService(client, { name: 'Payments API' });
    const search = await createService(client, { name: 'Search' });
    const paymentsDeploy = await createDeployment(client, payments.id);

    const response = await client
      .post('/api/incidents')
      .send({
        service: search.id,
        title: 'Wrong attribution',
        causedByDeployment: paymentsDeploy.id,
      })
      .expect(400);

    expect(response.body.error.details[0].field).toBe('causedByDeployment');
  });

  it("refuses to blame another account's deployment", async () => {
    const mine = await createUser();
    const theirs = await createUser();
    const myService = await createService(mine, { name: 'Mine' });
    const theirService = await createService(theirs, { name: 'Theirs' });
    const theirDeployment = await createDeployment(theirs, theirService.id);

    await mine
      .post('/api/incidents')
      .send({
        service: myService.id,
        title: 'Cross-account',
        causedByDeployment: theirDeployment.id,
      })
      .expect(400);
  });
});

describe('PATCH /api/incidents/:id', () => {
  it('walks an incident through its lifecycle', async () => {
    const client = await createUser();
    const service = await createService(client);
    const incident = await createIncident(client, service.id, { detectedAt: daysAgo(1) });

    const mitigated = await client
      .patch(`/api/incidents/${incident.id}`)
      .send({ status: 'mitigated' })
      .expect(200);
    expect(mitigated.body.data.resolvedAt).toBeNull();

    const resolved = await client
      .patch(`/api/incidents/${incident.id}`)
      .send({ status: 'resolved' })
      .expect(200);
    expect(resolved.body.data.resolvedAt).not.toBeNull();
    expect(resolved.body.data.timeToRestoreMs).toBeGreaterThan(hours(23));
  });

  it('clears the resolution timestamp when an incident is reopened', async () => {
    const client = await createUser();
    const service = await createService(client);
    const incident = await createIncident(client, service.id, {
      detectedAt: daysAgo(2),
      resolvedAt: daysAgo(1),
    });

    const reopened = await client
      .patch(`/api/incidents/${incident.id}`)
      .send({ status: 'open' })
      .expect(200);

    // Otherwise the record would claim to be open while still reporting a
    // restore time, and would keep skewing MTTR.
    expect(reopened.body.data.status).toBe('open');
    expect(reopened.body.data.resolvedAt).toBeNull();
    expect(reopened.body.data.timeToRestoreMs).toBeNull();
  });

  it('rejects an empty update', async () => {
    const client = await createUser();
    const service = await createService(client);
    const incident = await createIncident(client, service.id);

    await client.patch(`/api/incidents/${incident.id}`).send({}).expect(400);
  });
});

describe('GET /api/incidents', () => {
  it('filters by status, severity and service', async () => {
    const client = await createUser();
    const payments = await createService(client, { name: 'Payments API' });
    const search = await createService(client, { name: 'Search' });

    await createIncident(client, payments.id, { title: 'Open sev1', severity: 'sev1' });
    await createIncident(client, payments.id, {
      title: 'Resolved sev3',
      severity: 'sev3',
      detectedAt: daysAgo(2),
      resolvedAt: daysAgo(2 - 1 / 24),
    });
    await createIncident(client, search.id, { title: 'Other service' });

    const open = await client.get('/api/incidents?status=open').expect(200);
    expect(open.body.data).toHaveLength(2);

    const sev1 = await client.get('/api/incidents?severity=sev1').expect(200);
    expect(sev1.body.data[0].title).toBe('Open sev1');

    const byService = await client.get(`/api/incidents?service=${search.id}`).expect(200);
    expect(byService.body.data).toHaveLength(1);
  });

  it('lists unresolved incidents before resolved ones', async () => {
    const client = await createUser();
    const service = await createService(client);
    await createIncident(client, service.id, {
      title: 'Already fixed',
      detectedAt: daysAgo(1),
      resolvedAt: daysAgo(0.5),
    });
    await createIncident(client, service.id, { title: 'Still broken', detectedAt: daysAgo(3) });

    const response = await client.get('/api/incidents').expect(200);
    expect(response.body.data.map((incident) => incident.title)).toEqual([
      'Still broken',
      'Already fixed',
    ]);
  });

  it('populates the service and the blamed deployment', async () => {
    const client = await createUser();
    const service = await createService(client, { name: 'Payments API' });
    const deployment = await createDeployment(client, service.id, { version: 'v9' });
    await createIncident(client, service.id, { causedByDeployment: deployment.id });

    const response = await client.get('/api/incidents').expect(200);
    expect(response.body.data[0].service.name).toBe('Payments API');
    expect(response.body.data[0].causedByDeployment.version).toBe('v9');
  });
});

describe('DELETE /api/incidents/:id', () => {
  it('deletes an incident but leaves the deployment intact', async () => {
    const client = await createUser();
    const service = await createService(client);
    const deployment = await createDeployment(client, service.id);
    const incident = await createIncident(client, service.id, {
      causedByDeployment: deployment.id,
    });

    await client.delete(`/api/incidents/${incident.id}`).expect(200);
    await client.get(`/api/incidents/${incident.id}`).expect(404);
    await client.get(`/api/deployments/${deployment.id}`).expect(200);
  });

  it("cannot delete another account's incident", async () => {
    const mine = await createUser();
    const theirs = await createUser();
    const theirService = await createService(theirs, { name: 'Theirs' });
    const theirIncident = await createIncident(theirs, theirService.id);

    await mine.delete(`/api/incidents/${theirIncident.id}`).expect(404);
  });
});

describe('incident severity window', () => {
  it('accepts a detection time inside the last hour', async () => {
    const client = await createUser();
    const service = await createService(client);
    const detectedAt = new Date(Date.now() - minutes(10)).toISOString();

    const incident = await createIncident(client, service.id, { detectedAt });
    expect(new Date(incident.detectedAt).toISOString()).toBe(detectedAt);
  });
});
