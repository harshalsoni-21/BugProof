# BugProof Milestone 3 — Stage 1 report

## Files changed

- `apps/api/package.json` — added the standalone `fixture` command. It compiles with the existing TypeScript build and runs compiled JavaScript with Node.
- `apps/api/src/fixture/server.ts` — fixed-origin HTTP fixture server and lifecycle.
- `apps/api/src/fixture/cli.ts` — standalone startup and signal-driven shutdown.
- `apps/api/src/runs/contracts.ts` — fixture constants, fixed scenario catalog, statuses, limits, and Zod ID validation.
- `apps/api/test/fixture.test.ts` — fixture binding, routing, delay, conflict, and cleanup tests.
- `apps/api/test/run-contracts.test.ts` — scenario catalog and validation tests.
- `docs/architecture.md` — records the Stage 1 implementation and its boundary.
- `docs/milestone-3-stage-1-report.md` — this report.

No dependency or lockfile changes were made. No Prisma schema, migration, database, API route, or frontend file was changed.

## Architecture decisions

- The fixture binds exclusively to `127.0.0.1:4317`; startup checks the actual socket address, port, and IPv4 family after listening. A conflict fails with a clear error; there is no alternate-port selection.
- The standalone command is `npm run fixture --workspace @bugproof/api`. The fixture is not yet wired into API startup; Stage 1 adds no API endpoints.
- Exact supported request paths are `GET /`, `GET /missing-element`, and `GET /slow-page`. Known paths with another method return fixed 405 text and `Allow: GET`; all other request targets return fixed 404 text. Matching uses the literal request target, without URL path normalization.
- The five-second slow response clears its timer on client abort or server shutdown. Shutdown closes active connections. The fixture does not proxy, fetch upstreams, access local files, or accept caller-provided content.
- `scenarioCatalog` contains exactly `homepage-loads`, `missing-element`, and `slow-page-timeout`. Scenario IDs are validated independently of any browser code. Shared run/result statuses and approved limits are exported from the same reusable contracts module.

## Commands executed and actual results

| Command/check | Result |
|---|---|
| `npm.cmd test` | **Passed** after rerun with the filesystem access Vite/esbuild requires: web 1 file / 2 tests passed; API 5 files / 24 tests passed. |
| `npm.cmd run typecheck` | **Passed** for both workspaces. |
| `npm.cmd run build` | **Passed** for web and API. |
| `npm.cmd run fixture --workspace @bugproof/api` | Started and logged `BugProof fixture listening on 127.0.0.1:4317`. Stopped after SIGINT; the interrupted npm lifecycle reports a nonzero exit as expected for a signal-terminated command. |
| `netstat -ano | Select-String ':4317'` while running | **Verified** `127.0.0.1:4317` in `LISTENING` state. No wildcard listener appeared. |
| `curl.exe -sS -D - http://127.0.0.1:4317/` | **Passed**: HTTP 200 and expected fixture title, heading, and marker. |
| `netstat -ano | Select-String ':4317'` after SIGINT | **Passed**: no `LISTENING` socket remained; only prior connection `TIME_WAIT` entries were present. |
| `git diff --check` | **Passed** with no whitespace errors in tracked changes; new files were also typechecked, tested, and built. |

Tests cover exact binding and actual address, occupied-port failure, homepage content, missing-element content, five-second response timing, client-disconnect timer cancellation, fixed 404/405 behavior, clean shutdown/rebind cycles, exact scenario IDs, and invalid/unknown ID rejection.

## Fixture binding verification

The server’s startup code reads `server.address()` and rejects any result other than IPv4 `127.0.0.1:4317`. The fixture test checked that actual address. The standalone process was also inspected with `netstat`; it showed `127.0.0.1:4317` listening, and a live request succeeded. After SIGINT, the listener disappeared. Repeated start/close cycles in the test suite also released the socket and left no active delay timers.

## Tests passed and failed

- Final full workspace test run: **26 passed, 0 failed** (2 web + 24 API). The API total includes the existing tests and new fixture/contracts tests.
- Final workspace typecheck: **passed**.
- Final workspace production build: **passed**.
- Initial test/build attempts in the restricted sandbox failed before Vite started because esbuild could not read a parent directory. The same full commands passed when rerun with the required filesystem access.
- The first fixture command used `tsx` and failed before fixture startup with the existing Node 24 host error `uv_os_get_passwd returned ENOMEM`. The fixture script was changed to follow the existing API pattern (compile, then run built JavaScript with Node); that command then started the fixture successfully.
- `Get-NetTCPConnection` was denied by this Windows environment. Listener verification used `netstat` plus a real HTTP request instead.

## Known limitations

- No Playwright package was installed and no Chromium process was launched.
- No browser request interception, redirect/WebSocket/non-HTTP/pop-up/service-worker/download restriction, or OS-level isolation is implemented or claimed in Stage 1.
- The fixture is a local deterministic HTTP server, not a security boundary. Its loopback binding and fixed routes do not establish isolation for a future browser process.
- Run execution, persistence, API endpoints, evidence storage, and frontend history/detail remain unimplemented.

## Deviations from the approved plan

- The fixture is exposed as a standalone command rather than started by the API process. This preserves the Stage 1 boundary and avoids changing API startup or project-management behavior; the fixture API provides explicit `start()` and `close()` lifecycle methods for later integration.
- The command compiles and launches JavaScript with Node instead of using `tsx`, because the current host reproduces the repository’s documented `tsx`/Node `uv_os_get_passwd` failure.

The development database was not opened or changed. Existing API tests used their temporary test database pattern. No dependency was installed, and no commit or push was made.
