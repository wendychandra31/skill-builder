# Agent Skills Factory 2.0: implementation status

Tracks the upgrade from the Phase 0 baseline (commit `36000be`, 110 tests passing) phase by phase. A phase is marked done only when its acceptance criteria are met, with the evidence listed. The Phase 0 audit ([phase-0-audit.md](phase-0-audit.md)) is kept unchanged as the historical baseline.

**Latest full run (2026-12-17, Node.js 24.21.0, Windows 11), `npm run check`:**

- Shared library copies in sync, and `registry.json` up to date.
- All 8 skills pass validation with no errors and no critical failures. The verdict for each is `needs-review`, because no technical-correctness review is recorded.
- **241 tests: 240 passed, 0 failed, 1 skipped.** The skipped test drives the Claude Code adapter end to end through a stand-in executable. It needs a POSIX shell script, so it skips on Windows and is written to run on the Linux CI runners. It has not been run here.
- `npm run package` built 6 verified packages.

| Phase | Status | Tests at the end of the phase |
|---|---|---|
| 1. Architecture and foundation | Done | 160 / 160 |
| 2. skill-creator integration | Done | 167 / 167 |
| 3. project-analyzer | Done | 191 / 191 |
| 4. skill-discovery | Done | 207 / 207 |
| 5. skill-factory | Done | 216 / 216 |
| 6. Validation, evaluation, maintenance | Done; the real-agent integration could not be run here | 234 (233 passed, 1 skipped) |
| 7. Registry and distribution | Done | 240 (239 passed, 1 skipped) |
| 8. Fixtures, tests, documentation | Done | 241 (240 passed, 1 skipped) |

The evaluation runner, which belongs to Phase 6, was written before Phase 5's factory, because the factory's evaluate stage depends on it.

## Phase 1: architecture and foundation

- **Shared library:** `shared/` holds the canonical copies of the reusable scripts and schemas.
  - `shared/sync-map.json` lists the file groups and the groups each skill receives.
  - `scripts/sync-shared.mjs` copies them byte for byte. `--check` reports drift and exits 1. It also checks that every schema `$ref` resolves inside the receiving skill, and that every shared file goes somewhere.
- **Library version:** `scripts/lib/version.mjs`. Validation records `<host skill> / shared-lib 1.0.0`.
- **Contract schemas**, eleven of them: evidence, project-profile, architecture-report, skill-inventory, coverage-report, recommendation-set, factory-run, evaluation-suite, evaluation-result, registry, maintenance-report. Each of the first ten has a valid example and at least two invalid ones in `tests/unit/schemas.test.mjs`.
- **Validator fix:** an `if`/`then: false` branch was ignored; it is now enforced.
- **Records and docs:** ADRs 0004–0008 (accepted), ADR 0002 marked as superseded in part, `docs/architecture/` (overview, agent contracts, security model).
- **Audit defects fixed:**
  - the license status and the CI status;
  - links into untracked documents, now enforced by `tests/integration/links.test.mjs`;
  - the outdated `skill-generator` name;
  - skill-creator's shipped pointers to the untracked analysis.

## Phase 2: skill-creator integration

- **skill-creator 1.1.0** adds:
  - `scripts/plan_from_recommendations.mjs`: recommendations become requirement records and **unapproved** plans, with no overwrites and `extend-existing` and rejected recommendations skipped. The logic is in the shared `lib/requirements.mjs`, using `schemas/capability-catalog.json` for workflows, inputs and outputs.
  - `scaffold_skill.mjs --plans <dir>`: batch scaffolding. Each plan is judged on its own; unapproved and conflicting plans are refused without stopping approved ones.
- **Traceability:**
  - The plan schema gains `origin` (recommendation set, recommendation id, run, project, evidence).
  - The manifest records `generation.planRef` and `generation.recommendationRef`.
  - The audit line records the plan path and the recommendation. `planSha256` identifies the exact approved plan.
- **Changed test:** `tests/integration/repository.test.mjs` now reads skill-creator's version from its manifest instead of hardcoding `1.0.0` in the ZIP name. Its assertions are unchanged. This is the only edit to the original 110 tests.

## Phase 3: project-analyzer

