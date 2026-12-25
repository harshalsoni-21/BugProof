# Stage 3 — Build: minimal TypeScript baseline

## Implemented
- Created an npm workspace with separate `apps/web` (React/Vite) and `apps/api` (Fastify) packages.
- Frontend: responsive BugProof shell with keyboard-operable navigation, explicit placeholder sections, and an honest empty state. No metrics or test results are fabricated.
- Backend: `buildApp()` is separate from `server.ts`; `GET /health` returns `{ "status": "ok", "service": "bugproof-api" }`.
- API configuration is parsed with Zod. `API_HOST` accepts only `127.0.0.1` or `::1`; `API_PORT` is bounded to 1024–65535.
- Structured request errors preserve safe 4xx status codes while returning generic messages; unexpected errors return generic 500 responses without error details in response bodies.
- Both API and Vite read the shared `apps/api/.env` settings for API host/port. Vite validates those loopback values and uses them for the development proxy.
- Muted interface text colors were updated after checking other text combinations, not only the three reported in review.
- API production build clears `apps/api/dist` before compiling; tests are excluded from production output.

## Files modified in this fix
- `apps/api/src/app.ts`
- `apps/api/test/health.test.ts`
- `apps/web/vite.config.ts`
- `apps/web/src/app.css`
- `apps/api/package.json`
- `README.md`
- This evidence file

`apps/api/src/config.ts` was inspected and retained: its Zod host/port schema already provides the constraints reused by Fastify. The shared `.env` location is read by the existing `dotenv/config` startup and by Vite's `loadEnv`.

## Verification commands and actual outcomes
- `npm.cmd test` -> passed: 2 test files, 4 tests (frontend 1/1; API 3/3 including the health test and both error cases).
- `npm.cmd run typecheck` -> passed for frontend and API.
- `npm.cmd run build` -> passed for Vite and API TypeScript output.
- `Get-ChildItem apps/api/dist -Recurse -File` after the clean API build -> only `dist/src/app.js`, `dist/src/config.js`, and `dist/src/server.js`; no test files.
- Default live check: copied `.env.example` to `apps/api/.env`, launched with `npm.cmd run dev`, and sent Node `fetch` requests to `http://127.0.0.1:5173/` and `http://127.0.0.1:5173/api/health` -> 200 and expected health JSON. `netstat -ano` showed listeners on `127.0.0.1:4100` and `127.0.0.1:5173`. Removed the temporary ignored `.env` after the check.
- Non-default port live check: launch with `$env:API_PORT='4101'; npm.cmd run dev`, then the same frontend/proxy requests -> 200 and expected health JSON. `netstat -ano` showed listeners on `127.0.0.1:4101` and `127.0.0.1:5173`.
- API error test checks 400 status and structured generic body, and unexpected 500 status/body. Test assertions confirm original messages and stack text do not appear in response bodies.
- CSS contrast calculations for the updated muted color `#596579`: 5.90:1 on white, 5.49:1 on `#f5f7fa`, and 5.50:1 on `#f5f7fb`. The eyebrow `#3859a8` on `#f5f7fa` is 6.19:1. Existing navigation text `#657184` on white is 4.94:1 and active navigation `#2e55cf` on `#edf2ff` is 5.65:1. The local badge `#596b90` on `#f7f9fd` is 5.07:1; white brand text on `#365fe5` is 5.35:1. The decorative large placeholder glyph is 3.86:1 on white.

The test/build commands required elevated workspace access because the sandbox denied Vite/esbuild config access. No dependency install scripts were approved as part of these fixes.

## Known limitations
- The shell navigation is placeholder-only. No projects, dashboard metrics, test runs, or issues exist yet.
- The health endpoint confirms process responsiveness only; it does not check database or runner readiness.
- There is no authentication or authorization. The API binds to loopback, but any local process that can reach it can call it.
- No remote URL testing or Playwright execution is implemented or enabled.
- OS-level CPU/memory isolation, egress controls, evidence storage, and security test gates remain future work.
- npm may warn that the esbuild install script is not allowlisted. The optional platform binary was present and builds/tests succeeded without approving that script.
- No screenshot was captured for this milestone.
- A separate cloned checkout was not created; clean dependency installation was previously verified with `npm ci`.

## Stage outcome
The baseline and four review fixes pass the listed checks. Milestone 2 adds the project vertical slice documented below and in [04-test.md](04-test.md).

## Milestone 2 — Project management vertical slice

- Added Prisma 6.19 with a SQLite `Project` model and checked-in initial migration. Project names are unique; the model stores name, base URL, description, and timestamps.
- Added a Prisma repository and project service separate from Fastify route handlers. The API supports `POST /api/projects`, `GET /api/projects`, and `GET /api/projects/:id` with Zod validation and stable structured validation, conflict, and not-found responses.
- HTTP and HTTPS URLs are accepted only when parseable and free of embedded credentials. This is input validation only; project URLs are never opened and there is no runner.
- Replaced the Projects placeholder with a responsive create form and database-backed listing. It includes loading, empty, success, and error states and refreshes after creation. The Vite proxy preserves project API paths and the existing health proxy.
- Added `db:generate`, `db:init`, `db:migrate`, `db:deploy`, and `db:status` commands. Initialization applies migrations and does not reset or seed data. SQLite database files are ignored.
- API tests use a unique SQLite database file in the OS temporary directory, then close Fastify, disconnect Prisma, remove the temporary directory, and assert cleanup. Existing health/error tests remain in place.
- The API development command compiles and watches TypeScript output with Node `--watch` and source maps. Fastify and Prisma have a shared SIGINT/SIGTERM shutdown path.
- Architecture documentation distinguishes implemented loopback/request validation from proposed Host, Origin, and Fetch Metadata controls.

See [04-test.md](04-test.md) for this milestone's commands and actual results, and [the independent review resolution](../../docs/milestone-2-review-resolution.md) for dispositions of all five findings.
