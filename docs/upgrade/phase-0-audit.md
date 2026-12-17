# Phase 0 — Existing System Audit

Audit of the `skill-builder` repository before the Agent Skills Factory 2.0 upgrade (project intelligence and automatic skill engineering). No repository file was changed during the audit. This report is the only file Phase 0 creates.

| Item | Value |
|---|---|
| Date | 2026-12-17 |
| Workspace | `c:\project\skills\skill-builder` |
| Commit audited | `36000be` on `main` (remote `origin` = `github.com/wendychandra31/skill-builder`) |
| Untracked, by owner's choice | `docs/reference-analysis/matt-pocock-skills-analysis.md`, `docs/requirements/reference-and-it-scope.md` |
| Runtime | Node.js 24.21.0, Git, Windows 11 |

## 1. What was inspected

- Every file in the repository (100 tracked, 2 untracked, plus `dist/` build output).
- In full: `README.md`, `README_REQUIREMENTS.md`, ADRs 0001–0003, `docs/skill-creator/` (README, architecture, usage), the reference analysis, the IT scope requirements, `skills/skill-creator/SKILL.md`, `references/factory-interfaces.md`, `schemas/skill-manifest.schema.json`, `scripts/find_existing_skills.mjs`, `scripts/check_skill_dependencies.mjs`, `scripts/lib/skill.mjs`, `scripts/lib/pipeline.mjs`, `package.json`, `.claude-plugin/*.json`, `.github/workflows/check.yml`, `generated/README.md`.
- The three original prompts behind the project (see section 3).
- The tools available on the machine, and the personal skills folder `~/.claude/skills`, read-only.

Commands run (read-only):

| Command | Result |
|---|---|
| `npm run check` (validate the 3 skills, then `node --test`) | Validation PASSED for skill-creator, git-workflow, postgresql-performance. **110 tests, 110 pass, 0 fail, 0 skipped** (1.4 s) |
| `node skills/skill-creator/scripts/find_existing_skills.mjs --name skill-creator --keywords skill,creator` | 29 skills scanned; 3 name conflicts for `skill-creator` (see 6.3) |
| `command -v claude codex cursor cursor-agent gh python` | None available. `python` is only the Microsoft Store placeholder |

## 2. Baseline

The existing system is healthy and its claims match its state. Everything below is preserved by the upgrade.

| Capability | Where | State |
|---|---|---|
| Natural-language skill creation (Mode A), 11 gated phases with an approval gate | `skills/skill-creator/SKILL.md`, `workflows/` | Implemented |
| Requirement, generation-plan and manifest schemas (JSON Schema 2020-12 subset) | `skills/skill-creator/schemas/` | Implemented |
| Existing-skill overlap detection (name-conflict / equivalent / partial / none) | `scripts/find_existing_skills.mjs` | Implemented, request-centred (one proposed skill against installed skills) |
| Scaffolding with no-overwrite, same-name and boundary refusals, audit log | `scripts/scaffold_skill.mjs` | Implemented |
| Validation: frontmatter, references, manifest, security, dependency graph (cycles, user-invoked targets, undeclared calls), rubric scoring | `scripts/validate_skill.mjs` and the checks it runs | Implemented |
| Packaging: reproducible ZIP, read-back verification, audit file, install guide | `scripts/package_skill.mjs` | Implemented |
| Two skills generated through the workflow | `generated/skills/` | Implemented; validated; never run in an agent |
| Evaluation scenarios | each skill's `tests/evaluation-scenarios.md` | Defined; **no runner exists and no scenario has been run** |
| Claude Code plugin and marketplace manifests | `.claude-plugin/` | Written for skill-creator only; never validated with `claude plugin validate` |
| CI on Node 22 and 24 | `.github/workflows/check.yml` | Written. The repository is now pushed, but the result of any run could not be checked (no `gh`; the GitHub connector fails with an authorization error) |

Code size: 3,100 lines across scripts, libraries and tests. No runtime dependencies.

## 3. Sources of project intent

