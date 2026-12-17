# Maintenance rules

The rules `scripts/maintenance.mjs` applies.

## Report status

| Status | When |
|---|---|
| regressed | A validation or evaluation regression was found |
| needs-attention | No regression, but at least one proposal |
| current | Nothing to propose |

## Sources

| Source status | When |
|---|---|
| current | Accessed within the freshness limit (default 365 days, `--max-source-age-days`) |
| stale | Accessed longer ago than the limit |
| undated | No access date |

## Technology alignment (needs a project profile)

The skill's technologies are the detector-catalog technologies named in its description or manifest. The checker reports:

- **Not used by the project:** technologies the skill names that the project neither uses nor configures.
- **Missing from the skill:** technologies the project uses or configures for a capability the skill covers (the same capability matching skill-discovery uses), which the skill never names. Tooling such as linters is ignored.

## Description drift

These are the same key-term checks skill-validator runs: under 60% of the description's significant terms found in SKILL.md and its references means drift.

## Changes and version

Files are compared with the `files` list (path and sha256) in the package audit that `package_skill.mjs` wrote:

| Change | Proposed bump |
|---|---|
| A file was removed | major |
| SKILL.md changed, or a file was added | minor |
| Only other files changed | patch |
| Nothing changed | none |
| The manifest version is already above the audit's version | already-bumped |
| No audit given | unknown |

## Regressions

- **Validation:** the current run is compared with the newest history entry for the skill. A regression is a worse status, more errors, more warnings, a worse verdict (ready < acceptable < needs-review < needs-improvement < rejected), or a lower automated score.
- **Evaluation:** two evaluation results are compared scenario by scenario. Passed then not passed is a regression; not passed then passed is an improvement. Comparing a stub run with a real-agent run is flagged as not like for like.
