# Four-week roadmap

This is a dependency-aware plan, not a claim that work is complete. Dates and outcomes must be updated from actual work. The security design is a gate before any remote browser run.

## Week 1 — Understand, plan, and runnable baseline
- [x] Inspect workspace and available tools.
- [x] Record requirements, architecture, initial risks, and roadmap.
- [x] Initialize Git after the first workspace inspection. No commit exists yet; a configured email looked like a placeholder, so no commit was made.
- [x] Resolve Stage 1 review findings in documentation before application implementation.
- [x] Create a minimal TypeScript app shell and local health endpoint (Stage 3 baseline; tests/build passed).
- [x] Establish baseline typecheck and production build commands (verified; formatting command is not configured).

**Exit:** app starts locally, health endpoint responds, build/typecheck pass, documented commands match actual output. No remote runner yet.

## Week 2 — Vertical slice and security feasibility
- [x] Add persisted project creation, listing, and detail retrieval with Prisma and SQLite.
- [ ] Add project edit/archive workflow.
- [ ] Define check contracts and run state machine; add real run history storage.
- [ ] Implement runner/proxy isolation in the intended host environment and enforce resource limits.
- [ ] Build owned local security fixtures; exercise the actual network enforcement path.
- [ ] Implement the first actual Chromium run only if the security gate passes; capture and persist screenshot/findings.

**Dependency:** `docs/security-design.md` tests 1–10 must pass against the actual environment before any remote target can be run. If network isolation cannot be enforced, keep the feature disabled and implement only safe local fixtures/unit coverage; do not claim the remote-run acceptance criterion is met.

**Exit:** one authorized target run produces a persisted terminal run, browser/environment context, finding records, and generated-ID screenshot evidence; SSRF tests pass and resource limits are enforced. Otherwise, record the blocked gate and use the fallback below.

## Week 3 — Issues, comparison, reports, quality
- [ ] Add evidence-linked issue lifecycle and Markdown export.
- [ ] Implement same-project comparison against a compatible prior completed run.
- [ ] Implement dashboard aggregates using stored records only.
- [ ] Add unit/API/security/browser tests; run and record actual results.
- [ ] Review accessibility, failure classification, storage cleanup, and API access controls; fix findings.

**Exit:** demonstrated run-to-issue-to-rerun flow, correct added/resolved/unchanged comparison, reports linked to stored evidence, and captured test outcomes.

## Week 4 — Documentation, automation, and release evidence
- [ ] Complete setup, API, security, contributing, and agent guidance docs.
- [ ] Add CI for lint/typecheck/unit/integration/build and verify an actual run.
- [ ] Complete competitor research with dated primary/official sources and a cautious workflow comparison; update originality discussion without unsupported claims.
- [ ] Capture authentic UI screenshots and evidence pack; produce final acceptance checklist.
- [ ] Verify runnable local release and document limitations.
- [ ] Ask approval before repository publication or deployment; verify any deployment before claiming it works.

**Exit:** documented local setup, CI result, release build, evidence index, and acceptance checklist match actual artifacts.

## Fallback scope
If proxy/firewall isolation or OS resource enforcement cannot be demonstrated, remote browser execution remains disabled. Preserve a useful local demo with project management, built-in check definitions, run-state and report workflows, and an explicitly isolated owned local fixture used only by tests. Clearly label this as local-fixture-only and mark public-target execution and its acceptance criterion unresolved. Do not weaken the security gate to meet the calendar.

If time is short, defer dashboard trend visualization, user-authored test suites/cases, PDF, multi-browser, scheduling, and public deployment before cutting real run persistence, evidence traceability, failure classification, or security verification.

## Competitor research task
Research a small, representative set of current browser-testing and issue-tracking products. Record date, official source URLs, features relevant to evidence capture/reproduction/run comparison, and observed gaps. Do not infer missing features from marketing summaries. Do not claim originality until this research has been completed and reviewed.

## Release gates
1. No remote URL-triggered run before the security design is implemented and tests pass in the actual environment.
2. Do not automatically label HTTP failures as confirmed bugs.
3. Do not claim deferred features, screenshots, tests, CI, or deployment work until verified.
4. Public repository creation, publication, and deployment require user approval.
