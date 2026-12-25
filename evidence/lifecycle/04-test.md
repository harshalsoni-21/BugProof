# Milestone 2 — Verification and review resolution

Date: 2026-12-24

## Clean install and Prisma generation

- `npm.cmd ci` — passed: installed 259 packages from the lockfile. npm reported four high-severity advisories and warned that lifecycle scripts for `@prisma/client`, `@prisma/engines`, `esbuild`, and `prisma` are not allowlisted in this managed environment. No source or database files were removed by this install.
- `npm.cmd audit --json` — queried the advisory endpoint successfully and exited `1` because it reported four high-severity Prisma CLI toolchain advisories. npm identifies a major Prisma 8.0.1 upgrade as the available fix. This separate development-tooling security maintenance item was not changed in this milestone review.
- `npm.cmd run db:generate --workspace @bugproof/api` — failed in this environment because `binaries.prisma.sh` could not resolve while Prisma requested its engine checksum.
- Verified that `node_modules/@prisma/engines/query_engine-windows.dll.node` and `schema-engine-windows.exe` exist after `npm ci`.
- Restricted-environment recovery, run from the repository root, passed:

  ```powershell
  $env:PRISMA_QUERY_ENGINE_LIBRARY = (Resolve-Path node_modules/@prisma/engines/query_engine-windows.dll.node).Path
  $env:PRISMA_SCHEMA_ENGINE_BINARY = (Resolve-Path node_modules/@prisma/engines/schema-engine-windows.exe).Path
  npm.cmd run db:generate --workspace @bugproof/api
  Remove-Item Env:PRISMA_QUERY_ENGINE_LIBRARY
  Remove-Item Env:PRISMA_SCHEMA_ENGINE_BINARY
  ```

  The paths are resolved from the project workspace. This recovery was verified on the current Windows workspace after the clean install; it requires the platform engine files to be present. The normal setup path requires registry access and permitted Prisma install scripts.

## Development database safety

- `npm.cmd run db:status --workspace @bugproof/api` — passed: one migration found; schema up to date.
- `npm.cmd run db:init --workspace @bugproof/api` — passed: the database already existed, was preserved, and Prisma reported no pending migrations.
- No reset, drop, or delete command was run against `apps/api/prisma/dev.db`. The initializer uses exclusive create for a missing file and `migrate deploy`; it does not overwrite an existing file.
- Removed only these three confirmed old test artifacts after confirming they were SQLite files and that no Node process or API listener was using them:
  - `apps/api/prisma/projects-test` (12,288 bytes)
  - `apps/api/prisma/projects-test-13512-1798110199645` (16,384 bytes)
  - `apps/api/prisma/projects-test-25416-1798110532740` (16,384 bytes)
- The project API test now creates its unique SQLite file under the OS temporary directory, closes Fastify, disconnects Prisma, and removes the directory in `afterAll`. Cleanup is asserted. After the test run, checks found zero `bugproof-project-api-test-*` temp directories and zero legacy `projects-test*` files under the Prisma directory.

## Test, typecheck, and build results

- `npm.cmd test` — passed: 3 files, 15 tests total (web 2; API 13). API tests cover project creation/list/detail, not found, duplicate names, invalid names and URLs, credentials, and existing health/error handling. Lifecycle tests verify SIGTERM closes the listener, disconnects once, and handles startup failure cleanup.
- `npm.cmd run typecheck` — passed for both workspaces.
- `npm.cmd run build` — passed for Vite and API TypeScript output. API development output includes source maps.

## Development and graceful shutdown

- Node.js: `v24.24.0`; installed `tsx`: `4.23.16`. The prior `tsx` launch failed on this host with `uv_os_get_passwd returned ENOMEM`.
- API development now compiles TypeScript and watches the compiled entry with Node (`tsc --watch` plus `node --enable-source-maps --watch`). This avoids the failing `tsx` runtime path while keeping source changes watched and stack traces mapped to TypeScript.
- `npm.cmd run dev` — passed end to end. Vite served `http://127.0.0.1:5173`; API listened at `http://127.0.0.1:4100`.
- Through Vite: `GET /` returned `200`; `GET /api/health` returned `200` with the health JSON; `GET /api/projects` returned `200` with the actual database list.
- Sent SIGINT to the development supervisor. `concurrently` returned exit code `1` for the intentional interruption; follow-up checks confirmed ports 4100 and 5173 were closed. The lifecycle test verifies one Prisma disconnect and signal-listener removal.

## Scope and security status

Milestone 2 enforces loopback API binding and validates project request bodies. Project URLs are never navigated to. Host validation, Origin allowlisting, Fetch Metadata checks, authentication, and origin-based authorization are not implemented. Loopback binding does not authenticate local processes. Remote browser execution remains disabled.
