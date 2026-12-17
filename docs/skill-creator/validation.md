# Validation

`validate_skill.mjs` runs every check on one skill and applies the quality rubric. The details of each check are in [validate-generated-skill.md](../../skills/skill-creator/workflows/validate-generated-skill.md) and [quality-rubric.md](../../skills/skill-creator/references/quality-rubric.md). This page summarises what is checked, what is not, and the evidence for this repository.

## The 15 required areas

| Area | Check | Severity when it fails |
|---|---|---|
| 1. Directory structure | Skill folder exists, SKILL.md present (case-sensitive) | critical |
| 2. SKILL.md existence | as above | critical |
| 3. Frontmatter syntax | Strict YAML subset, opens on line 1, spec fields only (Claude Code extensions warned) | critical |
| 4. Naming conventions | `a-z0-9`, single hyphens, at most 64 characters, equals the folder name | critical |
| 5. Description quality | 1-1024 characters, Codex 500-character warning, Claude Code 1,536 listing warning | critical / warning |
| 6. Activation conditions | A model-invoked description says when to use the skill | critical |
| 7. Responsibility boundaries | Classification present and consistent across SKILL.md, openai.yaml and manifest; model-invoked orchestrators justified | critical |
| 8. Workflow completeness | Numbered steps, "Done when" gates, Inputs, Outputs, completion criteria | rubric |
| 9. Decision rules | Decision-rules section or condition/action table | rubric |
| 10. Supporting file references | Links, backticked paths, anchors resolve inside the skill | critical |
| 11. Broken links and missing resources | as above, plus orphan files and nesting depth | critical / warning |
| 12. Duplicate or redundant instructions | Repeated sentences of 10+ words across files; filler phrases | rubric (warning) |
| 13. Security concerns | Secrets, unguarded destructive commands, Security section, untrusted input, script behaviour | critical |
| 14. Platform compatibility metadata | Status values; `verified` needs date and evidence | critical |
| 15. Evaluation scenarios | At least 3, all five fields, one negative or boundary, claims match recorded runs | rubric / critical |

Dependencies (cycles, missing required skills, calls to user-invoked skills, duplicate names) are checked against the skill's parent folder and any `--roots` you pass.

## What "passed" means

`RESULT: PASSED` means no errors and no critical failures. It does not mean the skill is good. Scripts cannot judge technical correctness, so an automated run ends with verdict `needs-review` and an automated score covering 75% of the weight. A reviewer's score file (`--review`) completes the score. Only then can the verdict be `ready` (90+) or `acceptable` (80-89).

## Evidence for this repository (2026-12-17)

| Skill | Result | Verdict | Automated score (75% of weight) |
|---|---|---|---|
| `skills/skill-creator` | PASSED, 1 warning (pattern file exempted from script scans by its marker, reviewed by hand) | needs-review | 100/100 |
| `generated/skills/git-workflow` | PASSED, no warnings | needs-review | 100/100 |
| `generated/skills/postgresql-performance` | PASSED, no warnings | needs-review | 100/100 |

Test suite: at skill-creator 1.0.0, `npm test` ran 110 tests (96 unit, 14 integration) covering the parser, schema validator, every check, discovery, scaffolding refusals, packaging (including a system `unzip -t` integrity check), and the six acceptance tests. Those tests are still part of the suite. The current totals are recorded in [docs/upgrade/IMPLEMENTATION_STATUS.md](../upgrade/IMPLEMENTATION_STATUS.md). Since 2.0 the validator also checks evaluation-suite consistency and description drift. The GitHub Actions workflow in `.github/workflows/check.yml` runs the same commands on Node 22 and 24.

**Robustness on skills the factory did not write.** The validator was run read-only with `--external` on the 23 third-party skills installed in the developer's `~/.claude/skills`. There were no crashes, and 8 passed. The rest failed on:

- a Security section missing although the skill ships scripts or names sensitive operations (15, a factory policy rather than a spec rule);
- names duplicated across install locations (6);
- broken references (2);
- a script reading a secret-like environment variable (1).

That run exposed four false positives, which were fixed and are now covered by regression tests: activation phrasings like "Read this skill before...", double braces in code, empty `__init__.py` files, and "token" in its LLM sense.

A perfect automated score reflects that these skills were written against the same rubric that scores them. Read it as "no detectable structural defect", not as a quality judgement.

## Not validated

- Behaviour of any skill in a real agent session: the scenarios exist, but none has been run.
- Loading on Claude Code, Codex or Cursor.
- The official `skills-ref validate` tool.
