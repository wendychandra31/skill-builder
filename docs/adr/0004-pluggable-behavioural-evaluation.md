# Behavioural evaluation through pluggable adapters

Status: accepted (2026-12-17, owner approval of the Phase 1 proposal).

Every skill ships evaluation scenarios in `tests/evaluation-scenarios.md`, but until now nothing ran them, and no agent CLI was available on the development machine. Reporting a skill as behaviourally evaluated without a model run would be false.

Decision:

- Each skill may ship `tests/evaluations.json`, validated by `evaluation-suite.schema.json`. Its scenario titles match the `## Scenario ...` headings in the markdown file, which stays the human-readable version.
- Assertions are deterministic: text the final response must or must not contain or match, files that must or must not exist in the sandbox, no files written, and tools called or not called (only when the adapter can report tool calls).
- The runner (`scripts/lib/evaluation.mjs`, shared) gives each scenario a fresh temporary sandbox with the skill installed, calls an adapter, and checks the assertions.
- An adapter implements `probe()` (is it available, and why not) and `run({ prompt, cwd, ... })`. Two adapters ship:
  - **stub:** replays scripted responses. It makes tests deterministic. Its results are marked `realAgent: false` and are never recorded in a manifest as behavioural evidence.
  - **claude-code-cli:**
    - Finds the `claude` executable on `PATH` without a shell and never assumes it exists.
    - Runs only when the user passes `--allow-agent-execution`. It never passes a permission-bypass option.
    - Redacts output before storing it.
- Scenario status is exactly one of `not_run`, `blocked`, `failed`, `passed`:
  - `not_run`: not executed, for example not selected or execution not authorized.
  - `blocked`: could not be executed, for example the adapter is unavailable or cannot check an assertion.
  - Only an executed scenario whose assertions all hold is `passed`.
- Results are written as `evaluation-result.schema.json` documents and can be appended to a history file. The manifest's `evaluation.runs` is updated only from a real-agent adapter.

Alternatives considered:

- **Calling a model API directly.** Needs an API key, network access and a hand-written HTTP client. Rejected for now. It can be added later as another adapter.
- **A model as judge.** Not deterministic. Deferred.

Consequences: on a machine without the Claude Code CLI every real scenario reports `blocked`. That is the honest result. The CLI options the adapter uses must be re-checked against the Claude Code documentation when they change; the adapter records the documentation date it was written against.

Migration: the markdown scenarios stay as they are. `evaluations.json` is added beside them, and the validator checks that the two files agree.
