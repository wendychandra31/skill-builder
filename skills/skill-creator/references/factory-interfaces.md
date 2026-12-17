# Factory interfaces

How skill-creator fits Agent Skills Factory. The other five factory skills exist alongside it, but skill-creator never assumes one is installed, and never reports that it used one unless the call actually happened.

## Roles

| Skill | Invocation / responsibility | Relationship to skill-creator |
|---|---|---|
| `skill-factory` | user-invoked orchestrator | Calls skill-creator in Mode A and at level 3; skill-creator never calls it |
| `project-analyzer` | model-invoked specialist | Optional dependency: the project profile |
| `skill-discovery` | model-invoked specialist | Optional dependency: overlap analysis and recommendations |
| `skill-validator` | model-invoked specialist | Optional dependency: the same validator, plus behavioural evaluation |
| `skill-maintenance` | model-invoked specialist | Optional dependency: owns changes to existing skills |
| `skill-creator` | model-invoked specialist | Fulfils the skill-generator responsibility |

skill-creator is model-invoked because skill-factory, a user-invoked orchestrator, must be able to call it.

## Contracts

All exchanged records use the schemas in `schemas/`, which every factory skill shares.

### skill-factory -> skill-creator

- **Mode A input:** the user's request and the run directory. skill-creator writes `requirements/<name>.requirement.json` and `plans/<name>.plan.json` there, with `approval.approved: false`, and stops.
- **Level 3 input:** the run's `recommendations.json` and the chosen ids. The plans are already written by the factory's propose stage, using the same `scripts/lib/requirements.mjs` that `scripts/plan_from_recommendations.mjs` uses.
- **Approval:** recorded only by skill-factory (`factory_run.mjs approve`), which writes `approval` into the plan. skill-creator still checks it before scaffolding: `scaffold_skill.mjs --plans <run-dir>/plans` refuses each unapproved plan on its own.
- **Output:** the skill folder, plus an audit line in `<output>/skills/.audit/generation-log.jsonl` holding the plan's sha256, the plan path and the recommendation reference. skill-factory counts a skill as generated only when that hash matches the approved plan.

### skill-creator -> project-analyzer (optional)

- **Request:** the project path, and an output directory outside it.
- **Response:** `project-profile.json` and `architecture.json` (`schemas/project-profile.schema.json`, `schemas/architecture-report.schema.json`).
- **Fallback:** read the README, package manifests and agent instruction files directly, read-only.

### skill-creator -> skill-discovery (optional)

- **Request:** the proposed name, keywords and description.
- **Response:** the shape `scripts/find_existing_skills.mjs --json` produces: candidates with `overlap` (`name-conflict`, `equivalent`, `partial`, `none`), evidence and path.
- **Fallback:** run `scripts/find_existing_skills.mjs`.

### skill-creator -> skill-validator (optional)

- **Request:** the skill directory.
- **Response:** findings and a verdict from the same shared validator (`scripts/validate_skill.mjs` is a synced copy), plus an evaluation result if scenarios are run.
- **Fallback:** run `scripts/validate_skill.mjs`.

### skill-creator -> skill-maintenance (optional)

- **Request:** the existing skill's path, the gap the user wants closed, and the approved scope of change.
- **Response:** a maintenance report of proposals (`schemas/maintenance-report.schema.json`), which the owner approves before any edit.
- **Fallback:** write a side-by-side proposal in a new directory (for example `<output-dir>/<skill-name>-proposal/`) and leave the original untouched.

## One manifest format

Every factory skill reads and writes `skill-manifest.json`, validated by `schemas/skill-manifest.schema.json`. The canonical schema lives in the repository's `shared/schemas/`, and each skill carries a byte-identical copy.
