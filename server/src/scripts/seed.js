/**
 * Seeds a demo account with 60 days of delivery history.
 *
 * The numbers are generated from a fixed seed, so every run produces exactly
 * the same dashboard - which makes screenshots and "does this metric look
 * right?" conversations reproducible. Running it twice is safe: the demo
 * account's data is replaced, and no other account is touched.
 *
 * Usage: npm run seed
 */
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../db/connect.js';
import { User } from '../models/User.js';
import { Service } from '../models/Service.js';
import { Deployment } from '../models/Deployment.js';
import { Incident } from '../models/Incident.js';

const DEMO_EMAIL = 'demo@shipwatch.dev';
const DEMO_PASSWORD = 'demo-password';
const HISTORY_DAYS = 60;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * mulberry32 - a tiny deterministic PRNG. Math.random() would make the seed
 * data different on every run, so screenshots and metrics would never match.
 *
 * @param {number} seed
 */
function createRandom(seed) {
  let state = seed;
  return function random() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = createRandom(20261211);

/** Random float in [min, max). */
const between = (min, max) => min + random() * (max - min);
/** Random integer in [min, max]. */
const intBetween = (min, max) => Math.floor(between(min, max + 1));
const pick = (items) => items[Math.min(items.length - 1, Math.floor(random() * items.length))];

/**
 * Service profiles chosen so the dashboard shows a spread of DORA bands
 * rather than four identical rows: Payments ships often with short lead
 * times (elite-ish), Email Worker ships rarely after long waits (low).
 *
 * The services are fictional, so `repoUrl` points at this project's own
 * repository rather than at a plausible-looking URL. A placeholder like
 * `github.com/example/payments-api` renders as a working link and then
 * 404s when anyone actually clicks it, which looks like a broken feature.
 */
const DEMO_REPO_URL = 'https://github.com/Unknown122-coder/shipwatch';
const SERVICE_PROFILES = [
  {
    name: 'Payments API',
    key: 'payments-api',
    team: 'Core Platform',
    tier: 'critical',
    description: 'Card authorisation, refunds and payout scheduling.',
    repoUrl: DEMO_REPO_URL,
    deploysPerWeek: 9,
    leadTimeHours: [1, 8],
    failureRate: 0.08,
  },
  {
    name: 'Checkout Web',
    key: 'checkout-web',
    team: 'Growth',
    tier: 'critical',
    description: 'Customer-facing checkout funnel (React).',
    repoUrl: DEMO_REPO_URL,
    deploysPerWeek: 5,
    leadTimeHours: [6, 40],
    failureRate: 0.14,
  },
  {
    name: 'Search Service',
    key: 'search-service',
    team: 'Discovery',
    tier: 'high',
    description: 'Product search index and query API.',
    repoUrl: DEMO_REPO_URL,
    deploysPerWeek: 2,
    leadTimeHours: [24, 120],
    failureRate: 0.1,
  },
  {
    name: 'Email Worker',
    key: 'email-worker',
    team: 'Core Platform',
    tier: 'standard',
    description: 'Transactional email queue consumer.',
    repoUrl: DEMO_REPO_URL,
    deploysPerWeek: 0.5,
    leadTimeHours: [120, 500],
    failureRate: 0.05,
  },
];

const INCIDENT_TITLES = [
  'Elevated 5xx rate after release',
  'Checkout latency above 2s at p95',
  'Payment webhook retries backing up',
  'Search results missing newest products',
  'Email queue consumer lag',
  'Database connection pool exhausted',
  'Feature flag misconfiguration',
];

async function seed() {
  await connectDatabase();

  const passwordHash = await User.hashPassword(DEMO_PASSWORD);
  const user = await User.findOneAndUpdate(
    { email: DEMO_EMAIL },
    { $set: { name: 'ShipWatch Demo', passwordHash } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  // Replace the demo account's history rather than appending to it, so the
  // script is idempotent.
  const scope = { createdBy: user._id };
  await Promise.all([
    Incident.deleteMany(scope),
    Deployment.deleteMany(scope),
    Service.deleteMany(scope),
  ]);

  const now = Date.now();
  const services = [];
  const deployments = [];
  const incidents = [];

  for (const profile of SERVICE_PROFILES) {
    const serviceId = new mongoose.Types.ObjectId();
    services.push({
      _id: serviceId,
      name: profile.name,
      key: profile.key,
      description: profile.description,
      repoUrl: profile.repoUrl,
      team: profile.team,
      tier: profile.tier,
      createdBy: user._id,
    });

    const expectedDeploys = Math.round((profile.deploysPerWeek * HISTORY_DAYS) / 7);
    let version = 1;

    for (let i = 0; i < expectedDeploys; i += 1) {
      // Spread deploys over the history with jitter, and keep them inside
      // working hours so the daily trend chart looks like real life.
      const daysAgo = between(0.2, HISTORY_DAYS);
      const deployedAt = new Date(now - daysAgo * DAY);
      deployedAt.setHours(intBetween(9, 18), intBetween(0, 59), 0, 0);

      const leadTimeMs = between(profile.leadTimeHours[0], profile.leadTimeHours[1]) * HOUR;
      const failed = random() < profile.failureRate;

      // Two thirds of failures are caught by the deploy itself; the rest ship
      // "successfully" and are only discovered as an incident later. That mix
      // is what makes the incident attribution in the metrics worth having.
      const detectedByDeploy = failed && random() < 0.66;

      const deployment = {
        _id: new mongoose.Types.ObjectId(),
        service: serviceId,
        version: `v${profile.tier === 'critical' ? 2 : 1}.${version}.0`,
        environment: random() < 0.25 ? 'staging' : 'production',
        status: detectedByDeploy ? pick(['failed', 'rolled_back']) : 'success',
        commitSha: Array.from({ length: 7 }, () => '0123456789abcdef'[intBetween(0, 15)]).join(''),
        firstCommitAt: new Date(deployedAt.getTime() - leadTimeMs),
        deployedAt,
        notes: '',
        createdBy: user._id,
      };
      deployments.push(deployment);
      version += 1;

      if (failed && !detectedByDeploy && deployment.environment === 'production') {
        const detectedAt = new Date(deployedAt.getTime() + between(5, 180) * MINUTE);
        const resolvedAt =
          random() < 0.85 ? new Date(detectedAt.getTime() + between(15, 400) * MINUTE) : null;
        incidents.push({
          service: serviceId,
          title: pick(INCIDENT_TITLES),
          description: `Detected shortly after ${deployment.version} reached production.`,
          severity: pick(['sev1', 'sev2', 'sev2', 'sev3']),
          status: resolvedAt ? 'resolved' : pick(['open', 'mitigated']),
          detectedAt,
          resolvedAt,
          causedByDeployment: deployment._id,
          createdBy: user._id,
        });
      }
    }

    // A couple of incidents with no deployment to blame - infrastructure
    // problems, expired certificates, upstream outages.
    for (let i = 0; i < intBetween(1, 2); i += 1) {
      const detectedAt = new Date(now - between(1, HISTORY_DAYS) * DAY);
      incidents.push({
        service: serviceId,
        title: pick(INCIDENT_TITLES),
        description: 'No deployment attributed - infrastructure or upstream cause.',
        severity: pick(['sev2', 'sev3', 'sev4']),
        status: 'resolved',
        detectedAt,
        resolvedAt: new Date(detectedAt.getTime() + between(20, 300) * MINUTE),
        causedByDeployment: null,
        createdBy: user._id,
      });
    }
  }

  // Guarantee a couple of currently-open incidents in the recent window.
  // Without this the demo dashboard can show "0 unresolved", which hides a
  // state the UI is built to highlight.
  const [primaryService, secondaryService] = services;
  incidents.push(
    {
      service: primaryService._id,
      title: 'Intermittent 502s from the payment gateway',
      description: 'Upstream provider returning errors for ~2% of authorisations.',
      severity: 'sev2',
      status: 'mitigated',
      detectedAt: new Date(now - 2.5 * DAY),
      resolvedAt: null,
      causedByDeployment: null,
      createdBy: user._id,
    },
    {
      service: secondaryService._id,
      title: 'Checkout page blank on Safari 17',
      description: 'Reported by support; reproduced on iOS 17.4.',
      severity: 'sev3',
      status: 'open',
      detectedAt: new Date(now - 0.5 * DAY),
      resolvedAt: null,
      causedByDeployment: null,
      createdBy: user._id,
    },
  );

  // Link each rollback to the deployment it reverts, where one exists.
  const byService = new Map();
  for (const deployment of deployments) {
    const key = String(deployment.service);
    if (!byService.has(key)) byService.set(key, []);
    byService.get(key).push(deployment);
  }
  for (const group of byService.values()) {
    group.sort((a, b) => a.deployedAt - b.deployedAt);
    group.forEach((deployment, index) => {
      if (deployment.status === 'rolled_back' && index > 0) {
        deployment.rollbackOf = group[index - 1]._id;
        deployment.isRollback = true;
      }
    });
  }

  await Service.insertMany(services);
  await Deployment.insertMany(deployments);
  await Incident.insertMany(incidents);

  const production = deployments.filter((d) => d.environment === 'production').length;
  console.log('Seed complete.');
  console.log(`  account     ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log(`  services    ${services.length}`);
  console.log(`  deployments ${deployments.length} (${production} production)`);
  console.log(`  incidents   ${incidents.length}`);

  await disconnectDatabase();
}

seed().catch(async (error) => {
  console.error('Seed failed:', error);
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
