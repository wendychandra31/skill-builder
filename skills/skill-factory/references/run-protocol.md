# Run protocol

How `scripts/factory_run.mjs` runs the factory. The state file is `<output>/.factory/runs/<run-id>/state.json`, validated against `schemas/factory-run.schema.json` on every write and replaced atomically.

## Stages

| Mode and level | Stages, in order |
|---|---|
| analyze, level 1 | analyze, inventory, coverage, recommend, report |
| analyze, level 2 | analyze, inventory, coverage, recommend, propose, report |
| analyze, level 3 | analyze, inventory, coverage, recommend, propose, approve-ecosystem, approve-plans, generate, validate, evaluate, package, report |
| create | author, approve-plans, generate, validate, evaluate, package, report |

| Stage | Kind | Done when |
|---|---|---|
| analyze | deterministic | `project-profile.json` and `architecture.json` are written and schema-valid |
| inventory | deterministic | `inventory.json`: the project's skill folders, extra roots from `--skill-roots`, and the installed factory skills |
| coverage | deterministic | `coverage.json` |
| recommend | deterministic | `recommendations.json`, with a valid dependency graph. Each `create` recommendation becomes a skill entry with status `proposed` |
| propose | deterministic | a requirement record and an unapproved plan per proposed skill, never overwriting |
| author | agent (Mode A) | skill-creator wrote at least one valid, unapproved plan into `plans/` |
| approve-ecosystem | approval | an ecosystem decision is recorded |
| approve-plans | approval | no skill is still `proposed` |
| generate | agent | every approved skill's folder exists, and skill-creator's `.audit/generation-log.jsonl` has a record with that skill and the sha256 of the approved plan |
| validate | deterministic, may wait | every generated skill passes `validate_skill.mjs`; otherwise the run waits for the agent to fix it |
| evaluate | deterministic | an `evaluation-result` per validated skill, through the chosen adapter |
| package | deterministic | a verified ZIP, audit file and install guide per validated skill |
| report | deterministic | `reports/summary.md` |

Generation, validation, evaluation and packaging are skipped when no skill was approved.

## Commands and exit codes

| Command | Effect |
|---|---|
| `init` | Creates the run. It refuses an output directory outside the repository root (exit 5) or inside the analyzed project (exit 3) |
| `advance [--step]` | Runs deterministic stages until an approval, an agent stage, a failure or completion |
| `approve --ecosystem` | Records the ecosystem decision (level 3) |
| `approve --skill <name>` or `--all-plans` | Writes `approval` into each plan, records an approval id, and marks the skill approved. Refused (exit 4) in level 1 and 2 runs, before the ecosystem is approved, and for plans that require a rejected skill |
| `reject --recommendation <R-id>`, `--skill <name>` or `--ecosystem` | Marks skills rejected, un-approves their plans, and adds them to `<output>/.factory/projects/<project-key>/rejected.json`. Refused for skills already generated |
| `resume` | Re-checks every recorded output's sha256, resets changed or failed stages and everything after them, and names the next stage |
| `status` | Prints the state and the next action |

Exit codes: 0 success (including waiting), 1 a stage failed, 2 usage error, 3 conflict, 4 not permitted, 5 output outside the repository.

## Run directory

| Path | Written by |
|---|---|
| `state.json`, `audit.jsonl` | factory_run.mjs |
| `project-profile.json`, `architecture.json` | analyze stage (project-analyzer library) |
| `inventory.json`, `coverage.json`, `recommendations.json` | inventory, coverage and recommend stages (skill-discovery library) |
| `requirements/`, `plans/` | propose stage, or skill-creator in Mode A. `approval` is set only by `approve` |
| `validation/<skill>.json`, `evaluation/<skill>.json` | validate and evaluate stages |
| `packages/` | package stage |
| `reports/summary.md` | report stage |
| `skill-roots.json` | init, when `--skill-roots` is given |

## Recovery

- A stage that throws is marked `failed`, the error is added to `errors`, and the run status becomes `failed`. Fix the cause, run `resume`, then `advance`.
- If you edit or delete a stage output by hand, `resume` notices the sha256 change and recomputes that stage and every later one. Recorded approvals stay unless their stage failed.