- **Shared modules:** `safe-fs.mjs` (bounded, read-only, no symlinks, root containment), `redact.mjs`, `detectors.mjs` (catalog loading, manifest parsing for npm, Maven, Gradle, PyPI, Go, Cargo, Composer, RubyGems and NuGet), `analyzer.mjs`, `architecture.mjs`.
- **Detector catalog:** `schemas/detector-catalog.json`, with 92 detectors and user-extensible through `--detectors`.
- **Evidence rules:** used (imports) and configured (configuration files) are verified; declared-only is inferred. Unrecognized dependencies and file types stay unknown. Absence of tests is a verified finding. Instruction-like text is flagged as untrusted, and secret-like values are reported by location only.
- **Architecture:** components from manifests and infrastructure folders. Relationships are verified only from imports, compose `depends_on` and CI path references; everything else is inferred. The report always checks the same list of unknowns.
- **Skill:** `skills/project-analyzer/` (SKILL.md, evidence-rules reference, `analyze_project.mjs`, `annotate_architecture.mjs`, 4 scenarios with machine-checkable versions).
- **Fixtures:** `tests/fixtures/projects/`: fullstack-react-spring (A), ai-rag-python (B, with a planted README instruction), saas-nextjs (C), monorepo-workspaces, legacy-php-jquery (no manifest, no tests), unknown-tech (Nim).
- **Tests:** `tests/unit/analyzer.test.mjs` and `tests/unit/analyzer-security.test.mjs`. They cover secrets, oversized files, binary and unsupported files, symlinks (a directory junction on Windows), depth and file-count limits, lifecycle scripts that must not run, analysis modules that cannot spawn processes, and documentation that names technologies without creating evidence.

## Phase 4: skill-discovery

- **Shared modules:** `inventory.mjs` (repository checkouts counted once, duplicate-name, redundant, needs-improvement and invalid flags, maintenance status, capability extraction), `coverage.mjs` (six states, legacy folding), `recommend.mjs`.
- **Recommendation rules** in `recommend.mjs`:
  - composition before creation, so partial coverage leads to `extend-existing`;
  - an evidence minimum;
  - a full-stack merge when one component serves both UI and API;
  - test guidance folded into the specialists when tests exist;
  - an overlap check through `find_existing_skills`;
  - a user-invoked orchestrator only with three or more new specialists and a cross-component call;
  - a per-project rejected list;
  - a dependency graph validated with the shared dependency checker.
- **Skill:** `skills/skill-discovery/` (SKILL.md, rules reference, `inventory_skills.mjs`, `discover_skills.mjs`, `reject_recommendation.mjs`, 4 scenarios).
- **Tests:** `tests/unit/discovery-engine.test.mjs`. Each fixture gets a different ecosystem. Other tests cover reuse of an installed skill, extension of a partly covering skill, rejections, orchestrator removal, graph cycles, missing and user-invoked dependencies, checkouts, and resistance to planted instructions.

## Phase 5: skill-factory

- **Skill:** `skills/skill-factory/` is a user-invoked orchestrator. It holds SKILL.md, a run-protocol reference, `factory_run.mjs` (init, advance, approve, reject, resume, status) and `factory_state.mjs`.
- **Run engine:**
  - Stage lists per mode and level, and run state validated against `factory-run.schema.json` on every atomic write.
  - Outputs are recorded with their sha256, and approvals with `AP-` ids.
  - The approval gates are ecosystem and per-plan, or an explicit batch with `--all-plans`.
  - Generation is accepted only when skill-creator's audit log holds the approved plan's hash.
  - A validation failure stops the run at an agent step.
  - Evaluation uses the stub, Claude Code or no adapter; packaging and the report follow.
  - The engine refuses output inside the target or outside the repository.
- **Tests:** `tests/integration/factory.test.mjs`, with 10 end-to-end scenarios:
  - level 1, level 2 and level 3;
  - an orchestrator whose dependency was rejected;
  - Mode A, including a refused pre-approved plan and evaluation reported as blocked;
  - recovery from a validation failure, a failed stage, and changed outputs;
  - init refusals, an empty project, and whole-ecosystem rejection.

## Phase 6: validation, evaluation, maintenance

- **Evaluation (shared):** `lib/evaluation.mjs` (runner), `lib/adapters/stub.mjs` and `lib/adapters/claude-code-cli.mjs`.
  - The CLI options were checked against code.claude.com/docs/en/cli-reference on 2026-12-17.
  - The executable is looked up without a shell, and nothing runs without `--allow-agent-execution`. Bypass flags are filtered out, and output is redacted.
  - The statuses are not_run, blocked, failed and passed.
