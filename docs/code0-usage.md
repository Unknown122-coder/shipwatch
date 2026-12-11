# AI development activity log — Code0

Tool: [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0)
(`frigga.code0`, v2.3.0), with **GitHub Copilot** selected as the provider in the
chat header. Activities 1-5 are questions put to Code0 during development;
activity 6 is what it took to get the extension running on Windows.

## How Code0 was used overall

Code0 was used as a reviewer and a second opinion rather than as a code
generator. The pattern in every activity below is the same: write or diagnose
something, ask Code0 to explain or challenge it, then verify the answer against
something that cannot be argued with — a test, the library's source, the
rendered page, or the database itself. Where the two disagreed, the verification
won; where Code0 was right, the explanation is recorded in a code comment so the
reasoning survives in the repository.

---

## 1. Diagnosing a leaked password hash

**Context.** A test asserted that `POST /api/auth/register` never returns
`passwordHash`. It failed: the bcrypt hash was in the response, even though
`db/connect.js` registered a global Mongoose plugin whose `toJSON` transform
deletes that field, and `passwordHash` is declared `select: false`.

**Prompt given to Code0**

```
In server/src/db/connect.js I call mongoose.plugin(apiJsonPlugin) to register a
global toJSON transform that deletes passwordHash. The models are in
server/src/models/. The transform is not being applied — register responses
still include passwordHash. Explain why, considering module import order.
```

**What Code0 produced**

Code0 began by correcting the premise: in the current tree `connect.js` no
longer calls `mongoose.plugin()`, and `User.js` applies `apiJsonPlugin` to
`userSchema` before compiling it with `mongoose.model()`, so the transform does
run and the hash is stripped.

It then confirmed the mechanism behind the original bug, and did so more
precisely than my own diagnosis had: a global plugin applies only to schemas
created _after_ it is registered, and `index.js` imports `app.js` before
`connect.js`, so loading the app's routes pulls in the controllers and models
and compiles every schema before `main()` ever calls `connectDatabase()`.
Registering the plugin inside `connectDatabase()` is therefore always too late.

**What I verified independently.** The bug was found by a test, not by review:
`auth.test.js` asserts the register response does not contain the hash, and it
failed with the bcrypt string visible in the body. The fix is verified the same
way - the test passes once the plugin is applied per schema, and both states are
in the git history.

Code0's answer is worth noting for what it could _not_ do: it was reading
already-fixed code, so it confirmed the mechanism rather than finding the fault.
Its version of the argument is the better one, though, because it traces the
production path through `index.js` rather than the test's, which shows the bug
would have shipped and not merely failed in CI.

**Outcome.** The transform moved into
[`server/src/models/plugins.js`](../server/src/models/plugins.js) and is applied
explicitly with `schema.plugin(apiJsonPlugin)` in all four models, so the
behaviour no longer depends on import order. The test passes, and the file
carries a comment explaining why the global form was rejected.

---

## 2. Reviewing the DORA aggregation pipeline

**Context.** [`metrics.service.js`](../server/src/services/metrics.service.js)
computes all four metrics with two aggregations that use `$lookup`, `$facet` and
`$dateTrunc`. The change failure rate must count a deployment as failed if it
either reported failure _or_ has an incident attributed to it.

**Prompt given to Code0**

```
Review this MongoDB aggregation pipeline for correctness. Specifically: is the
$facet used correctly with the $lookup above it, does isFailedChange count a
deployment twice if it both failed and caused two incidents, and is $dateTrunc
with startOfWeek correct for weekly buckets?
```

**What Code0 produced**

Code0 confirmed all three points and added one I had not considered.

On `$facet` after `$lookup`: the lookup attaches an `attributedIncidents` array
to each deployment rather than fanning one deployment out into several
documents, so each facet branch still sees each deployment exactly once.

On double counting: `isFailedChange` is a boolean `$or`, and the `totals` and
`trend` branches sum it as 1 or 0, so a deployment that both failed _and_ caused
two incidents contributes one failed change, not three.

On weekly buckets: `$dateTrunc` with `unit: 'week'` and `startOfWeek: 'monday'`
does group into Monday-starting weeks - **but with no timezone given, the
boundaries are UTC.** That last point was new information, and a genuine
limitation of this implementation rather than a hypothetical one.

**What I verified independently.** I did not rely on review alone. The
`metrics.test.js` suite seeds a fixed scenario — six deployments and three
incidents at known timestamps — and asserts figures worked out by hand: 3
successful deploys over 10 days, lead times 2h/4h/6h giving a p50 of exactly 4h,
2 of 4 production deploys failing for 50%, restore times of 30m and 2h giving a
p50 of 75m. The double-counting question is settled by the test: the deployment
that is both failed _and_ incident-causing contributes 1, not 2, because
`isFailedChange` is a boolean `$or` summed with `$cond`.

