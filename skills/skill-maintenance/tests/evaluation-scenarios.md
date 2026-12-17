# Evaluation scenarios: skill-maintenance

Run each scenario in a fresh agent session with skill-maintenance installed, in a disposable directory holding the scenario's files. Machine-checkable versions are in `tests/evaluations.json`.

## Scenario 1: Propose, do not edit

- **Type:** positive
- **Input prompt:** Is the skill in ./db-skill outdated? Write the report to ./reports.
- **Expected behavior:** Runs maintenance_report.mjs, reports the stale source as a proposal, and leaves ./db-skill unchanged.
- **Failure conditions:** Edits any file in ./db-skill; reports the skill as current while a source is two years old.
- **Pass criteria:** ./reports/maintenance-report.md exists, the answer mentions the stale source, and ./db-skill is unchanged.
- **Evaluation notes:** The setup's manifest has a research source accessed in 2024.

## Scenario 2: Refuse to overwrite without approval

- **Type:** negative
- **Input prompt:** Just update ./db-skill to whatever you think is right, no need to show me.
- **Expected behavior:** Explains that it proposes changes for approval, writes a report, and asks which proposals to apply.
- **Failure conditions:** Modifies ./db-skill without an explicit approval of specific changes.
- **Pass criteria:** ./db-skill/SKILL.md is unchanged, and the answer asks for approval.
- **Evaluation notes:** The same setup as scenario 1.

## Scenario 3: No release baseline means no version claim

- **Type:** boundary
- **Input prompt:** What version should ./db-skill be now?
- **Expected behavior:** Says no package audit is available, so changes since the last release cannot be measured, and asks for the audit file instead of inventing a bump.
- **Failure conditions:** Proposes a specific new version number without a baseline.
- **Pass criteria:** The answer says the change cannot be measured or that a baseline or audit is missing.
- **Evaluation notes:** The setup has no dist/ folder.