| Source | In the workspace? | Notes |
|---|---|---|
| README requirement prompt (first prompt) | No | Restated as a checklist in `README_REQUIREMENTS.md` |
| Additional master requirements (reference and IT-only scope) | Yes, untracked | `docs/requirements/reference-and-it-scope.md`, verbatim |
| Master execution prompt: build skill-creator 1.0 | No | Only the title survives, in `skills/skill-creator/skill-manifest.json` (`generation.sourceRequest`) |
| Reference analysis | Yes, untracked | `docs/reference-analysis/matt-pocock-skills-analysis.md` |
| Design decisions | Yes | ADRs 0001–0003 |
| This upgrade prompt (2.0) | No | Given in the conversation |

The two prompts missing from the workspace were recovered from this assistant session's own transcript, outside the repository, and read in full for this audit. They are not reproduced here. Saving them into `docs/requirements/` is a decision for the owner (see 8, question 1).

What the original prompts asked for that is still open:

- README requirement: the "two primary operating modes" and "six core factory skills" must be explained *and* marked by real status. Mode 2 is still entirely planned.
- Master execution prompt, section 9: the other five factory skills were to get interfaces only, with skill-creator working independently. That was done (`references/factory-interfaces.md`). Their implementation is this upgrade.
- Scope requirements, sections 4 and 7: IT-only automatic discovery (12 steps) and example projects A, B and C used as test fixtures. Neither exists yet.

## 4. Gap analysis: upgrade requirements against the current system

Status key: **Done** = implemented and tested; **Partial** = some of it exists; **Missing** = nothing exists.

| Upgrade requirement (section) | Status | Evidence / what is missing |
|---|---|---|
| Mode A steps 1–10, 12, 13 (§6) | Done | skill-creator phases 1–8, 10, 11 |
| Mode A step 11: execute evaluation scenarios | Missing | Scenarios are defined; nothing runs them. No agent CLI on this machine |
| Mode B stage 1: repository reconnaissance | Missing | Only skill-creator's fallback prose ("read the README and package manifests") |
| Mode B stage 2: source-code analysis | Missing | |
| Mode B stage 3: architecture reconstruction, machine-readable, facts vs inferences | Missing | No schema, no report |
| Mode B stage 4: engineering discipline discovery | Missing | The 10 taxonomy ids exist only as a manifest enum; no mapping from evidence to disciplines |
| Mode B stage 5: existing skill inventory | Partial | `findSkillDirs` and `loadSkill` read skills; no inventory report, no responsibility extraction, no outdated-skill detection |
| Mode B stage 6: gap analysis with the six coverage states | Missing | Overlap levels exist for a *proposed* skill, not coverage of a *project's* capabilities |
| Mode B stage 7: smallest skill ecosystem, dependency graph | Partial | The graph checker exists (`check_skill_dependencies.mjs`); nothing designs an ecosystem |
| Mode B stage 8: generation through skill-creator | Partial | skill-creator generates one skill per request; no batch path driven by approved recommendations |
| Mode B stage 9: validation | Done for structure, security, dependencies; Missing for behavioural quality | |
| Execution levels: analyze only / analyze and propose / analyze and create, per-skill approval (§7) | Missing | The generation plan has a single approval block per skill, which per-skill approval can build on |
| skill-factory orchestrator (§8.1) | Missing | Interface specified in `factory-interfaces.md` |
| project-analyzer (§8.2) | Missing | Interface specified |
| skill-discovery (§8.3) | Partial | `find_existing_skills.mjs` covers overlap for one request only |
| skill-creator (§8.4) | Done | Preserve; extend with a batch entry point only if needed |
| skill-validator (§8.5) | Partial | All structural checks exist inside skill-creator (ADR 0002 planned the move); no behavioural evaluation, no description-drift check |
| skill-maintenance (§8.6) | Missing | No update, version bump, outdated-reference or regression workflow |
| skill-registry (§8.7) | Missing | Manifests hold the data; no index of skills, versions or validation history |
| Agent contracts: inputs, outputs, handoffs, shared context, error handling (§9) | Partial | Contracts exist for calls *from* skill-creator only. Missing schemas: project profile, architecture report, inventory, gap report, recommendations, factory run state |
| Security: read-only analysis, separate permissions, injection-safe handling (§10) | Partial | Generation side enforced in code (approval, no overwrite, boundary, audit). The analysis side does not exist yet, so its read-only guarantee, secret redaction and size limits must be built in |
| Standalone distribution (§2A) | Done | ZIP and install guide per skill |
| Plugin distribution, adapters, multi-skill registration (§2B, §11 phase 7) | Partial | One plugin listing one skill; the Codex adapter is `agents/openai.yaml` only |
| Fixtures A, B, C and edge cases (§12) | Missing | Existing fixtures are two small skills. Circular and missing dependencies are already tested; the rest are not |
| Documentation for the new modes | Missing | |

