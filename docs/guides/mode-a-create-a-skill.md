# Mode A: create a skill you describe

You describe a skill. skill-factory routes the request to skill-creator, records your approval of its plan, and then validates, evaluates and packages the result.

## With an agent

In Claude Code (plugin install):

```text
/agent-skills-factory:skill-factory Create a skill for reviewing Terraform pull requests for our platform team.
```

What happens:

1. skill-factory starts a create run.
2. skill-creator analyzes the request and checks existing skills for overlap. It designs the skill, researches sources, and writes a requirement record and a plan into the run directory. It stops before approval.
3. You see the plan: name, classification, files, platforms and sources. You approve it or ask for changes.
4. skill-creator scaffolds the approved plan and writes the content.
5. The factory validates the skill, runs its evaluation scenarios through the chosen adapter, and packages it.

skill-creator also works on its own, without the factory: ask your agent to "create an agent skill for ...". Its own workflow is in `skills/skill-creator/SKILL.md`.

## Step by step with the run engine

All commands run from the factory repository root. `F` stands for `skills/skill-factory/scripts/factory_run.mjs`.

```bash
node $F init --mode create --request "Create a skill for reviewing Terraform pull requests for our platform team."
#  created skill creation run <run-id> at generated/.factory/runs/<run-id>

node $F advance --run generated/.factory/runs/<run-id>
#  call the Skill tool with "skill-creator" for this request, and have it write the requirement record to
#  .../requirements and the generation plan to .../plans ...
```

skill-creator writes `requirements/<name>.requirement.json` and `plans/<name>.plan.json`, with `approval.approved: false`. A plan that arrives already approved is refused; only the run engine records approvals.

```bash
node $F advance --run <run-dir>                                  # -> awaiting-approval
node $F approve --run <run-dir> --skill terraform-pr-review --by "Alex Kim"
node $F advance --run <run-dir>                                  # -> awaiting-agent (generate)
```

skill-creator then scaffolds and writes the skill:

```bash
node skills/skill-creator/scripts/scaffold_skill.mjs --plans <run-dir>/plans
# ... writes SKILL.md, references, tests/evaluation-scenarios.md, tests/evaluations.json ...
node $F advance --run <run-dir>                                  # validate, evaluate, package, report
```

A skill counts as generated only when skill-creator's audit log (`generated/skills/.audit/generation-log.jsonl`) holds the sha256 of the approved plan. Validation failures stop the run until the content is fixed. Then `advance` continues.

## What you get

- `generated/skills/<name>/`: the skill, with `generation.planRef` and `approvedBy` in its manifest.
- `<run-dir>/validation/<name>.json` and `<run-dir>/evaluation/<name>.json`.
- `<run-dir>/packages/<name>-<version>.zip`, plus an audit file and an install guide.
- `<run-dir>/reports/summary.md`.

Evaluation uses the Claude Code CLI only when you started the run with `--allow-agent-execution`. Without the CLI, scenarios are `blocked`; without permission, they are `not_run`. See [behavioral-evaluation.md](behavioral-evaluation.md).