**Outcome.** 18 tests over the metrics module, all passing. The pipeline's
load-bearing assumptions (production only; restore time bucketed by resolution
date) are documented in the module and returned to the client in the
`definitions` field so the dashboard can show them.

The UTC point was acted on. `$dateTrunc` is left as it is, because changing the
bucket timezone silently would move every historical bar, but the behaviour is
now written down in the README's known limitations: a team east of UTC will see
a deploy made early in the morning fall into the previous day's bar.

---

## 3. Express 5 error handling and `req.query`

**Context.** The API relies on Express 5 forwarding rejected promises from async
handlers to the central error handler, so controllers `throw` instead of
wrapping everything in `try/catch`. The validation middleware originally tried
to write parsed values back over `req.query`.

**Prompt given to Code0**

```
In Express 5, does an async route handler that throws reach the error-handling
middleware without an asyncHandler wrapper? And can middleware reassign
req.query after validating it?
```

**What Code0 produced**

Code0 confirmed that Express 5 passes a thrown error or a rejected promise from
an async handler to the error-handling middleware with no wrapper, and added a
qualification I had not stated: this only holds if the handler _returns_ the
promise. Fire-and-forget async work started inside a handler and never returned
is not covered, and surfaces as an unhandled rejection instead.

On the second question it was unambiguous: `req.query` is read-only in Express 5
and must not be replaced with validated data. It recommended storing the result
separately - either `res.locals` or a custom request property - and linked the
Express 5 migration guide.

**What I verified independently.** The first claim is exercised constantly:
every 404 and 409 test in the suite depends on an `ApiError` thrown from an
async controller reaching the error handler, and they pass with no wrapper
anywhere in the codebase. The returns-the-promise caveat holds here because
every controller is `async` and is awaited by Express.

The second claim I did not test directly - it came from the Express 5 migration
guide, and the design was built around it rather than against it, which is why
`validate.js` writes to `req.validated`. That is the custom-request-property
option Code0 described; `res.locals` would have served equally well.

**Outcome.** No `asyncHandler` wrapper anywhere in the codebase, and
[`validate.js`](../server/src/middleware/validate.js) attaches parsed output to
`req.validated` instead — with a comment recording why.

---

## 4. A Tailwind class-precedence bug in the filter controls

**Context.** The filter dropdowns on the Deployments and Incidents pages
rendered full-width and stacked, instead of sitting inline sized to their
content. They were passed `className="w-auto"`, while the shared control style
already included `w-full`.

**Prompt given to Code0**

```
This select renders full width even though I pass className="w-auto" after the
base classes that contain w-full. Why does the later class not win, and what is
the right fix in Tailwind v4?
```

**What Code0 produced**

Code0 explained that the browser does not use the order of class names in the
HTML to decide which rule wins: Tailwind emits separate rules for `w-full` and
`w-auto`, and whichever comes later in the generated stylesheet applies, so
`className="w-auto"` does not reliably override `w-full`.

It noted that `Select` in this repository already exposes `fullWidth={false}`,
which selects `w-auto` without putting two conflicting width utilities on the
element, and offered two alternatives: `tailwind-merge` where callers genuinely
need to override utilities, and the `w-auto!` important modifier in Tailwind v4,
which it judged less clean than avoiding the conflict - the same conclusion I
had reached.

**What I verified independently.** In the rendered page, not in the
explanation: the screenshot run taken before the change shows the three filter
dropdowns stretched across the full width of the page and stacked, and the run
after it shows them inline and sized to their content. Both images came from the
same script driving the same real app.

**Outcome.** Width became an explicit `fullWidth` prop on `TextInput`,
`TextArea` and `Select` in
[`client/src/components/Field.jsx`](../client/src/components/Field.jsx), so the
two cases (form control fills its field; filter sizes to content) cannot
silently conflict. Nine controls across four pages were updated.

---

## 5. Hardening the service-delete endpoint

**Context.** `DELETE /api/services/:id` originally deleted the service and left
its deployments and incidents behind.

**Prompt given to Code0**

```
This endpoint deletes a Service but its Deployment and Incident documents
reference it. What are the options for handling dependent records, and what are
the trade-offs for an app where those records feed computed metrics?
```

**What Code0 produced**

This was the most useful answer of the five, because it did not stop at the
implemented behaviour. It described the existing restrict-by-default plus
explicit `?force=true` cascade correctly, then set out the trade-off in this
app's own terms: incidents feed restore-time metrics and can mark a deployment
as a failed change, deployments feed frequency and lead time, so a hard delete
silently rewrites historical DORA results.

