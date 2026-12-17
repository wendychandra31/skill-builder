# generated/

Default output location of skill-creator. Each skill it creates lands in `generated/skills/<skill-name>/`.

| Path | What it is |
|---|---|
| `skills/<name>/` | A generated skill, validated with `skills/skill-creator/scripts/validate_skill.mjs` |
| `skills/.plans/` | The requirement record and the approved generation plan behind each skill |
| `skills/.audit/generation-log.jsonl` | One line per scaffold run: time, skill, approver, plan path and plan sha256, originating recommendation, and the sha256 of every file created |
| `.factory/` | skill-factory run state and reports (not committed; see `.gitignore`) |

The two committed skills, `git-workflow` and `postgresql-performance`, are the outputs of acceptance tests 1 and 2. See [docs/skill-creator/examples.md](../docs/skill-creator/examples.md). Neither has been run in an agent session yet. Their manifests record evaluation as "defined" and every platform as "designed-not-tested". Each ships `tests/evaluations.json`, so `run_evaluations.mjs` can run its scenarios when a real agent is available.

These skills are not part of the Claude Code plugin. To use one, copy its folder into your agent's skills directory, or package it with `node scripts/package-all.mjs --include-generated`.
