/**
 * Captures the screenshots used in the README, and fails if the app logs a
 * console error or a failed request while doing it.
 *
 * It drives the real app in a real browser - sign in, visit each page, open a
 * form - so the images can never drift from what the app actually renders,
 * and a broken page is caught here rather than in a reviewer's browser.
 *
 * Prerequisites: the API (npm run dev in server/) and the web app
 * (npm run dev in client/) both running, and the demo data seeded
 * (npm run seed in server/).
 *
 * Usage, from the repository root:
 *   npx playwright@latest install chromium   # one-off
 *   node scripts/capture-screenshots.mjs
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = process.env.SHIPWATCH_URL ?? 'http://localhost:5173';
const CREDENTIALS = {
  email: process.env.SHIPWATCH_EMAIL ?? 'demo@shipwatch.dev',
  password: process.env.SHIPWATCH_PASSWORD ?? 'demo-password',
};
const OUTPUT_DIR = path.resolve('docs/screenshots');

mkdirSync(OUTPUT_DIR, { recursive: true });

const problems = [];
/**
 * Step 8 deliberately submits an invalid form, so the browser logs the 400 it
 * gets back. That one is expected; everything else is a real problem.
 */
let expectingValidationError = false;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  // Retina-density images so the text in the README is not fuzzy.
  deviceScaleFactor: 2,
});
const page = await context.newPage();

page.on('console', (message) => {
  if (message.type() !== 'error') return;
  if (expectingValidationError && message.text().includes('400')) return;
  problems.push(`console error: ${message.text()}`);
});
page.on('pageerror', (error) => problems.push(`uncaught exception: ${error.message}`));
page.on('requestfailed', (request) => {
  problems.push(`request failed: ${request.method()} ${request.url()}`);
});
page.on('response', (response) => {
  if (response.status() >= 500) {
    problems.push(`server error: ${response.status()} ${response.url()}`);
  }
});

async function shoot(name) {
  // Let charts finish their entry animation before the shutter.
  await page.waitForTimeout(700);
  const file = path.join(OUTPUT_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log(`captured ${path.relative(process.cwd(), file)}`);
}

// 1. Sign-in screen.
await page.goto(`${BASE_URL}/sign-in`, { waitUntil: 'networkidle' });
await shoot('01-sign-in');

// 2. Sign in and capture the dashboard.
await page.getByLabel('Email').fill(CREDENTIALS.email);
await page.getByLabel('Password').fill(CREDENTIALS.password);
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByRole('heading', { name: 'Delivery metrics' }).waitFor();
// The metric tiles are the last thing to arrive, since they wait on the
// aggregation query rather than on the page shell.
await page.getByRole('heading', { name: 'Deployment frequency' }).waitFor();
await shoot('02-dashboard');

// 3. The 90-day view, which switches the trend chart to weekly buckets.
await page.getByLabel('Reporting window').selectOption('90');
await page.waitForTimeout(900);
await shoot('03-dashboard-90-days');

// 4. Services.
// `exact` matters: the dashboard also links to "Manage services".
await page.getByRole('link', { name: 'Services', exact: true }).click();
await page.getByRole('heading', { name: 'Services', level: 1 }).waitFor();
await shoot('04-services');

// 5. Deployments.
await page.getByRole('link', { name: 'Deployments', exact: true }).click();
await page.getByRole('heading', { name: 'Deployments', level: 1 }).waitFor();
await shoot('05-deployments');

// 6. The deployment form, open.
await page.getByRole('button', { name: 'Record deployment' }).first().click();
await page.getByRole('heading', { name: 'Record a deployment' }).waitFor();
await shoot('06-deployment-form');
await page.getByRole('button', { name: 'Cancel' }).click();

// 7. Incidents.
await page.getByRole('link', { name: 'Incidents', exact: true }).click();
await page.getByRole('heading', { name: 'Incidents', level: 1 }).waitFor();
await shoot('07-incidents');

// 8. Server-side validation surfaced on a form: submit an incident with a
//    one-character title and photograph the message the API sends back.
expectingValidationError = true;
await page.getByRole('button', { name: 'Log incident' }).click();
await page.getByLabel('Title').fill('x');
await page.getByRole('button', { name: 'Log incident', exact: true }).last().click();
await page.getByText('Title must be at least 3 characters').waitFor();
await shoot('08-validation-error');

await browser.close();

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s) found while capturing:`);
  for (const problem of [...new Set(problems)]) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log('\nNo console errors, uncaught exceptions or failed requests.');
