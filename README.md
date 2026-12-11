# ShipWatch

**Delivery metrics for software teams.** ShipWatch records the deployments you
ship and the incidents they cause, and computes the four
[DORA](https://dora.dev/) metrics from those records — deployment frequency,
lead time for changes, change failure rate, and time to restore service.

Built with the MERN stack (MongoDB, Express, React, Node) as a technical
assessment for Frigga Cloud.

[![CI](https://github.com/Unknown122-coder/shipwatch/actions/workflows/ci.yml/badge.svg)](https://github.com/Unknown122-coder/shipwatch/actions/workflows/ci.yml)

![ShipWatch dashboard](docs/screenshots/02-dashboard.png)

---

## The problem it solves

Engineering teams are told to measure the four DORA metrics, and most end up
doing it in a spreadsheet that goes stale in a month — or not at all, because
the commercial tools want deep access to your CI system before they will show
you a single number.

The data needed is actually small: when a release shipped, when its oldest
commit was written, and whether it broke anything. ShipWatch stores exactly
that and derives the metrics from it, so a team can start measuring in an
afternoon with no CI integration at all.

The non-obvious part — and the reason this is more than a CRUD app — is that
**the metrics cannot be read off a single record**. Lead time is a median across
deployments, change failure rate depends on linking an incident back to the
release that caused it, and "deployments per day" means nothing without a window
to divide by. That logic lives in one tested module,
[`server/src/services/metrics.service.js`](server/src/services/metrics.service.js).

## Features

**Measure**

- The four DORA metrics over any window (7 / 30 / 90 days), for all services or one.
- Each metric is placed in a DORA performance band — elite, high, medium, low —
  with the sample size shown, so a median over 3 deployments is not presented
  with the same confidence as one over 300.
- Deployment trend chart (healthy vs. failed changes per day or week), incident
  severity breakdown, and a per-service comparison table.
- Metric definitions are returned by the API and rendered on the dashboard, so
  the numbers are never unexplained.

**Record**

- **Services** — the things you deploy, with a team, tier and repository link.
- **Deployments** — version, environment, status, commit SHA, when the earliest
  commit in the release was written, and what it rolls back.
- **Incidents** — severity, lifecycle (open → mitigated → resolved), and the
  deployment to blame, which is what turns a release into a "failed change".
- Filtering, search and pagination on every list.

**Account**

- Register / sign in with JWT authentication; passwords are bcrypt-hashed.
- Every record is scoped to its account. Two accounts never see each other's
  data, and another account's record is indistinguishable from one that does not
  exist.

### How each metric is computed

Only **production** deployments count — a staging deploy is not a change
delivered to users, and counting it would inflate frequency and deflate failure
rate.

| Metric                  | Definition                                                                                                | Band thresholds (elite / high / medium) |
| ----------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Deployment frequency    | Successful production deployments ÷ length of the window                                                  | ≥ 1/day / ≥ 1/week / ≥ 1/month          |
| Lead time for changes   | Median of `deployedAt − firstCommitAt` over successful deployments                                        | < 1 day / < 1 week / < 1 month          |
| Change failure rate     | Share of production deployments that failed, were rolled back, **or** have an incident attributed to them | ≤ 5% / ≤ 10% / ≤ 15%                    |
| Time to restore service | Median of `resolvedAt − detectedAt` over incidents **resolved inside** the window                         | < 1 hour / < 1 day / < 1 week           |

Two deliberate decisions worth calling out:

- A deployment that reported success but caused an incident **is** a failed
  change. Without the incident link, change failure rate would only ever see
  failures that the deploy pipeline noticed itself, which is the easy half.
- Restore time is bucketed by when an incident was **resolved**, not detected, so
  a long outage lands in the period it was actually fixed.

## Technologies

| Layer         | Choice                                 | Why                                                                                    |
| ------------- | -------------------------------------- | -------------------------------------------------------------------------------------- |
| Database      | MongoDB 7 + Mongoose 8                 | Aggregation pipelines do the metric maths in the database, close to the data           |
| API           | Node 20+ / Express 5                   | Express 5 forwards async errors to one handler, so controllers can just `throw`        |
| Validation    | Zod 4                                  | One schema per endpoint, producing field-level errors the UI can attach to inputs      |
| Auth          | jsonwebtoken + bcryptjs                | Stateless tokens; the user is re-read per request so a deleted account stops instantly |
| Frontend      | React 19 + Vite 7                      | Fast dev server, and a proxy that removes CORS from local development entirely         |
| Data fetching | TanStack Query 5                       | Caching plus one place that knows which caches a mutation invalidates                  |
| Styling       | Tailwind CSS 4                         | Design tokens declared once in `@theme`, used by both the UI and the charts            |
| Charts        | Recharts 3                             | Composable SVG charts that take the same CSS custom properties as the rest of the app  |
| Tests         | Vitest 3 + Supertest + in-memory Mongo | Real HTTP against a real MongoDB, with no service to install before `npm test`         |

## Architecture

```
┌──────────────────────── client (React 19, Vite) ────────────────────────┐
│  pages/        Dashboard · Services · Deployments · Incidents · auth    │
│  components/   layout, table, modal, form controls, charts             │
│  hooks/        TanStack Query hooks + the cache-invalidation rules     │
│  api/          one fetch wrapper; unwraps the envelope, throws ApiError│
│  auth/         AuthProvider — token in localStorage, verified at boot  │
└─────────────────────────────────┬──────────────────────────────────────┘
                                  │  /api  (proxied in dev, no CORS)
┌─────────────────────────────────▼──────────────────── server (Express 5) ┐
│  routes/       URL shape only                                            │
│  middleware/   requireAuth · validate(zod) · errorHandler                │
│  controllers/  HTTP in, HTTP out; ownership checks; no metric maths      │
│  services/     metrics.service.js — the aggregation pipelines            │
│  models/       Mongoose schemas: invariants that must always hold        │
│  validators/   Zod schemas: what this endpoint accepts                   │
└─────────────────────────────────┬────────────────────────────────────────┘
                                  │
                            ┌─────▼──────┐
                            │  MongoDB   │  users · services
                            └────────────┘  deployments · incidents
```

**Where a rule lives, and why.** Validation is deliberately in two places and
they are not duplicates:

- **Zod schemas** describe what an _endpoint_ accepts — shape, types, coercion
  from query strings, defaults. They reject bad requests before any database
  work happens and return `body.password`-style field paths the forms map
  straight onto inputs.
- **Mongoose schemas** describe what is true of a _record_ regardless of how it
  was created — a seed script and a PATCH that only touches one field both go
  through them. `firstCommitAt ≤ deployedAt` is enforced here, which is why
  updating only `firstCommitAt` is still rejected.

**Data model**

```
User ──< Service ──< Deployment >── rollbackOf (self)
             └─────< Incident ──── causedByDeployment ──> Deployment
```

`Incident.causedByDeployment` is the edge that makes change failure rate
meaningful; it is validated to point at a deployment of the same service and the
same account.

### Project layout

```
server/
  src/
    config/env.js          Validated environment; the process exits on a bad one
    db/connect.js          Mongoose connection
    models/                User, Service, Deployment, Incident (+ shared plugin)
    validators/            Zod schemas per resource
    middleware/            auth, validate, errorHandler
    controllers/           One per resource
    services/metrics...    DORA computation (the interesting part)
    routes/                Routers
    scripts/seed.js        60 days of deterministic demo data
  scripts/local-db.js      A real MongoDB with no Docker and no account
  tests/                   91 tests across 5 suites
client/
  src/{api,auth,hooks,lib,components,pages}
docs/
  api.md                   Full endpoint reference
  code0-usage.md           AI tool usage log
scripts/capture-screenshots.mjs   Drives the real app and fails on console errors
```

## Setup

**Prerequisites:** Node 20+ and npm. MongoDB is optional — see option C.

```bash
git clone <repository-url>
cd "Friga Cloud Assignment"

npm install --prefix server
npm install --prefix client

cp server/.env.example server/.env
```

Then edit `server/.env` and set `JWT_SECRET` to anything at least 16 characters:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### A database — pick one

**A. Docker (recommended)**

```bash
docker compose up -d        # MongoDB 7 on localhost:27017
```

**B. MongoDB Atlas** — create a free cluster and put its connection string in
`server/.env`:

```
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/shipwatch?retryWrites=true&w=majority
```

**C. Neither** — run a real MongoDB with no Docker and no account, reusing the
binary the test suite already downloads:

```bash
cd server && npm run db:local      # leave running; data persists in server/.local-mongo
```

## Running it

Three terminals (or two, if your database is in Docker):

```bash
# 1. database — only for option C
cd server && npm run db:local

# 2. API  → http://localhost:4000
cd server && npm run dev

# 3. web  → http://localhost:5173
cd client && npm run dev
```

Load some demo data — 4 services, ~140 deployments and 15 incidents across 60
days, generated from a fixed seed so the dashboard is identical on every run:

```bash
cd server && npm run seed
```

Then open **http://localhost:5173** and sign in:

```
demo@shipwatch.dev / demo-password
```

Or register a new account — it starts empty, and the dashboard will tell you
what to add first.

### Scripts

| Command               | Where  | What                                              |
| --------------------- | ------ | ------------------------------------------------- |
| `npm run dev`         | server | API with watch-mode restart                       |
| `npm start`           | server | API, no watcher                                   |
| `npm test`            | server | 91 tests against an in-memory MongoDB             |
| `npm run seed`        | server | Replace the demo account's data                   |
| `npm run db:local`    | server | A local MongoDB on port 27017                     |
| `npm run dev`         | client | Vite dev server, proxying `/api` to port 4000     |
| `npm run build`       | client | Production build into `client/dist`               |
| `npm run format`      | root   | Prettier over the whole repository                |
| `npm run screenshots` | root   | Re-capture the README images from the running app |

## Testing

```bash
cd server && npm test
```

```
 Test Files  5 passed (5)
      Tests  91 passed (91)
```

Each suite boots its own **in-memory MongoDB** (`mongodb-memory-server`) and
drives the real Express app over HTTP with Supertest, so the tests exercise
routing, validation, middleware, Mongoose and the aggregation pipelines
together. No database needs to be installed or running first, and every test
starts from an empty one.

What is covered:

| Suite                 | Tests | Focus                                                                       |
| --------------------- | ----- | --------------------------------------------------------------------------- |
| `auth.test.js`        | 15    | Registration, login, token handling, password hashing, JSON error responses |
| `services.test.js`    | 21    | CRUD, per-account scoping, unique keys, the delete-with-history guard       |
| `deployments.test.js` | 19    | Chronology rules, rollback rules, filters, delete side effects              |
| `incidents.test.js`   | 18    | Lifecycle consistency, attribution rules, ordering                          |
| `metrics.test.js`     | 18    | The DORA maths, against a fixture whose answers are worked out by hand      |

The metrics suite is the important one. Rather than asserting that the code
returns what the code computes, it seeds a **fixed scenario** — six deployments
and three incidents at known times — and asserts the numbers that were derived
on paper: `3 successful deploys ÷ 10 days`, lead times of 2h/4h/6h giving a p50
of exactly 4h, 2 of 4 production deploys failing for 50%, and restore times of
30m and 2h giving a p50 of 75m. If the pipeline changes meaning, those numbers
move and the test fails.

### Bugs this process actually caught

- **A leaked password hash.** The `toJSON` transform that strips `passwordHash`
  was registered with `mongoose.plugin()`, which only applies to schemas
  compiled _after_ it runs — and the models were imported first, so it silently
  did nothing. The register response was returning the bcrypt hash. Caught by a
  test asserting the response does not contain it; fixed by applying the plugin
  explicitly per schema ([`server/src/models/plugins.js`](server/src/models/plugins.js)).
- **Filter dropdowns rendering full-width.** `className="w-auto"` passed to a
  control whose base classes included `w-full` did nothing: Tailwind resolves
  conflicts by stylesheet order, not by the order classes appear in the
  attribute. Width became an explicit prop.
- **A stray outline on the chart.** Recharts' default tooltip cursor draws a
  _stroked_ rectangle, which read as a misplaced white box on the dark surface.
  Overriding `fill` alone was not enough; `stroke: 'none'` was the fix.

### End-to-end check

`npm run screenshots` drives the real application in Chromium — sign in, visit
every page, open a form, submit an invalid one — and **fails the run** if the
browser logs a console error, an uncaught exception, a failed request or a 5xx.
The README images are produced by that same script, so they cannot drift from
what the app actually renders. Current status: clean.

## Screenshots

|                                                                                                                            |                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Dashboard** — the four metrics, bands, trend and per-service table<br>![Dashboard](docs/screenshots/02-dashboard.png)    | **90-day window** — the trend switches to weekly buckets<br>![90 days](docs/screenshots/03-dashboard-90-days.png) |
| **Deployments** — filterable, paginated, with lead time per release<br>![Deployments](docs/screenshots/05-deployments.png) | **Recording a deployment**<br>![Deployment form](docs/screenshots/06-deployment-form.png)                         |
| **Incidents** — unresolved first, attribution visible<br>![Incidents](docs/screenshots/07-incidents.png)                   | **Server-side validation surfaced on the field**<br>![Validation](docs/screenshots/08-validation-error.png)       |
| **Services**<br>![Services](docs/screenshots/04-services.png)                                                              | **Sign in**<br>![Sign in](docs/screenshots/01-sign-in.png)                                                        |

## Design decisions

A few choices that were not obvious, with the reasoning:

- **Percentiles are computed in JavaScript, not with `$percentile`.** The
  aggregation operator needs MongoDB 7+, and the sample sizes here (deployments
  per month) are tiny. Sorting in the pipeline and interpolating in one readable
  function is portable and easy to check by hand.
- **Deleting a service is refused, not cascaded.** Silently orphaning
  deployments would quietly corrupt every metric, so the API returns `409` with
  the counts and makes the cascade an explicit `?force=true`.
- **Deleting a deployment unlinks its incidents rather than deleting them.** The
  outage still happened; only the attribution is gone.
- **`req.validated`, not `req.body`.** Express 5 makes `req.query` a lazy getter
  that cannot be reassigned, so validated output is attached to its own property
  and controllers read only from there.
- **One dark theme.** This is a console that sits on a second monitor; shipping
  one theme well beat shipping two adequately.
- **Chart colours are validated, not chosen by eye.** The two series and the
  severity ramp come from a palette checked for colour-vision-deficiency
  separation and contrast against the dark surface, and every series is labelled
  so colour is never the only signal.

## Known limitations

Honest list of what this does not do:

- **One account = one workspace.** There are no teams or shared workspaces, so
  colleagues cannot see each other's data. The model has `createdBy` on every
  record, which is the hook a workspace would hang from.
- **Deployments are entered by hand.** There is no CI integration or webhook
  endpoint, which is the obvious next feature (`POST /api/deployments` with an
  API key would be most of it).
- **`firstCommitAt` is as honest as the person entering it.** Lead time is only
  as good as that field; reading it from git would make it automatic.
- **The overall band is a simplification.** DORA derives its clusters
  statistically; this takes the mean of the four band scores and rounds down.
  The dashboard says so rather than implying more rigour than there is.
- **Trend buckets are UTC.** `$dateTrunc` is given no timezone, so a team east
  of UTC will see an early-morning deploy counted in the previous day's bar, and
  weeks start at Monday 00:00 UTC. Only the chart is affected — no metric
  changes. Making it configurable would move every historical bar, so it is
  documented rather than quietly switched to server-local time.
- **The service-delete cascade is not transactional.** `?force=true` deletes
  incidents, then deployments, then the service as three separate operations; a
  failure in between would leave a service with only part of its history. A
  multi-document transaction would fix it, but requires a replica set, and both
  local setups documented above are standalone. Archiving a service instead of
  deleting it would be the better design for history that feeds metrics.
- **Tokens live in `localStorage`.** Simple and survives a reload, but a
  cross-site scripting bug could read one. httpOnly cookies with a refresh token
  would be the production answer.
- **No pagination cursor.** `?page=` with `skip`/`limit` is fine at this size
  and gets slow in the tens of thousands of rows.
- **Metrics are recomputed per request.** Two aggregations per dashboard load.
  At real volume these would be cached or rolled up nightly.
- **Frontend tests are not automated.** The UI is covered by the end-to-end
  screenshot run (which fails on console errors) rather than by component tests.
- **No deployed demo.** The app runs locally; there is no hosted instance.

## AI development experience — Code0

See **[docs/code0-usage.md](docs/code0-usage.md)** for the development activity
log: what the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0)
was asked, what it produced, what was independently verified, and what the final
outcome was in the committed code.

## License

MIT
