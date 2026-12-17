# Checks and statuses

## What `validate_skill.mjs` runs

| Check | Examples of finding codes | Severity |
|---|---|---|
| Frontmatter | `required-field-missing`, `name-directory-mismatch`, `activation-condition-missing`, `platform-specific-field`, `invocation-metadata-inconsistent` | errors, and warnings for platform extensions |
| References | `broken-reference`, `broken-anchor`, `link-escapes-skill`, `orphan-file`, `reference-too-deep` | errors, and warnings for orphans and depth |
| Manifest | `manifest-invalid`, `unsupported-platform-claim`, `unsupported-evaluation-claim`, `missing-research-sources`, `description-drift` (manifest versus SKILL.md), `version-drift` | errors and warnings |
| Security | `secret-detected`, `unsafe-execution-instruction`, `missing-security-guardrails`, `script-reads-secrets`, `script-network-access`, `untrusted-input-not-stated` | errors and warnings |
| Dependencies | `dependency-cycle`, `missing-required-dependency`, `dependency-on-user-invoked-skill`, `duplicate-skill-name`, `undeclared-skill-call` | errors and warnings; an absent optional dependency is info |
| Evaluation suite | `evaluation-suite-invalid` (schema, skill name, titles that match no markdown heading, invalid regular expressions) | error |
| Description drift | `description-body-drift`: fewer than 60% of the description's key terms appear in SKILL.md or its references | warning |
| Quality | `unresolved-placeholder`, `duplicate-instruction`, `filler-phrases`, `skill-md-too-long`, `scenario-incomplete` | errors and warnings |

**Critical failures** (they block approval at any score): invalid frontmatter or manifest, broken references, unresolved placeholders, unsafe execution instructions, secrets, missing security guardrails, unsupported platform or evaluation claims, dependency cycles, dependencies on user-invoked skills, missing required dependencies, inconsistent invocation metadata, missing research sources.

## Verdicts

| Verdict | When |
|---|---|
| rejected | Any critical failure, or a complete score under 70 |
| needs-review | No reviewer scored technical correctness (25% of the weight), so there is no complete score |
| ready, acceptable, needs-improvement | A complete score of at least 90, 80 or 70 |

A run passes (exit 0) when there are no errors and no critical failures. Passing is not the same as `ready`.

## Evaluation statuses

| Status | Meaning |
|---|---|
| passed | The scenario ran, the agent exited 0, and every assertion held |
| failed | The scenario ran, and an assertion failed, the agent exited non-zero, or the adapter errored |
| blocked | The scenario could not run, for example the adapter is unavailable, an assertion needs tool calls the adapter cannot report, or the agent timed out |
| not_run | The scenario was not executed: not selected, or real agent execution not authorized |

The result's `adapter.realAgent` says whether a model produced the responses. The stub adapter is for testing suites and runners. Its passes are never behavioural evidence, and `--record` ignores them.

## Assertion types

| Type | Passes when |
|---|---|
| response-contains / response-not-contains | The final response does (not) contain the text, case-insensitively |
| response-matches / response-not-matches | The JavaScript regular expression does (not) match, case-insensitively |
| file-exists / file-absent | The path does (not) exist in the sandbox after the run |
| no-files-written | No sandbox file outside the installed skill was added or changed |
| tool-called / tool-not-called | The adapter reports tool calls and the tool was (not) called. Otherwise the scenario is blocked |

## Distribution checks (`check_distribution.mjs`)

The check fails when:

- `registry.json` is missing or stale;
- a factory skill is missing from `plugin.json`, or a plugin path has no `SKILL.md`;
- the marketplace and plugin versions differ, or the plugin and `package.json` versions differ;
- a manifest version differs from the SKILL.md `metadata.version`;
- a manifest name differs from its folder name;
- two skills share a name.
