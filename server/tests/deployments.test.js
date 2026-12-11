import { describe, expect, it } from 'vitest';
import {
  createDeployment,
  createIncident,
  createService,
  createUser,
  daysAgo,
  hours,
} from './helpers.js';

describe('POST /api/deployments', () => {
  it('records a deployment and returns the populated service', async () => {
    const client = await createUser();
    const service = await createService(client, { name: 'Payments API' });

    const deployment = await createDeployment(client, service.id, { version: 'v2.3.1' });

    expect(deployment).toMatchObject({
      version: 'v2.3.1',
      environment: 'production',
      status: 'success',
    });
    expect(deployment.service).toMatchObject({ name: 'Payments API', key: 'payments-api' });
  });

  it('exposes lead time as a virtual field', async () => {
    const client = await createUser();
    const service = await createService(client);
    const deployedAt = new Date();
    const firstCommitAt = new Date(deployedAt.getTime() - hours(5));

    const deployment = await createDeployment(client, service.id, {
      deployedAt: deployedAt.toISOString(),
      firstCommitAt: firstCommitAt.toISOString(),
    });

    expect(deployment.leadTimeMs).toBe(hours(5));
  });

  it('rejects a deployment for a service the caller does not own', async () => {
    const mine = await createUser();
    const theirs = await createUser();
    const theirService = await createService(theirs, { name: 'Theirs' });

    const response = await mine
      .post('/api/deployments')
      .send({ service: theirService.id, version: 'v1', firstCommitAt: daysAgo(1) })
      .expect(404);

    expect(response.body.error.message).toBe('Service not found');
  });

  it('rejects a commit authored after the deployment', async () => {
    const client = await createUser();
    const service = await createService(client);

    const response = await client
      .post('/api/deployments')
      .send({
        service: service.id,
        version: 'v1',
        firstCommitAt: new Date().toISOString(),
        deployedAt: daysAgo(3),
      })
      .expect(400);

    expect(response.body.error.details[0]).toMatchObject({ field: 'body.firstCommitAt' });
  });

  it('rejects a missing firstCommitAt, since lead time needs it', async () => {
    const client = await createUser();
    const service = await createService(client);

    const response = await client
      .post('/api/deployments')
      .send({ service: service.id, version: 'v1' })
      .expect(400);

    expect(response.body.error.details[0].field).toBe('body.firstCommitAt');
  });

  it('rejects a malformed commit SHA', async () => {
    const client = await createUser();
    const service = await createService(client);

    const response = await client
      .post('/api/deployments')
      .send({ service: service.id, version: 'v1', firstCommitAt: daysAgo(1), commitSha: 'zzz' })
      .expect(400);

    expect(response.body.error.details[0].field).toBe('body.commitSha');
  });

  it('marks a deployment as a rollback when it reverts another', async () => {
    const client = await createUser();
    const service = await createService(client);
    const bad = await createDeployment(client, service.id, { version: 'v2.0.0' });

    const revert = await createDeployment(client, service.id, {
      version: 'v1.9.9',
      rollbackOf: bad.id,
    });

    expect(revert.isRollback).toBe(true);
    expect(revert.rollbackOf).toBe(bad.id);
  });

  it('refuses to roll back a deployment of a different service', async () => {
    const client = await createUser();
    const payments = await createService(client, { name: 'Payments API' });
    const search = await createService(client, { name: 'Search' });
    const paymentsDeploy = await createDeployment(client, payments.id);

    const response = await client
      .post('/api/deployments')
      .send({
        service: search.id,
        version: 'v1',
        firstCommitAt: daysAgo(1),
        rollbackOf: paymentsDeploy.id,
      })
      .expect(400);

    expect(response.body.error.details[0].field).toBe('rollbackOf');
  });

  it('refuses to roll back an unknown deployment', async () => {
    const client = await createUser();
    const service = await createService(client);

    await client
      .post('/api/deployments')
      .send({
        service: service.id,
        version: 'v1',
        firstCommitAt: daysAgo(1),
        rollbackOf: '0123456789abcdef01234567',
      })
      .expect(400);
  });
});

