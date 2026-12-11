import mongoose from 'mongoose';
import { Deployment } from '../models/Deployment.js';
import { Incident } from '../models/Incident.js';
import { Service } from '../models/Service.js';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

/** Default reporting window when the caller does not supply one. */
export const DEFAULT_WINDOW_DAYS = 30;

/**
 * Performance bands from the DORA "Accelerate State of DevOps" research.
 *
 * Each entry is an upper bound (inclusive) for its band, except deployment
 * frequency which is a lower bound because more is better. These are the
 * published cluster boundaries, rounded to values a reader can sanity-check:
 *
 *   - Deployment frequency: elite ships on demand (>= 1/day), high at least
 *     weekly, medium at least monthly, low less often than monthly.
 *   - Lead time for changes: elite < 1 day, high < 1 week, medium < 1 month.
 *   - Change failure rate: elite <= 5%, high <= 10%, medium <= 15%.
 *   - Time to restore service: elite < 1 hour, high < 1 day, medium < 1 week.
 */
export const DORA_THRESHOLDS = {
  deploymentFrequencyPerDay: [
    { band: 'elite', atLeast: 1 },
    { band: 'high', atLeast: 1 / 7 },
    { band: 'medium', atLeast: 1 / 30 },
    { band: 'low', atLeast: 0 },
  ],
  leadTimeMs: [
    { band: 'elite', atMost: DAY_MS },
    { band: 'high', atMost: WEEK_MS },
    { band: 'medium', atMost: 30 * DAY_MS },
    { band: 'low', atMost: Number.POSITIVE_INFINITY },
  ],
  changeFailurePercent: [
    { band: 'elite', atMost: 5 },
    { band: 'high', atMost: 10 },
    { band: 'medium', atMost: 15 },
    { band: 'low', atMost: Number.POSITIVE_INFINITY },
  ],
  timeToRestoreMs: [
    { band: 'elite', atMost: HOUR_MS },
    { band: 'high', atMost: DAY_MS },
    { band: 'medium', atMost: WEEK_MS },
    { band: 'low', atMost: Number.POSITIVE_INFINITY },
  ],
};

const BAND_SCORES = { low: 1, medium: 2, high: 3, elite: 4 };

/**
 * Picks the band for a "higher is better" metric.
 *
 * @param {number|null} value
 * @param {{ band: string, atLeast: number }[]} thresholds
 */
function bandAtLeast(value, thresholds) {
  if (value === null || Number.isNaN(value)) return 'unknown';
  return thresholds.find((entry) => value >= entry.atLeast)?.band ?? 'low';
}

/**
 * Picks the band for a "lower is better" metric.
 *
 * @param {number|null} value
 * @param {{ band: string, atMost: number }[]} thresholds
 */
function bandAtMost(value, thresholds) {
  if (value === null || Number.isNaN(value)) return 'unknown';
  return thresholds.find((entry) => value <= entry.atMost)?.band ?? 'low';
}

/**
 * Linear-interpolated percentile over an ascending array.
 *
 * Computed in JavaScript rather than with the `$percentile` aggregation
 * operator so the result is identical on every MongoDB version the project
 * supports, and so the maths is readable in one place. The sample sizes here
 * (deployments per month) are far too small for that to cost anything.
 *
 * @param {number[]} ascending
 * @param {number} p Percentile between 0 and 100.
 * @returns {number|null} null when there is no data.
 */