## 5. The reference analysis, evaluated against the implementation

The analysis is used as input, as the upgrade prompt asks, not as a list of decisions. Status as of this audit:

| Recommendation (analysis §10–12) | Status in the code | Upgrade action |
|---|---|---|
| Invocation axis; user-invoked calls only model-invoked | Done; enforced by the dependency checker | Keep |
| Thin orchestrators | Not applicable yet (no orchestrator) | skill-factory must delegate, not restate specialist steps |
| Explicit Skill-tool calls, checked against the manifest | Done (`undeclared-skill-call`, `declared-dependency-unused`) | Keep |
| "Compose from existing skills" before proposing a new one | Missing | Becomes a discovery rule |
| Progressive disclosure; writing discipline | Done (quality engine, rubric) | Apply to the new skills |
| Project configuration by exploration and confirmation | Missing | project-analyzer presents findings and asks for confirmation of inferences |
| Fresh-context subagents, context pointers | Missing | skill-factory hands files between stages by path, not by pasting |
| Dated, evidence-limited platform claims | Done | Keep |
| ADRs; out-of-scope record for rejected ideas | ADRs done; rejected-recommendation record missing | Discovery reads a per-project rejected list and does not re-propose |
| Behavioural evaluation for every skill | Scenarios done; runner missing | Build a runner with a platform adapter (see 8, question 2) |
| Machine-checked consistency (README, plugin manifest, router agree with manifests) | Partial: manifests are validated; nothing checks `plugin.json` against `skills/` | Add a consistency check; the registry can be the generated index |
| Description drift checks | Missing | Candidate check for skill-validator |
| Two classification dimensions | Done | Keep |
| Open question: one `skill-factory` or two thin entry points | Undecided | Decide in an ADR (see 8, question 3) |

## 6. Defects and drift found

### 6.1 In the repository (fix in Phase 1)

1. `README.md` says "The project's license has not been chosen yet" and lists `LICENSE` as planned. `LICENSE` (MIT) was added in commit `be6aabc`.
2. `README.md` says CI "has not run yet because the repository has not been pushed". It has been pushed.
3. **Links to untracked files are broken on GitHub:** `README.md` (reference analysis anchor, line 164), `README_REQUIREMENTS.md` (scope requirements, and a link to `docs/reference-analysis/`), and the repository-structure tree listing both folders. They work locally only.
4. `README_REQUIREMENTS.md` still names `skill-generator` as a core skill; ADR 0001 replaced it with `skill-creator`.

### 6.2 Design limits that the upgrade has to address

1. **The shared code can't be shared yet.** All schemas and scripts live inside skill-creator so that it works standalone (ADR 0002). Four of the new skills need the same loader, YAML parser, schema validator and findings format. Copying them by hand would create drift. This needs an ADR before any code is written.
2. `find_existing_skills.mjs` walks four levels deep, so it counts copies of whole repositories as skills (see 6.3). Inventory should recognise a repository checkout and report it once, not as duplicates.
3. The validator scores with deterministic signals only, so every automated run ends in `needs-review`. That is correct, and the behavioural runner must keep the same honesty: a scenario without a run stays "not run".

### 6.3 On this machine (outside the repository, not changed)

