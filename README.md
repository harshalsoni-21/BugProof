# BugProof local workspace

BugProof is an evidence-first local web QA workspace. Milestone 2 adds persisted project creation, listing, and detail retrieval. Browser execution, dashboards, runs, and issues are not implemented.

## Requirements

- Node.js 20.19+ or 22.12+ (Node 24 is also suitable).
- npm 10+.

## Install and initialize

From the repository root, run:

```powershell
npm.cmd ci
Copy-Item .env.example apps/api/.env
npm.cmd run db:generate --workspace @bugproof/api
npm.cmd run db:init --workspace @bugproof/api
```

The normal clean-checkout path requires npm registry access and permission for the Prisma package lifecycle scripts to install the platform engines. `npm ci` installs dependencies from the lockfile; run `db:generate` explicitly so client generation is visible and repeatable.

### Restricted Windows environment recovery

If engine download fails because `binaries.prisma.sh` cannot resolve, first confirm the Windows engine files exist in the installed `@prisma/engines` package. This recovery uses paths resolved from the workspace, not a machine-specific absolute path:

```powershell
$env:PRISMA_QUERY_ENGINE_LIBRARY = (Resolve-Path node_modules/@prisma/engines/query_engine-windows.dll.node).Path
$env:PRISMA_SCHEMA_ENGINE_BINARY = (Resolve-Path node_modules/@prisma/engines/schema-engine-windows.exe).Path
npm.cmd run db:generate --workspace @bugproof/api
Remove-Item Env:PRISMA_QUERY_ENGINE_LIBRARY
Remove-Item Env:PRISMA_SCHEMA_ENGINE_BINARY
```

This recovery was verified in the current Windows workspace with the installed Prisma 6.19 engines. It does not install missing engine files and is not a substitute for the normal clean-install prerequisites. If `Resolve-Path` fails, restore network access or allow the required Prisma install scripts before generating the client.

`db:init` applies checked-in migrations with `prisma migrate deploy`. It does not reset or seed the database. The SQLite file is `apps/api/prisma/dev.db` and is ignored by Git. To evolve the schema during development, edit `apps/api/prisma/schema.prisma`, then run `npm.cmd run db:migrate --workspace @bugproof/api -- --name <change-name>` to create and apply a migration. Never delete a database to resolve a migration error; inspect `db:status` and take a backup first.

The API defaults to `127.0.0.1:4100`. `apps/api/.env` contains `API_HOST`, `API_PORT`, and `DATABASE_URL=file:./dev.db`. Prisma resolves that SQLite path relative to `apps/api/prisma/schema.prisma`. Do not put secrets in this file. It is ignored by Git.

## Run development servers

```powershell
npm.cmd run dev
```

Vite serves the UI at `http://127.0.0.1:5173`; Fastify listens at the configured loopback address and port. Vite proxies project API calls and `/api/health` to the local API. The API only binds to `127.0.0.1` or `::1`.

The API development command compiles TypeScript, watches source files with `tsc --watch`, and restarts the compiled server with Node `--watch`. Source maps are enabled. SIGINT and SIGTERM close Fastify and disconnect Prisma.

## Project API

- `POST /api/projects` creates a project and returns `201` with `{ "data": project }`.
- `GET /api/projects` returns persisted projects ordered newest first.
- `GET /api/projects/:id` returns a persisted project or a structured `404`.

Project names are trimmed, 1–120 characters, and unique. Base URLs must be valid HTTP(S) URLs without embedded credentials. Creating or listing projects never navigates to the URL. URL input validation does not provide SSRF protection for future browser execution.

## Verify

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
npm.cmd run db:status --workspace @bugproof/api
```

API tests create a unique SQLite file in the operating system temporary directory. They close the Fastify app and Prisma client, then remove the temporary directory; the suite fails if cleanup leaves it behind. Tests never use or modify the development database. SQLite is intended for one local instance, not concurrent multi-user service. There is no authentication, Host/Origin allowlist, Fetch Metadata enforcement, or origin-based authorization. Loopback binding does not authenticate local processes. Remote URL testing and Playwright execution are not implemented or enabled.
