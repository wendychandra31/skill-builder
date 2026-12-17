# skill-creator

skill-creator turns a natural-language request ("Create an advanced PostgreSQL performance optimization skill for enterprise backend engineers") into a validated, packaged Agent Skill for an IT or software-engineering discipline.

It is the first implemented skill of Agent Skills Factory and fills the factory's skill-generator role. The skill itself lives in [`skills/skill-creator/`](../../skills/skill-creator/).

## What it does

1. Turns the request into a structured requirement record, and asks questions only when an answer would change the result.
2. Classifies the new skill: user-invoked or model-invoked, orchestrator or specialist.
3. Searches installed and repository skills for name conflicts and overlap.
4. Designs the skill boundaries and the list of files.
5. Researches authoritative sources when the skill makes technical claims.
6. Presents a generation plan and waits for approval.
7. Scaffolds the skill (refusing to overwrite anything), writes the content, and validates it with deterministic checks.
8. Packages it as a verified ZIP with an audit file and an install guide.

Its defining rule: nothing is written before the plan is approved, and nothing is reported as passing unless a check actually ran.

## Status (2026-12-17)

| Item | Status |
|---|---|
| Skill (`SKILL.md`, references, workflows, templates), version 1.1.0 | Implemented |
| Schemas: manifest, requirement, generation plan, quality rubric | Implemented |
| Validation, discovery, scaffolding and packaging scripts (Node.js 22+, no dependencies) | Implemented and tested. The validation and packaging scripts are synced copies of the shared library in `shared/` (ADR 0006) |
| From discovery recommendations to requirement records and unapproved plans (`plan_from_recommendations.mjs`), and batch scaffolding (`scaffold_skill.mjs --plans`) | Implemented and tested (1.1.0) |
| Example skills generated with the workflow (`generated/skills/`) | Two: git-workflow, postgresql-performance |
| Behavioural evaluation (an agent running the scenarios) | Scenarios defined; **not run** |
| Platform support | Claude Code, Codex, Cursor and generic: **designed, not tested** on any platform |
| Integration with skill-factory, skill-discovery, skill-validator, skill-maintenance, project-analyzer | Implemented: all five exist in `skills/`; the contracts are in `skills/skill-creator/references/factory-interfaces.md` |

## Documentation

- [Usage](usage.md): installing and invoking it, and running the scripts by hand.
- [Architecture](architecture.md): components, data flow, factory integration, design decisions.
- [Validation](validation.md): what each check does, the quality rubric, critical failures.
- [Examples](examples.md): the two generated skills and the acceptance scenarios.

## Requirements

- An agent that supports Agent Skills (see platform status above).
- Node.js 22 or later, to run the bundled scripts. Without Node, skill-creator falls back to a manual checklist and labels results as manual.
