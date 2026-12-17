# Quality rubric

How `scripts/check_skill_quality.mjs` (run by `scripts/validate_skill.mjs`) scores a skill, and how to change the scoring. The configuration is `schemas/quality-rubric.json`.

## Dimensions and weights

| Dimension | Weight | Scored by |
|---|---:|---|
| Technical correctness | 25% | A reviewer only; scripts check that research sources are recorded |
| Completeness | 20% | Automated checks |
| Practical workflow | 20% | Automated checks |
| Verification and evaluation | 15% | Automated checks |
| Security | 10% | Automated checks |
| Portability | 10% | Automated checks |

An automated dimension scores the percentage of its checks that pass. A review dimension takes the score from a review file. The overall score is the weighted sum.

## Verdicts

| Condition | Verdict |
|---|---|
| Any critical failure | `rejected`, whatever the score |
| A review dimension has no review | `needs-review`; the automated part is reported separately and is not a final score |
| Score 90-100 | `ready` |
| Score 80-89 | `acceptable`: document the limitations in the final report |
| Score 70-79 | `needs-improvement` |
| Score below 70 | `rejected` |

`needs-review` is the normal outcome of an automated run. Scripts cannot judge whether a PostgreSQL rule is correct, so they never award "ready" on their own.

## Critical failures

Any of these blocks approval: invalid or missing frontmatter or manifest; a broken mandatory reference or a link that escapes the skill; unreplaced template placeholders or empty files; an unguarded destructive command; a detected secret, or a script reading secret environment variables; a missing Security section where one is needed; a platform status claiming verification without evidence; an evaluation status claiming runs that are not recorded; a dependency cycle; a dependency on a user-invoked skill; a missing required dependency; invocation metadata that disagrees across files; required research with no recorded sources.

## What the automated checks look for

Each check is a deterministic signal: easy to state, easy to reproduce, and short of proof.

- **Completeness:** a purpose paragraph, Inputs and Outputs headings, "Done when" criteria, a valid manifest with declared context, no orphan files, no placeholders.
- **Practical workflow:** at least three numbered steps; a decision-rules heading or a condition/action table; an anti-patterns section with at least two named items; at least two "Done when" gates; filler phrases at or under the limit; SKILL.md within 500 lines and about 5,000 tokens; no sentence of ten or more words repeated across files.
- **Verification and evaluation:** `tests/evaluation-scenarios.md` with at least three scenarios, every scenario carrying all five fields, at least one marked `negative` or `boundary`, a Verification heading in SKILL.md, and evaluation claims that match recorded runs.
- **Security:** no secrets; destructive commands guarded within the surrounding lines; a Security section where scripts or sensitive operations appear; untrusted input named where external content is read; scripts that neither read secrets nor reach the network.
- **Portability:** valid frontmatter, consistent invocation metadata, supported platform claims, a description of 500 characters or fewer.

The checks can be gamed: a heading named "Decision rules" over empty text passes one of them. Reviewers should read the skill, not just its score.

## Review file

Supply review scores with `--review review.json`:

```json
{
  "technical-correctness": {
    "score": 88,
    "reviewer": "second agent session, claims checked against the manifest sources",
    "date": "2026-12-17",
    "notes": "Index rules match PostgreSQL 19 docs; autovacuum wording corrected."
  }
}
```

A review counts only with a numeric `score` from 0 to 100, a `reviewer` and a `date`. Record who or what reviewed it honestly: a self-review by the agent that wrote the skill is weak evidence, so say so in `reviewer`.

## Customizing

Copy `schemas/quality-rubric.json`, edit it, and pass it with `--rubric`. The script refuses a rubric whose weights do not sum to 100 or that names an unknown check. You can change weights, thresholds, the minimum scenario count, the filler phrase list and its limit, and the critical-failure list. Removing a critical failure lets that problem through as an ordinary failed check, so record why in your repository.