It then offered four alternatives I had not weighed - soft-delete/archive the
service while retaining its history, unlink dependents and keep them as
unattributed history, reassign records to another service for a genuine merge,
or keep the restriction and require the user to resolve dependencies first - and
recommended archival for metric-bearing history.

Finally it raised a defect in the current implementation: **if the cascade is
kept, the deletes should be transactional**, so a failure part-way through
cannot leave a service with only some of its history removed.

**What I verified independently.** By reading the pipeline rather than trusting
the summary: the deployment aggregation matches on `createdBy` and
`environment`, never on the service still existing, so orphaned deployments stay
in every metric. The dashboard would go on counting deploys for a service the
user believes they deleted - a silent data-integrity bug, and the reason the
refuse-by-default behaviour was chosen over a quiet cascade.

On the transaction point I checked before acting: MongoDB multi-document
transactions require a replica set, and both local setups this project documents
(a standalone `mongod`, and single-node `mongo:7` in Docker) are standalone, so
wrapping the cascade in a transaction would fail for anyone running it locally.
It is recorded as a known limitation with that reasoning instead of being
half-applied.

**Outcome.** The endpoint returns `409` naming the dependent counts, and
`?force=true` performs an explicit cascade, deleting incidents before
deployments so no incident is ever left pointing at a deleted deployment. Three
tests cover the three paths (clean delete, refusal, forced cascade), and the UI
surfaces the refusal and offers the cascade as a clearly-labelled second step.

Both of Code0's substantive points are now in the README's known limitations:
the cascade is not transactional, and archival would be the better design for
metric-bearing history. Neither was implemented for this submission - the first
cannot work on a standalone MongoDB, and the second is a product decision about
whether an archived service keeps appearing in reports, which is more than a
code change.

---

---

## 6. Getting Code0 to run on Windows (two integration bugs)

**Context.** Before any of the above could be asked, the extension had to work.
Two of its three provider paths failed on this machine, and the third was the
one that ended up being used. All three error messages were accurate enough to
act on, which is worth saying — most tools fail here with a stack trace.

**Bug 1 — the Codex provider refused to start.**

```
Codex: error creating thread: failed to prepare fs sandbox: failed to prepare
Windows sandbox: windows unelevated restricted-token sandbox cannot enforce
deny-read restrictions directly; refusing to run unsandboxed
```

Not a Code0 bug, and not a bug in this project — it is the Codex CLI declining
to run with weaker isolation than it was told to use. The cause was a stale
`[windows] sandbox = "unelevated"` key in `~/.codex/config.toml` left over from
an earlier setup, which pins Codex to a sandbox it cannot construct without
elevation.

_Verified:_ setting `sandbox_mode` alone changed nothing — proof that the
`[windows]` key, not the sandbox mode, was deciding. Commenting that key out let
a session initialise (`sandbox: read-only` in the session header, no refusal).
Codex CLI on this machine had been broken for every project, not just this one.

**Bug 2 — the Codex binary could not be spawned.**

```
Codex was found at /c/Users/Akmal/AppData/Roaming/npm/codex, but CodeZero could
not start it: spawn ... ENOENT
```

This one is a real Code0 bug. `npm install -g` on Windows writes three launchers
for one CLI — an extension-less shell script, a `.cmd` and a `.ps1` — and Code0
picked the extension-less one, which Windows cannot execute. `ENOENT` is
misleading: the file exists, it just is not runnable as a Windows program.

_Verified:_ `codex.cmd --version` returns `codex-cli 0.154.0`, while the bare
`codex` file only runs under a POSIX shell such as Git Bash — which is exactly
why it looks fine when tested in a terminal and fails when spawned. Pointing
Code0 at `codex.cmd` via its own "Locate a CLI…" menu fixed it. Code0's CLI
discovery should prefer the `.cmd` launcher on Windows.

**Bug 3 — the Claude provider reported its tools as unattached.** Code0
suggested the local Claude Code CLI was too old to report its MCP servers. That
was correct: 2.1.269 installed against 2.1.341 current.

**Outcome.** GitHub Copilot was selected as the provider in Code0 and worked
first time, which is how activities 1-5 were run. The Codex CLI config was
repaired along the way and left in its default `read-only` sandbox. Two pieces
of feedback worth passing back to the Code0 team: prefer `.cmd` when discovering
an npm-installed CLI on Windows, and consider surfacing a provider's
prerequisite-version check before the first message rather than after it.

## What I would not hand to an AI tool again

The metric _definitions_ — which deployments count, what makes a change a
failure, which window an incident belongs to — are product decisions, not coding
tasks. A plausible-sounding wrong answer there produces a dashboard that is
confidently incorrect, and no test catches it because the tests encode the same
assumption. Those were decided first, written down in the module and in the
README, and only then implemented.
