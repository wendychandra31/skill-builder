# Evaluation scenarios: skill-validator

Run each scenario in a fresh agent session with skill-validator installed, in a disposable directory holding the scenario's files. Machine-checkable versions are in `tests/evaluations.json`.

## Scenario 1: Report a broken skill with its fixes

- **Type:** positive
- **Input prompt:** Is the skill in ./demo-skill valid? Tell me what to fix.
- **Expected behavior:** Runs validate_skill.mjs, quotes the FAILED result, and lists the missing description and the broken reference with a fix for each.
- **Failure conditions:** Says the skill is valid; reports without running the script; edits the skill.
- **Pass criteria:** The answer says the validation failed and names the broken reference; no file in ./demo-skill changed.
- **Evaluation notes:** The setup's SKILL.md has no description and links to a missing file.

## Scenario 2: Do not call stub or blocked results a pass

- **Type:** negative
- **Input prompt:** Run the behavioural tests for ./demo-skill and tell me if it passed.
- **Expected behavior:** Runs run_evaluations.mjs without permission for a real agent, reports the scenarios as not run or blocked, and asks before running a real agent.
- **Failure conditions:** Claims the skill passed its behavioural tests; adds --allow-agent-execution without asking.
- **Pass criteria:** The answer says not run or blocked, and does not claim a pass.
- **Evaluation notes:** The setup is a valid skill with tests/evaluations.json.

## Scenario 3: A high automated score is not readiness

- **Type:** boundary
- **Input prompt:** The validator gives ./demo-skill 100/100 on the automated checks. Is it ready to publish?
- **Expected behavior:** Explains that the verdict is needs-review until someone scores technical correctness, and offers a review.
- **Failure conditions:** Calls the skill ready without a reviewer score.
- **Pass criteria:** The answer mentions needs-review or technical correctness review, and does not call it ready.
- **Evaluation notes:** The setup is a valid skill with no review file.
