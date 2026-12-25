# Competition judging traceability

The table maps judging categories to planned, concrete artifacts. Paths below are targets until the artifacts exist. “Verifiable proof” means a real file, command output, CI run, screenshot, or interaction record; plans do not count as completed proof. No score or outcome is guaranteed.

| Category | Deliverables and exact evidence paths | Verifiable proof / current status |
|---|---|---|
| Lifecycle coverage and depth | `evidence/lifecycle/01-understand.md` through `08-automate.md`; `docs/product-requirements.md`; `docs/architecture.md`; `docs/roadmap.md`; `docs/security-design.md` | Stage 1/2 records currently exist; remaining stages and product artifacts are pending. Later records must link to actual code, outputs, decisions, and fixes. |
| Codex capability use and fit | `evidence/codex-capabilities.md`; `evidence/decisions.md`; relevant lifecycle records; `evidence/screenshots/` | Record only actual tool/capability interactions, task, outcome, and corresponding artifact. No capability-use claim is established by this plan. |
| Model and reasoning-effort discipline | `evidence/models-used.md`; `evidence/codex-capabilities.md` | Record model identifier and effort exactly when exposed by the tool. Current session metadata is unavailable in this project context; do not guess. A record of unavailable metadata is truthful, not proof of a particular model. |
| Working result and engineering craft | `evidence/lifecycle/03-build.md`, `04-test.md`, `05-review.md`; `evidence/test-results/` (create only for actual outputs); `evidence/screenshots/dashboard.png`, `project-management.png`, `test-execution.png`, `bug-report.png`, `test-results.png`; CI workflow under `.github/workflows/` | Verify app build/start, actual persisted Playwright run and evidence, test output, security gate, and actual CI run. All are pending; never fabricate screenshots or results. |
| Problem worth solving and originality | `docs/product-requirements.md`; competitor comparison to be added under `evidence/` (exact filename selected when research is done); `evidence/lifecycle/01-understand.md`; demo artifacts under `evidence/screenshots/` | Product hypothesis is documented. Competitor research and any originality conclusion are pending; add dated official-source citations and observed workflow comparison before making such a claim. |

## Evidence integrity
Do not backfill invented dates, model IDs, effort levels, test counts, screenshots, CI status, or deployment status. If a capability or metadata field is unavailable, state that plainly. Each future lifecycle report should point to the underlying artifact or execution output so another reviewer can inspect it.
