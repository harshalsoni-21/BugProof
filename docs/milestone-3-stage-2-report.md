# BugProof Milestone 3 — Stage 2 report

## Files changed in Stage 2

- `apps/api/prisma/schema.prisma` — added the run, result, and evidence models and Project relation.
- `apps/api/prisma/migrations/20261225000000_stage2_persistence_evidence/migration.sql` — additive SQLite migration.
- `apps/api/src/runs/contracts.ts` — added status parsers, evidence type/content contract, catalog version, and summary limit while preserving the approved IDs and status values.
- `apps/api/src/runs/prisma-repository.ts` — validated persistence operations for runs, results, and evidence metadata.
- `apps/api/src/evidence/storage.ts` — isolated generated-key PNG storage, limits, atomic publication, safe internal reads, removal, and cleanup.
- `apps/api/test/run-persistence.test.ts` — migration and persistence tests against an isolated SQLite database.
- `apps/api/test/evidence-storage.test.ts` — evidence limits, atomicity, duplicate, traversal, missing-file, cleanup, and symlink tests.
- `docs/architecture.md` and `docs/security-design.md` — record implemented storage/persistence and boundaries.
- `docs/milestone-3-stage-2-report.md` — this report.

Stage 1 fixture files and its existing uncommitted changes remain in the worktree. Stage 2 extended the existing `contracts.ts`; it did not alter Stage 1 scenario IDs or run/result status values. No application API endpoints, UI, dependencies, or lockfile were added or changed.

## Database and evidence-storage decisions

- `TestRun` belongs to `Project` with `RESTRICT` delete behavior. It stores execution status, optional aggregate outcome, catalog version, timestamps, and bounded failure fields.
- `TestResult` belongs to `TestRun` with cascade deletion. `(runId, scenarioId)` is unique, and run/status is indexed. A nested Prisma write creates a run and selected pending results together.
- `Evidence` has explicit run and result foreign keys, one evidence row per result, a unique storage identifier, type, content type, byte size, creation time, and expiry time. The repository verifies that the result belongs to the supplied run before insertion.
- Status columns are SQLite strings and repository writes validate against the existing shared status lists. The scenario catalog validator rejects unknown/duplicate IDs. Failure summaries are capped at 1,000 characters and common credential formats are redacted.
- The storage service requires an explicit directory. It accepts only `screenshot` / `image/png` with a PNG signature, generates `evi_<32 lowercase hex>.png` identifiers internally, limits each file to 2 MiB, limits total storage to 100 MiB, and returns 30-day expiry metadata.
- A complete temp file is flushed and closed before a same-directory hard link publishes it. The hard link fails if the destination exists, so duplicate identifiers do not overwrite existing content. Storage/cleanup operations serialize per canonical directory within one Node process.
- Cleanup only inspects generated temporary/final names, retains identifiers supplied from database metadata, gives temp files a one-hour grace period, and gives unreferenced final files a 24-hour grace period. No retention scheduler or HTTP evidence endpoint was added.

## Migration details and verification

Migration `20261225000000_stage2_persistence_evidence` creates three tables and their foreign keys, indexes, and uniqueness constraints. It does not alter or rebuild `Project`.

The persistence test creates a SQLite file under the OS temporary directory and invokes:

```text
node <repository>/node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.prisma
```

The child process receives `DATABASE_URL` pointing at that temporary file. The test then exercises generated Prisma Client operations and removes the entire temporary database directory in `afterAll`. The migration and relation tests passed. The development database was not used.

## Exact commands and actual results

| Command | Result |
|---|---|
| `npm.cmd run db:generate --workspace @bugproof/api` | First attempt failed fetching Prisma’s engine checksum in the restricted environment. Retried with approved network access; Prisma Client 6.19.0 generation passed. No package was installed. |
| `npm.cmd test` | **Passed**: web 2 passed; API 39 passed and 1 skipped. Total: 41 passed, 1 skipped. |
| `npm.cmd run typecheck` | **Passed** for both workspaces. |
| `npm.cmd run build` | **Passed** for web and API. |
| `git diff --check` | **Passed** with no whitespace errors. |

The API suite’s persistence test applied the migration to an isolated temporary SQLite file. Evidence tests exercised file-size/type/budget checks, generated identifiers, duplicate protection, path traversal rejection, missing files, cleanup of old temp/orphan files, and preservation of valid/recent evidence.

The first API-only test attempt had two evidence tests fail at construction because their test budgets were below the configured per-file maximum; the service rejected those inconsistent settings as designed. The test settings were corrected, and the final API/workspace runs passed with only the documented file-symlink skip.

## Known limitations

- The file-symlink test was skipped because this Windows environment denied file-symlink creation. The directory-junction rejection test passed. Code checks symlinked files before reads, but that exact file-link path was not verified on this host.
- Windows directory ACLs and resistance to same-user filesystem races are not established. The configured directory and generated-key checks are not an OS sandbox.
- Budget serialization is within one Node process. Concurrent independent processes sharing the same directory are not coordinated.
- SQLite cannot express that an evidence row’s `runId` must match its `TestResult.runId`; the repository checks this before writes. Direct SQL can bypass application status/type validation because those columns are strings.
- Failure summaries are bounded and redact common credential patterns; this is not a general secret-detection system. The schema has no fields for cookies, credentials, response bodies, or page HTML.
- File publication and SQLite metadata insertion are not one cross-resource transaction. Future orchestration must remove or reconcile a file if metadata persistence fails.
- The service is not wired into API startup. No run-execution endpoints, browser execution, automatic cleanup schedule, or evidence HTTP endpoint exists.

No Playwright was installed, no browser was launched, no external website was contacted, no development database was changed, and no commit or push was made.
