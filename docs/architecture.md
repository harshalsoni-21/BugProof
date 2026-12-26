# BugProof architecture

This document describes the broader proposed design. Milestone 2 implements the local project create/list/detail slice with Fastify, Zod, Prisma, and SQLite. Milestone 3 Stage 1 implements a standalone deterministic fixture server and fixed scenario/run contracts; browser execution, persistence, API endpoints, evidence storage, and frontend run screens remain unimplemented. No remote browser security control described here is implemented or verified.

## Architecture
A TypeScript monorepo contains a React/Vite frontend, Fastify API, domain services, Prisma database access, a bounded Playwright runner, and generated-ID evidence storage. Remote browser runs are disabled until the design in [security-design.md](security-design.md) is implemented and passes its release tests.

### Milestone 3 Stage 1 implemented

The fixture is started separately with `npm run fixture --workspace @bugproof/api`. It binds only to `127.0.0.1:4317`, verifies the actual IPv4 socket address after listening, and fails startup if that port is occupied. It serves only `GET /`, `GET /missing-element`, and `GET /slow-page`; unknown paths return a fixed 404 and unsupported methods on those paths return a fixed 405. The slow response is delayed for five seconds and its timer is cancelled when the client disconnects or the server closes. The fixture does not proxy, fetch upstream resources, serve files, or accept caller-defined content.

The reusable contract module defines exactly `homepage-loads`, `missing-element`, and `slow-page-timeout`, their fixture paths and expected outcomes, shared run/result statuses, limits, and runtime scenario-ID validation. This is contract and fixture functionality only: no API endpoint or browser execution is implemented. The fixture listener is not an OS-level security boundary and does not imply browser isolation.

### Milestone 3 Stage 2 implemented

The additive SQLite migration `20261225000000_stage2_persistence_evidence` adds `TestRun`, `TestResult`, and `Evidence`, with explicit project/run/result foreign keys, indexes, and uniqueness constraints. Run and result status values remain strings for SQLite compatibility and are validated by the shared Stage 1 contracts in `PrismaRunRepository`. Runs create their selected catalog results in one nested Prisma write; there is no worker queue or run execution in this stage. Failure summaries are bounded and redact common credential forms before persistence.

`EvidenceStorage` requires a configured directory and stores only generated-key PNG screenshots. It applies the Stage 1 2 MiB per-file and 100 MiB total limits and 30-day expiry metadata. It writes and syncs a temporary file, then publishes it with a same-directory hard link that cannot overwrite an existing key. Internal reads validate identifiers and regular-file containment; cleanup only considers generated temp/final names, retains database-known IDs, and applies one-hour temporary-file and 24-hour orphan grace periods. Budget/write/cleanup operations serialize per canonical directory within one Node process; cross-process quota locking is not implemented. No HTTP evidence endpoint or cleanup scheduler exists yet.

```text
React/Vite frontend --same-origin JSON--> Fastify API (loopback only)
                                             |       |        |
                                      domain services  |    runner job
                                             |       |        |
                                      Prisma/SQLite  evidence   Playwright Chromium
                                                           via enforced egress proxy
```

## Technology decisions
- TypeScript across UI and server.
- React and Vite for the UI; Tailwind may style reusable accessible components.
- Fastify with Zod for HTTP handling and runtime input validation.
- Prisma for typed data access; SQLite for local development and PostgreSQL as a future production path. Provider migrations and generated migrations must be validated rather than assumed portable.
- Playwright Chromium first. Firefox/WebKit are deferred.
- Vitest for unit tests and API integration tests; Playwright Test for owned local fixture/UI checks.
- Markdown report export in the challenge release. PDF is deferred.

## Responsibility and interface contracts

| Component | Owns | Interface / must not own |
|---|---|---|
| Frontend | Forms, navigation, accessible status/error/empty states, visualization of API data | No authoritative metrics, security decisions, direct database access, or browser execution |
| Fastify API | HTTP parsing, request schema validation, loopback bind configuration, response codes, request-to-domain mapping | No fabricated success status; no direct arbitrary filesystem paths |
| Domain/services | Project and issue rules, check definitions, finding classification/fingerprints, report assembly, run state machine and authorization checks | No browser-specific UI; no implicit HTTP status-to-bug mapping |
| Database/Prisma | Durable project/run/finding/issue/evidence metadata and transactions | No screenshot binary storage in database by default; no status transitions outside the run service |
| Playwright runner | One bounded job’s navigation/check execution, browser context, metadata collection, screenshot capture, structured outcome | No direct database writes, user-controlled file paths, or bypass of egress proxy |
| Evidence storage | Generated opaque IDs, bounded screenshot files, safe reads, quota/retention cleanup | No caller-selected path or public static directory; database metadata is coordinated by domain service |

The API submits an immutable `RunRequest` (project/run IDs, approved target, configured built-in checks, limits) to the runner. The runner returns a bounded `RunOutcome` (terminal execution classification, metadata, findings, and temporary evidence artifacts); it cannot transition database state itself.

