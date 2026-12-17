# One user-invoked skill-factory orchestrator with run state on disk

Status: accepted (2026-12-17, owner approval of the Phase 1 proposal).

The factory has two modes (create a requested skill; analyze a project and discover skills), three execution levels for project analysis, approval gates, and runs that must survive an interrupted session. Something has to own routing, approvals and progress without restating what the specialists do.

Decision:

- `skill-factory` is a **user-invoked orchestrator**. It routes the request, calls the model-invoked specialists through the Skill tool (`project-analyzer`, `skill-discovery`, `skill-creator`, `skill-validator`, `skill-maintenance`), and adds only the glue between them.
- A deterministic script, `factory_run.mjs`, owns the run state. Its operations are `init`, `advance`, `approve`, `reject`, `resume` and `status`. The state lives in `<output>/.factory/runs/<run-id>/state.json` and is validated against `factory-run.schema.json` on every write.
- **Handoffs are files.** Each stage writes a schema-validated file into the run directory. The next stage receives its path, never pasted content. The state records each output's sha256, so `resume` can tell whether an output changed.
- **Levels are enforced by the state machine, not by instructions.**
  - Level 1 has no proposal or generation stages.
  - Level 2 writes requirements and plans whose approval is `false`. `approve` is refused at levels 1 and 2.
  - Level 3 has two gates: approval of the proposed ecosystem, then approval of each plan, one at a time or as a batch.
- Every approval and rejection is recorded with who and when. A generated skill must point at the approval that allowed it. A rejected recommendation is also written to a per-project rejected list, so discovery does not propose it again, and it never blocks other approved recommendations.
- Generation always goes through skill-creator: the factory hands it the approved plan. skill-creator's scaffold script still refuses an unapproved plan, so the gate holds even if the orchestrator is bypassed.
- The factory never writes inside the target project: `init` refuses an output directory inside the target.

Alternatives considered:

- **Two thin entry points**, one per mode. They can be added later without changing the specialists.
- **Free-form state written by the agent.** Not checkable.
- **A model-invoked orchestrator.** Would need a justification, and none applies: the factory changes files only after the user asks.

Consequences: deterministic stages (analysis, inventory, coverage, recommendations, validation, evaluation, packaging) can run headless through `advance`, using the same library functions the specialists' scripts call. Authoring and generation are agent stages: `advance` reports what is needed and waits.

Migration: none for skill-creator. It already checks plan approval itself.
