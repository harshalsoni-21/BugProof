# Milestone 2 independent review resolution

Date: 2026-12-24

This document records the five findings from the independent senior-engineer review and the changes made to resolve them. No dashboard, run, issue, or browser-execution work was started.

## 1. Test database cleanup — resolved

The prior URL used `file:projects-test-...?mode=memory&cache=shared`. Prisma treated the filename portion as a disk-backed SQLite path in `apps/api/prisma`; the query parameters did not make it an in-memory database. The test now uses a unique SQLite file in the OS temporary directory. `afterAll` closes Fastify, disconnects Prisma, removes the temporary directory, and asserts that the directory is gone. Tests never use `dev.db`.

The three old extensionless SQLite artifacts were confirmed by their SQLite headers and removed individually after confirming no Node process or API listener was using them. `.gitignore` has secondary patterns for old and future test artifacts. README and lifecycle evidence now describe the actual disk-backed temporary database and cleanup behavior.

Verification: API tests passed; afterward, zero `bugproof-project-api-test-*` directories remained in the OS temp directory and zero `projects-test*` files remained under `apps/api/prisma`.

## 2. Prisma generation reproducibility — resolved with a documented host limitation

The normal clean setup is `npm.cmd ci` followed by `npm.cmd run db:generate --workspace @bugproof/api`. `npm ci` passed after installing 259 lockfile packages. In this managed environment npm warned that Prisma lifecycle scripts were not allowlisted; the normal generation command then failed because DNS resolution for `binaries.prisma.sh` failed.

The installed Prisma package included Windows query and schema engines. A restricted-environment recovery is documented in README using `Resolve-Path` from the workspace rather than a hardcoded machine path. That exact recovery passed after `npm ci` and generated Prisma Client 6.19.0. It only works when those platform engine files are already installed; it is not represented as a clean install fallback for a missing engine package.

## 3. `tsx` development startup failure — resolved on the current host

The previous `tsx` launch failed under Node 24.24.0 / `tsx` 4.23.16 with `uv_os_get_passwd returned ENOMEM`. The API dev command now performs an initial TypeScript build, runs `tsc --watch`, and runs the compiled server using Node `--watch` and `--enable-source-maps`. This keeps the compiled Node server architecture and source-mapped stack traces without using the failing `tsx` launch path.

Verification: the documented root `npm.cmd run dev` command started both API and Vite, the UI and proxied API health/project endpoints returned `200`, and SIGINT shutdown closed both listeners. No unresolved `tsx` host issue blocks the development workflow.

## 4. Security documentation accuracy — resolved

Architecture documentation now separates implemented Milestone 2 controls from future controls. It states that the API/Vite bind to loopback, project bodies are Zod-validated, and project URLs are not navigated to. Host validation, Origin allowlisting, Fetch Metadata checks, authentication, CSRF protection, and origin-based authorization are explicitly labeled unimplemented/proposed. It also states that loopback binding does not authenticate local processes. Future requirements remain visible.

## 5. Graceful shutdown — resolved

Added a shared shutdown coordinator that registers SIGINT/SIGTERM handlers, closes Fastify, and disconnects Prisma exactly once. Fastify `onClose` also disconnects Prisma and removes signal handlers. Startup/listen failure uses the same shutdown path. Errors during close or disconnect are logged and set a failure exit code without producing an unhandled rejection.

Verification: lifecycle tests cover SIGTERM shutdown, listener closure, one disconnect, listener removal, and cleanup when startup fails before listening. The live root development process also stopped both listeners after SIGINT.

## Remaining environment note

`npm audit --json` identified four high-severity advisories in the Prisma 6.19 CLI toolchain (`prisma`, `@prisma/config`, `deepmerge-ts`, and `effect`). npm reports its available fix as a major Prisma 8.0.1 upgrade. No major Prisma upgrade was made as part of resolving these five findings; this separate development-tooling security item remains open and should be reviewed before exposing the tooling to untrusted inputs or changing deployment scope. No production-runtime dependency advisory was listed in the audit output.

The normal Prisma engine download remains unavailable in this environment due DNS, while the installed-engine recovery is verified. No database reset or migration was required; status showed the existing schema current and `db:init` reported no pending migrations.