## Data model
- `Project`: name, description, base URL, allowed target policy, settings, archived timestamp, creation/update timestamps.
- `TestRun`: project ID, state, requested URL, creation/start/end timestamps, runner/browser/runtime versions, viewport, counters, terminal reason, bounded error summary, comparison baseline ID.
- `Finding`: run ID, stable fingerprint, check ID, category, severity, title, normalized URL, bounded details, classification, timestamps.
- `Evidence`: run/finding IDs, generated key, media type, byte size, capture time, expiry, persistence state.
- `Issue`: project ID, optional source finding, title, description, severity, priority, reproduction steps, expected/actual behavior, browser/environment snapshot, lifecycle status, first/last reproduced timestamps.

User-authored suites/cases are deferred for this challenge release. The initial release has a versioned built-in check set. If later added, `TestSuite` owns project-level suite metadata and `TestCase` owns a named check definition; a run snapshots the exact case IDs/versions executed so history remains interpretable.

## Dashboard and comparison
Dashboard aggregates are queries over non-archived `Project`, `TestRun`, `Finding`, and `Issue` rows. Total runs count persisted runs, pass/fail counts include only terminal completed runs and documented classification rules, issue counts use current issue state, and trends group stored run timestamps by day. Empty periods are zero-filled by the API; no seeded or hardcoded stats.

A comparison chooses the immediately previous completed run for the same project and compatible built-in check version, unless the user selects another baseline. It compares normalized stable fingerprints: current-only = added, baseline-only = resolved, shared = unchanged. Incompatible check versions or missing baselines produce “not comparable,” not an inferred regression. Only completed runs are comparison baselines.

## Run orchestration and states
State machine: `queued -> running -> completed | failed | timed_out | cancelled`. `failed` is a terminal infrastructure/policy/storage failure, not an application bug. `completed` means checks finished and can contain application findings, assertion failures, network findings, or warnings. `timed_out` and `cancelled` are terminal and excluded from pass/fail trend totals unless a future explicit metric says otherwise.

A run service owns transitions through conditional database updates. Creation and queue insertion happen in one transaction. A single bounded worker claims queued work; transitions to running before launch. The worker returns an outcome; one transaction persists findings and run terminal status. If the worker exits or the process restarts, startup reconciliation marks stale `running` rows `failed` with `runner_lost`; queued jobs can be resumed only when their persisted request is still valid and within age limits. No status remains running indefinitely. Duplicate completion is idempotently rejected by run ID/state.

## API outline
- `GET/POST /api/projects`; `GET/PATCH/DELETE /api/projects/:id` (DELETE archives).
- `GET/POST /api/projects/:id/runs`; `GET /api/runs/:id`; `POST /api/runs/:id/cancel` (if cancellation can be safely enforced).
- `GET /api/projects/:id/runs/:runId/compare?baseline=...`.
- `GET /api/dashboard/summary`.
- `GET /api/runs/:id/evidence/:evidenceId` with project ownership and generated-key lookup.
- `POST /api/runs/:id/issues`; `GET/PATCH /api/issues/:id`.
- `GET /api/projects/:id/reports/:runId.md`.
- Health endpoint reports readiness without leaking configuration.

Run creation returns `202` with the stored run ID and `queued` state. Inputs are Zod-validated. Responses expose no host paths or sensitive environment values.

## Local single-user API access model
### Implemented in Milestone 2

The API bind configuration accepts only `127.0.0.1` or `::1`; the Vite development server binds to `127.0.0.1`. Project request bodies are validated with Zod. Project URLs are stored as input and are not navigated to. Milestone 2 does not install cookies or browser-session credentials.

Loopback binding limits network exposure but does not authenticate local processes or protect data from a compromised local account. Any local process that can reach the API can read or change local project data. No authentication or local-user authorization is implemented.

### Proposed; not implemented or verified

Host validation, an exact Origin allowlist, Fetch Metadata checks, and mutation content-type/origin enforcement are future controls. Milestone 2 does not perform these checks and does not claim CSRF protection or origin-based authorization. Browser same-origin behavior is not an API authorization control. If cookies or ambient credentials are introduced, synchronizer CSRF tokens and SameSite cookies are required in addition to origin checks.

Future run creation must also require authorization-of-target acknowledgement, input validation, limits, and tested egress enforcement; acknowledgement alone is not proof of target ownership. No remote API exposure is allowed. Deployment requires a separate identity, tenant isolation, rate-limit, and authorization design.

## Persistence and artifact ownership
Database transactions are owned by domain services using Prisma. Stage 2 creates a run and its selected pending result rows together in a Prisma nested write. Queue insertion, run completion, and result/evidence orchestration are not implemented. Evidence file publication is atomic within its directory, but file publication and database metadata are not one cross-resource transaction; future orchestration must compensate for metadata-write failure and reconcile orphan files.

The Stage 2 storage service exposes conservative cleanup but does not schedule it. A future coordinator must apply the 30-day metadata retention policy, supply the complete set of still-valid storage identifiers, and invoke cleanup. The service does not accept caller-selected path segments and skips symlinks during cleanup. Quota failures are returned as storage errors; no run execution exists yet to record an `evidence_limit` terminal outcome.

## Security dependency
See [security-design.md](security-design.md) for the selected proposed egress proxy, address policy, limits, and release tests. If the actual environment cannot prevent direct runner egress and enforce proxy pinning, remote execution stays disabled.
