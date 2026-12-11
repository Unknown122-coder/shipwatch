# ShipWatch API reference

Base URL: `http://localhost:4000/api`

## Response envelope

Every response has the same shape, so the client has one unwrapping rule.

Success:

```json
{ "success": true, "data": { "...": "..." } }
```

List endpoints add pagination metadata:

```json
{
  "success": true,
  "data": [],
  "meta": { "page": 1, "limit": 20, "total": 42, "pages": 3 }
}
```

Failure:

```json
{
  "success": false,
  "error": {
    "message": "Request validation failed",
    "code": "BAD_REQUEST",
    "details": [{ "field": "body.password", "message": "Password must be at least 8 characters" }]
  }
}
```

### Error codes

| Status | Code                               | When                                                          |
| ------ | ---------------------------------- | ------------------------------------------------------------- |
| 400    | `BAD_REQUEST` / `VALIDATION_ERROR` | Body, query or params failed validation (Zod or Mongoose)     |
| 400    | `INVALID_ID`                       | A path or filter contained something that is not an ObjectId  |
| 400    | `MALFORMED_JSON`                   | The request body was not valid JSON                           |
| 401    | `UNAUTHORIZED`                     | Missing, invalid or expired token, or the account was deleted |
| 404    | `NOT_FOUND`                        | No such record **or** it belongs to another account           |
| 409    | `CONFLICT` / `DUPLICATE_KEY`       | Unique constraint, or a delete that would orphan records      |
| 429    | `RATE_LIMITED`                     | More than 20 auth attempts in 15 minutes                      |
| 500    | `INTERNAL_ERROR`                   | Unexpected - details are logged, never returned               |

## Authentication

All endpoints except `/health`, `/auth/register` and `/auth/login` require:

```
Authorization: Bearer <token>
```

Every record is scoped to the account that created it. Another account's record
returns `404`, not `403`: whether it exists is not information a stranger needs.

| Method | Path             | Body                        | Notes                         |
| ------ | ---------------- | --------------------------- | ----------------------------- |
| POST   | `/auth/register` | `{ name, email, password }` | Returns `{ token, user }`     |
| POST   | `/auth/login`    | `{ email, password }`       | Returns `{ token, user }`     |
| GET    | `/auth/me`       | -                           | The signed-in account         |
| GET    | `/health`        | -                           | `200` healthy, `503` degraded |

## Services

| Method | Path            | Notes                                                  |
| ------ | --------------- | ------------------------------------------------------ |
| GET    | `/services`     | `?page&limit&search&tier`                              |
| POST   | `/services`     | `{ name, key?, description?, repoUrl?, team?, tier? }` |
| GET    | `/services/:id` | Includes `counts.deployments` and `counts.incidents`   |
| PATCH  | `/services/:id` | Any subset of the create fields                        |
| DELETE | `/services/:id` | `409` if it has history; `?force=true` cascades        |

`key` is derived from `name` when omitted (`Payments API` → `payments-api`) and
is unique per account.

## Deployments

| Method | Path               | Notes                                                 |
| ------ | ------------------ | ----------------------------------------------------- |
| GET    | `/deployments`     | `?page&limit&service&environment&status&from&to`      |
| POST   | `/deployments`     | `{ service, version, firstCommitAt, ... }`            |
| GET    | `/deployments/:id` | Includes `attributedIncidents`                        |
| PATCH  | `/deployments/:id` | Any subset of the create fields                       |
| DELETE | `/deployments/:id` | Unlinks attributed incidents instead of deleting them |

Fields: `service` (id), `version`, `environment` (`production` | `staging` |
`development`, default `production`), `status` (`success` | `failed` |
`rolled_back`, default `success`), `commitSha` (7-40 hex), `firstCommitAt`
(**required** - lead time is measured from it), `deployedAt` (default now),
`rollbackOf` (id of a deployment of the same service), `notes`.

Rules enforced by the API:

- `firstCommitAt` must be on or before `deployedAt`.
- `rollbackOf` must reference the caller's own deployment of the **same** service.
- Setting `rollbackOf` sets `isRollback`.

## Incidents

| Method | Path             | Notes                                         |
| ------ | ---------------- | --------------------------------------------- |
| GET    | `/incidents`     | `?page&limit&service&status&severity&from&to` |
| POST   | `/incidents`     | `{ service, title, ... }`                     |
| GET    | `/incidents/:id` | Service and blamed deployment populated       |
| PATCH  | `/incidents/:id` | Any subset of the create fields               |
| DELETE | `/incidents/:id` |                                               |

Fields: `service` (id), `title`, `description`, `severity` (`sev1`-`sev4`,
default `sev3`), `status` (`open` | `mitigated` | `resolved`, default `open`),
`detectedAt` (default now), `resolvedAt`, `causedByDeployment` (id).

Rules enforced by the API:

- `resolvedAt` must be on or after `detectedAt`.
- Status and `resolvedAt` are kept consistent: resolving sets the timestamp,
  setting a timestamp resolves the incident, reopening clears the timestamp.
- `causedByDeployment` must be the caller's own deployment of the same service.

## Metrics

| Method | Path                | Query                          |
| ------ | ------------------- | ------------------------------ |
| GET    | `/metrics/dora`     | `?from&to&service&granularity` |
| GET    | `/metrics/services` | `?from&to`                     |

`from`/`to` default to the last 30 days. `granularity` is `day` (default) or
`week` and only affects the trend series.

`/metrics/dora` returns:

```json
{
  "window": { "from": "...", "to": "...", "days": 30, "granularity": "day" },
  "metrics": {
    "deploymentFrequency": {
      "perDay": 1.67,
      "perWeek": 11.7,
      "successfulDeployments": 50,
      "totalDeployments": 51,
      "band": "elite"
    },
    "leadTimeForChanges": {
      "p50Ms": 21346344,
      "p90Ms": 222267657,
      "sampleSize": 50,
      "band": "elite"
    },
    "changeFailureRate": {
      "percent": 7.8,
      "failedChanges": 4,
      "incidentCausingDeployments": 3,
      "totalDeployments": 51,
      "band": "high"
    },
    "timeToRestoreService": { "p50Ms": 5760879, "p90Ms": 8822496, "sampleSize": 5, "band": "high" }
  },
  "overall": { "band": "high", "score": 3.5, "measuredMetrics": 4 },
  "incidents": {
    "detected": 5,
    "unresolved": 2,
    "resolvedInWindow": 5,
    "bySeverity": { "sev1": 2 }
  },
  "trends": {
    "deployments": [{ "bucket": "...", "deployments": 3, "failedChanges": 1 }],
    "incidents": []
  },
  "definitions": { "scope": "Production deployments only; ..." }
}
```

Durations are milliseconds. A `null` percentile means **no data**, which is not
the same as zero, and the UI renders it as a dash. `band` is `elite`, `high`,
`medium`, `low`, or `unknown` when there was nothing to measure.
