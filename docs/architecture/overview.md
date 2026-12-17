# Architecture overview

Agent Skills Factory is a set of Agent Skills plus a shared Node.js library. Skills carry the agent procedures; the library carries the deterministic work (scanning, validation, scoring, packaging, run state), so results are reproducible and testable. Nothing needs to be installed: every script uses only the Node.js 22+ standard library.

## Components

| Component | Kind | Invocation / responsibility | Owns |
|---|---|---|---|
| `skill-factory` | skill | user-invoked orchestrator | Routing for both modes, execution levels, approvals, run state, final report |
| `project-analyzer` | skill | model-invoked specialist | Read-only repository scan, evidence findings, architecture reconstruction |
| `skill-discovery` | skill | model-invoked specialist | Skill inventory, capability coverage (six states), recommendations, dependency graph |
| `skill-creator` | skill | model-invoked specialist | Turning a request or an approved recommendation into a validated skill package |
| `skill-validator` | skill | model-invoked specialist | Structural, security, dependency and quality validation; behavioural evaluation; distribution checks |
| `skill-maintenance` | skill | model-invoked specialist | Outdated sources, version proposals, regression comparison; proposals only |
| `registry.json` | generated file | none | Index of skills, versions, classification, dependencies and validation history ([ADR 0007](../adr/0007-generated-skill-registry.md)) |
| `shared/` | library | none | The canonical scripts and schemas synced into each skill ([ADR 0006](../adr/0006-canonical-shared-library-synced-into-skills.md)) |

The invocation rule holds across the set. `skill-factory` is the only user-invoked skill, and every skill it calls is model-invoked. No skill calls a user-invoked skill, and `check_skill_dependencies.mjs` rejects any dependency that would.

## Flow

```text
User ─► skill-factory  (user-invoked orchestrator: routing, levels, approvals, run state)
          │ Mode A: create a requested skill      │ Mode B: analyze a project (level 1 / 2 / 3)
          │                                       ▼
          │                    project-analyzer ─► project-profile.json, architecture.json
          │                                       ▼
          │                    skill-discovery  ─► inventory.json, coverage.json, recommendations.json
          │                                       ▼ level 2+: requirements/ and plans/ (unapproved)
          ▼                                       ▼ level 3: approvals recorded in state.json
     skill-creator ◄────────────── approved plans only
          ▼
     skill-validator ─► validation/<skill>.json, evaluation/<skill>.json (stub or Claude Code CLI adapter)
          ▼
     packages in dist/ ─► final report
     skill-maintenance ─► maintenance proposals for existing skills (never edits them)
```

Every arrow is a file in the run directory, `<output>/.factory/runs/<run-id>/`, validated against a schema in `shared/schemas/`. Stages pass paths, not pasted content. The contracts are in [agent-contracts.md](agent-contracts.md).

## Permission tiers

| Tier | What it allows | Who uses it |
|---|---|---|
| Read | Read the target project; never execute it | project-analyzer, skill-discovery |
| Report | Write reports into the run directory, which must be outside the target project | all Mode B stages |
| Create | Write a new skill folder from an approved plan; refuse existing targets | skill-creator, level 3 only |
| Modify | Change an existing skill | nobody automatically. skill-maintenance writes proposals; a person applies them |

Execution levels map onto these tiers. Level 1 reaches Report. Level 2 also writes unapproved plans. Level 3 can reach Create, one approval at a time. The details are in [security-model.md](security-model.md).

## Source of truth

| Fact | Source | Derived copies |
|---|---|---|
| What an agent reads | `SKILL.md` frontmatter and body | none |
| Classification, dependencies, platforms, validation | `skill-manifest.json` | `registry.json` (generated) |
| Shared scripts and schemas | `shared/` | each skill's `scripts/` and `schemas/` (synced, checked byte for byte) |
| Which skills the plugin ships | `.claude-plugin/plugin.json` | checked against `skills/` by `build-registry.mjs --check` |
| Detection rules | `schemas/detector-catalog.json` | none |
| Capability taxonomy | `schemas/capability-catalog.json` | none |

## Design decisions

| Decision | Record |
|---|---|
| skill-creator fulfils the skill-generator role | [ADR 0001](../adr/0001-skill-creator-fulfils-the-skill-generator-role.md) |
| Schemas and validators ship inside skills | [ADR 0002](../adr/0002-schemas-and-validators-ship-inside-skill-creator.md), location superseded by ADR 0006 |
| Node.js scripts without dependencies | [ADR 0003](../adr/0003-node-scripts-without-dependencies.md) |
| Behavioural evaluation through pluggable adapters | [ADR 0004](../adr/0004-pluggable-behavioural-evaluation.md) |
| One user-invoked orchestrator with run state on disk | [ADR 0005](../adr/0005-one-user-invoked-skill-factory-orchestrator.md) |
| Canonical shared library synced into each skill | [ADR 0006](../adr/0006-canonical-shared-library-synced-into-skills.md) |
| Generated registry | [ADR 0007](../adr/0007-generated-skill-registry.md) |
| Evidence-based discovery | [ADR 0008](../adr/0008-evidence-based-discovery.md) |
