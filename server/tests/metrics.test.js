import { beforeEach, describe, expect, it } from 'vitest';
import {
  createDeployment,
  createIncident,
  createService,
  createUser,
  days,
  hours,
  minutes,
} from './helpers.js';
import { DEFAULT_WINDOW_DAYS, percentile, resolveWindow } from '../src/services/metrics.service.js';

/**
 * A fixed 10-day window, so every expected number below can be worked out by
 * hand rather than recomputed by the same code under test.
 */
const TO = new Date('2026-12-01T00:00:00.000Z');
const FROM = new Date('2026-11-21T00:00:00.000Z');
const WINDOW = `from=${FROM.toISOString()}&to=${TO.toISOString()}`;

/** An ISO timestamp `daysBefore` days before the window end. */
const at = (daysBefore, offsetMs = 0) =>
  new Date(TO.getTime() - days(daysBefore) + offsetMs).toISOString();

/**
 * Seeds the scenario the assertions describe:
 *
 *   production deployments inside the window
 *     D1  success      lead time 2h
 *     D2  success      lead time 4h
 *     D3  success      lead time 6h   <- blamed by incident I1
 *     D4  failed       (excluded from lead time, counts as a failed change)
 *   excluded
 *     D5  staging      (not delivered to users)
 *     D6  production   40 days ago, outside the window
 *
 *   incidents
 *     I1  resolved in 30m, attributed to D3
 *     I2  still open
 *     I3  resolved in 2h
 *
 * Expected: 3 successful production deploys / 10 days, lead time p50 = 4h,
 * 2 of 4 production deploys are failed changes (50%), restore times
 * [30m, 2h] -> p50 = 75m.
 */
async function seedScenario(client) {
  const service = await createService(client, { name: 'Payments API' });
  const other = await createService(client, { name: 'Search' });

  const d1 = await createDeployment(client, service.id, {
    version: 'v1',
    deployedAt: at(9),
    firstCommitAt: at(9, -hours(2)),
  });
  const d2 = await createDeployment(client, service.id, {
    version: 'v2',
    deployedAt: at(7),
    firstCommitAt: at(7, -hours(4)),
  });
  const d3 = await createDeployment(client, service.id, {
    version: 'v3',
    deployedAt: at(5),
    firstCommitAt: at(5, -hours(6)),
  });
  const d4 = await createDeployment(client, service.id, {
    version: 'v4-broken',
    status: 'failed',
    deployedAt: at(3),
    firstCommitAt: at(3, -hours(1)),
  });
  await createDeployment(client, service.id, {
    version: 'v5-staging',
    environment: 'staging',
    deployedAt: at(2),
    firstCommitAt: at(2, -hours(1)),
  });
  await createDeployment(client, service.id, {
    version: 'v0-ancient',
    deployedAt: at(40),
    firstCommitAt: at(40, -hours(1)),
  });

  await createIncident(client, service.id, {
    title: 'Payment failures after v3',
    severity: 'sev1',
    detectedAt: at(5, hours(1)),
    resolvedAt: at(5, hours(1) + minutes(30)),
    causedByDeployment: d3.id,
  });
  await createIncident(client, service.id, {
    title: 'Still investigating',
    severity: 'sev3',
    detectedAt: at(2),
  });
  await createIncident(client, service.id, {
    title: 'Slow queries',
    severity: 'sev2',
    detectedAt: at(8),
    resolvedAt: at(8, hours(2)),
  });

  return { service, other, deployments: { d1, d2, d3, d4 } };
}

describe('percentile()', () => {
  it('returns null for an empty sample', () => {
    expect(percentile([], 50)).toBeNull();
  });

  it('returns the only value for a single sample', () => {
    expect(percentile([42], 90)).toBe(42);
  });

  it('takes the midpoint of two values at p50', () => {
    expect(percentile([10, 20], 50)).toBe(15);
  });

  it('picks the exact element when the rank is a whole number', () => {
    expect(percentile([1, 2, 3], 50)).toBe(2);
  });

  it('interpolates linearly between neighbours', () => {
    // rank = 0.9 * (3 - 1) = 1.8 -> 80% of the way from 20 to 30.
    expect(percentile([10, 20, 30], 90)).toBeCloseTo(28, 10);
  });
});

describe('resolveWindow()', () => {
  it('defaults to the last 30 days', () => {
    const window = resolveWindow();
    expect(window.days).toBeCloseTo(DEFAULT_WINDOW_DAYS, 2);
  });

  it('never returns a zero-length window, which would divide by zero', () => {
    const instant = new Date('2026-12-01T00:00:00.000Z');
    expect(resolveWindow({ from: instant, to: instant }).days).toBeGreaterThan(0);
  });
});