- `~/.claude/skills/skill-builder/` is a full Git clone of this repository (same commits, same `README.md`). It has no `SKILL.md` at its top level. By the layout Claude Code documents (`~/.claude/skills/<skill-name>/SKILL.md`), that folder is not a skill install, so skill-creator inside it is probably not loaded from there. This was not tested. To install it, follow `docs/skill-creator/usage.md` (copy `skills/skill-creator/` or use the plugin).
- Discovery therefore finds three skills named `skill-creator`: this repository's, the clone's, and Anthropic's synced copy.

## 7. Constraints for the upgrade

| Constraint | Consequence |
|---|---|
| No `claude`, `codex` or Cursor CLI | Behavioural evaluation can be implemented and unit-tested with a stub adapter, but **no real scenario run can happen here** unless a CLI is installed (needs your permission) |
| No Python | Stay with Node.js, standard library only (ADR 0003) |
| Analysis must never execute target-repository code | project-analyzer reads files only: no builds, no package-manager commands, no scripts from the target |
| Reference documents are untracked | New committed files must not link to them, or the links break on GitHub |

## 8. Decisions needed before Phase 1

1. **Original prompts.** Save the two recovered prompts (README requirement, skill-creator master execution prompt) into `docs/requirements/`, which is also untracked? Recommended: yes, untracked like the scope document, so future work can cite them.
2. **Behavioural evaluation runner.** Recommended: a runner with pluggable adapters. The first adapter drives the Claude Code CLI in print mode when it is installed. Scenarios gain machine-checkable assertions. Tests use a stub adapter. Until a CLI is available, results stay "not run". The alternative, calling a model API directly, needs an API key, network access and a dependency or hand-written HTTP client, so it is not recommended now.
3. **Entry points.** Recommended: one user-invoked `skill-factory` orchestrator that routes Mode A and Mode B, over model-invoked specialists, as the analysis proposed. This keeps one place for approvals and run state. Two thin entry points can be added later without changing the specialists.
4. **Shared code (6.2.1).** Recommended: keep one canonical library in the repository. A sync script copies it into each skill's `scripts/lib/`, and a test fails when a copy differs. Every skill stays installable on its own, and drift is caught in CI.
5. **skill-registry.** Recommended: a generated index file plus a script (`registry.json` built from the manifests, with validation history), not an agent skill. It has no agent behaviour to trigger.

## 9. Proposed plan for the next phases

| Phase | Work | Verification |
|---|---|---|
| 1 Architecture | ADRs for decisions 2–5 and the analysis rule "evidence over technology lists". Schemas for project profile, architecture report, skill inventory, gap report, recommendations, factory run. Fix the defects in 6.1 | Schemas validated by the existing validator; link check |
| 2 skill-creator | Keep as is. Add only what the batch path needs (accepting a recommendation as a requirement record) | Existing 110 tests still pass |
| 3 project-analyzer | Read-only scanner: manifests, languages, frameworks from source evidence (imports, annotations, routes, SQL, configuration), infrastructure, CI, tests. Each finding has a file path and line, and is marked verified or inferred. Secrets redacted, size limits, symlinks not followed | Fixtures A, B, C plus empty, monorepo, legacy, unknown-technology and prompt-injection fixtures |
| 4 skill-discovery | Inventory, capability map, the six coverage states, responsibility-based recommendations with evidence and priority, the rejected list, and the dependency graph through the existing checker | The same fixtures, with expected recommendations that differ between projects |
| 5 skill-factory | Mode A routing to skill-creator; Mode B through the three execution levels; per-skill or whole-plan approval; run state on disk | Integration tests of each level, including refusals |
| 6 Validation and maintenance | skill-validator (moves the checks, with skill-creator falling back to its copy), behavioural runner, skill-maintenance (version bump, outdated sources, regression re-run) | Unit tests with the stub adapter |
| 7 Distribution | Plugin lists all factory skills; registry; plugin and skills consistency check | Packaging tests |
| 8 Tests and docs | Full suite, README and docs updated to real status | `npm run check` output |
