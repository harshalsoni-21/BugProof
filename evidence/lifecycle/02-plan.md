# Stage 2 — Plan

This plan reflects the independent review resolution in [review-resolution.md](../review-resolution.md). The release scope is defined in [product-requirements.md](../../docs/product-requirements.md), component and data contracts in [architecture.md](../../docs/architecture.md), outbound controls in [security-design.md](../../docs/security-design.md), and dependency-aware milestones in [roadmap.md](../../docs/roadmap.md).

## Decisions
- TypeScript modular monolith: React/Vite UI, Fastify API, domain services, Prisma data access, bounded Playwright runner, and evidence storage.
- SQLite is the local first database; PostgreSQL is a future production path requiring migration verification.
- User-authored suites/cases, PDF, Firefox/WebKit, scheduling, multi-user access, and public hosting are deferred/excluded as recorded in the release table. Built-in checks provide the challenge vertical slice.
- Dashboard counts/trends are queried from persisted project/run/finding/issue records only.
- Run state transitions and database writes belong to domain services; Playwright returns bounded outcomes and never writes directly to the database.
- The proposed browser boundary is a controlled egress proxy with destination classification and connection pinning plus firewall/container isolation. This design is not implemented or verified. The actual environment must pass the documented security gate or remote execution stays disabled.
- Local API has no authentication. It is loopback-only with exact host/origin protections; any local process with access can act on local projects. This limitation must remain visible.

## Initial operational limits
90 seconds per run, 20 navigations, 5 redirects per navigation chain, 1 active run, 100 requests, 10 MiB per inspected response, 5 MiB screenshot, 30-day/500 MiB evidence retention, target 1 GiB memory and 1 CPU core per runner. These are design defaults; OS-enforced resource controls and tests are required before remote runs.

## Verification plan
Unit tests cover URL/IP classification, mixed DNS answers, fingerprints, finding classification, and report formatting. API integration tests cover run transitions, transactions, dashboard aggregates, comparisons, access policy, evidence metadata, and cleanup. Actual-environment security tests are listed in `docs/security-design.md` and cannot be replaced by mocks. Browser tests use owned local fixtures. Record actual test counts/results only after execution.

## Stage outcome
The review findings have been addressed in documentation; see the resolution table. No application code, remote execution, security control, or test result is claimed complete. The next milestone is a minimal local TypeScript baseline; remote runner implementation is gated by the security design and environment feasibility.