describe('GET /api/metrics/dora', () => {
  /** @type {Awaited<ReturnType<typeof createUser>>} */
  let client;

  beforeEach(async () => {
    client = await createUser();
  });

  it('computes all four metrics over a known data set', async () => {
    await seedScenario(client);

    const response = await client.get(`/api/metrics/dora?${WINDOW}`).expect(200);
    const { metrics, overall, incidents } = response.body.data;

    // 3 successful production deploys over 10 days.
    expect(metrics.deploymentFrequency).toMatchObject({
      perDay: 0.3,
      perWeek: 2.1,
      successfulDeployments: 3,
      totalDeployments: 4,
      band: 'high',
    });

    // Lead times of the successful deploys: 2h, 4h, 6h.
    expect(metrics.leadTimeForChanges).toMatchObject({ sampleSize: 3, band: 'elite' });
    expect(metrics.leadTimeForChanges.p50Ms).toBe(hours(4));
    expect(metrics.leadTimeForChanges.p90Ms).toBe(hours(4) + 0.8 * hours(2));

    // D4 failed outright, D3 caused an incident: 2 of 4 production deploys.
    expect(metrics.changeFailureRate).toMatchObject({
      percent: 50,
      failedChanges: 2,
      incidentCausingDeployments: 1,
      totalDeployments: 4,
      band: 'low',
    });

    // Restore times 30m and 2h -> midpoint 75m.
    expect(metrics.timeToRestoreService).toMatchObject({ sampleSize: 2, band: 'high' });
    expect(metrics.timeToRestoreService.p50Ms).toBe(minutes(75));

    // Mean of high(3), elite(4), low(1), high(3) = 2.75 -> medium.
    expect(overall).toEqual({ band: 'medium', score: 2.75, measuredMetrics: 4 });

    expect(incidents).toMatchObject({ detected: 3, unresolved: 1, resolvedInWindow: 2 });
    expect(incidents.bySeverity).toEqual({ sev1: 1, sev2: 1, sev3: 1 });
  });

  it('excludes staging deployments from every metric', async () => {
    const service = await createService(client);
    await createDeployment(client, service.id, {
      version: 'staging-only',
      environment: 'staging',
      deployedAt: at(1),
      firstCommitAt: at(1, -hours(1)),
    });

    const response = await client.get(`/api/metrics/dora?${WINDOW}`).expect(200);
    expect(response.body.data.metrics.deploymentFrequency.totalDeployments).toBe(0);
  });

  it('reports unknown bands and null percentiles with no data', async () => {
    const response = await client.get(`/api/metrics/dora?${WINDOW}`).expect(200);
    const { metrics, overall } = response.body.data;

    expect(metrics.deploymentFrequency).toMatchObject({ perDay: 0, band: 'unknown' });
    expect(metrics.leadTimeForChanges.p50Ms).toBeNull();
    expect(metrics.changeFailureRate.percent).toBeNull();
    expect(metrics.timeToRestoreService.p50Ms).toBeNull();
    expect(overall.band).toBe('unknown');
  });

  it('narrows every metric when filtered to one service', async () => {
    const { other } = await seedScenario(client);
    await createDeployment(client, other.id, {
      version: 'search-v1',
      deployedAt: at(4),
      firstCommitAt: at(4, -hours(1)),
    });

    const filtered = await client
      .get(`/api/metrics/dora?${WINDOW}&service=${other.id}`)
      .expect(200);

    expect(filtered.body.data.metrics.deploymentFrequency.successfulDeployments).toBe(1);
    expect(filtered.body.data.metrics.changeFailureRate.percent).toBe(0);
    expect(filtered.body.data.metrics.timeToRestoreService.p50Ms).toBeNull();
  });

  it('never mixes accounts', async () => {
    await seedScenario(client);
    const stranger = await createUser();

    const response = await stranger.get(`/api/metrics/dora?${WINDOW}`).expect(200);
    expect(response.body.data.metrics.deploymentFrequency.totalDeployments).toBe(0);
  });

  it('404s when filtering by a service owned by somebody else', async () => {
    const stranger = await createUser();
    const theirService = await createService(stranger, { name: 'Theirs' });

    await client.get(`/api/metrics/dora?${WINDOW}&service=${theirService.id}`).expect(404);
  });

  it('rejects a reversed window', async () => {
    const response = await client
      .get(`/api/metrics/dora?from=${TO.toISOString()}&to=${FROM.toISOString()}`)
      .expect(400);

    expect(response.body.error.details[0].field).toBe('query.from');
  });

  it('returns a daily trend by default and weekly buckets on request', async () => {
    await seedScenario(client);

    const daily = await client.get(`/api/metrics/dora?${WINDOW}`).expect(200);
    // One bucket per day on which something shipped: D1-D4.
    expect(daily.body.data.trends.deployments).toHaveLength(4);
    expect(daily.body.data.trends.deployments[0]).toMatchObject({ deployments: 1 });

    const weekly = await client.get(`/api/metrics/dora?${WINDOW}&granularity=week`).expect(200);
    expect(weekly.body.data.window.granularity).toBe('week');
    expect(weekly.body.data.trends.deployments.length).toBeLessThan(4);
  });

  it('documents its own definitions in the response', async () => {
    const response = await client.get(`/api/metrics/dora?${WINDOW}`).expect(200);
    expect(response.body.data.definitions.scope).toMatch(/production/i);
  });

  it('requires authentication', async () => {
    const { request, app } = await import('./helpers.js');
    await request(app).get('/api/metrics/dora').expect(401);
  });
});

describe('GET /api/metrics/services', () => {
  it('returns one row per service, including services with no activity', async () => {
    const client = await createUser();
    await seedScenario(client);

    const response = await client.get(`/api/metrics/services?${WINDOW}`).expect(200);
    const rows = response.body.data.rows;

    expect(rows).toHaveLength(2);

    const payments = rows.find((row) => row.service.key === 'payments-api');
    expect(payments).toMatchObject({
      deployments: 4,
      successfulDeployments: 3,
      failedChanges: 2,
      changeFailurePercent: 50,
      incidentsDetected: 3,
      unresolvedIncidents: 1,
    });
    expect(payments.leadTimeP50Ms).toBe(hours(4));
    expect(payments.timeToRestoreP50Ms).toBe(minutes(75));

    // An untouched service still appears, with nulls rather than zeros for
    // percentiles - "no data" and "instant" are not the same thing.
    const search = rows.find((row) => row.service.key === 'search');
    expect(search).toMatchObject({ deployments: 0, changeFailurePercent: null });
    expect(search.leadTimeP50Ms).toBeNull();
    expect(search.lastDeployedAt).toBeNull();
  });
});