- **Validator additions (shared):** evaluation-suite consistency (`lib/suite.mjs`) and description drift (`lib/drift.mjs`) in the validation pipeline. `validate_skill.mjs` gains `--history` and `--out`.
- **skill-validator:** SKILL.md, a checks-and-statuses reference, `run_evaluations.mjs` (records only executed real-agent runs) and `check_distribution.mjs`.
- **skill-maintenance:** SKILL.md, a rules reference, and `maintenance.mjs` plus `maintenance_report.mjs`. The report covers stale sources, technology alignment with a project profile, description drift, changes since the package audit with a version proposal, and validation and evaluation regressions. It produces proposals only and never edits the skill.
- **Tests:** `tests/unit/evaluation.test.mjs`, `tests/unit/validator.test.mjs`, `tests/unit/maintenance.test.mjs`.

## Phase 7: registry and distribution

- **Registry:** `shared/scripts/lib/registry.mjs` and `scripts/build-registry.mjs` (`--check`). `registry.json` is generated and deterministic, and `registry/validation-history.jsonl` holds the history.
- **Consistency checks:**
  - every factory skill is in `plugin.json`, and every plugin path exists;
  - the marketplace, plugin and `package.json` versions agree;
  - manifest and SKILL.md versions agree;
  - names are unique.
- **Plugin and versions:** version 2.0.0, listing all six skills; the marketplace is at 2.0.0 too.
- **Scripts:** `scripts/validate-all.mjs` (every skill; `--record`, `--history`) and `scripts/package-all.mjs` (every factory skill, optionally generated ones).
- **npm and CI:** the scripts now include `registry`, `registry:check` and `validate:record`, and `check` runs sync:check, registry:check, validate and test. CI gains a registry step and packages every skill.
- **Tests:** `tests/unit/registry.test.mjs`. It includes unpacking each package alone and running its own bundled script.

## Phase 8: fixtures, tests, documentation

- **Edge cases**, each covered by a test:
  - empty repository, monorepo, legacy application, unknown technology, missing manifests;
  - duplicate repository checkout, existing skill overlap, circular dependencies, missing dependencies;
  - prompt injection in a README, secret-like values, oversized files, symlinks, unsupported formats.
- **Guides:** `docs/guides/` (installation with plugin install, Mode A, Mode B, execution levels and approvals, report formats, behavioural evaluation, troubleshooting).
- **Other docs:** `CONTRIBUTING.md`, the rewritten `README.md`, and updates to the skill-creator docs, `generated/README.md` and the contracts.
- **Generated skills:** git-workflow and postgresql-performance gained `tests/evaluations.json`.

## Final acceptance criteria

| Criterion | Status |
|---|---|
| Existing skill-creator works | Implemented and tested |
| Existing regression tests pass | Implemented and tested (one assertion now reads the version from the manifest) |
| Mode A works through skill-factory | Implemented and tested without an agent; agent integration not run |
| Mode B analyzes real project repositories | Implemented and tested on fixtures; not yet run on an outside project |
| Project analyzer is read-only | Implemented and tested |
| Architecture reports distinguish facts and inferences | Implemented and tested |
| Skill inventory works | Implemented and tested |
| Six-state capability coverage works | Implemented and tested |
| Evidence-based recommendations | Implemented and tested |
| Ecosystem design minimizes unnecessary skills | Implemented and tested |
| Dependency graph is validated | Implemented and tested |
| All three execution levels work | Implemented and tested |
| Approval and rejection workflows work | Implemented and tested |
| Approved recommendations generate skills through skill-creator | Implemented and tested (the test plays the agent's part) |
| Structural validation works | Implemented and tested |
| Security validation works | Implemented and tested |
| Evaluation runner works with the stub adapter | Implemented and tested |
| Claude Code adapter reports availability honestly | Implemented, integration unavailable. The unavailability path is tested; the end-to-end process path is tested on POSIX only (skipped here) |
| Maintenance workflows work | Implemented and tested |
| Registry generation works | Implemented and tested |
| Plugin consistency checks work | Implemented and tested |
| Standalone packaging works | Implemented and tested |
| Fixture suite passes | Implemented and tested |
| Documentation matches implementation | Implemented; links checked by test |
| `npm run check` passes | Implemented and tested (240 passed, 1 skipped) |

## Known limitations

- **No real-agent evaluation has run.** Every manifest says `evaluation.status: defined`.
- **No platform has loaded the skills.** All platform statuses are `designed-not-tested`, and `claude plugin validate` has not been run.
- **Technical correctness is unreviewed** for every skill, so every verdict is `needs-review`.
- **Detection is pattern-based.** Detectors, secret redaction and instruction detection can miss unusual cases. Unrecognized technology is reported as unknown.
- **Name collision.** The `skill-creator` name collides with Anthropic's and Codex's skills; use the plugin namespace.
- **CI on GitHub** has not been observed for this version, and the POSIX-only adapter test has not been seen running.