describe('GET /api/deployments', () => {
  it('filters by service, environment, status and date window', async () => {
    const client = await createUser();
    const payments = await createService(client, { name: 'Payments API' });
    const search = await createService(client, { name: 'Search' });

    await createDeployment(client, payments.id, { version: 'old', deployedAt: daysAgo(40) });
    await createDeployment(client, payments.id, { version: 'recent', deployedAt: daysAgo(2) });
    await createDeployment(client, payments.id, {
      version: 'staging',
      environment: 'staging',
      deployedAt: daysAgo(1),
    });
    await createDeployment(client, payments.id, {
      version: 'broken',
      status: 'failed',
      deployedAt: daysAgo(1),
    });
    await createDeployment(client, search.id, { version: 'other-service' });

    const byService = await client.get(`/api/deployments?service=${payments.id}`).expect(200);
    expect(byService.body.meta.total).toBe(4);

    const byEnvironment = await client.get('/api/deployments?environment=staging').expect(200);
    expect(byEnvironment.body.data).toHaveLength(1);

    const byStatus = await client.get('/api/deployments?status=failed').expect(200);
    expect(byStatus.body.data[0].version).toBe('broken');

    const byWindow = await client.get(`/api/deployments?from=${daysAgo(30)}`).expect(200);
    expect(byWindow.body.data.map((d) => d.version)).not.toContain('old');
  });

  it('returns newest first', async () => {
    const client = await createUser();
    const service = await createService(client);
    await createDeployment(client, service.id, { version: 'first', deployedAt: daysAgo(5) });
    await createDeployment(client, service.id, { version: 'second', deployedAt: daysAgo(1) });

    const response = await client.get('/api/deployments').expect(200);
    expect(response.body.data.map((d) => d.version)).toEqual(['second', 'first']);
  });

  it('rejects a reversed date window', async () => {
    const client = await createUser();
    const response = await client
      .get(`/api/deployments?from=${daysAgo(1)}&to=${daysAgo(10)}`)
      .expect(400);

    expect(response.body.error.details[0].field).toBe('query.from');
  });

  it("hides other accounts' deployments", async () => {
    const mine = await createUser();
    const theirs = await createUser();
    const theirService = await createService(theirs, { name: 'Theirs' });
    await createDeployment(theirs, theirService.id);

    const response = await mine.get('/api/deployments').expect(200);
    expect(response.body.data).toHaveLength(0);
  });
});

describe('GET /api/deployments/:id', () => {
  it('lists the incidents attributed to it', async () => {
    const client = await createUser();
    const service = await createService(client);
    const deployment = await createDeployment(client, service.id);
    await createIncident(client, service.id, {
      title: 'Caused by the release',
      causedByDeployment: deployment.id,
    });

    const response = await client.get(`/api/deployments/${deployment.id}`).expect(200);
    expect(response.body.data.attributedIncidents).toHaveLength(1);
    expect(response.body.data.attributedIncidents[0].title).toBe('Caused by the release');
  });
});

describe('PATCH /api/deployments/:id', () => {
  it('updates the status', async () => {
    const client = await createUser();
    const service = await createService(client);
    const deployment = await createDeployment(client, service.id);

    const response = await client
      .patch(`/api/deployments/${deployment.id}`)
      .send({ status: 'rolled_back' })
      .expect(200);

    expect(response.body.data.status).toBe('rolled_back');
  });

  it('still enforces chronology on update', async () => {
    const client = await createUser();
    const service = await createService(client);
    const deployment = await createDeployment(client, service.id, { deployedAt: daysAgo(5) });

    // Model-level validation catches this even though only one of the two
    // fields is present in the request.
    const response = await client
      .patch(`/api/deployments/${deployment.id}`)
      .send({ firstCommitAt: new Date().toISOString() })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details[0].field).toBe('firstCommitAt');
  });
});

describe('DELETE /api/deployments/:id', () => {
  it('unlinks attributed incidents instead of deleting them', async () => {
    const client = await createUser();
    const service = await createService(client);
    const deployment = await createDeployment(client, service.id);
    const incident = await createIncident(client, service.id, {
      causedByDeployment: deployment.id,
    });

    const response = await client.delete(`/api/deployments/${deployment.id}`).expect(200);
    expect(response.body.data.unlinkedIncidents).toBe(1);

    const survivor = await client.get(`/api/incidents/${incident.id}`).expect(200);
    expect(survivor.body.data.causedByDeployment).toBeNull();
  });

  it('clears rollback links pointing at it', async () => {
    const client = await createUser();
    const service = await createService(client);
    const original = await createDeployment(client, service.id, { version: 'v1' });
    const revert = await createDeployment(client, service.id, {
      version: 'v0',
      rollbackOf: original.id,
    });

    const response = await client.delete(`/api/deployments/${original.id}`).expect(200);
    expect(response.body.data.clearedRollbackLinks).toBe(1);

    const remaining = await client.get(`/api/deployments/${revert.id}`).expect(200);
    expect(remaining.body.data.rollbackOf).toBeNull();
    expect(remaining.body.data.isRollback).toBe(false);
  });

  it("returns 404 when deleting another account's deployment", async () => {
    const mine = await createUser();
    const theirs = await createUser();
    const theirService = await createService(theirs, { name: 'Theirs' });
    const theirDeployment = await createDeployment(theirs, theirService.id);

    await mine.delete(`/api/deployments/${theirDeployment.id}`).expect(404);
  });
});
