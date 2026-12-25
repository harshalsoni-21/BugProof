# BugProof product requirements

## Problem
QA evidence is often split across browser tools, screenshots, issue trackers, and manually written reproduction notes. That makes failures harder to reproduce, compare, and verify after a fix.

## Target users and pain points
- Developers who need actionable, reproducible reports for sites they own or are authorized to test.
- QA testers who need consistent browser checks and evidence across runs.
- Small teams that need a lightweight history of checks without an enterprise test-management setup.

Users lose context when a failure is reported without the URL, browser, timestamp, steps, or screenshot. Rechecking a fix is also difficult when prior run results are not retained.

## Proposed solution
BugProof is an evidence-first local web QA workspace. A user creates a project for an authorized site, runs bounded built-in Playwright checks, inspects persisted results and evidence, converts repeatable application failures into tracked issues, and compares later runs.

The product workflow is: TEST -> REPRODUCE -> CAPTURE -> DOCUMENT -> VERIFY -> TRACK.

## Release scope

| In scope for the challenge release | Deferred | Excluded |
|---|---|---|
| Local single-user dashboard with project count, run count, latest pass/fail totals, issue count, and a run-history trend computed from stored records | User-authored test suites and test cases; the release uses a fixed set of built-in checks | Public multi-tenant service or anonymous hosted browser execution |
| Project create, edit, archive, and authorized HTTP(S) base URL | Firefox and WebKit | Bypassing authentication, CAPTCHAs, or access controls |
| Real Chromium run: reachability/navigation, bounded same-site link checks, page errors, console errors, and screenshot capture | Scheduled and parallel regression campaigns | Destructive testing, load testing, arbitrary user scripts, unrestricted crawling |
| Run history, environment/browser metadata, finding details, stable comparison, and issue lifecycle tracking | PDF export; Markdown export is the challenge release format | Claims that checks prove a site defect-free |
| Evidence-backed Markdown report with run, browser, viewport, timestamp, environment, findings, and evidence references | Multi-user roles and remote deployment | Fake metrics, simulated test results, and hardcoded success claims |
| Security-gated remote target testing only if the outbound enforcement design is implemented and its security gate passes | Authenticated target-site test profiles | Remote execution if required egress isolation cannot be enforced |

“Same-site” link behavior and URL policy must be specified and tested before runner implementation. A link finding is not automatically a confirmed application bug.

## Main use cases
1. Create and edit a project with an explicitly authorized HTTP(S) base URL.
2. Start a browser run and see queued, running, completed, or explicit failure status.
3. Inspect page-load, link, JavaScript page-error, and console-error findings with execution context.
4. Open screenshots and structured details for a finding.
5. Track an issue through open, investigating, fixed, and verified states.
6. Run checks again and compare findings with the prior run.
7. Export a Markdown report derived from stored runs and issues.
8. View dashboard aggregates and trends derived only from stored projects, runs, findings, and issues.

## Measurable initial requirements
These are proposed implementation limits, not verified controls. Their tests are release gates.
- Maximum wall-clock duration: 90 seconds per run, including navigation and checks; timeout ends the run as `timed_out`.
- Main-document navigations: at most 20 per run; redirects: at most 5 per navigation chain. A limit breach is recorded as a policy failure and stops the run.
- Concurrency: one active browser run per local instance initially; additional requests receive an explicit queued or capacity response, never silently spawn another browser.
- Screenshots: maximum 5 MiB each, one full-page screenshot per run initially; reject/omit larger evidence with an explicit evidence-limit result while retaining the run record.
- Evidence retention: 30 days, with a 500 MiB total local evidence budget. Cleanup removes expired files only after database references are reconciled; quota exhaustion blocks new captures and is reported.
- Browser resource envelope: one Chromium process per active run; target 1 GiB memory and 1 CPU core per runner, 10 MiB maximum body for any one response considered for inspection, and 100 requests per run. Enforce with OS/container limits where available. If the host cannot enforce resource limits, remote execution remains disabled.
- Viewport: 1365 x 768 initially. Browser version, OS/runtime identifier, viewport, and run timestamps are recorded with each run.

## Finding categories and reproducibility
Categories: `application` (repeatable page or browser behavior attributable to the target), `network` (DNS, connect, TLS, or target response transport failure), `infrastructure` (runner startup, proxy, storage, or internal service failure), `assertion` (a defined check did not meet its expected condition), and `warning` (non-failing signal such as console warning or uncertain link response).

A finding becomes an issue only through an explicit user action or when the same stable fingerprint is observed in two completed runs. A fingerprint uses category, normalized origin/path, check identifier, and normalized failure signature; it excludes timestamps, random request IDs, and volatile stack line numbers. Query strings are omitted unless the check establishes they are material. The UI must show confidence/context and let users correct false positives.

A run is an application failure only when a completed check observes a repeatable target behavior that violates that check’s stated expectation. DNS, TLS, timeout, proxy, resource-limit, and runner errors are not application failures. HTTP status alone is not sufficient to label a confirmed bug. Link responses that are authentication-gated, rate-limited, transient, or otherwise ambiguous are warnings unless reproduced and classified with context.

## Acceptance criteria
Every item starts pending; this document records requirements, not completion.
1. Fresh documented local setup starts the app without paid services.
2. A project can be created, edited, archived, and viewed; dashboard numbers come from persisted records only.
3. Built-in Chromium checks actually execute against an explicitly authorized public test target only after the security release gate passes.
4. Run state and findings persist across restart; screenshots are linked by generated evidence IDs and open from the run.
5. Each run records browser/runtime, viewport, and timestamps; Markdown reports include this context and evidence references.
6. A rerun comparison labels added, resolved, and unchanged findings by stable fingerprint.
7. Application, assertion, network, infrastructure, and warning outcomes remain distinguishable.
8. Limits above are enforced and tested. Private/special-use IPv4/IPv6 destinations, mixed DNS answers, rebinding, redirects, subresources, and unsupported WebSockets are denied as described in `security-design.md`.
9. No remote run is enabled until required security tests pass in the actual execution environment.
10. Actual checks, test outputs, screenshots, and build outputs are recorded in evidence; no metric is claimed without source data.

## Risks
- A proxy design cannot protect a runner if browser direct egress is possible or the proxy host itself is compromised.
- Browser automation can consume CPU, memory, disk, and network resources; OS-enforced limits are needed.
- Link checks can produce false positives from authentication, rate limits, anti-bot rules, and transient networks.
- Evidence may contain sensitive page content; retention and access controls need implementation.
- SQLite is for local single-instance use, not a production multi-user deployment.

## Alternatives and originality
Teams commonly combine browser automation, issue tracking, and hosted testing or monitoring products. This document does not claim a competitive advantage or verified originality. Current competitor research is a roadmap task; conclusions must cite checked sources and distinguish feature comparison from product claims.

## Non-goals
See the release scope table. Automated checks do not prove a site defect-free, and only authorized targets may be tested.
