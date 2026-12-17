# Factory interfaces

How skill-creator fits the Agent Skills Factory architecture. On 2026-12-17 skill-creator is the only factory skill implemented. The other five are specified here so that they can be built to match. skill-creator never assumes any of them is installed, and never reports that it used one unless the call actually happened.

## Roles

| Skill | Status | Invocation / responsibility (proposed) | Relationship to skill-creator |
|---|---|---|---|
| `skill-factory` | planned | user-invoked orchestrator | Calls skill-creator; skill-creator never calls it |
| `project-analyzer` | planned | model-invoked specialist | Optional dependency: project profile |
| `skill-discovery` | planned | model-invoked specialist | Optional dependency: overlap analysis |
| `skill-validator` | planned | model-invoked specialist | Optional dependency: shared validation |
| `skill-maintenance` | planned | model-invoked specialist | Optional dependency: owns changes to existing skills |
| `skill-creator` | implemented (1.0.0) | model-invoked specialist | Fulfils the skill-generator responsibility |

skill-creator is model-invoked because skill-factory, a user-invoked orchestrator, must be able to call it.

## Contracts

All exchanged records use the schemas in `schemas/`, so the skills can be built independently.

### skill-factory -> skill-creator

- **Input:** the user's request text, or a requirement record (`schemas/skill-requirement.schema.json`) already confirmed with the user, plus an output directory.
- **Output:** the final report (see `workflows/create-skill.md`), the path of the new skill, and its manifest.
- **Approval:** skill-factory may pass a plan the user already approved. skill-creator still checks the approval fields before scaffolding.

### skill-creator -> project-analyzer (optional)

- **Request:** the project path and the discipline of the skill being created.
- **Expected response:** languages, frameworks, versions, conventions, test setup, existing agent instruction files and existing skills, each with the file that showed it.
- **Fallback:** read the README, package manifests and agent instruction files directly, read-only.

### skill-creator -> skill-discovery (optional)

- **Request:** proposed name, keywords, description.
- **Expected response:** the same shape `scripts/find_existing_skills.mjs --json` produces: candidates with `overlap` (`name-conflict`, `equivalent`, `partial`, `none`), evidence, and path.
- **Fallback:** run `scripts/find_existing_skills.mjs`.

### skill-creator -> skill-validator (optional)

- **Request:** the skill directory.
- **Expected response:** findings and a verdict compatible with `scripts/validate_skill.mjs --json` (same finding codes, same rubric).
- **Fallback:** run `scripts/validate_skill.mjs`. When both run, report both results; a disagreement is itself a finding.

### skill-creator -> skill-maintenance (optional)

- **Request:** the existing skill's path, the gap the user wants closed, and the approved scope of change.
- **Expected response:** a change proposal or diff that the user approves before skill-maintenance applies it.
- **Fallback:** write a side-by-side proposal in a new directory (for example `<output-dir>/<skill-name>-proposal/`) and leave the original untouched.

## One manifest format

Every factory skill reads and writes `skill-manifest.json` validated by `schemas/skill-manifest.schema.json`. Until skill-validator exists, skill-creator owns that schema. When ownership moves, the schema moves with it, and this file is updated.
