# Validate a generated skill

## With Node.js (preferred)

```bash
node <skill-dir>/scripts/validate_skill.mjs <new-skill-dir> --record
```

Options: `--roots <dirs>` adds skill locations for duplicate-name and dependency checks; `--review <file>` supplies reviewer scores; `--require-ready` makes a `needs-review` verdict fail; `--json` for machine output.

The run covers, in order:

| Area | Script | Examples of findings |
|---|---|---|
| Structure and frontmatter | `validate_frontmatter.mjs` | missing SKILL.md, name not matching the folder, unknown frontmatter field, description over the limit, no activation condition, invocation metadata disagreeing between files |
| References | `check_skill_references.mjs` | broken links or anchors, links leaving the skill folder, references nested too deep, orphan files |
| Manifest | `validate_manifest.mjs` | schema errors, unsupported platform or evaluation claims, missing research sources, drift from SKILL.md |
| Security | `lib/security.mjs` | secrets, unguarded destructive commands, missing Security section, scripts reading secrets or using the network |
| Dependencies | `check_skill_dependencies.mjs` | cycles, missing required skills, dependencies on user-invoked skills, duplicate names, undeclared Skill-tool calls |
| Quality | `check_skill_quality.mjs` | rubric checks, placeholders, filler, duplicated sentences, size budget, incomplete scenarios |

## Fix loop

1. Fix every critical failure first; they block approval at any score.
2. Fix the remaining errors, then the warnings that point at real problems. Some warnings are acceptable: for example, a Claude Code extension field in a user-invoked skill is expected. Say so in the final report.
3. Re-run. Stop after three rounds and report what remains.

Done when the result line reads `RESULT: PASSED` and no critical failures are listed, or three rounds have run.

## Reading the verdict

- `needs-review`: expected from an automated run, because technical correctness needs a reviewer. Report the automated score and ask for a review.
- `ready` or `acceptable`: only possible with a review file.
- `rejected`: there is a critical failure, or the reviewed score is under 70.

## Manual checklist (no Node.js)

Work through every item and record each one as pass, fail or not checked. Label the overall result "manual, not script-verified".

1. The folder name equals `name` in the frontmatter; the name uses only `a-z`, `0-9` and single hyphens, and is at most 64 characters.
2. SKILL.md opens with `---` on line 1, the frontmatter closes with `---`, and every value containing `: ` is quoted.
3. Only `name`, `description`, `license`, `compatibility`, `metadata` and `allowed-tools` appear, apart from deliberate platform extension fields.
4. The description is at most 500 characters and, for a model-invoked skill, says when to use the skill.
5. The invocation agrees across SKILL.md, `agents/openai.yaml` and the manifest.
6. Every relative link and every backticked resource path resolves inside the folder.
7. Every file in the folder is reached from SKILL.md, directly or through a linked file.
8. No `{{...}}` placeholders, TODO or TBD lines, or empty files remain.
9. SKILL.md is under 500 lines and has Inputs, Outputs, Workflow with "Done when", Decision rules, Anti-patterns, Security, Verification and Completion criteria.
10. Every destructive command has a confirmation, prohibition or dry run next to it.
11. No secrets or realistic credentials appear anywhere.
12. The manifest has every required block. No platform claims `verified` without a date and evidence, and no evaluation claims runs that are not recorded.
13. Every dependency in the manifest is model-invoked, exists or is optional with a fallback, and forms no cycle.
14. `tests/evaluation-scenarios.md` has at least three scenarios, each with all five fields, including a negative or boundary scenario.
15. Research sources are recorded with URL and access date if the skill makes researched claims.