export function percentile(ascending, p) {
  if (!Array.isArray(ascending) || ascending.length === 0) return null;
  if (ascending.length === 1) return ascending[0];

  const rank = (p / 100) * (ascending.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  if (lower === upper) return ascending[lower];

  return ascending[lower] + (ascending[upper] - ascending[lower]) * (rank - lower);
}

/**
 * Normalises the requested reporting window.
 *
 * @param {{ from?: Date, to?: Date }} input
 * @returns {{ from: Date, to: Date, days: number }}
 */
export function resolveWindow({ from, to } = {}) {
  const end = to ?? new Date();
  const start = from ?? new Date(end.getTime() - DEFAULT_WINDOW_DAYS * DAY_MS);
  // A window shorter than a day would make "deploys per day" meaningless.
  const days = Math.max((end.getTime() - start.getTime()) / DAY_MS, 1 / 24);
  return { from: start, to: end, days };
}

/** Aggregation pipelines do not cast strings, so ids are converted up front. */
function toObjectId(value) {
  return value instanceof mongoose.Types.ObjectId
    ? value
    : new mongoose.Types.ObjectId(String(value));
}

/**
 * Computes the four DORA metrics for one account.
 *
 * Only production deployments count: a staging deploy is not a change
 * delivered to users, so including them would inflate frequency and deflate
 * failure rate. That decision is the single most load-bearing assumption in
 * this module and is surfaced to the client in `definitions`.
 *
 * @param {{ userId: string, from?: Date, to?: Date, service?: string, granularity?: 'day'|'week' }} args
 */
export async function computeDoraMetrics({ userId, from, to, service, granularity = 'day' }) {
  const window = resolveWindow({ from, to });
  const owner = toObjectId(userId);
  const serviceFilter = service ? { service: toObjectId(service) } : {};

  const [deploymentFacets] = await Deployment.aggregate([
    {
      $match: {
        createdBy: owner,
        environment: 'production',
        deployedAt: { $gte: window.from, $lte: window.to },
        ...serviceFilter,
      },
    },
    // Pull in any incident that blames this deployment. A deploy that reported
    // success but caused an outage is still a failed change.
    {
      $lookup: {
        from: Incident.collection.name,
        localField: '_id',
        foreignField: 'causedByDeployment',
        as: 'attributedIncidents',
      },
    },
    {
      $addFields: {
        leadTimeMs: { $subtract: ['$deployedAt', '$firstCommitAt'] },
        isFailedChange: {
          $or: [
            { $in: ['$status', ['failed', 'rolled_back']] },
            { $gt: [{ $size: '$attributedIncidents' }, 0] },
          ],
        },
      },
    },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              successful: { $sum: { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] } },
              failedChanges: { $sum: { $cond: ['$isFailedChange', 1, 0] } },
              incidentCausing: {
                $sum: { $cond: [{ $gt: [{ $size: '$attributedIncidents' }, 0] }, 1, 0] },
              },
            },
          },
        ],
        // Lead time is only meaningful for changes that actually shipped.
        leadTimes: [
          { $match: { status: 'success' } },
          { $sort: { leadTimeMs: 1 } },
          { $group: { _id: null, values: { $push: '$leadTimeMs' } } },
        ],
        trend: [
          {
            $group: {
              _id: {
                $dateTrunc: { date: '$deployedAt', unit: granularity, startOfWeek: 'monday' },
              },
              deployments: { $sum: 1 },
              failedChanges: { $sum: { $cond: ['$isFailedChange', 1, 0] } },
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]);

  const [incidentFacets] = await Incident.aggregate([
    {
      $match: {
        createdBy: owner,
        detectedAt: { $lte: window.to },
        ...serviceFilter,
      },
    },
    { $addFields: { timeToRestoreMs: { $subtract: ['$resolvedAt', '$detectedAt'] } } },
    {
      $facet: {
        // Restore time is measured on incidents resolved inside the window,
        // so a long-running outage lands in the period it was actually fixed.
        restoreTimes: [
          {
            $match: {
              status: 'resolved',
              resolvedAt: { $gte: window.from, $lte: window.to },
            },
          },
          { $sort: { timeToRestoreMs: 1 } },
          { $group: { _id: null, values: { $push: '$timeToRestoreMs' } } },
        ],
        // `detected` is scoped to the window; `unresolved` deliberately is
        // not, because an incident opened before the window and still open is
        // exactly the thing an on-call engineer needs to see.
        counts: [
          {
            $group: {
              _id: null,
              detected: { $sum: { $cond: [{ $gte: ['$detectedAt', window.from] }, 1, 0] } },
              unresolved: { $sum: { $cond: [{ $ne: ['$status', 'resolved'] }, 1, 0] } },
            },
          },
        ],
        bySeverity: [
          { $match: { detectedAt: { $gte: window.from } } },
          { $group: { _id: '$severity', count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
        trend: [
          { $match: { detectedAt: { $gte: window.from } } },
          {
            $group: {
              _id: {
                $dateTrunc: { date: '$detectedAt', unit: granularity, startOfWeek: 'monday' },
              },
              incidents: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]);

  const totals = deploymentFacets?.totals?.[0] ?? {
    total: 0,
    successful: 0,
    failedChanges: 0,
    incidentCausing: 0,
  };
  const leadTimes = deploymentFacets?.leadTimes?.[0]?.values ?? [];
  const restoreTimes = incidentFacets?.restoreTimes?.[0]?.values ?? [];
  const incidentCounts = incidentFacets?.counts?.[0] ?? { detected: 0, unresolved: 0 };

  const perDay = totals.successful / window.days;
  const changeFailurePercent =
    totals.total > 0 ? round((totals.failedChanges / totals.total) * 100, 1) : null;
  const leadTimeP50 = percentile(leadTimes, 50);
  const restoreP50 = percentile(restoreTimes, 50);

  const metrics = {
    deploymentFrequency: {
      perDay: round(perDay, 2),
      perWeek: round(perDay * 7, 1),
      successfulDeployments: totals.successful,
      totalDeployments: totals.total,
      band:
        totals.total > 0
          ? bandAtLeast(perDay, DORA_THRESHOLDS.deploymentFrequencyPerDay)
          : 'unknown',
    },
    leadTimeForChanges: {
      p50Ms: leadTimeP50 === null ? null : Math.round(leadTimeP50),
      p90Ms: percentile(leadTimes, 90) === null ? null : Math.round(percentile(leadTimes, 90)),
      sampleSize: leadTimes.length,
      band: bandAtMost(leadTimeP50, DORA_THRESHOLDS.leadTimeMs),
    },
    changeFailureRate: {
      percent: changeFailurePercent,
      failedChanges: totals.failedChanges,
      incidentCausingDeployments: totals.incidentCausing,
      totalDeployments: totals.total,
      band: bandAtMost(changeFailurePercent, DORA_THRESHOLDS.changeFailurePercent),
    },
    timeToRestoreService: {
      p50Ms: restoreP50 === null ? null : Math.round(restoreP50),
      p90Ms:
        percentile(restoreTimes, 90) === null ? null : Math.round(percentile(restoreTimes, 90)),
      sampleSize: restoreTimes.length,
      band: bandAtMost(restoreP50, DORA_THRESHOLDS.timeToRestoreMs),
    },
  };

  return {
    window: {
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      days: round(window.days, 2),
      granularity,
    },
    metrics,
    overall: overallBand(metrics),
    incidents: {
      detected: incidentCounts.detected,
      unresolved: incidentCounts.unresolved,
      resolvedInWindow: restoreTimes.length,
      bySeverity: Object.fromEntries(
        (incidentFacets?.bySeverity ?? []).map((row) => [row._id, row.count]),
      ),
    },
    trends: {
      deployments: (deploymentFacets?.trend ?? []).map((row) => ({
        bucket: row._id.toISOString(),
        deployments: row.deployments,
        failedChanges: row.failedChanges,
      })),
      incidents: (incidentFacets?.trend ?? []).map((row) => ({
        bucket: row._id.toISOString(),
        incidents: row.incidents,
      })),
    },
    definitions: {
      scope: 'Production deployments only; staging and development are excluded.',
      deploymentFrequency: 'Successful production deployments divided by the length of the window.',
      leadTimeForChanges:
        'Median time from the earliest commit in a release (firstCommitAt) to its deployment.',
      changeFailureRate:
        'Share of production deployments that either reported failed/rolled_back or have an incident attributed to them.',
      timeToRestoreService:
        'Median time from incident detection to resolution, for incidents resolved inside the window.',
    },
  };
}

/**
 * Per-service table behind the dashboard breakdown.
 *
 * Runs one aggregation per collection and joins in memory: the alternative
 * ($unionWith or a $lookup with a sub-pipeline) is harder to read for the
 * same result at this data size.
 *
 * @param {{ userId: string, from?: Date, to?: Date }} args
 */
export async function computeServiceBreakdown({ userId, from, to }) {
  const window = resolveWindow({ from, to });
  const owner = toObjectId(userId);

  const [services, deploymentRows, incidentRows] = await Promise.all([
    Service.find({ createdBy: owner }).sort({ name: 1 }).lean(),
    Deployment.aggregate([
      {
        $match: {
          createdBy: owner,
          environment: 'production',
          deployedAt: { $gte: window.from, $lte: window.to },
        },
      },
      {
        $lookup: {
          from: Incident.collection.name,
          localField: '_id',
          foreignField: 'causedByDeployment',
          as: 'attributedIncidents',
        },
      },
      {
        $addFields: {
          leadTimeMs: { $subtract: ['$deployedAt', '$firstCommitAt'] },
          isFailedChange: {
            $or: [
              { $in: ['$status', ['failed', 'rolled_back']] },
              { $gt: [{ $size: '$attributedIncidents' }, 0] },
            ],
          },
        },
      },
      { $sort: { leadTimeMs: 1 } },
      {
        $group: {
          _id: '$service',
          total: { $sum: 1 },
          successful: { $sum: { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] } },
          failedChanges: { $sum: { $cond: ['$isFailedChange', 1, 0] } },
          leadTimes: {
            $push: { $cond: [{ $eq: ['$status', 'success'] }, '$leadTimeMs', '$$REMOVE'] },
          },
          lastDeployedAt: { $max: '$deployedAt' },
        },
      },
    ]),
    Incident.aggregate([
      { $match: { createdBy: owner, detectedAt: { $lte: window.to } } },
      { $addFields: { timeToRestoreMs: { $subtract: ['$resolvedAt', '$detectedAt'] } } },
      { $sort: { timeToRestoreMs: 1 } },
      {
        $group: {
          _id: '$service',
          detected: {
            $sum: { $cond: [{ $gte: ['$detectedAt', window.from] }, 1, 0] },
          },
          unresolved: {
            $sum: { $cond: [{ $ne: ['$status', 'resolved'] }, 1, 0] },
          },
          restoreTimes: {
            $push: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$status', 'resolved'] },
                    { $gte: ['$resolvedAt', window.from] },
                    { $lte: ['$resolvedAt', window.to] },
                  ],
                },
                '$timeToRestoreMs',
                '$$REMOVE',
              ],
            },
          },
        },
      },
    ]),
  ]);

  const deploymentsByService = new Map(deploymentRows.map((row) => [String(row._id), row]));
  const incidentsByService = new Map(incidentRows.map((row) => [String(row._id), row]));

  const rows = services.map((service) => {
    const deployments = deploymentsByService.get(String(service._id));
    const incidents = incidentsByService.get(String(service._id));
    const leadTimeP50 = percentile(deployments?.leadTimes ?? [], 50);
    const restoreP50 = percentile(incidents?.restoreTimes ?? [], 50);

    return {
      service: {
        id: String(service._id),
        name: service.name,
        key: service.key,
        tier: service.tier,
      },
      deployments: deployments?.total ?? 0,
      successfulDeployments: deployments?.successful ?? 0,
      failedChanges: deployments?.failedChanges ?? 0,
      changeFailurePercent:
        deployments?.total > 0
          ? round((deployments.failedChanges / deployments.total) * 100, 1)
          : null,
      leadTimeP50Ms: leadTimeP50 === null ? null : Math.round(leadTimeP50),
      timeToRestoreP50Ms: restoreP50 === null ? null : Math.round(restoreP50),
      incidentsDetected: incidents?.detected ?? 0,
      unresolvedIncidents: incidents?.unresolved ?? 0,
      lastDeployedAt: deployments?.lastDeployedAt?.toISOString() ?? null,
    };
  });

  return {
    window: {
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      days: round(window.days, 2),
    },
    rows,
  };
}

/**
 * Collapses the four bands into one headline band.
 *
 * DORA itself derives clusters statistically; this is an explicit
 * simplification - the mean of the four band scores, rounded down - and is
 * labelled as such in the UI.
 *
 * @param {Record<string, { band: string }>} metrics
 */
function overallBand(metrics) {
  const scores = Object.values(metrics)
    .map((metric) => BAND_SCORES[metric.band])
    .filter((score) => typeof score === 'number');

  if (scores.length === 0) {
    return { band: 'unknown', score: null, measuredMetrics: 0 };
  }

  const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const band =
    Object.entries(BAND_SCORES)
      .sort((a, b) => b[1] - a[1])
      .find(([, score]) => Math.floor(mean) >= score)?.[0] ?? 'low';

  return { band, score: round(mean, 2), measuredMetrics: scores.length };
}

function round(value, decimals) {
  if (value === null || !Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
